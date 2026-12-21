import {createServer} from 'node:http'
import {applicationDefault, initializeApp} from 'firebase-admin/app'
import {getAuth} from 'firebase-admin/auth'
import {getFirestore} from 'firebase-admin/firestore'
import {handleCollabs} from './collabs.mjs'

const projectId=process.env.FIREBASE_PROJECT_ID
if (!projectId) throw new Error('FIREBASE_PROJECT_ID is required')
const app=initializeApp({credential:applicationDefault(),projectId})
const auth=getAuth(app)
const db=getFirestore(app)
const apiKey=process.env.OPENAI_API_KEY?.trim()
const port=Number(process.env.PORT||8080)
const allowedOrigins=new Set(['https://crearonda.web.app','https://crearonda.firebaseapp.com'])
if (process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  for (const origin of (process.env.CREARONDA_DEV_ORIGINS||'').split(',')) {
    if (/^http:\/\/(?:127\.0\.0\.1|localhost):\d+$/.test(origin)) allowedOrigins.add(origin)
  }
}

function json(response,status,value){
  response.writeHead(status,{'Content-Type':'application/json; charset=utf-8'})
  response.end(JSON.stringify(value))
}

async function parseBody(request){
  const maxBytes=8192
  if (request.headers['content-type']?.split(';')[0].trim().toLowerCase()!=='application/json') {
    throw Object.assign(new Error(),{status:415,code:'invalid'})
  }
  if (Number(request.headers['content-length'])>maxBytes) {
    request.resume()
    throw Object.assign(new Error(),{status:413,code:'invalid'})
  }
  const chunks=[]
  let bytes=0
  for await (const chunk of request.iterator({destroyOnReturn:false})) {
    bytes+=chunk.length
    if (bytes>maxBytes) {
      request.resume()
      throw Object.assign(new Error(),{status:413,code:'invalid'})
    }
    chunks.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw Object.assign(new Error(),{status:400,code:'invalid'})
  }
}

// Verifica una vez por arranque que la identidad del servicio puede leer el proyecto configurado.
// Es una lectura sin datos de miembros. Las peticiones públicas de estado usan el resultado en memoria.
const ready=db.collection('crGroups').where('visibility','==','public').limit(1).select('visibility').get()
  .then(()=>true)
  .catch(error=>{
    console.error('CreaRonda Firestore readiness',error?.code)
    return false
  })

const server=createServer(async (request,response)=>{
  response.setHeader('Cache-Control','no-store')
  response.setHeader('X-Content-Type-Options','nosniff')
  response.setHeader('Vary','Origin')
  let url
  try { url=new URL(request.url,'http://localhost') }
  catch { return json(response,400,{error:'invalid'}) }
  if (url.pathname==='/api/health' && request.method==='GET') {
    const ok=!!apiKey && await ready
    return json(response,ok?200:503,{ok})
  }
  if (url.pathname!=='/api/collabs') return json(response,404,{error:'not-found'})
  const origin=request.headers.origin
  if (origin&&!allowedOrigins.has(origin)) return json(response,403,{error:'denied'})
  if (origin) {
    response.setHeader('Access-Control-Allow-Origin',origin)
    response.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS')
    response.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type')
  }
  if (request.method==='OPTIONS') {
    response.writeHead(204)
    return response.end()
  }
  if (request.method!=='GET'&&request.method!=='POST') return json(response,405,{error:'invalid'})
  const token=/^Bearer ([\w.\-]+)$/.exec(request.headers.authorization||'')?.[1]
  if (!token||token.length>8192) return json(response,401,{error:'unauthenticated'})
  let identity
  try {
    identity=await auth.verifyIdToken(token)
  } catch {
    return json(response,401,{error:'unauthenticated'})
  }
  if (!['google.com','password'].includes(identity.firebase?.sign_in_provider)) {
    return json(response,403,{error:'denied'})
  }
  try {
    const body=request.method==='POST'?await parseBody(request):undefined
    const result=await handleCollabs({
      db,uid:identity.uid,method:request.method,query:Object.fromEntries(url.searchParams),body,apiKey
    })
    return json(response,200,result)
  } catch (error) {
    const status=Number.isInteger(error?.status)&&error.status>=400&&error.status<600?error.status:500
    const code=status!==500&&typeof error.code==='string'?error.code:'server-error'
    if (status===500) console.error('CreaRonda collaboration error',error?.name,error?.code)
    if (!response.destroyed) return json(response,status,{error:code})
  }
})
server.requestTimeout=15_000
server.listen(port,process.env.FIREBASE_AUTH_EMULATOR_HOST?'127.0.0.1':'0.0.0.0')
