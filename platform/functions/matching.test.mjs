import test from 'node:test'
import assert from 'node:assert/strict'
import {buildProposal} from './matching.mjs'

const account = (handle,followers,views) => ({handle,followers,views})
const person = (id,{languages=['es'],interests=['vídeo'],available=true,youtube=account(id+'YT',1200,350),
  instagram=null,seeks='',contributes='',status='active',name='Nombre privado '+id}={}) => ({
  id,name,languages,interests,status,profile:{youtube,instagram,contributes,seeks,available}
})
const payload = (ids=['host','c1'],platform='youtube') => ({
  platform,title:'Una historia, dos versiones',format:'Short',idea:'Editar el mismo guion con dos ritmos.',
  why:'Los temas coinciden y la edición complementa el guion.',firstStep:'Elegir una historia.',
  participants:ids.map((id,i)=>({id,role:i===0?'Guion':'Edición '+i,contribution:i===0?'Escribir el guion':'Montar una versión.'}))
})
const complete = data => ({ok:true,json:async()=>({
  status:'completed',output:[{type:'message',role:'assistant',content:[{type:'output_text',text:JSON.stringify(data)}]}]
})})
const args = (more={}) => ({requester:person('propietario'),candidates:[person('otro')],platform:'youtube',
  count:3,goal:'Quiero colaborar en un vídeo',apiKey:'falsa',...more})
const forbiddenFetch = () => { assert.fail('La entrada debía rechazarse sin consultar OpenAI') }

test('ofrece hasta el máximo solicitado y envía a OpenAI referencias opacas y datos de esa red', async () => {
  const members = [
    person('voz',{languages:['es-MX'],contributes:'locución',youtube:account('mi-canal',240,0),
      instagram:account('mi-instagram',525,275)}),
    person('montaje',{contributes:'montaje',youtube:account('mi-montaje',null,null)}),
    person('ilustracion',{contributes:'ilustraciones'})
  ]
  const result = await buildProposal(args({candidates:members,fetchImpl:async(url,request)=>{
    assert.equal(url,'https://api.openai.com/v1/responses')
    assert.equal(request.method,'POST')
    assert.equal(request.headers.Authorization,'Bearer falsa')
    const body=JSON.parse(request.body)
    const input=JSON.parse(body.input)
    assert.equal(body.store,false)
    assert.equal(body.text.format.strict,true)
    assert.equal(input.maxCollaborators,3)
    const allowed = body.text.format.schema.properties.participants.items.properties.id.enum
    assert.deepEqual(allowed,['host','c1','c2','c3'])
    assert.equal(input.profiles.some(x=>x.networks.instagram),false)
    assert.deepEqual(input.profiles.find(p=>p.provides==='locución').networks.youtube,{followers:240,views:0})
    assert.deepEqual(input.profiles.find(p=>p.provides==='montaje').networks.youtube,{followers:null,views:null})
    for (const str of ['Nombre privado','mi-canal','mi-instagram','propietario','mi-montaje']) {
      assert(!body.input.includes(str))
    }
    const ids = ['host','locución','montaje','ilustraciones'].map(id =>
      id==='host' ? id : input.profiles.find(p=>p.provides===id).id)
    return complete(payload(ids))
  }}))
  assert.deepEqual(result.participants.map(p=>p.id),['propietario','voz','montaje','ilustracion'])
  assert.equal(result.firstStep,'Elegir una historia.')
})

test('admite un formato descriptivo válido y limita el tamaño del equipo en el esquema', async () => {
  const format='Vídeo de microrrelato con dos desenlaces alternativos optimizado para YouTube Shorts e Instagram Reels'
  const result=await buildProposal(args({fetchImpl:async(_url,request)=>{
    const fields=JSON.parse(request.body).text.format.schema.properties
    assert.equal(fields.participants.minItems,2)
    assert.equal(fields.participants.maxItems,2)
    assert.match(format,new RegExp(fields.format.pattern))
    assert.doesNotMatch('x'.repeat(111),new RegExp(fields.format.pattern))
    return complete({...payload(),format})
  }}))
  assert.equal(result.format,format)
})

test('acepta menos colaboradores si son la mejor opción', async () => {
  const result = await buildProposal(args({fetchImpl:async()=>complete(payload())}))
  assert.equal(result.participants.length,2)
})

