import assert from 'node:assert/strict'
import {test} from 'node:test'
import {handleCollabs} from './collabs.mjs'

// Adaptador en memoria. Serializa transacciones y publica las escrituras solo al completarlas.
function database(){
  const data=new Map()
  let queue=Promise.resolve()
  const wrap=(path,value)=>({id:path.split('/').at(-1),exists:value!==undefined,data:()=>structuredClone(value)})
  class Collection {
    constructor(path,filters=[],maximum=Infinity){Object.assign(this,{path,filters,maximum})}
    doc(id='mensaje-'+data.size){return new Document(this.path+'/'+id)}
    where(field,op,value){return new Collection(this.path,[...this.filters,{field,op,value}],this.maximum)}
    orderBy(field,dir){return new Collection(this.path,[...this.filters,{field,dir}],this.maximum)}
    limit(maximum){return new Collection(this.path,this.filters,maximum)}
    async get(){
      const items=[...data.entries()].filter(([path])=>path.startsWith(this.path+'/')&&path.split('/').length===this.path.split('/').length+1)
      items.sort(([a],[b])=>a<b?-1:Number(a>b))
      for(const {field,dir} of this.filters.filter(f=>f.dir)){
        items.sort((a,b)=>dir==='desc'?b[1][field]-a[1][field]:a[1][field]-b[1][field])
      }
      const docs=items.filter(([,doc])=>this.filters.filter(f=>f.op).every(({field,op,value})=>
        op==='=='?doc[field]===value:doc[field].includes(value)))
      return {docs:docs.slice(0,this.maximum).map(([path,value])=>wrap(path,value))}
    }
  }
  class Document {
    constructor(path){this.path=path;this.id=path.split('/').at(-1)}
    collection(name){return new Collection(this.path+'/'+name)}
    async get(){return wrap(this.path,data.get(this.path))}
  }
  return {
    collection:name=>new Collection(name),
    getAll:(...refs)=>Promise.all(refs.map(ref=>ref.get())),
    set:(path,value)=>data.set(path,structuredClone(value)),
    runTransaction(run){
      const result=queue.then(async ()=>{
        const writes=[]
        const out=await run({
          get:ref=>ref.get(),
          create:(ref,value)=>writes.push(()=>{assert(!data.has(ref.path));data.set(ref.path,structuredClone(value))}),
          set:(ref,value)=>writes.push(()=>data.set(ref.path,structuredClone(value))),
          update:(ref,value)=>writes.push(()=>{assert(data.has(ref.path));data.set(ref.path,{...data.get(ref.path),...structuredClone(value)})})
        })
        writes.forEach(write=>write())
        return out
      })
      queue=result.catch(()=>{})
      return result
    }
  }
}
function setup(){
  const db=database()
  for(const g of ['g','otra']){
    db.set('crGroups/'+g,{languages:['es']})
    for(const uid of ['ana','bea','cris','dani']){
      db.set('crGroups/'+g+'/members/'+uid,{uid,name:uid,languages:['es'],interests:['pádel'],blocked:false,away:false})
    }
  }
  db.set('crGroups/g/members/pablo',{uid:'pablo',name:'Pablo',languages:['es'],interests:['pádel'],blocked:true,away:false})
  const generate=async ({requester,candidates,count,platform})=>({
    platform,title:'Una idea compartida',format:'Reel',idea:'Una escena breve',why:'Aportaciones complementarias',firstStep:'Compartir ejemplos',
    participants:[requester,...candidates.slice(0,count)].map(p=>({id:p.id,role:'Autor',contribution:'Graba y revisa'}))
  })
  const post=(uid,action,data={},g='g',model=generate)=>handleCollabs({db,uid,method:'POST',body:{g,action,...data},apiKey:'testing',generate:model})
  const get=(uid,g='g')=>handleCollabs({db,uid,method:'GET',query:{g}})
  const profile=(uid,g='g')=>post(uid,'profile',{profile:{available:true,youtube:null,instagram:{handle:'@'+uid.toUpperCase(),followers:100},contributes:'Edición',seeks:'Narración'}},g)
  return {db,post,get,profile,generate}
}
const rejects=(promise,status,code)=>assert.rejects(promise,{status,code})

