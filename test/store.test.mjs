import test from 'node:test'
import assert from 'node:assert/strict'
import { Store, DAY } from '../src/store.mjs'

const p={name:'Lía',bio:'',languages:['es-MX'],interests:['Arte','IA']}
const owner={...p,allowed:['es','en','pt-BR'],community:'A'}
const request={title:'Prueba',body:'¿Qué mejorarías en la primera frase?',language:'es',topic:'arte'}
const body='Mejoraría la frase inicial con un ejemplo de la última escena.'
const code=code=>err=>err.code===code

function fixture(t) {
  let n=Date.now()
  const s=new Store(':memory:',()=>n)
  t.after(()=>s.close())
  const a=s.register(owner,true).token
  const auth=token=>s.auth(token)
  const home=token=>s.home(auth(token))
  const cmd=(token,name,data={})=>s.transaction(()=>s.command(name,auth(token),data))
  const invite=home(a).community.invite
  const join=(data={})=>s.register({...p,name:'Luz',invite,...data}).token
  const b=join({languages:['es-ES','en']})
  return {s,a,b,home,cmd,join,invite,advance:days=>{n+=days*DAY}}
}

test('El idioma base y el tema deben coincidir, y el idioma debe estar permitido',t=>{
  const {a,b,home,join,cmd}=fixture(t)
  join({languages:['pt-PT']})
  join({interests:['música']})
  assert.throws(()=>join({languages:['fr']}),code('language'))
  assert.throws(()=>join({languages:['es'],channel:'@nombre'}),code('channel'))
  assert.deepEqual(home(a).matches.map(x=>[x.member.name,x.languages,x.interests]),[['Luz',['es'],['arte','ia']]])
  assert.equal(home(b).community.invite,undefined)
  cmd(b,'profile',{...p,languages:['en']})
  assert.equal(home(a).matches.length,0)
  assert.throws(()=>cmd(b,'propose',{to:home(a).me.id,body}),code('forbidden'))
})

test('Dos comunidades en el mismo servidor tienen bandejas, perfiles y permisos separados',t=>{
  const {a,b,s,home,cmd}=fixture(t)
  const c=s.register({...owner,community:'B'},true).token
  const q=cmd(a,'request',request)
  assert.equal(home(c).requests.length,0)
  assert.equal(home(c).members.length,1)
  assert.throws(()=>cmd(c,'review',{requestId:q.id,body}),code('not_found'))
  assert.throws(()=>cmd(c,'moderate',{id:home(b).me.id,blocked:true}),code('conflict'))
  assert.throws(()=>cmd(c,'propose',{to:home(a).me.id,body}),code('forbidden'))
  assert.throws(()=>cmd(b,'close',q),code('conflict'))
  cmd(a,'close',q)
  assert.throws(()=>cmd(b,'review',{requestId:q.id,body}),code('not_found'))
})

test('El receptor confirma una vez. No cuentan autopuntuación, duplicados ni dos reseñas para la misma persona',t=>{
  const {a,b,join,home,cmd}=fixture(t)
  const c=join()
  const q=cmd(a,'request',request)
  const send={requestId:q.id,body}
  assert.throws(()=>cmd(a,'review',send),code('forbidden'))
  const r=cmd(b,'review',send)
  assert.throws(()=>cmd(b,'review',send),code('duplicate'))
  assert.equal(home(c).reviews.length,0)
  const decision={id:r.id,accept:true}
  assert.throws(()=>cmd(b,'confirm',decision),code('conflict'))
  assert.throws(()=>cmd(c,'confirm',decision),code('conflict'))
  assert.equal(home(b).me.confirmed,0)
  cmd(a,'confirm',decision)
  assert.throws(()=>cmd(a,'confirm',decision),code('conflict'))
  const other=cmd(a,'request',request)
  assert.throws(()=>cmd(b,'review',{requestId:other.id,body}),code('duplicate'))
  const r2=cmd(b,'review',{requestId:other.id,body:body+' Un cambio más.'})
  cmd(a,'confirm',{id:r2.id,accept:true})
  assert.equal(home(b).me.confirmed,1)
  assert.equal(cmd(b,'daily').me.status,'active')
})

