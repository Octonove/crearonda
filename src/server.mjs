import { createServer } from 'node:http'
import { mkdirSync, readFileSync } from 'node:fs'
import { resolve, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Store, Problem, check, equal, digest } from './store.mjs'
import { verifier, syncFeeds } from './youtube.mjs'
import { seed } from './demo.mjs'
import pkg from '../package.json' with { type: 'json' }

const root=fileURLToPath(new URL('../public/',import.meta.url))
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.ico':'image/x-icon'}
const headers={
  'Content-Security-Policy':"default-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; form-action 'self'; connect-src 'self'",
  'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY',
  'Cache-Control':'no-store','Permissions-Policy':'camera=(), microphone=(), geolocation=()'
}
function respond(res,value,status=200) {
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'})
  res.end(JSON.stringify(value))
}
function asset(path,res) {
  const name=path==='/'?'index.html':path.slice(1)
  const mime=types[extname(name)]
  check(mime && /^(?:[\w-]+\/)*[\w-]+\.[\w]+$/.test(name),'not_found','Unknown file.',404)
  let data
  try { data=readFileSync(resolve(root,name)) }
  catch {throw new Problem(404,'not_found','File not found.')}
  res.writeHead(200,{'Content-Type':mime})
  res.end(data)
}
async function body(req) {
  check(/^application\/json(?:$|\s*;)/i.test(req.headers['content-type']||''),'invalid','Send JSON.',415)
  const chunks=[]
  let size=0
  for await (const chunk of req) {
    size+=chunk.length
    check(size<=16_384,'invalid','Request too large.',413)
    chunks.push(chunk)
  }
  let parsed
  try {parsed=JSON.parse(Buffer.concat(chunks).toString('utf8'))}
  catch {throw new Problem(400,'invalid','Invalid JSON.')}
  check(parsed && typeof parsed==='object' && !Array.isArray(parsed))
  return parsed
}
function limiter() {
  const counts=new Map()
  let started=Date.now()
  return (key,max)=>{
    if(Date.now()-started>60_000) {counts.clear();started=Date.now()}
    const n=(counts.get(key)||0)+1
    check(n<=max && counts.size<20_000,'too_many','Try again in one minute.',429)
    counts.set(key,n)
  }
}
export function application({store,adminKey,origin,demo=false,google,fetcher=fetch}) {
  const limit=limiter()
  const oauth=google && !demo?verifier(store,{...google,origin},fetcher):null
  let demoToken=demo?seed(store):null
  const info={demo,oauth:!!oauth,version:pkg.version}
  let closed=false,running=false
  async function poll() {
    if(running || closed || demo) return
    running=true
    try {await syncFeeds(store,fetcher,()=>closed)}
    catch {console.error('Feed sync failed. Check local storage.')}
    finally { running=false }
  }
  const server=createServer({requestTimeout:20_000,headersTimeout:12_000},async (req,res)=>{
    for(const [k,v] of Object.entries(headers)) res.setHeader(k,v)
    try {
      const expected=origin || 'http://127.0.0.1:'+server.address().port
      const base=new URL(expected)
      check(req.headers.host===base.host && (!req.headers.origin || req.headers.origin===base.origin),
        'forbidden','Invalid host or origin.',403)
      const url=new URL(req.url,base)
      check(url.origin===base.origin,'forbidden','Origin mismatch.',403)
      const path=url.pathname
      if(req.method==='GET' && path==='/oauth/callback' && oauth) {
        let ok=false
        try { ok=await oauth.finish(url.searchParams,req,res) } catch { /* No registrar datos OAuth. */ }
        res.writeHead(303,{Location:'/?verified='+(ok?'1':'0')})
        res.end()
        return
      }
      if(req.method==='GET' && !path.startsWith('/api/')) return asset(path,res)
      if(req.method==='GET' && path==='/api/info') return respond(res,info)
      const action=path.slice(5)
      check(path.startsWith('/api/') && ((req.method==='GET' && action==='home') ||
        (req.method==='POST' && action!=='home')),'not_found','Unknown route.',404)
      const data=req.method==='POST'?await body(req):{}
      if(action==='demo' && demo) return respond(res,{token:demoToken})
      if(action==='create' || action==='join') {
        limit('signup'+req.socket.remoteAddress,25)
        if(action==='create') check(!demo && !!adminKey && equal(data.adminKey,adminKey),'admin_key','Invalid server key.',403)
        const result=store.register(data,action==='create')
        if(data.channel) void poll()
        return respond(res,result)
      }
      const token=req.headers.authorization?.match(/^Bearer ([\w-]{43})$/)?.[1]
      let m
      try {m=store.auth(token)}
      catch(e) {limit('auth'+req.socket.remoteAddress,60);throw e}
      limit(digest(token),120)
      if(action==='home') return respond(res,{...store.home(m),...info})
      if(action==='verify') {
        check(oauth,'oauth','OAuth not configured.',409)
        return respond(res,oauth.begin(m,res))
      }
      const result=store.transaction(()=>store.command(action,m,data))
      if(demo && action==='rotate' && token===demoToken) demoToken=result.token
      if(action==='profile' || action==='leave') void poll()
      return respond(res,action==='daily'?{...result,...info}:result)
    } catch (e) {
      if(res.headersSent || res.destroyed) return
      if(e instanceof Problem) return respond(res,{error:e.message,code:e.code},e.status)
      console.error('CreaRonda request failed.',e.code==='ERR_SQLITE_ERROR'?'Storage error.':'Internal error.')
      respond(res,{error:'Server error.',code:'server_error'},500)
    }
  })
  server.once('listening',()=>{
    if(!demo){
      void poll()
      const timer=setInterval(poll,60_000)
      timer.unref()
      server.once('close',()=>clearInterval(timer))
    }
  })
  server.once('close',()=>{closed=true})
  return server
}