test('aceptación unánime, chat privado y perfiles restringidos al propietario',async ()=>{
  const {post,get,profile}=setup()
  for(const uid of ['ana','bea','cris'])await profile(uid)
  assert.deepEqual((await get('ana')).profile.instagram,{handle:'ana',followers:100,views:null})
  await rejects(post('ana','profile',{profile:{available:true,instagram:{handle:'a/evil'}}}),400,'invalid')
  const {id}=await post('ana','propose',{platform:'instagram',count:3,goal:'Crea un reel'})
  const initial=(await get('bea')).collaborations[0]
  assert.equal(initial.id,id)
  assert.deepEqual(initial.participants.map(p=>[p.id,p.status]),[['ana','pending'],['bea','pending'],['cris','pending']])
  assert.deepEqual((await get('dani')).collaborations,[])
  assert.deepEqual((await get('bea','otra')).collaborations,[])
  await rejects(get('pablo'),403,'denied')
  await rejects(get('extranjero'),403,'denied')
  await rejects(post('dani','respond',{id,accept:true}),403,'denied')
  await rejects(post('bea','message',{id,text:'Aún no se puede publicar'}),409,'pending')
  await Promise.all(['ana','bea'].map(uid=>post(uid,'respond',{id,accept:true})))
  assert.equal((await get('ana')).collaborations[0].status,'pending')
  await post('cris','respond',{id,accept:true})
  await post('cris','respond',{id,accept:true})
  assert.equal((await get('bea')).collaborations[0].status,'open')
  await rejects(post('cris','respond',{id,accept:false}),409,'conflict')
  await post('bea','message',{id,text:'¿Grabamos mañana?'})
  assert.equal((await post('ana','messages',{id})).messages[0].text,'¿Grabamos mañana?')
  await rejects(post('dani','messages',{id}),403,'denied')
})

test('un rechazo clausura la propuesta y bloquea el chat',async ()=>{
  const {post,get,profile}=setup()
  await profile('ana')
  await profile('bea')
  const {id}=await post('ana','propose',{platform:'instagram',count:1,goal:'Crea un reel'})
  await post('bea','respond',{id,accept:false})
  assert.equal((await get('ana')).collaborations[0].status,'declined')
  await rejects(post('ana','respond',{id,accept:true}),409,'conflict')
  await rejects(post('bea','messages',{id}),409,'pending')
})

test('una salida del grupo durante la generación impide la propuesta y se conserva la cuota',async ()=>{
  const {db,post,get,profile,generate}=setup()
  await profile('ana')
  await profile('bea')
  const input={platform:'instagram',count:1,goal:'Crea un reel'}
  await rejects(post('ana','propose',input,'g',async args=>{
    db.set('crGroups/g/members/bea',{uid:'bea',name:'bea',blocked:true})
    return generate(args)
  }),409,'conflict')
  assert.deepEqual((await get('ana')).collaborations,[])
  await profile('ana','otra')
  await profile('bea','otra')
  await rejects(post('ana','propose',input,'otra'),429,'rate-limited')
})

test('reutilizar solicitudes no genera dos llamadas simultáneas',async ()=>{
  const {post,profile,generate}=setup()
  await profile('ana')
  await profile('bea')
  let invoked=0
  let release
  let ready
  const pause=new Promise(resolve=>{release=resolve})
  const started=new Promise(resolve=>{ready=resolve})
  const request={platform:'instagram',count:1,goal:'Crea un reel'}
  const first=post('ana','propose',request,'g',async args=>{
    invoked+=1
    ready()
    await pause
    return generate(args)
  })
  await started
  await rejects(post('ana','propose',request),429,'rate-limited')
  release()
  await first
  assert.equal(invoked,1)
})

test('la respuesta del modelo solo puede contener participantes elegibles',async ()=>{
  const {post,get,profile,generate}=setup()
  await profile('ana')
  await profile('bea')
  await rejects(post('ana','propose',{platform:'instagram',count:1,goal:'Crea un reel'},'g',async args=>{
    const proposal=await generate(args)
    proposal.participants[1].id='dani'
    return proposal
  }),502,'ai-failed')
  assert.deepEqual((await get('ana')).collaborations,[])
})
