import { initializeApp } from 'firebase/app'
import { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, linkWithPopup,
  reauthenticateWithPopup, createUserWithEmailAndPassword, signInWithEmailAndPassword,
  sendPasswordResetEmail, signOut } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'
import { config, collabsEndpoint } from './config.js'
import { communityService, check } from './community.js'

const app = initializeApp(config)
const db = getFirestore(app)
const auth = getAuth(app)
auth.useDeviceLanguage()
let session
export const features = Object.freeze({google:true, email:true, youtube:true, agent:true, collabs:true})
export const listen = fn => onAuthStateChanged(auth, u => {
  if (!u || session?.uid !== u.uid) session = undefined
  fn(u ? {uid:u.uid, email:u.email, name:u.displayName || ''} : null)
})
export const google = () => signInWithPopup(auth, new GoogleAuthProvider())
export const signup = (email,pw) => createUserWithEmailAndPassword(auth,email.trim(),pw)
export const signin = (email,pw) => signInWithEmailAndPassword(auth,email.trim(),pw)
export const resetPassword = email => sendPasswordResetEmail(auth,email.trim())
export const logout = () => { session = undefined; return signOut(auth) }

const call = name => (...args) => communityService(db,auth.currentUser?.uid)[name](...args)
export const list = call('list'), mine = call('mine'), home = call('home'), profile = call('profile')
export const saveProfile = call('saveProfile'), create = call('create'), join = call('join'), invited = call('invited')
export const command = call('command'), pair = call('pair'), unpair = call('unpair')

async function collabs(g, action, fields) {
  const user = auth.currentUser
  check(user,'auth-required')
  const token = await user.getIdToken()
  check(auth.currentUser === user,'auth-required')
  const url = new URL(collabsEndpoint || '/api/collabs',window.location.origin)
  if (!action) url.searchParams.set('g',g)
  let response
  try {
    response = await fetch(url,{
      method:action?'POST':'GET',
      headers:{Authorization:'Bearer '+token,...(action?{'Content-Type':'application/json'}:{})},
      body:action?JSON.stringify({...fields,g,action}):undefined,
      cache:'no-store',redirect:'error',credentials:'omit',
      signal:AbortSignal.timeout(action==='propose'?60000:15000)
    })
  } catch {
    throw {code:'collabs-network'}
  }
  const data = await response.json().catch(()=>null)
  if (!response.ok || !data) {
    const fallback = {401:'auth-required',403:'denied',429:'rate-limit',503:'ai-unavailable'}
    throw {code:data?.error==='profile'?'profile-required':data?.error || fallback[response.status] || 'collabs-network'}
  }
  return data
}
export const collabList = g => collabs(g)
export const collabCommand = (g,action,fields) => collabs(g,action,fields)


// El permiso adicional de YouTube vive únicamente en la memoria de esta pestaña.
async function yt(resource, params) {
  check(session && auth.currentUser?.uid === session.uid && session.until > Date.now(), 'channel')
  const url = new URL('https://www.googleapis.com/youtube/v3/' + resource)
  url.search = new URLSearchParams(params)
  const res = await fetch(url,{headers:{Authorization:'Bearer '+session.token},
    signal:AbortSignal.timeout(8000),redirect:'error',cache:'no-store',credentials:'omit'})
  check(res.ok, 'channel')
  return (await res.json()).items || []
}

export async function youtube() {
  const u = auth.currentUser
  check(u,'denied')
  const provider = new GoogleAuthProvider()
  provider.addScope('https://www.googleapis.com/auth/youtube.readonly')
  const ask = u.providerData.some(p=>p.providerId==='google.com') ? reauthenticateWithPopup : linkWithPopup
  const result = await ask(u,provider)
  const token = GoogleAuthProvider.credentialFromResult(result)?.accessToken
  check(token && result.user.uid===u.uid && auth.currentUser?.uid===u.uid,'channel')
  session = {uid:u.uid,token,until:Date.now()+3300000}
  const [ch] = await yt('channels',{part:'snippet',mine:'true',maxResults:1})
  check(/^UC[\w-]{22}$/.test(ch?.id || ''),'channel')
  return {channel:ch.id,title:ch.snippet.title}
}

export async function daily(g) {
  const h = await call('daily')(g)
  const owners = new Map()
  for (const {member} of h.matches) {
    if (member.channel && !owners.has(member.channel)) owners.set(member.channel,member.id)
    if (owners.size===5) break
  }
  h.feedError=false
  if (!owners.size) return h
  try {
    const channels=await yt('channels',{part:'contentDetails',id:[...owners.keys()].join(','),maxResults:5})
    if (channels.length !== owners.size) h.feedError = true
    await Promise.all(channels.map(async ch=>{
      try {
        const playlistId = ch.contentDetails.relatedPlaylists.uploads
        const rows = await yt('playlistItems',{part:'snippet,contentDetails,status',playlistId,maxResults:3})
        for(const row of rows) {
          const {videoId:id,videoPublishedAt:published} = row.contentDetails
          if(row.status?.privacyStatus!=='public' || !/^[\w-]{11}$/.test(id) ||
            !(Date.parse(published)>=Date.now()-30*86400000)) continue
          h.videos.push({id,published,memberId:owners.get(ch.id),title:row.snippet.title,
            url:'https://www.youtube.com/watch?v='+id})
        }
      } catch {h.feedError=true}
    }))
    h.videos.sort((a,b)=>b.published.localeCompare(a.published))
  } catch {h.feedError=true}
  return h
}
