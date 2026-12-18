// Todos los nombres, canales, entregas y participaciones son ejemplos locales.
export function seed(store) {
  const members=[]
  let invite
  function person(name,bio,languages,interests) {
    const channel='UC'+String(members.length+1).padStart(22,'0')
    const {token}=store.register({community:'Taller Abierto',allowed:['es','en','pt'],invite,
      name,bio,languages,interests,channel},!invite)
    const m=store.auth(token)
    invite=store.circle(m).invite || invite
    store.run('UPDATE members SET lastSeen=?,verified=? WHERE id=?',store.now(),store.now(),m.id)
    members.push({...m,token})
  }
  person('Vega','Cuento cómo se hacen los juegos, desde el boceto hasta la primera partida.',['es','en'],['animación','videojuegos','diseño','ia'])
  person('Luna Ortiz','Animadora 2D. Busco a alguien que convierta mis dibujos en personajes jugables.',['es','en'],['animación','videojuegos','diseño'])
  person('Nico Torres','Hago pequeños juegos y explico lo que aprendí mientras los programaba.',['es'],['videojuegos','ia'])
  person('Amira Shah','I illustrate imaginary worlds and show how to design everyday objects for them.',['en'],['diseño','animación'])
  person('Caio Lima','Experimentos de animação e narrativas interativas.',['pt'],['animación','videojuegos'])
  person('Inés Ruiz','Grabo paisajes sonoros y enseño a grabar en exteriores.',['es'],['audio','música'])
  const [vega,luna,nico,amira]=members
  for(const person of [vega,luna]) {
    const previous=new Date(store.clock()-86_400_000).toISOString()
    store.run('UPDATE members SET daily=?,created=? WHERE id=?',previous,previous,person.id)
    store.run('INSERT INTO rounds VALUES(?,?)',person.id,previous.slice(0,10))
  }
  for(const [index,title] of ['Del papel al primer salto','Cómo animar una carrera en seis dibujos','Un juego de plataformas con una sola tecla','Sketching a tiny city from scratch','Luz e sombra em movimento','La ciudad a las cinco de la mañana'].entries()) {
    const channel=members[index].channel
    const at=new Date(store.clock()-(1+index)*3_600_000).toISOString()
    store.run('INSERT INTO videos VALUES(?,?,?,?,?)',channel,'example-'+index,title,at,at)
    store.run('INSERT INTO feeds VALUES(?,?,1)',channel,store.now())
  }
  const ask=(m,title,body,topic,language='es')=>store.command('request',m,{title,body,topic,language}).id
  const review=(m,requestId,body)=>store.command('review',m,{requestId,body}).id
  const confirmed=(m,id)=>store.command('confirm',m,{id,accept:true})
  const first=ask(vega,'¿Se entiende el salto del personaje?','Abro con el boceto, luego enseño el salto y al final los controles. ¿En qué orden lo contarías?','videojuegos')
  const second=ask(nico,'¿Qué nombre le darías al primer nivel?','Me debato entre «El faro» y «Una luz en la niebla». La historia empieza en una isla.','videojuegos')
  confirmed(nico,review(luna,second,'Usaría «El faro». Se lee rápido en pantalla y deja que la niebla sorprenda al jugador.'))
  confirmed(nico,review(vega,second,'Elegiría «El faro» para el nivel y guardaría la segunda opción para el título del capítulo.'))
  review(nico,first,'Abriría con el salto a pantalla completa. Después enseñaría cómo el boceto se convierte en el personaje.')
  ask(amira,'Which skyline reads better on mobile?','I am choosing between a single tall tower and three smaller buildings for my opening shot.','diseño','en')
  ask(luna,'¿Qué mostrarías en los primeros cinco segundos?','Tengo seis dibujos para animar una carrera. Dudo entre abrir con el resultado o con el primer dibujo.','animación')
  store.command('propose',luna,{to:vega.id,body:'Yo preparo los dibujos de una corredora y tú le das movimiento en tu juego. ¿Hacemos un episodio sobre el proceso?'})
  return vega.token
}