export async function start({demo=false}={}) {
  const env=process.env
  let store
  try {
    const port=Number(env.PORT||4317),host=demo?'127.0.0.1':env.HOST||'127.0.0.1'
    check(Number.isInteger(port) && port>0 && port<=65535,'invalid','Invalid PORT.')
    const local='http://127.0.0.1:'+port
    const base=new URL(demo?local:env.PUBLIC_URL||local)
    check(!base.username && !base.password && base.href===base.origin+'/' &&
      (base.protocol==='https:' || (base.origin===local && host==='127.0.0.1')),
      'invalid','Use an HTTPS PUBLIC_URL behind a proxy or the default loopback settings.')
    const adminKey=env.CREARONDA_ADMIN_KEY
    check(demo || (adminKey?.length>=32 && adminKey.trim()===adminKey),'invalid',
      'Set a private CREARONDA_ADMIN_KEY of at least 32 characters. See docs/hosting.md or use npm run demo.')
    const google=(!demo && (env.GOOGLE_CLIENT_ID || env.GOOGLE_CLIENT_SECRET))?
      {clientId:env.GOOGLE_CLIENT_ID,clientSecret:env.GOOGLE_CLIENT_SECRET}:null
    check(!google || (google.clientId && google.clientSecret),'invalid','Configure both Google OAuth values.')
    const dir=resolve(env.DATA_DIR||'data')
    if(!demo) mkdirSync(dir,{recursive:true,mode:0o700})
    store=new Store(demo?':memory:':resolve(dir,'crearonda.sqlite'))
    const server=application({store,adminKey,origin:base.origin,google,demo})
    await new Promise((ok,fail)=>{server.once('error',fail);server.listen(port,host,ok)})
    console.log('CreaRonda '+pkg.version+(demo?' · DEMO · datos ficticios / sample data':'')+' · '+base.origin)
    let stopping=false
    const stop=()=>{if(!stopping){stopping=true;server.close(()=>store.close())}}
    process.once('SIGINT',stop)
    process.once('SIGTERM',stop)
    return server
  } catch(e) {
    store?.close()
    console.error(e instanceof Problem ? e.message : e.code==='EADDRINUSE' ?
      'Port in use. Choose another PORT.' : 'Cannot start. Check version, directory, address and configuration.')
    process.exitCode=1
  }
}
