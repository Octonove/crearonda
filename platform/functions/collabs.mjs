import {randomUUID} from 'node:crypto'
import {buildProposal} from './matching.mjs'

const PLATFORMS=['youtube','instagram','both']
const MINUTE=60_000
const DAILY_USER_LIMIT=4
const RESERVATION_TIME=2*MINUTE

function check(condition,status=400,code='invalid'){
  if(!condition)throw Object.assign(new Error(code),{status,code})
}
const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)
const key=value=>typeof value==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(value)
const rows=snapshot=>snapshot.docs.map(doc=>({...doc.data(),id:doc.id}))

function clean(value,min,max,status=400,code='invalid'){
  check(typeof value==='string',status,code)
  const text=value.normalize('NFC').trim()
  check(text.length>=min&&text.length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(text),status,code)
  return text
}

function count(value){
  if(value==null)return null
  check(Number.isSafeInteger(value)&&value>=0&&value<=1_000_000_000)
  return value
}
function account(value,platform){
  if(value==null)return null
  check(record(value))
  const plain=clean(value.handle,1,100).replace(/^@/,'')
  if(platform==='instagram')check(/^[A-Za-z0-9_.]{1,30}$/.test(plain))
  else check(/^UC[\w-]{22}$/.test(plain)||/^[\p{L}\p{N}\p{M}._-]{3,30}$/u.test(plain))
  const handle=platform==='instagram'?plain.toLowerCase():/^UC[\w-]{22}$/.test(plain)?plain:'@'+plain
  return {handle,followers:count(value.followers),views:count(value.views)}
}
function formatProfile(value){
  check(record(value)&&typeof value.available==='boolean')
  const youtube=account(value.youtube,'youtube'),instagram=account(value.instagram,'instagram')
  check(!value.available||youtube||instagram,409,'profile')
  return {
    available:value.available,youtube,instagram,
    contributes:clean(value.contributes??'',0,200),seeks:clean(value.seeks??'',0,200)
  }
}
function belongs(snap,uid){
  const member=snap.data()
  check(member?.uid===uid&&member.blocked===false,403,'denied')
  return member
}
function mayJoin(member,profile){
  return member.blocked===false&&member.away===false&&profile?.available===true
}
function asCandidate(id,member,profile){
  return {id,name:member.name,languages:member.languages,interests:member.interests,status:'active',profile}
}
function supports(profile,platform){
  return platform==='both'?!!(profile?.youtube||profile?.instagram):!!profile?.[platform]
}
function collaboratorView(doc){
  const {id,platform,title,format,idea,why,firstStep,participants,status,created,updated}=doc
  return {id,platform,title,format,idea,why,firstStep,participants,status,created,updated}
}
function modelResult(value,requester,pool,{platform,count:maximum}){
  const expect=(condition,code='ai-failed')=>check(condition,502,code)
  expect(record(value)&&PLATFORMS.includes(value.platform)&&(platform==='both'||value.platform===platform))
  expect(Array.isArray(value.participants)&&value.participants.length>=2&&value.participants.length<=maximum+1)
  expect(value.participants[0]?.id===requester.id)
  const available=new Map([requester,...pool].map(candidate=>[candidate.id,candidate]))
  const ids=new Set()
  const participants=value.participants.map(item=>{
    const candidate=available.get(item?.id)
    expect(candidate&&!ids.has(candidate.id)&&supports(candidate.profile,value.platform))
    ids.add(candidate.id)
    return {
      id:candidate.id,name:candidate.name,status:'pending',
      role:clean(item.role,1,120,502,'ai-failed'),
      contribution:clean(item.contribution,1,360,502,'ai-failed')
    }
  })
  const chosen=participants.map(person=>available.get(person.id))
  expect(requester.languages.some(lang=>chosen.every(person=>person.languages.includes(lang))))
  if(value.platform==='both'){
    expect(chosen.some(person=>person.profile.youtube)&&chosen.some(person=>person.profile.instagram))
  }
  return {
    platform:value.platform,participants,memberIds:[...ids],
    title:clean(value.title,1,140,502,'ai-failed'),format:clean(value.format,1,110,502,'ai-failed'),
    idea:clean(value.idea,1,850,502,'ai-failed'),why:clean(value.why,1,600,502,'ai-failed'),
    firstStep:clean(value.firstStep,1,360,502,'ai-failed')
  }
}
function dailyLimit(){
  const requested=Number(process.env.CREARONDA_AI_DAILY_LIMIT??40)
  return Number.isSafeInteger(requested)&&requested>=1&&requested<=10_000?requested:40
}