test('Instagram y YouTube exigen opt-in, idioma común y cuenta pertinente', async () => {
  const candidates = [
    person('ingles',{languages:['en']}),
    person('pausa',{available:false}),
    person('sin-youtube',{youtube:null,instagram:account('creador')}),
    person('inactive',{status:'inactive'})
  ]
  await assert.rejects(buildProposal(args({candidates,fetchImpl:forbiddenFetch})),{code:'no-candidates',status:409})
  const own = person('principal',{youtube:null,instagram:account('principal-ig')})
  const result = await buildProposal(args({requester:own,candidates,platform:'instagram',
    fetchImpl:async()=>complete(payload(['host','c1'],'instagram'))}))
  assert.deepEqual(result.participants.map(p=>p.id),['principal','sin-youtube'])
})

test('reserva en el grupo enviado al menos un perfil complementario para cubrir ambas plataformas', async () => {
  const groups = Array.from({length:13},(_,i)=>person('yt'+i))
  groups.push(person('solo-instagram',{youtube:null,instagram:account('reels'),contributes:'voz'}))
  const result = await buildProposal(args({candidates:groups,platform:'both',count:1,
    fetchImpl:async(_url,request)=>{
      const input=JSON.parse(JSON.parse(request.body).input)
      assert.equal(input.profiles.length,13)
      const other=input.profiles.find(p=>p.networks.instagram)
      assert(other)
      return complete(payload(['host',other.id],'both'))
    }}))
  assert.equal(result.participants[1].id,'solo-instagram')
})

test('no prioriza un perfil grande de forma automática', async () => {
  const requester=person('ca',{interests:['animación'],seeks:'Narración'})
  const result=await buildProposal(args({requester,candidates:[
    person('grande',{interests:['cocina'],youtube:account('ya',900000,700000)}),
    person('pequeno',{interests:['animación'],contributes:'Narración',youtube:account('pu',120,40)})
  ],fetchImpl:async()=>complete(payload())}))
  assert.equal(result.participants[1].id,'pequeno')
})

test('el objetivo concreto influye antes de recortar el grupo de doce candidatos', async () => {
  const candidates = Array.from({length:12},(_,i)=>person('montaje-'+i))
  candidates.push(person('voz',{contributes:'Narración y doblaje'}))
  candidates.push(person('ausente',{contributes:'Narración y doblaje',status:'offline'}))
  const result=await buildProposal(args({candidates,goal:'Practicar narracion y doblaje',fetchImpl:async(_url,request)=>{
    const input=JSON.parse(JSON.parse(request.body).input)
    assert.equal(input.profiles.length,13)
    assert.equal(input.profiles[1].provides,'Narración y doblaje')
    return complete(payload())
  }}))
  assert.equal(result.participants[1].id,'voz')
})

test('descarta respuestas inventadas, duplicadas, incompatibles o incompletas', async () => {
  const mixed = person('host-dual',{languages:['es','en']})
  const candidates = [person('franja-es'),person('franja-en',{languages:['en']})]
  const wrong = [
    [payload(['host','intruso']),{}],
    [payload(['host','c1','c1']),{}],
    [payload(['c1','host']),{}],
    [payload(['host']),{}],
    [payload(['host','c1','c2']),{count:1}],
    [payload(['host','c1'],'instagram'),{}],
    [payload(['host','c1','c2']),{}],
    [{...payload(),idea:' '},{}],
    [{...payload(),why:'a'.repeat(801)},{}]
  ]
  for (const [invalid,options] of wrong) {
    await assert.rejects(buildProposal(args({requester:mixed,candidates, ...options,fetchImpl:async()=>complete(invalid)})),
      {code:'ai-failed',status:502})
  }
  await assert.rejects(buildProposal(args({platform:'both',candidates:[
    person('sigue-youtube'),person('solo-instagram',{youtube:null,instagram:account('reels')})
  ],fetchImpl:async()=>complete(payload(['host','c1'],'both'))})),{code:'ai-failed',status:502})
})

test('maneja falta de clave, errores de red y negativas sin exponer texto del proveedor', async () => {
  await assert.rejects(buildProposal(args({apiKey:'',fetchImpl:forbiddenFetch})),{code:'ai-unavailable',status:503})
  await assert.rejects(buildProposal(args({fetchImpl:async()=>{throw new Error('remoto')}})),{code:'ai-failed',status:502})
  await assert.rejects(buildProposal(args({fetchImpl:async()=>({ok:false,status:429})})),{code:'ai-failed',status:502})
  await assert.rejects(buildProposal(args({fetchImpl:async()=>({ok:true,json:async()=>({status:'completed',
    output:[{type:'message',role:'assistant',content:[{type:'refusal',refusal:'detalle no público'}]}]
  })})})),{code:'ai-failed',status:502})
})
