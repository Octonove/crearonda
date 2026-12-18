import {
  collection, doc, getDoc, getDocs, setDoc, addDoc, updateDoc, deleteDoc, writeBatch,
  serverTimestamp, query, where, limit, Timestamp
} from 'firebase/firestore'
import {recordRound,activity} from './round.js'

const DAY=86400000
const now=()=>serverTimestamp()
const code=()=>Array.from(crypto.getRandomValues(new Uint8Array(12)),b=>b.toString(16).padStart(2,'0')).join('')
export function check(value,reason='invalid'){
  if(!value) throw Object.assign(new Error(reason),{code:reason})
}
const clean=(v,min,max)=>{
  check(typeof v==='string')
  v=v.normalize('NFC').trim()
  check(v.length>=min && v.length<=max && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(v))
  return v
}
const tag=v=>clean(v,1,30).replace(/\s+/g,' ').toLowerCase()
const language=v=>{
  try {
    const l=new Intl.Locale(v.trim()).language
    check(/^[a-z]{2,3}$/.test(l),'language')
    return l
  } catch {check(false,'language')}
}
function tags(values,fn=tag) {
  check(Array.isArray(values))
  const items=[...new Set(values.map(fn))]
  check(items.length>0 && items.length<=(fn===tag?8:6))
  return items
}
const overlap=(xs,ys)=>xs.filter(x=>ys.includes(x))
function formatProfile(p) {
  const channel=p.channel?.trim()||''
  check(!channel||/^UC[\w-]{22}$/.test(channel),'channel')
  return {name:clean(p.name,1,50),languages:tags(p.languages,language),interests:tags(p.interests),
    bio:clean(p.bio||'',0,300),channel}
}
const decode=snap=>snap.exists()?{...snap.data(),id:snap.id}:null
const many=async q=>(await getDocs(q)).docs.map(decode)
const read=async r=>decode(await getDoc(r))
const listTime=rows=>rows.map(x=>({...x,created:x.created.toDate().toISOString()}))
  .sort((a,b)=>b.created.localeCompare(a.created))
const schedule=(str)=>Array.from(str).reduce((n,c)=>Math.imul(n^c.charCodeAt(0),16777619)>>>0,2166136261)
const validCode=s=>{const v=s.trim().toLowerCase();check(/^[0-9a-f]{24}$/.test(v),'invite');return v}
const recent=days=>Timestamp.fromMillis(Date.now()-days*DAY)
const pairId=(a,b)=>a+'_'+b