export async function handleCollabs({db,uid,method,query,body,apiKey,generate=buildProposal}){
  check(key(uid),401,'unauthenticated')
  check(['GET','POST'].includes(method),405,'method')
  const g=method==='GET'?query?.g:body?.g
  check(key(g))
  const group=db.collection('crGroups').doc(g)
  const members=group.collection('members')
  const profiles=group.collection('collabProfiles')
  const collaborations=group.collection('collaborations')
  const person=members.doc(uid)
  const ownProfile=profiles.doc(uid)

  if(method==='GET'){
    return db.runTransaction(async tx=>{
      const [circle,me]=await Promise.all([tx.get(group),tx.get(person)])
      check(circle.exists,403,'denied')
      belongs(me,uid)
      const [profile,proposals]=await Promise.all([
        tx.get(ownProfile),
        tx.get(collaborations.where('memberIds','array-contains',uid).limit(40))
      ])
      return {profile:profile.data()??null,collaborations:rows(proposals).map(collaboratorView)}
    })
  }
  check(record(body)&&typeof body.action==='string')
  if(body.action==='profile'){
    const profile=formatProfile(body.profile)
    return db.runTransaction(async tx=>{
      const [circle,me]=await Promise.all([tx.get(group),tx.get(person)])
      check(circle.exists,403,'denied')
      belongs(me,uid)
      tx.set(ownProfile,profile)
      return {ok:true}
    })
  }
  if(body.action==='propose'){
    check(PLATFORMS.includes(body.platform)&&Number.isSafeInteger(body.count)&&body.count>=1&&body.count<=3)
    const goal=clean(body.goal,1,300)
    const [circle,personSnap,profileSnap]=await db.getAll(group,person,ownProfile)
    check(circle.exists,403,'denied')
    const me=belongs(personSnap,uid)
    const profile=profileSnap.data()
    check(mayJoin(me,profile)&&supports(profile,body.platform),409,'profile')
    check(typeof apiKey==='string'&&apiKey.trim().length>0,503,'ai-unavailable')
    const communityLanguages=circle.data().languages
    const restrictLanguage=langs=>langs.filter(l=>communityLanguages.includes(l))
    const requester=asCandidate(uid,{...me,languages:restrictLanguage(me.languages)},profile)
    const options=rows(await profiles.where('available','==',true).limit(80).get())
      .filter(option=>option.id!==uid&&supports(option,body.platform))
    const memberSnaps=options.length?await db.getAll(...options.map(option=>members.doc(option.id))):[]
    const pool=options.flatMap(({id,...candidateProfile},index)=>{
      const member=memberSnaps[index].data()
      if(member?.uid!==id||!mayJoin(member,candidateProfile))return []
      const languages=restrictLanguage(member.languages)
      return languages.some(l=>requester.languages.includes(l))
        ?[asCandidate(id,{...member,languages},candidateProfile)]:[]
    })
    check(pool.length>0,409,'no-candidates')

    const now=Date.now(),day=new Date(now).toISOString().slice(0,10)
    const reservation=randomUUID()
    const ownLimit=db.collection('crProfiles').doc(uid).collection('collaborationLimits').doc('generation')
    const budget=db.collection('crCollabBudget').doc(day)
    // El identificador deja las propuestas recientes primero en la consulta del participante.
    const ref=collaborations.doc(String(9_999_999_999_999-now).padStart(13,'0')+'-'+reservation)
    await db.runTransaction(async tx=>{
      const [circle,personSnap,profileSnap,prior,budgetSnap]=await Promise.all(
        [group,person,ownProfile,ownLimit,budget].map(ref=>tx.get(ref))
      )
      check(circle.exists,403,'denied')
      check(mayJoin(belongs(personSnap,uid),profileSnap.data())&&supports(profileSnap.data(),body.platform),409,'profile')
      const previous=prior.data()??{}
      const used=previous.day===day?previous.used:0
      const spent=budgetSnap.data()?.used??0
      check((previous.until??0)<=now&&(previous.next??0)<=now&&used<DAILY_USER_LIMIT&&spent<dailyLimit(),429,'rate-limited')
      tx.set(ownLimit,{reservation,until:now+RESERVATION_TIME,next:now+MINUTE,day,used:used+1})
      tx.set(budget,{used:spent+1})
    })
    let committed=false
    try {
      const proposed=await generate({requester,candidates:pool,platform:body.platform,count:body.count,goal,apiKey})
      const plan=modelResult(proposed,requester,pool,body)
      await db.runTransaction(async tx=>{
        const current=await tx.get(ownLimit)
        check(current.data()?.reservation===reservation&&Date.now()<now+RESERVATION_TIME,409,'conflict')
        const snapshots=await Promise.all(plan.memberIds.flatMap(id=>[tx.get(members.doc(id)),tx.get(profiles.doc(id))]))
        const currentProfiles=snapshots.filter((_,i)=>i%2===1).map(snap=>snap.data())
        const currentMembers=snapshots.filter((_,i)=>i%2===0).map(snap=>snap.data())
        check(plan.memberIds.every((id,i)=>currentMembers[i]?.uid===id&&mayJoin(currentMembers[i],currentProfiles[i])&&supports(currentProfiles[i],plan.platform)),409,'conflict')
        check(communityLanguages.some(lang=>currentMembers.every(member=>member.languages.includes(lang))),409,'conflict')
        if(plan.platform==='both'){
          check(currentProfiles.some(p=>p.youtube)&&currentProfiles.some(p=>p.instagram),409,'conflict')
        }
        const created=Date.now()
        tx.create(ref,{...plan,participants:plan.participants.map((p,i)=>({...p,name:currentMembers[i].name})),status:'pending',created,updated:created})
        tx.update(ownLimit,{reservation:null,until:0,next:created+5*MINUTE})
      })
      committed=true
      return {ok:true,id:ref.id}
    } finally {
      if(!committed){
        await db.runTransaction(async tx=>{
          const active=await tx.get(ownLimit)
          if(active.data()?.reservation===reservation)tx.update(ownLimit,{reservation:null,until:0})
        }).catch(()=>{}) // La reserva vence aunque no se pueda liberar ahora.
      }
    }
  }

  check(['respond','messages','message'].includes(body.action))
  check(key(body.id))
  const ref=collaborations.doc(body.id)
  return db.runTransaction(async tx=>{
    const [circle,me,snap]=await Promise.all([tx.get(group),tx.get(person),tx.get(ref)])
    check(circle.exists,403,'denied')
    const active=belongs(me,uid)
    const collaboration=snap.data()
    check(collaboration?.memberIds.includes(uid),403,'denied')
    if(body.action==='respond'){
      check(typeof body.accept==='boolean')
      const desired=body.accept?'accepted':'declined'
      const own=collaboration.participants.find(p=>p.id===uid)
      check(own,403,'denied')
      if(own.status===desired)return {ok:true}
      check(collaboration.status==='pending',409,'conflict')
      const participants=collaboration.participants.map(p=>p.id===uid?{...p,status:desired}:p)
      const unanimous=participants.every(p=>p.status==='accepted')
      if(unanimous){
        const answers=await Promise.all(collaboration.memberIds.map(id=>tx.get(members.doc(id))))
        check(answers.every((member,i)=>member.data()?.uid===collaboration.memberIds[i]&&member.data()?.blocked===false),409,'conflict')
      }
      tx.update(ref,{participants,status:unanimous?'open':body.accept?'pending':'declined',updated:Date.now()})
      return {ok:true}
    }
    check(collaboration.status==='open',409,'pending')
    const messages=ref.collection('messages')
    if(body.action==='messages'){
      const records=await tx.get(messages.orderBy('created','desc').limit(60))
      return {messages:rows(records).reverse()}
    }
    const text=clean(body.text,1,800)
    tx.create(messages.doc(),{uid,name:active.name,text,created:Date.now()})
    return {ok:true}
  })
}