test('Conectarse no basta. La pausa requiere una oportunidad y permite recuperar participación',t=>{
  const {a,b,home,cmd,advance}=fixture(t)
  cmd(b,'daily')
  advance(3)
  assert.equal(home(b).me.status,'idle')
  advance(4)
  assert.equal(home(b).me.status,'offline')
  assert.throws(()=>cmd(b,'request',request),code('inactive'))
  advance(30)
  assert.equal(cmd(b,'daily').me.status,'new')
  cmd(a,'daily')
  const q=cmd(a,'request',request)
  cmd(b,'daily')
  advance(31)
  cmd(b,'heartbeat')
  assert.equal(home(b).me.status,'paused')
  assert.equal(home(a).matches.length,0)
  const r=cmd(b,'review',{requestId:q.id,body})
  cmd(a,'confirm',{id:r.id,accept:true})
  assert.equal(home(b).me.status,'active')
  assert.equal(home(a).matches.length,1)
  cmd(b,'away',{away:true})
  assert.equal(home(b).me.status,'away')
  assert.equal(home(a).matches.length,0)
  cmd(b,'away',{away:false})
  advance(31)
  assert.equal(home(b).me.confirmed,0)
})

test('La propuesta solo la puede aceptar el destinatario. Salir borra los datos relacionados',t=>{
  const {a,b,home,cmd,join}=fixture(t)
  const c=join()
  const incoming=cmd(a,'propose',{to:home(b).me.id,body})
  assert.throws(()=>cmd(b,'propose',{to:home(a).me.id,body}),code('duplicate'))
  assert.equal(home(c).proposals.length,0)
  assert.throws(()=>cmd(a,'respond',{...incoming,accept:true}),code('conflict'))
  cmd(b,'respond',{...incoming,accept:true})
  assert.equal(home(a).proposals[0].state,'accepted')
  cmd(b,'leave')
  assert.equal(home(a).proposals.length,0)
  assert.throws(()=>home(b),code('unauthorized'))
  assert.throws(()=>cmd(a,'leave'),code('forbidden'))
})

test('El pulso no sustituye a la ronda. El contador diario es privado y se deduplica por día UTC',t=>{
  const {a,b,home,cmd,join,advance}=fixture(t)
  const c=join()
  const q=cmd(a,'request',request)
  const r=cmd(b,'review',{requestId:q.id,body})
  cmd(a,'confirm',{id:r.id,accept:true})
  cmd(b,'heartbeat')
  assert.equal(home(b).me.priority,false)
  assert.equal(cmd(b,'daily').me.priority,true)
  assert.equal(cmd(b,'daily').me.roundDays,1)
  const find=key=>home(key).members.find(m=>m.id===home(b).me.id)
  assert.equal(find(a).roundDays,1)
  assert.equal(find(c).roundDays,undefined)
  advance(3)
  cmd(b,'heartbeat')
  assert.equal(home(b).me.priority,false)
  assert.equal(cmd(b,'daily').me.roundDays,2)
})

test('Moderación, rotación de invitaciones y credenciales, límites de solicitudes',t=>{
  const {a,b,cmd,home,join}=fixture(t)
  assert.throws(()=>cmd(b,'invite'),code('forbidden'))
  const {invite}=cmd(a,'invite')
  assert.throws(()=>join(),code('invite'))
  join({invite})
  const id=home(b).me.id
  cmd(a,'moderate',{id,blocked:true})
  assert.throws(()=>home(b),code('unauthorized'))
  assert.equal(home(a).matches.some(m=>m.member.id===id),false)
  cmd(a,'moderate',{id,blocked:false})
  const {token}=cmd(b,'rotate')
  assert.throws(()=>home(b),code('unauthorized'))
  assert.equal(home(token).me.id,id)
  for(let i=0;i<3;i++) cmd(a,'request',request)
  assert.throws(()=>cmd(a,'request',request),code('too_many'))
  assert.throws(()=>cmd(a,'profile',{...p,name:45}),code('invalid'))
  assert.equal(home(a).me.name,p.name)
})