export function communityService(db,uid){
  const group=g=>doc(db,'crGroups',g)
  const ref=(g,table,id)=>doc(group(g),table,id)
  const col=(g,table)=>collection(group(g),table)
  const user=()=>{check(uid,'denied');return doc(db,'crProfiles',uid)}
  const link=g=>doc(user(),'circles',g)
  const device=g=>doc(user(),'devices',g)
  const invite=k=>doc(db,'crInvites',k)
  const profile=async()=>uid?(await getDoc(user())).data()??null:null
  const getProfile=async()=>{const p=await profile();check(p,'profile');return p}
  const member=(g,id=uid)=>ref(g,'members',id)
  const setting=g=>ref(g,'settings','access')
  async function mine() {
    if(!uid)return []
    const links=await many(collection(user(),'circles'))
    const mine=await Promise.all(links.map(async l=>{
      const self=await read(member(l.id))
      return self&&!self.blocked?read(group(l.id)):null
    }))
    return mine.filter(Boolean).sort((a,b)=>a.name.localeCompare(b.name))
  }
  async function saveProfile(input){
    const p=formatProfile(input)
    const groups=await mine()
    check(groups.every(g=>overlap(p.languages,g.languages).length),'language')
    const batch=writeBatch(db)
    batch.set(user(),p)
    for(const g of groups)batch.update(member(g.id),p)
    await batch.commit()
  }
  function issue(batch,g,languages){
    const value=code()
    batch.set(setting(g),{code:value})
    batch.set(invite(value),{gid:g,languages})
  }
  function attach(batch,g,p,languages,proof=''){
    check(overlap(languages,p.languages).length,'language')
    batch.set(link(g),{gid:g,code:proof})
    batch.set(member(g),{...p,uid,away:false,blocked:false,created:now()})
  }
  async function create(input){
    const p=await getProfile()
    check(['private','public'].includes(input.visibility))
    const {id}=doc(collection(db,'crGroups'))
    const values={name:clean(input.name,3,60),description:clean(input.description,15,350),
      languages:tags(input.languages,language),topics:tags(input.topics),owner:uid,created:now(),visibility:input.visibility}
    const batch=writeBatch(db)
    batch.set(group(id),values)
    attach(batch,id,p,values.languages)
    issue(batch,id,values.languages)
    await batch.commit()
    return id
  }
  async function join(g,proof='',langs){
    const p=await getProfile()
    const old=await read(member(g))
    check(!old?.blocked,'blocked')
    if(old)return g
    const allowed=langs||(await read(group(g)))?.languages
    check(allowed,'invite')
    const batch=writeBatch(db)
    attach(batch,g,p,allowed,proof)
    await batch.commit()
    return g
  }
  async function invited(input){
    const proof=validCode(input),i=await read(invite(proof))
    check(i,'invite')
    return join(i.gid,proof,i.languages)
  }
  async function home(g) {
    const circle=await read(group(g))
    check(circle,'unavailable')
    const messages=async table=>{
      const [sent,received]=await Promise.all(['from','to'].map(field=>
        many(query(col(g,table),where(field,'==',uid)))))
      return listTime([...sent,...received])
    }
    const [persons,rounds,credits,asks,reviews,proposals,secret,agent]=await Promise.all([
      many(col(g,'members')),many(query(col(g,'rounds'),where('last','>=',recent(7)))),
      many(query(col(g,'credits'),where('at','>=',recent(30)))),many(col(g,'requests')),
      messages('reviews'),messages('proposals'),circle.owner===uid?read(setting(g)):null,read(device(g))
    ])
    const log=new Map(rounds.map(x=>[x.uid,x]))
    const counts=new Map()
    for(const v of credits)counts.set(v.uid,(counts.get(v.uid)||0)+1)
    const members=persons.filter(p=>!p.blocked||circle.owner===uid).map(p=>{
      const round=log.get(p.uid)
      const stats=activity(round,counts.get(p.uid))
      const status=p.blocked?'blocked':p.away?'away':round?'active':p.created.toMillis()<Date.now()-7*DAY?'offline':'new'
      return {...p,...stats,status,role:p.uid===circle.owner?'owner':'member'}
    })
    const me=members.find(x=>x.uid===uid)
    check(me&&!me.blocked,'blocked')
    const day=new Date().toISOString().slice(0,10)
    const matches=members.filter(m=>m.id!==uid && (m.status==='new'||m.status==='active'))
      .map(member=>({member,languages:overlap(overlap(me.languages,member.languages),circle.languages),
        interests:overlap(me.interests,member.interests)})).filter(x=>x.languages.length&&x.interests.length)
    const score=x=>(x.member.priority?5:0)+Math.min(3,x.interests.length)+schedule(x.member.id+uid+day)/4294967296
    matches.sort((a,b)=>score(b)-score(a))
    const requests=listTime(asks.filter(q=>members.some(m=>m.id===q.memberId&&!m.blocked)))
    let paired=false
    if(agent) {
      const current=await read(doc(db,'crGrants',agent.agent)).catch(()=>null)
      paired=!!(current && current.createdAt.toMillis()>Date.now()-90*DAY)
    }
    return {community:circle,me,members,matches,requests,reviews,proposals,videos:[],invite:secret?.code??null,paired}
  }
  async function command(g,action,d={}){
    const {id}=d
    switch(action){
      case 'request':
        return (await addDoc(col(g,'requests'),{title:clean(d.title,3,100),body:clean(d.body,20,2000),
          language:language(d.language),topic:tag(d.topic),memberId:uid,created:now(),open:true})).id
      case 'close': return updateDoc(ref(g,'requests',id),{open:false})
      case 'review':{
        const q=await read(ref(g,'requests',d.requestId))
        check(q?.open&&q.memberId!==uid)
        const rid=pairId(q.id,uid)
        return setDoc(ref(g,'reviews',rid),{requestId:q.id,from:uid,to:q.memberId,body:clean(d.body,30,2000),created:now(),state:'pending'})
      }
      case 'confirm': {
        const r=ref(g,'reviews',id),review=await read(r)
        check(review?.to===uid&&typeof d.accept==='boolean')
        const batch=writeBatch(db)
        batch.update(r,{state:d.accept?'confirmed':'declined'})
        if(d.accept)batch.set(ref(g,'credits',id),{uid:review.from,at:now()})
        return batch.commit()
      }
      case 'propose':{
        const h=await home(g)
        check(h.matches.some(x=>x.member.id===d.to),'denied')
        check(!h.proposals.some(o=>o.state==='pending'&&(o.from===d.to||o.to===d.to)),'duplicate')
        return (await addDoc(col(g,'proposals'),{to:d.to,from:uid,body:clean(d.body,20,2000),state:'pending',created:now()})).id
      }
      case 'respond':
        check(typeof d.accept==='boolean')
        return updateDoc(ref(g,'proposals',id),{state:d.accept?'accepted':'declined'})
      case 'moderate':return updateDoc(member(g,id),{blocked:d.blocked})
      case 'away':return updateDoc(member(g),{away:d.away})
      case 'rotate':{
        const [circle,old]=await Promise.all([read(group(g)),read(setting(g))])
        const batch=writeBatch(db)
        if(old)batch.delete(invite(old.code))
        issue(batch,g,circle.languages)
        return batch.commit()
      }
      case 'leave':{
        const batch=writeBatch(db)
        batch.delete(device(g));batch.delete(member(g));batch.delete(link(g))
        return batch.commit()
      }
      default:check(false)
    }
  }
  async function pair(g,input){
    const token=validCode(input)
    const ref=doc(db,'crPairs',token),p=await read(ref)
    check(p&&p.createdAt.toMillis()>Date.now()-600000,'agent')
    const batch=writeBatch(db)
    batch.set(doc(db,'crGrants',p.agent),{gid:g,uid,code:token,createdAt:now()})
    batch.set(device(g),{agent:p.agent})
    batch.delete(ref)
    return batch.commit()
  }
  return {
    list:()=>many(query(collection(db,'crGroups'),where('visibility','==','public'),limit(100))),
    home,profile,saveProfile,mine,create,join,invited,command,pair,
    unpair:g=>deleteDoc(device(g)),
    daily:async g=>{await recordRound(db,g,uid);return home(g)}
  }
}
