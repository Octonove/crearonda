import { SaxesParser } from 'saxes'
import { setTimeout as sleep } from 'node:timers/promises'
import { DAY, channelPattern, check, digest, equal, secret } from './store.mjs'

const iso = n => new Date(n).toISOString()
const bounded = (url,options,fetcher) => fetcher(url,{
  ...options,redirect:'error',signal:AbortSignal.timeout(10_000)
})

export function parseFeed(xml,channel) {
  check(channelPattern.test(channel))
  const results=new Map(), stack=[]
  let entry,root,field=''
  const parser=new SaxesParser()
  parser.on('doctype',()=>{throw new Error('Unsupported document type')})
  parser.on('opentag',({name})=>{
    if(!stack.length) root=name
    if(stack.length===1 && name==='entry') entry={}
    stack.push(name)
    field=''
  })
  const collect=text=>{ if(stack.length===3 && entry) field+=text }
  parser.on('text',collect)
  parser.on('cdata',collect)
  parser.on('closetag',({name})=>{
    if(entry && stack.length===3 && ['yt:channelId','yt:videoId','title','published'].includes(name)) entry[name]=field.trim()
    if(entry && stack.length===2 && name==='entry') {
      const id=entry['yt:videoId'], time=Date.parse(entry.published)
      if(entry['yt:channelId']===channel && /^[\w-]{11}$/.test(id||'') && entry.title && Number.isFinite(time)) {
        results.set(id,{id,title:entry.title.slice(0,300),published:iso(time)})
      }
      entry=null
    }
    stack.pop()
  })
  parser.write(xml).close()
  check(root==='feed')
  return [...results.values()]
}

export async function fetchFeed(channel,fetcher=fetch) {
  check(channelPattern.test(channel))
  const url='https://www.youtube.com/feeds/videos.xml?channel_id='+channel
  let response=await bounded(url,{},fetcher)
  if (response.status>=500 || response.status===429) {
    await response.body?.cancel()
    await sleep(1200)
    response=await bounded(url,{},fetcher)
  }
  if(!response.ok) {await response.body?.cancel();throw new Error('Feed unavailable')}
  const chunks=[]
  let size=0
  for await (const chunk of response.body) {
    size+=chunk.byteLength
    if(size>2_000_000) throw new Error('Feed too large')
    chunks.push(chunk)
  }
  return parseFeed(Buffer.concat(chunks).toString('utf8'),channel)
}

// Una sola descarga por canal aunque aparezca en varios círculos.
export async function syncFeeds(store,fetcher=fetch,closed=()=>false) {
  const cutoff=iso(store.clock()-30*DAY)
  store.run('UPDATE members SET verified=NULL WHERE verified<=?',cutoff)
  store.run("DELETE FROM videos WHERE published<=? OR channel NOT IN (SELECT channel FROM members WHERE blocked=0)",cutoff)
  store.run("DELETE FROM feeds WHERE channel NOT IN (SELECT channel FROM members WHERE blocked=0)")
  const queue=store.all(`SELECT DISTINCT m.channel FROM members m LEFT JOIN feeds f ON m.channel=f.channel
    WHERE m.channel<>'' AND m.blocked=0 AND (f.at IS NULL OR f.at<=? OR (f.ok=0 AND f.at<=?))
    ORDER BY f.at LIMIT 100`,iso(store.clock()-DAY),iso(store.clock()-3_600_000))
  for(const {channel} of queue) {
    if(closed()) return
    let videos
    try {videos=await fetchFeed(channel,fetcher)}
    catch {videos=null}
    if(closed()) return
    store.transaction(()=>{
      const now=store.now()
      store.run('INSERT OR REPLACE INTO feeds VALUES(?,?,?)',channel,now,Number(!!videos))
      for(const v of videos||[]) if(v.published>cutoff && v.published<=now) {
        store.run(`INSERT INTO videos VALUES(?,?,?,?,?)
          ON CONFLICT(channel,id) DO UPDATE SET title=excluded.title,published=excluded.published`,
          channel,v.id,v.title,v.published,now)
      }
    })
  }
}

// OAuth de un solo uso. Vincula navegador, membresía, canal y solicitud.
export function verifier(store,{clientId,clientSecret,origin},fetcher=fetch) {
  const attempts=new Map()
  const callback=origin+'/oauth/callback'
  const cookie='; Path=/oauth/callback; HttpOnly; SameSite=Lax'+(origin.startsWith('https:')?'; Secure':'')
  function begin(m,res) {
    check(channelPattern.test(m.channel),'channel','Add your channel ID first.')
    for(const [key,a] of attempts) if(a.expires<store.clock() || a.id===m.id) attempts.delete(key)
    const state=secret(),browser=secret()
    attempts.set(state,{id:m.id,auth:m.auth,channel:m.channel,browser:digest(browser),expires:store.clock()+600_000})
    res.setHeader('Set-Cookie','cr_oauth='+browser+cookie+'; Max-Age=600')
    const params=new URLSearchParams({client_id:clientId,redirect_uri:callback,response_type:'code',state,
      scope:'https://www.googleapis.com/auth/youtube.readonly',access_type:'online',prompt:'select_account'})
    return {url:'https://accounts.google.com/o/oauth2/v2/auth?'+params}
  }
  async function finish(params,req,res) {
    const attempt=attempts.get(params.get('state')),code=params.get('code')
    const browser=req.headers.cookie?.match(/(?:^|;\s*)cr_oauth=([\w-]+)/)?.[1]
    if(!attempt || !browser || !equal(digest(browser),attempt.browser)) return false
    attempts.delete(params.get('state'))
    res.setHeader('Set-Cookie','cr_oauth='+cookie+'; Max-Age=0')
    if(!code || store.clock()>=attempt.expires) return false
    const response=await bounded('https://oauth2.googleapis.com/token',{method:'POST',
      body:new URLSearchParams({code,client_id:clientId,client_secret:clientSecret,
        grant_type:'authorization_code',redirect_uri:callback})},fetcher)
    if(!response.ok) return false
    const {access_token}=await response.json()
    if(!access_token) return false
    const channels=await bounded('https://www.googleapis.com/youtube/v3/channels?part=id&mine=true',{
      headers:{authorization:'Bearer '+access_token}},fetcher)
    if(!channels.ok || !(await channels.json()).items?.some(c=>c.id===attempt.channel)) return false
    return store.run(`UPDATE OR IGNORE members SET verified=? WHERE id=? AND auth=? AND channel=? AND blocked=0`,
      store.now(),attempt.id,attempt.auth,attempt.channel).changes===1
  }
  return {begin,finish}
}
