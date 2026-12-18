import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {initializeTestEnvironment,assertFails} from '@firebase/rules-unit-testing'
import {doc,setDoc,getDoc,getDocs,collection,updateDoc,serverTimestamp,writeBatch,setLogLevel} from 'firebase/firestore'
import {communityService} from '../community.js'
import {recordRound} from '../round.js'

setLogLevel('silent')
const p={name:'Alba',languages:['es-MX'],interests:['arte','IA'],bio:'',channel:''}
const group={name:'Animación',description:'Revisión de cortos animados',languages:['es','en'],topics:['IA'],visibility:'private'}
const input={title:'Cómo puedo mejorar la entrada',language:'es',topic:'ia',body:'¿Por dónde empezarías con esta historia?'}
const body='Mejoraría esta entrada moviendo la parte del bosque al inicio de la secuencia.'

test('Aislamiento, moderación, invitaciones, mensajes privados y dispositivos',async t=>{
  const env=await initializeTestEnvironment({projectId:'demo-crearonda',firestore:{
    host:'127.0.0.1',port:Number(process.env.FIRESTORE_EMULATOR_HOST?.split(':').pop()||8197),
    rules:await readFile(new URL('../firestore.rules',import.meta.url),'utf8')
  }})
  t.after(()=>env.cleanup())
  await env.clearFirestore()
  function person(uid,provider='password') {
    const db=uid?env.authenticatedContext(uid,{firebase:{sign_in_provider:provider}}).firestore():env.unauthenticatedContext().firestore()
    return {db,uid,api:communityService(db,uid)}
  }
  const a=person('alba'),b=person('bruno'),c=person('cleo','google.com'),outsider=person('david')
  const anon=person(null),device=person('agent','anonymous')
  const rd=(u,...path)=>getDoc(doc(u.db,...path))
  const wr=(u,fields,...path)=>setDoc(doc(u.db,...path),fields)
  await Promise.all([a,b,c,outsider].map(u=>u.api.saveProfile({...p,name:u.uid})))
  await assertFails(rd(c,'crProfiles','alba'))
  await assertFails(device.api.saveProfile(p))
  await assertFails(wr(a,{...p,admin:true},'crProfiles','alba'))
  const gid=await a.api.create(group)
  const open=await b.api.create({...group,visibility:'public'})
  assert.equal((await anon.api.list()).length,1)
  await assertFails(rd(anon,'crGroups',gid))
  await assertFails(getDocs(collection(c.db,'crGroups')))
  await assertFails(rd(outsider,'crGroups',gid))
  await assertFails(getDocs(collection(outsider.db,'crGroups',gid,'members')))
  await assertFails(getDocs(collection(a.db,'crInvites')))
  await assertFails(updateDoc(doc(a.db,'crGroups',gid),{owner:'cleo'}))
  await assertFails(wr(a,{...p,uid:'alba',away:false,blocked:false,created:serverTimestamp()},'crGroups',gid,'members','cleo'))
  const invitation=(await a.api.home(gid)).invite
  await a.api.command(gid,'rotate')
  await assert.rejects(b.api.invited(invitation))
  const access=(await a.api.home(gid)).invite
  await b.api.invited(access)
  await c.api.invited(access)
  await c.api.join(open)
  assert.equal((await b.api.mine()).length,2)
  await assertFails(rd(b,'crGroups',gid,'settings','access'))
  await assertFails(b.api.command(gid,'moderate',{id:a.uid,blocked:true}))
  const q=await a.api.command(gid,'request',input)
  await assertFails(updateDoc(doc(a.db,'crGroups',gid,'requests',q),{created:new Date(0)}))
  await assertFails(updateDoc(doc(a.db,'crGroups',gid,'requests',q),{body:'a'.repeat(2200)}))
  await assertFails(b.api.command(gid,'close',{id:q}))
  await b.api.command(gid,'review',{requestId:q,body})
  await assertFails(b.api.command(gid,'review',{requestId:q,body}))
  const review=(await a.api.home(gid)).reviews[0]
  assert.equal((await c.api.home(gid)).reviews.length,0)
  await assertFails(rd(c,'crGroups',gid,'reviews',review.id))
  await assertFails(updateDoc(doc(b.db,'crGroups',gid,'reviews',review.id),{state:'confirmed'}))
  await assertFails(wr(b,{uid:'bruno',at:serverTimestamp()},'crGroups',gid,'credits',review.id))
  await a.api.command(gid,'confirm',{id:review.id,accept:true})
  await assertFails(a.api.command(gid,'confirm',{id:review.id,accept:true}))
  const first=await b.api.daily(gid)
  assert.equal(first.me.priority,true)
  const second=await b.api.daily(gid)
  assert.equal(second.me.roundDays,1)
  assert.equal(second.me.confirmed,1)
  await assertFails(recordRound(c.db,gid,a.uid))
  await assertFails(wr(b,{uid:'bruno',last:serverTimestamp(),d1:new Date(0)},'crGroups',gid,'rounds','bruno'))
  const proposal=await b.api.command(gid,'propose',{to:a.uid,body})
  await assertFails(rd(c,'crGroups',gid,'proposals',proposal))
  await a.api.command(gid,'respond',{id:proposal,accept:true})
  const code='a'.repeat(24)
  await wr(device,{agent:'agent',createdAt:serverTimestamp()},'crPairs',code)
  await assertFails(getDocs(collection(device.db,'crGroups',gid,'members')))
  await b.api.pair(gid,code)
  assert.equal((await getDocs(collection(device.db,'crGroups',gid,'members'))).size,3)
  await assertFails(rd(device,'crGroups',gid,'reviews',review.id))
  await assertFails(rd(device,'crGroups',gid,'credits',review.id))
  await assertFails(rd(device,'crGroups',gid,'rounds',b.uid))
  await assertFails(rd(device,'crGroups',gid,'proposals',proposal))
  await assertFails(rd(device,'crGroups',open,'members','bruno'))
  await assertFails(recordRound(device.db,gid,a.uid))
  await recordRound(device.db,gid,b.uid)
  await b.api.unpair(gid)
  await assertFails(recordRound(device.db,gid,b.uid))
  await a.api.command(gid,'moderate',{id:b.uid,blocked:true})
  await assertFails(rd(b,'crGroups',gid))
  await assertFails(b.api.command(gid,'leave'))
  await a.api.command(gid,'moderate',{id:b.uid,blocked:false})
  await b.api.command(gid,'leave')
  await assertFails(rd(b,'crGroups',gid))
  await assertFails(rd(b,'crGroups',gid,'reviews',review.id))
  assert.equal((await b.api.mine()).length,1)
})
