import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { Store, DAY, secret } from '../src/store.mjs'
import { application } from '../src/server.mjs'
import { parseFeed,syncFeeds,verifier } from '../src/youtube.mjs'

const channel='UC'+'a'.repeat(22)
const owner={name:'Alba',languages:['es'],allowed:['es'],community:'A',interests:['arte']}
async function serverFixture(t,demo=false) {
  const store=new Store()
  const adminKey=secret(),server=application({store,adminKey,demo})
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const base='http://127.0.0.1:'+server.address().port
  t.after(async()=>{server.close();await once(server,'close');store.close()})
  const request=(path,data,token,headers={})=>fetch(base+path,{
    headers:{...(token?{authorization:'Bearer '+token}:{}),'content-type':'application/json',...headers},
    method:data===undefined?'GET':'POST',body:JSON.stringify(data)
  })
  return {request,adminKey}
}
test('El servidor normal rechaza el modo de demo, credenciales incorrectas, origen cruzado y rutas privadas',async t=>{
  const {request,adminKey}=await serverFixture(t)
  assert.equal((await request('/api/demo',{})).status,401)
  assert.equal((await request('/api/create',owner)).status,403)
  assert.equal((await request('/api/create',{...owner,adminKey},null,{origin:'https://example.org'})).status,403)
  assert.equal((await request('/api/join',{},null,{'content-type':'text/plain'})).status,415)
  assert.equal((await request('/api/join',{bio:'x'.repeat(20000)})).status,413)
  assert.equal((await request('/api/home')).status,401)
  assert.equal((await request('/src/server.mjs')).status,404)
  const {token}=await (await request('/api/create',{...owner,adminKey})).json()
  const h=await (await request('/api/home',undefined,token)).json()
  assert.equal(h.me.lastSeen,null)
  assert.ok(h.community.invite)
  const {token:peer}=await (await request('/api/join',{...owner,invite:h.community.invite})).json()
  const d=await (await request('/api/daily',{},peer)).json()
  assert.ok(d.me.lastSeen)
  assert.equal(d.members.length,2)
  assert.equal(d.community.invite,undefined)
  for(const s of [adminKey,token,peer,h.community.invite])assert.ok(!JSON.stringify(d).includes(s))
  assert.equal((await request('/api/verify',{},peer)).status,409)
})
test('El panel y la demo están disponibles sin credenciales externas',async t=>{
  const {request}=await serverFixture(t,true)
  const index=await request('/')
  assert.match(index.headers.get('content-security-policy'),/frame-ancestors 'none'/)
  assert.match(await index.text(),/CreaRonda/)
  for(const path of ['/app.js','/style.css','/mark.svg','/ronda.svg'])assert.equal((await request(path)).status,200)
  const {token}=await (await request('/api/demo',{})).json()
  const daily=async()=>await (await request('/api/daily',{},token)).json()
  assert.equal((await daily()).fresh.length,3)
  assert.equal((await daily()).fresh.length,0)
})
test('Solo se aceptan entradas de vídeo del canal solicitado y se decodifica XML con límites',()=>{
  const entry=`<entry><yt:videoId>123456789ab</yt:videoId><yt:channelId>${channel}</yt:channelId>
    <title>Sol &amp; Luna</title><published>2026-02-01T10:00:00Z</published></entry>`
  const feed='<feed>'+entry+entry+entry.replace(channel,'otro')+'</feed>'
  assert.deepEqual(parseFeed(feed,channel),[{id:'123456789ab',title:'Sol & Luna',published:'2026-02-01T10:00:00.000Z'}])
  assert.throws(()=>parseFeed('<!DOCTYPE feed><feed/>',channel))
  assert.throws(()=>parseFeed('<feed>',channel))
})
test('El resumen avanza una vez, los cambios de título no duplican y un fallo conserva la caché',async t=>{
  let time=Date.now(),calls=0
  const s=new Store(':memory:',()=>time)
  t.after(()=>s.close())
  const a=s.register(owner,true).token
  const member=s.auth(a)
  const invite=s.home(member).community.invite
  s.register({...owner,channel,invite,name:'Beta'})
  const video=`<feed><entry><yt:videoId>123456789ab</yt:videoId><yt:channelId>${channel}</yt:channelId><title>Mi pieza</title><published>${s.now()}</published></entry></feed>`
  const sync=()=>syncFeeds(s,async url=>{
    assert.equal(url,'https://www.youtube.com/feeds/videos.xml?channel_id='+channel)
    calls++
    return calls>2?new Response(null,{status:404}):new Response(video.replace('pieza','pieza '+calls))
  })
  await sync();await sync()
  assert.equal(calls,1)
  assert.equal(s.daily(s.auth(a)).fresh.length,1)
  time+=DAY
  await sync()
  const second=s.daily(s.auth(a))
  assert.equal(second.fresh.length,0)
  assert.equal(second.matches[0].video.title,'Mi pieza 2')
  time+=DAY
  await sync()
  assert.equal(s.home(member).videos.length,1)
  assert.equal(s.one('SELECT ok FROM feeds').ok,0)
})
test('OAuth de prueba vincula navegador, canal y membresía, y rechaza reusar el código',async t=>{
  const store=new Store()
  t.after(()=>store.close())
  const token=store.register({...owner,channel},true).token
  const auth=()=>store.auth(token)
  const google=verifier(store,{origin:'https://example.org',clientId:secret(),clientSecret:secret()},
    async url=>Response.json(url.includes('/token')?{access_token:secret()}:{items:[{id:channel}]}))
  let cookie
  const res={setHeader:(k,v)=>{cookie=v.split(';')[0]}}
  const params=new URL(google.begin(auth(),res).url).searchParams
  params.set('code',secret())
  const req={headers:{cookie}}
  assert.equal(await google.finish(params,{headers:{}},res),false)
  assert.equal(await google.finish(params,req,res),true)
  assert.equal(await google.finish(params,req,res),false)
  assert.equal(store.home(auth()).me.verified,true)
  store.command('profile',auth(),owner)
  assert.equal(store.home(auth()).me.verified,false)
})
