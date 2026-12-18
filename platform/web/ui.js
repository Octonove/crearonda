import * as api from '../service.js'

const $ = selector => document.querySelector(selector)
const dialog = $('dialog')
const main = $('main')
const flags = api.features
const T = (es, en) => lang === 'es' ? es : en
let lang = navigator.language.startsWith('en') ? 'en' : 'es'
try { lang = localStorage.getItem('cr-lang') === 'en' ? 'en' : localStorage.getItem('cr-lang') === 'es' ? 'es' : lang } catch {}
let account, profile, groups, mine, home, route = 'start', clubId, tab = 'round', intent
let directoryFailed = false, session = 0, version = 0, busy = false, timer, inbox = 'received'
let filters = { q: '', topic: '', language: '' }

// Solo las plantillas locales generan marcado. Los valores externos se escapan siempre.
class Fragment {
  constructor(value) { this.value = value }
}
function escaped(v) {
  if (v instanceof Fragment) return v.value
  if (Array.isArray(v)) return v.map(escaped).join('')
  if (v == null || v === false) return ''
  return String(v).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;')
}
function h(parts, ...values) {
  return new Fragment(parts.reduce((s, part, i) => s + part + escaped(values[i]), ''))
}
const put = (target, html) => { target.innerHTML = html.value }
const paths = {
  arrow: 'M4 12h16m-7-7 7 7-7 7',
  external: 'M5 19 19 5M6 5h13v13',
  down: 'M12 4v16m7-7-7 7-7-7',
  plus: 'M4 12h16M12 4v16',
  close: 'M5 5l14 14m0-14L5 19',
  globe: 'M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0Zm10-10c-6 6-6 14 0 20 6-6 6-14 0-20ZM2 12h20',
  key: 'M14 4a5.5 5.5 0 1 1-1 9L5 21H2v-4l8-8q0-3 4-5Zm2 3h.4M6 14l3 3',
  find: 'M3 10a7 7 0 1 0 14 0 7 7 0 1 0-14 0Zm12 5 6 6',
  topic: 'M3 3h9l9 9-9 9-9-9ZM8 8h.3',
  spark: 'M12 1v22M1 12h22M4 4l16 16M4 20 20 4',
  users: 'M5 7a4 4 0 1 0 8 0 4 4 0 1 0-8 0ZM2 21a7 7 0 0 1 14 0M16 3a4 4 0 0 1 0 8M18 15q4 1 4 6',
  lock: 'M6 10h12q2 0 2 2v7q0 2-2 2H6q-2 0-2-2v-7q0-2 2-2Zm1 0V7a5 5 0 0 1 10 0v3m-5 5v2',
  play: 'M6 3l14 9-14 9Z',
  chat: 'M3 5q0-2 2-2h14q2 0 2 2v10q0 2-2 2H9l-6 5ZM8 8h8m-8 4h5',
  mail: 'M2 5h20v14H2ZM2 6l10 8L22 6',
  gear: 'M3 6h5m5 0h8M3 18h8m5 0h5M8 6a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0Zm3 12a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0Z',
  refresh: 'M21 10a9 9 0 1 0-2 8M21 4v6h-6',
  check: 'M3 12l6 6L21 5',
  book: 'M2 4q6-2 10 2 4-4 10-2v15q-6-2-10 2-5-4-10-2ZM12 6v15'
}
const icon = name => h`<svg aria-hidden="true" class="icon ${name}" viewBox="0 0 24 24"><path d="${paths[name]}"/></svg>`

const button = (action, text, cls = '', id = '') => h`<button type="button" class="${cls}" data-action="${action}" data-id="${id}">${text}</button>`
const submit = text => h`<button class="primary" type="submit">${text} ${icon('arrow')}</button>`
const brand = () => h`<button class="brand plain" data-action="start" type="button"><img src="./mark.svg" width="43" height="43" alt="">CreaRonda</button>`
const privacy = () => h`<a href="./privacy.html" target="_blank" rel="noopener">${T('Privacidad','Privacy')}</a>`
const notice = () => h`<small>${T('El operador del servicio puede leer los datos, incluidos los mensajes privados.', 'The service operator can read data, including private messages.')} ${privacy()}</small>`
const inviteBtn = () => button('invite',[icon('key'),T('Tengo un código','I have a code')],'plain')
const createBtn = (cls='') => button('create',[icon('plus'),T('Crear comunidad','Create a community')],cls)
const loading = () => h`<p role="status" class="loading">${T('Cargando…','Loading…')}</p>`
const empty = text => h`<div class="empty">${text}</div>`
const codeName = code => {
  try { return new Intl.DisplayNames(lang, {type:'language'}).of(code) || code }
  catch { return code }
}
const date = value => new Date(value).toLocaleDateString(lang,{day:'numeric',month:'short',year:'numeric'})
const fold = text => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'')
const one = (list,id) => list?.find(item => item.id === id)
const person = id => one(home.members,id)?.name || T('Antiguo miembro','Former member')
const avatar = name => h`<span class="avatar tone${name.charCodeAt(0)%4}" aria-hidden="true">${Array.from(name)[0]?.toUpperCase()}</span>`
const tags = (languages, topics) => h`<div class="tags">${languages.map(l=>h`<span class="language">${codeName(l)}</span>`)}${topics.map(t=>h`<span>${t}</span>`)}</div>`
const options = (values, chosen='', label=v=>v) => values.map(v => h`<option value="${v}" ${v===chosen?'selected':''}>${label(v)}</option>`)
function shell() {
  document.documentElement.lang = lang
  $('meta[name="description"]').content = T('Encuentra comunidades de creadores de YouTube por idioma e intereses. Pide una reseña privada o propón una colaboración con CreaRonda.', 'Find YouTube creator communities by language and interests. Get private feedback or propose a collaboration with CreaRonda.')
  document.title = (home?.community.name || T('Comunidades de creadores','Creator communities')) + ' · CreaRonda'
  $('#skip').textContent = T('Saltar al contenido','Skip to content')
  put($('header'),h`<div class="wrap bar">${brand()}
    <nav>${button('discover',T('Comunidades','Communities'),'plain')}
      ${account ? button('mine',T('Mis grupos','My groups'),'plain') : button('sample',T('Cómo funciona','How it works'),'plain')}
    </nav>
    <div class="row tools">
      <button type="button" class="plain lang" data-action="lang" aria-label="${T('Switch to English','Cambiar a español')}" title="${T('English','Español')}">${icon('globe')} ${lang.toUpperCase()}</button>
      ${account ? button('account',[avatar(profile?.name || account.name || account.email || '?'),T('Mi cuenta','Account')],'account') :
        button('login',[T('Entrar','Sign in'),icon('arrow')],'primary')}
    </div></div>`)
  put($('footer'),h`<div class="wrap row ends">${brand()} <div class="row">${button('sample',T('Cómo funciona','How it works'),'plain')} ${privacy()}</div></div>`)
}
function landing() {
  put(main,h`<section class="wrap hero">
    <div>
      <div class="kicker">${icon('spark')} ${T('Comunidades de creadores','Creator communities')}</div>
      <h1>${T('Tu próximo vídeo,','Your next video,')}<br><em>${T('mejor en equipo.','better together.')}
        <svg aria-hidden="true" viewBox="0 0 310 20"><path d="M3 16Q151-4 306 11Q204 6 8 20Z" fill="#ff805e"/></svg>
      </em></h1>
      <p>${T('Encuentra creadores de YouTube con tus mismos intereses. Pide una segunda opinión o propón una colaboración.', 'Find YouTube creators who share your interests. Get a second opinion on your work or plan a collaboration.')}</p>
      <div class="row">${button('discover',[T('Explorar grupos','Explore groups'),icon('down')],'yellow')} ${createBtn()}</div>
    </div>
    <img class="art" src="./ronda.svg" width="606" height="420" alt="">
  </section>
  <section id="discover" tabindex="-1" class="wrap section">
    <div class="row ends heading"><h2>${T('Comunidades abiertas','Open communities')}</h2>${inviteBtn()}</div>
    <div id="directory"></div>
  </section>
  <section id="sample" tabindex="-1" class="wrap section">
    <div class="row heading"> <h2>${T('Así funciona una ronda','How a round works')}</h2><span class="sample">${T('Ejemplo ficticio','Fictional example')}</span></div>
    <div class="examples grid">
      <article><b>01 ${icon('users')}</b><h3>${T('Encuentra tu grupo','Find your group')}</h3>
        <p>${T('Luna y Vega crean tutoriales. Coinciden en una comunidad porque hablan español y les interesa la animación.', 'Luna and Vega make tutorials. They match in a community because they both speak English and love animation.')}</p></article>
      <article><b>02 ${icon('chat')}</b><h3>${T('Pide una reseña','Ask for feedback')}</h3>
        <p>${T('Luna pregunta al grupo «¿Abro el tutorial con el boceto de la carrera o con la animación terminada?»', 'Luna asks the group, “Should I open my tutorial with the sketch of the race or the finished animation?”')}</p></article>
      <article><b>03 ${icon('mail')}</b><h3>${T('Recibe una idea en privado','Get a private suggestion')}</h3>
        <p>${T('Vega responde «Empieza con la carrera y congela la imagen justo antes del salto». Luna marca la reseña como útil.', 'Vega replies, “Start with the race and freeze the frame just before the jump.” Luna marks the feedback as helpful.')}</p></article>
    </div>
    <p class="note">${T('Tú decides qué ver y a quién escribir. CreaRonda nunca publica, da me gusta ni se suscribe en tu nombre en YouTube.', 'You decide what to watch and who to contact. CreaRonda never posts, likes or subscribes on your behalf on YouTube.')}</p>
  </section>`)
  directory()
}
function directory() {
  if (!$('#directory')) return
  if (directoryFailed) return put($('#directory'),failure('reload'))
  if (!groups) return put($('#directory'),loading())
  const choices = key => [...new Set(groups.flatMap(g=>g[key]))].sort((a,b)=>a.localeCompare(b,lang))
  const allL = T('Todos los idiomas','All languages'), allT = T('Todos los temas','All topics')
  put($('#directory'),h`<div id="filters">
    <label>${icon('find')}<input type="search" name="q" value="${filters.q}" placeholder="${T('Buscar por nombre o tema','Search by name or topic')}" aria-label="${T('Buscar comunidades','Search communities')}"></label>
    <label>${icon('globe')}<select name="language" aria-label="${T('Idioma','Language')}"><option value="">${allL}</option>${options(choices('languages'),filters.language,codeName)}</select></label>
    <label>${icon('topic')}<select name="topic" aria-label="${T('Tema','Topic')}"><option value="">${allT}</option>${options(choices('topics'),filters.topic)}</select></label>
  </div><div id="results" aria-live="polite"></div>`)
  results()
}
function results() {
  const {q,language,topic} = filters
  const found = groups.filter(g => (!language || g.languages.includes(language)) && (!topic || g.topics.includes(topic)) &&
    fold([g.name,g.description,...g.topics].join(' ')).includes(fold(q.trim())))
  put($('#results'),found.length ? cards(found) : h`<div class="blank row">
    <span class="stamp tone1">${icon(groups.length?'find':'users')}</span>
    <div class="grow"><h3>${groups.length ? T('No hay coincidencias','No matches found') : T('Aún no hay comunidades abiertas','No open communities yet')}</h3>
    <p>${groups.length ? T('Prueba otro tema, nombre o idioma.', 'Try a different topic, name or language.') :
      T('Crea la primera o usa tu código para entrar en un grupo privado.', 'Start the first one or use your code to join a private group.')}</p></div>
    ${groups.length ? button('clear',T('Limpiar filtros','Clear filters')) : createBtn('plain')}</div>`)
}
function cards(list) {
  return h`<div class="grid">${list.map(g=>{
    const joined = one(mine,g.id)
    return h`<article class="card group"><div class="row">${avatar(g.name)}<div class="grow">
      <small>${g.visibility==='private' ? T('Privada','Private') : T('Abierta','Open')} ${account?.uid===g.owner && T('· Administras tú','· Managed by you')}</small><h3>${g.name}</h3>
    </div></div><p class="body">${g.description}</p>${tags(g.languages,g.topics)}
    ${button(joined?'open':'join',[joined ? T('Abrir grupo','Open group') : T('Unirme','Join group'),icon('arrow')],'plain',g.id)}</article>`
  })}</div>`
}
function myGroups() {
  put(main,h`<section class="wrap section"><div class="row ends heading"><h1>${T('Mis grupos','My groups')}</h1>
    <div class="row">${inviteBtn()} ${createBtn('yellow')}</div></div>
    ${mine.length ? cards(mine) : h`<div class="blank"><h3>${T('Encuentra tu primera comunidad','Find your first community')}</h3>
    <p>${T('Busca por idioma o tema. Para entrar en una comunidad privada, usa el código de quien la administra.', 'Search by language or topic. To join a private group, use the code from its owner.')}</p>
    ${button('discover',T('Explorar grupos','Explore groups'),'primary')}</div>`}
    ${!profile && h`<div class="row">${button('profile',T('Completar mi perfil','Complete my profile'))}</div>`}
  </section>`)
}

function panel() {
  const {me,community:g,reviews,proposals} = home
  const count = [...reviews,...proposals].filter(x=>x.to===me.id && x.state==='pending').length
  const tabs = {
    round:[icon('play'),T('Ronda','Round')], requests:[icon('chat'),T('Solicitudes','Requests')],
    people:[icon('users'),T('Personas','People')], inbox:[icon('mail'),T('Bandeja','Inbox'),count ? h`<b>${count}</b>` : ''],
    settings:[icon('gear'),T('Gestión','Settings')]
  }
  put(main,h`<section class="wrap section panel">
    <div class="row ends heading"><div class="grow"><small>${g.visibility==='private' ? T('Comunidad privada','Private community') : T('Comunidad abierta','Open community')}</small><h1>${g.name}</h1></div>
      ${button('reload',[icon('refresh'),T('Actualizar','Refresh')],'plain')}</div>
    <nav class="tabs">${Object.entries(tabs).map(([id,label])=>h`<button type="button" class="plain" data-action="tab" data-id="${id}" ${tab===id?h`aria-current="page"`:''}>${label}</button>`)}</nav>
    ${{round,requests,people,inbox:messages,settings}[tab]()}
  </section>`)
}
function round() {
  const {me,matches,videos,feedError} = home
  return h`<div class="banner"><div><h2>${T('Tu ronda de hoy','Your daily round')}</h2>
    <p>${T('Consulta vídeos recientes de tus coincidencias y busca a quién echar una mano.', 'Check recent videos from your matches and see who could use a hand.')}</p>
    ${button('daily',[icon('play'),typeof feedError==='boolean' ? T('Repetir ronda','Run again') : T('Iniciar ronda','Start round')],'yellow')}</div>
    <img src="./ronda.svg" width="606" height="420" alt=""></div>
    <div class="split"><div>
    ${typeof feedError==='boolean' && h`<section class="card"><h3>${T('Vídeos recientes','Recent videos')}</h3>
      ${feedError && h`<p>${T('Para ver vídeos en esta pestaña, conecta YouTube desde tu perfil o usa el asistente local. Las demás funciones siguen disponibles.', 'To view videos in this tab, connect YouTube in your profile or use the local assistant. Other features remain available.')}</p>`}
      ${videos.length ? videos.map(v=>h`<div class="item">${linkYT(v.url,v.title)}<small>${person(v.memberId)} · ${date(v.published)}</small></div>`) :
      h`<p>${T('No hay vídeos disponibles en esta ronda.', 'No videos available this round.')}</p>`}</section>`}
      ${requests(true)}</div>
      <aside class="card"><h3>${T('Tus coincidencias','Your matches')}</h3>
      ${matches.length ? matches.map(m=>memberRow(m.member,m)) : h`<p>${T('Aún no compartes idioma e intereses con otra persona. Revisa las etiquetas de tu perfil.', 'Nobody shares your language and interests yet. Check your profile tags.')}</p>`}
      ${button('profile',T('Editar perfil','Edit profile'),'plain')}
      ${me.status==='away' && h`<p>${T('Tu perfil está en pausa.', 'Your profile is paused.')}</p>${button('away',T('Volver a participar','Resume participation'))}`}
      </aside>
    </div>`
}
function linkYT(url,label) {
  if (!/^https:\/\/(?:www\.)?(?:youtube\.com\/(?:watch\?v=|channel\/)|youtu\.be\/)[\w-]+$/.test(url)) return label
  return h`<a href="${url}" target="_blank" rel="noopener noreferrer">${label} ${icon('external')}</a>`
}
function memberRow(m,match) {
  const pending = home.proposals.some(o=>o.state==='pending' && (o.to===m.id || o.from===m.id))
  const states = {new:T('Nuevo','New'),active:T('Activo','Active'),away:T('En pausa','Away'),offline:T('Sin actividad','Inactive'),blocked:T('Bloqueado','Blocked')}
  return h`<div class="item"><div class="row">${avatar(m.name)}<div class="grow"><strong>${m.name}</strong>
    <small>${m.role==='owner' ? T('Responsable · ','Owner · ') : ''}${states[m.status]} ${m.priority && T('· Prioridad','· Priority')}</small></div></div>
    ${!match && m.bio && h`<p class="body">${m.bio}</p>`}
    ${tags(match?.languages||m.languages, match?.interests||m.interests)}
    <div class="row">${m.channel && linkYT('https://www.youtube.com/channel/'+m.channel,T('Ver canal','View channel'))}
    ${home.matches.some(x=>x.member.id===m.id) && (pending ? button('pending',T('Ver propuesta pendiente','View pending proposal'),'plain',m.id) : button('propose',T('Proponer colaboración','Propose a collaboration'),'plain',m.id))}</div>
    ${!match && (home.me.role==='owner' || home.me.id===m.id) && h`<small>${T('Días con ronda (7 días)','Round days (7 days)')} · ${m.roundDays} &nbsp; ${T('Confirmaciones (30 días)','Confirmations (30 days)')} · ${m.confirmed}</small>`}
    ${!match && home.me.role==='owner' && m.id!==home.me.id && button('moderate',m.status==='blocked'?T('Desbloquear','Unblock'):T('Bloquear','Block'),'plain danger',m.id)}
    </div>`
}
function people() {
  return h`<p class="note">${T('Tienes prioridad en las coincidencias si has hecho una ronda en las últimas 72 horas y alguien ha confirmado una reseña tuya en los últimos 30 días. Cada día cuenta una vez.', 'You get priority in matches if you ran a round in the last 72 hours and someone confirmed your feedback in the last 30 days. Each day counts once.')}</p>
    <div class="grid">${home.members.map(m=>h`<article class="card">${memberRow(m)}</article>`)}</div>`
}
function requests(compact=false) {
  const {me,requests:list,reviews} = home
  const active = list.filter(x=>x.open && (!compact || (x.memberId!==me.id && me.languages.includes(x.language))))
  return h`<div class="column"><div class="row ends heading"><h3>${compact?T('Puedes ayudar','You can help'):T('Solicitudes abiertas','Open requests')}</h3>
    ${button('request',[icon('plus'),T('Pedir reseña','Ask for feedback')],'primary')}</div>
    ${active.length ? active.map(r=>{
      const sent = reviews.some(x=>x.from===me.id && x.requestId===r.id)
      return h`<article class="card"><small>${person(r.memberId)} · ${date(r.created)}</small><h3>${r.title}</h3>
        <p class="body">${r.body}</p>${tags([r.language],[r.topic])}
        ${r.memberId===me.id ? button('close',T('Cerrar solicitud','Close request'),'plain',r.id) :
          sent ? h`<small>${T('Reseña enviada','Feedback sent')}</small>` :
            me.languages.includes(r.language) && button('review',[icon('lock'),T('Responder en privado','Reply privately')],'plain',r.id)}
      </article>`
    }) : empty(T('No hay solicitudes pendientes aquí.', 'No open requests here.'))}</div>`
}
function messages() {
  const states = {pending:T('Pendiente','Pending'),confirmed:T('Útil','Helpful'),accepted:T('Aceptada','Accepted'),declined:T('Rechazada','Declined')}
  const incoming = inbox==='received'
  const list = [...home.reviews,...home.proposals].filter(x=>x[incoming?'to':'from']===home.me.id).sort((a,b)=>b.created.localeCompare(a.created))
  return h`<div class="column"><div class="row heading">
    ${button('folder',T('Recibidos','Received'),incoming?'primary':'','received')}
    ${button('folder',T('Enviados','Sent'),incoming?'':'primary','sent')}</div>
    ${list.length ? list.map(m=>h`<article class="card">
      <small>${incoming?T('De','From'):T('Para','To')} ${person(incoming?m.from:m.to)} · ${date(m.created)} · ${states[m.state]}</small>
      <h3>${m.requestId ? one(home.requests,m.requestId)?.title || T('Reseña','Feedback') : T('Propuesta de colaboración','Collaboration proposal')}</h3>
      <p class="body">${m.body}</p>
      ${incoming && m.state==='pending' && h`<div class="row">
        ${button(m.requestId?'confirm':'respond',m.requestId?T('Me ha servido','Helpful'):T('Aceptar','Accept'),'primary',m.id)}
        ${button(m.requestId?'reject':'decline',m.requestId?T('No me ha servido','Not helpful'):T('Rechazar','Decline'),'',m.id)}</div>`}</article>`) :
    empty(T('Esta bandeja está vacía.', 'No messages here yet.'))} ${notice()}</div>`
}
function settings() {
  const {community:g,invite,me,paired} = home
  return h`<div class="split">
    <div><article class="card"><h3>${T('Comunidad','Community')}</h3><p class="body">${g.description}</p>${tags(g.languages,g.topics)}
      ${invite && h`<div class="item"><b>${T('Código de invitación','Invitation code')}</b>
        <p>${T('Compártelo solo con las personas que quieras invitar.', 'Only share it with people you want to invite.')}</p>
        <code>${invite}</code><div class="row">${button('copy',T('Copiar','Copy'))} ${button('rotate',T('Renovar código','Replace code'),'plain')}</div></div>`}
    </article>
    ${(flags.agent || paired) && h`<article class="card"><h3>${T('Asistente opcional','Optional assistant')}</h3>
      <p>${T('Tu asistente puede leer perfiles y solicitudes y hacer la ronda de este grupo. No tiene acceso a tu bandeja. Tu proveedor de IA puede recibir lo que consultes. La sesión dura 90 días y puedes revocarla antes.', 'Your assistant can read profiles and requests and run this group’s round. It cannot access your inbox. Your AI provider may receive your queries. The session lasts 90 days. You can revoke it at any time.')}</p>
      ${paired ? h`<p>${T('Vinculado. Para recibir el resumen cada día, programa el comando en tu equipo.', 'Connected. Schedule the command on your computer to receive a daily digest.')}</p>
        <code>node platform/agent/cli.mjs daily --inbox</code>
        <div class="row">${button('unpair',T('Desvincular asistente','Disconnect assistant'))}
        <a target="_blank" rel="noopener" href="https://github.com/Octonove/crearonda/blob/main/platform/agent/README.md#programación-opcional--optional-scheduling">${T('Programar mi ronda','Schedule my round')} ${icon('external')}</a></div>` : h`<p>${T('En tu copia instalada del proyecto, ejecuta este comando en la terminal.', 'Run this command in your installed copy of the project.')}</p>
        <code>node platform/agent/cli.mjs connect</code>
        <div class="row">${button('pair',T('Vincular asistente','Connect assistant'),'primary')}
        <a target="_blank" rel="noopener" href="https://github.com/Octonove/crearonda/blob/main/platform/README.md">${T('Guía de instalación','Installation guide')} ${icon('external')}</a></div>`}
    </article>`}</div>
    <aside class="card"><h3>${T('Mi participación','My participation')}</h3><p>${me.name}</p>
      <div class="row">${button('profile',T('Editar perfil','Edit profile'))}
      ${button('away',me.status==='away'?T('Volver a participar','Resume participation'):T('Pausar participación','Pause participation'))}
      ${me.role!=='owner' && button('leave',T('Salir del grupo','Leave group'),'plain danger')}</div>
      ${notice()}</aside>
  </div>`
}
function modal(title,content) {
  put(dialog,h`<div class="row ends heading"><h2 id="modal-heading" class="grow">${title}</h2>
    <button class="x" type="button" data-action="cancel" aria-label="${T('Cerrar','Close')}">${icon('close')}</button></div>
    <div id="error" role="alert"></div>${content}`)
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
  const first = dialog.querySelector('input,textarea,select') || dialog.querySelector('button:not(.x)')
  first?.focus({preventScroll:true})
}
function field(name,title,max,min=1,value='',hint='',type='text',extra='') {
  const props = h`name="${name}" maxlength="${max}" minlength="${min}" ${min?'required':''} ${extra}`
  return h`<label>${title}
    ${type==='area' ? h`<textarea rows="${max>350?6:3}" ${props}>${value}</textarea>` :
      h`<input type="${type}" ${props} value="${value}">`}${hint && h`<small>${hint}</small>`}</label>`
}
const select = (name,title,choices,label) => h`<label>${title}<select name="${name}" required>${options(choices,choices[0],label)}</select></label>`
const form = (action,content,label,id='') => h`<form data-action="${action}" data-id="${id}">${content} ${submit(label)}</form>`
function auth(mode='signin') {
  const registration = mode==='signup', reset = mode==='reset'
  const title = reset ? T('Recuperar contraseña','Reset password') : registration ? T('Crear cuenta','Sign up') : T('Entrar','Sign in')
  modal(title,h`<div class="stack">
    ${flags.google && !reset && button('google',T('Continuar con Google','Continue with Google'),'yellow')}
    ${flags.email && form(mode,h`
      ${field('email',T('Correo electrónico','Email'),254,1,'','','email',h`autocomplete="email"`)}
      ${!reset && field('password',T('Contraseña','Password'),256,registration?6:1,'',registration ? T('Mínimo 6 caracteres.', 'At least 6 characters.') : '','password',h`autocomplete="${registration?'new-password':'current-password'}"`)}
    `,reset?T('Enviar enlace','Send link'):title)}
    ${flags.email && h`<div class="row ends">
      ${registration || reset ? button('login',T('Volver a entrar','Back to sign in'),'plain') :
        [button('signup',T('Crear cuenta','Sign up'),'plain'),button('reset',T('Olvidé mi contraseña','Forgot password'),'plain')]}</div>`}
    ${!flags.email && !flags.google && h`<p>${T('El acceso aún no está disponible.', 'Sign-in is not available yet.')}</p>`}
    ${notice()}</div>`)
}
function profileFields(p,isProfile) {
  const tags = isProfile ? 'interests' : 'topics'
  return h`${field('languages',T('Idiomas','Languages'),100,2,p?.languages?.join(', ')||lang,
    T('De 1 a 6 códigos separados por comas, por ejemplo es, en, pt.', 'Enter 1–6 comma-separated language codes, such as en, es, pt.'))}
    ${field(tags,isProfile ? T('Intereses','Interests') : T('Temas','Topics'),256,1,p?.[tags]?.join(', ')||'',
      T('De 1 a 8 etiquetas separadas por comas, por ejemplo animación, dibujo. Máximo 30 caracteres por etiqueta.', 'Enter 1–8 comma-separated tags, such as animation, drawing. Up to 30 characters each.'))}`
}
function editProfile() {
  const p = profile
  modal(p?T('Editar perfil','Edit profile'):T('Completa tu perfil','Complete your profile'),form('save',h`
    <small>${T('El perfil es visible para los miembros de tus grupos. Usa los idiomas y las etiquetas de tu comunidad para encontrar coincidencias.', 'Members of your groups can see your profile. Use your community’s languages and tags to find matches.')}</small>
    ${intent?.id && one(groups,intent.id) && tags(one(groups,intent.id).languages,one(groups,intent.id).topics)}
    ${field('name',T('Nombre','Name'),50,1,p?.name||account.name?.slice(0,50)||'')}
    ${profileFields(p,true)}
    ${field('bio',T('Sobre mí (opcional)','About me (optional)'),300,0,p?.bio||'','','area')}
    ${field('channel',T('ID de canal de YouTube (opcional)','YouTube channel ID (optional)'),24,0,p?.channel||'',
      T('Empieza por UC y tiene 24 caracteres.', 'Starts with UC and has 24 characters.'),'text',h`pattern="UC[A-Za-z0-9_\\-]{22}"`)}
    ${flags.youtube && h`<small>${T('La búsqueda opcional requiere acceso de lectura a YouTube. CreaRonda solo usa ese permiso en la pestaña actual. Si entraste por correo, se vinculará tu cuenta de Google. También puedes escribir solo el ID.', 'Optional lookup requires read access to YouTube. CreaRonda only uses this permission in the current tab. If you signed in with email, your Google account will be linked. You can also just enter the ID.')}</small>`}
    ${flags.youtube && button('youtube',T('Buscar mi canal con Google','Find my channel with Google'))}<small id="channel-info"></small>
    ${notice()}`,intent?T('Guardar y continuar','Save and continue'):T('Guardar perfil','Save profile')))
}
function createGroup() {
  modal(T('Crear comunidad','Create a community'),form('create',h`
    ${field('name',T('Nombre de la comunidad','Community name'),60,3)}
    ${field('description',T('Descripción','Description'),350,15,'',T('De 15 a 350 caracteres.', '15–350 characters.'),'area')}
    ${profileFields({languages:profile.languages,topics:profile.interests},false)}
    ${select('visibility',T('Visibilidad','Visibility'),['private','public'],v=>v==='private'?T('Privada · Solo con código','Private · Code only'):T('Abierta · Visible en el directorio','Open · Listed in the directory'))}
    <small>${T('Comparte al menos un idioma con tu perfil. En una comunidad abierta, el nombre, la descripción, los idiomas y los temas serán públicos.', 'Include at least one of your profile languages. Open communities display their name, description, languages and topics publicly.')}</small>
    `,T('Crear comunidad','Create community')))
}

function message(error) {
  const map = {
    'auth/invalid-credential':T('Revisa el correo y la contraseña.', 'Check your email and password.'),
    'auth/invalid-email':T('Revisa tu correo electrónico.', 'Check your email address.'),
    'auth/email-already-in-use':T('Ese correo ya tiene cuenta. Inicia sesión.', 'This email is already in use. Sign in instead.'),
    'auth/weak-password':T('Usa una contraseña más segura.', 'Use a stronger password.'),
    'auth/popup-closed-by-user':T('Se cerró la ventana de Google.', 'Google window closed.'),
    'auth/popup-blocked':T('Permite ventanas emergentes para continuar.', 'Allow pop-ups to continue.'),
    'auth/too-many-requests':T('Demasiados intentos. Prueba más tarde.', 'Too many attempts. Try again later.'),
    'auth/unauthorized-domain':T('Google no está disponible en este dominio.', 'Google is unavailable on this domain.'),
    'auth/network-request-failed':T('Comprueba tu conexión.', 'Check your connection.'),
    'auth/operation-not-allowed':T('Este método de acceso no está disponible.', 'This sign-in method is unavailable.'),
    profile:T('Completa tu perfil para continuar.', 'Complete your profile to continue.'),
    language:T('Tu perfil y la comunidad deben compartir al menos un idioma.', 'Your profile and the community must share a language.'),
    invalid:T('Revisa los campos y sus límites de longitud.', 'Check the fields and their length limits.'),
    invite:T('El código no es válido. Pide uno actualizado.', 'Invalid code. Ask for a new one.'),
    blocked:T('Se ha bloqueado tu acceso al grupo.', 'Your access to this group is blocked.'),
    duplicate:T('Ya has realizado esta acción.', 'You already did this.'),
    channel:T('No se pudo encontrar el canal. Introduce el ID manualmente.', 'Channel not found. Enter the ID manually.'),
    agent:T('Revisa el código de tu terminal o genera otro.', 'Check your terminal code or generate a new one.'),
    denied:T('No tienes permiso para esta acción.', 'You do not have permission for this action.')
  }
  return (error?.code==='permission-denied' ? map.denied : map[error?.code]) || T('No se pudo completar la operación. Vuelve a intentarlo.', 'Could not complete the action. Please try again.')
}
function failure(action,error) {
  return h`<div class="blank"><p role="alert">${message(error)}</p>${button(action,T('Reintentar','Retry'))}</div>`
}
function toast(text) {
  clearTimeout(timer)
  $('#toast').textContent = text
  timer = setTimeout(()=>$('#toast').textContent='',4500)
}
function showError(error) {
  if (!dialog.open) return toast(message(error))
  $('#error').textContent = message(error)
  dialog.scrollTop = 0
}
function dismiss() {
  dialog.close()
  dialog.replaceChildren()
  intent = undefined
  confirmation = null
}
function draw() {
  shell()
  if(route==='start') landing()
  else if(route==='mine' && mine) myGroups()
  else if(route==='group' && home) panel()
  else put(main,loading())
}
async function loadDirectory() {
  directoryFailed = false
  try { groups = (await api.list()).filter(g=>g.visibility==='public') }
  catch { directoryFailed = true }
  directory()
}
async function go(next='start',id,section='round',options={}) {
  const seq = ++version
  const hash = ['discover','sample'].includes(next) ? next : ''
  route = hash ? 'start' : next
  tab = section
  clubId = id
  if(!options.replace) history.pushState({next,id,section},'',hash ? '#'+hash : location.pathname)
  if (route!=='group' || home?.community.id!==id) home = undefined
  if(!options.refresh) {
    draw()
    if(hash) { $('#'+hash).focus(); $('#'+hash).scrollIntoView() }
    else { main.focus({preventScroll:true}); window.scrollTo(0,0) }
  }
  try {
    if(route==='start') {
      if(!groups || options.refresh || directoryFailed) await loadDirectory()
    } else if(route==='mine') {
      const updated = await api.mine()
      if(seq===version) { mine=updated; draw() }
    } else {
      const data = await api.home(id)
      if(seq===version) {
        home=data
        draw()
      }
    }
  } catch(error) {
    if(seq!==version) return
    home=undefined
    shell()
    put(main,h`<section class="wrap section">${failure('reload',error)}${button('mine',T('Mis grupos','My groups'),'plain')}</section>`)
  }
}
const refresh = () => go(route,clubId,tab,{refresh:true,replace:true})
function begin(action,id) {
  intent = {action,id}
  if(!account) return auth()
  if(action==='login') {
    if(!profile) return editProfile()
    dismiss()
    return go('mine')
  }
  if(action==='join' && one(mine,id)) { dismiss(); return go('group',id) }
  const group = one(groups,id)
  if(!profile || (group && !group.languages.some(l=>profile.languages.includes(l)))) return editProfile()
  if(action==='create') return createGroup()
  if(action==='invite') return modal(T('Entrar con código','Join with a code'),form('invited',h`
    ${field('code',T('Código de invitación','Invitation code'),200,1,'',T('Pega solo el código, sin enlaces.', 'Paste just the code, without links.'),'text',h`autocomplete="off" spellcheck="false"`)}
    <small>${T('Los miembros del grupo verán tu perfil. Debéis compartir al menos un idioma.', 'Group members will see your profile. You must share at least one language.')}</small>
    ${button('profile',T('Revisar perfil','Review profile'),'plain')}`,T('Unirme al grupo','Join group')))
  if(group) modal(group.name,form('join',h`<p>${group.description}</p>${tags(group.languages,group.topics)}
    <small>${T('Los miembros del grupo verán tu perfil.', 'Group members will see your profile.')}</small>`,T('Confirmar y unirme','Confirm and join'),id))
}
async function sessionChanged(user) {
  if(account!==undefined && account?.uid===user?.uid) return
  const current = ++session
  const initial = account===undefined
  account = user
  profile = mine = home = undefined
  inbox = 'received'
  if(!user) {
    if(!initial) { dismiss(); await go('start',undefined,'round',{replace:true}) }
    else shell()
    return
  }
  shell()
  try {
    const [p,list] = await Promise.all([api.profile(),api.mine()])
    if(session!==current) return
    profile = p
    mine = list
    shell()
    if(intent) return begin(intent.action,intent.id)
    if(initial && history.state?.id && one(mine,history.state.id)) {
      return go('group',history.state.id,history.state.section,{replace:true})
    }
    if(initial && !location.hash) return go('mine',undefined,'round',{replace:true})
    draw()
  } catch(error) {
    if(session===current) modal(T('No se cargó tu cuenta','Could not load your account'),h`${failure('retry-session',error)}${button('logout',T('Cerrar sesión','Sign out'),'plain')}`)
  }
}
async function enter(id) {
  dismiss()
  groups=undefined
  mine=undefined
  await go('group',id)
  try {
    const current=session
    const list=await api.mine()
    if(current===session) mine=list
  } catch { /* Se consultará de nuevo al abrir Mis grupos. */ }
}
async function perform(action,data={}) {
  const current=session, id=clubId
  await api.command(id,action,data)
  if(current!==session) return
  dismiss()
  if(action==='leave') { mine=undefined; return go('mine') }
  if(action==='review' || action==='propose') toast(T('Mensaje privado enviado.', 'Private message sent.'))
  else toast(T('Cambios guardados.', 'Changes saved.'))
  if(id===clubId) await refresh()
}
let confirmation
function confirmAction(title,body,label,run,back) {
  confirmation = {run,back}
  modal(title,h`<div class="stack">${body}
    <div class="row">${button(back?'edit':'cancel',back ? T('Seguir editando','Keep editing') : T('Cancelar','Cancel'))}
    ${button('yes',label,'primary')}</div></div>`)
}
function compose(action,id,draft='') {
  const review = action==='review', r = one(home.requests,id)
  const target = person(review?r.memberId:id)
  modal(review?T('Escribir reseña','Write feedback'):T('Proponer colaboración','Propose a collaboration'),
    form(action,h`<strong>${T('Para','To')} · ${target}</strong>
      ${review ? h`<details><summary>${r.title}</summary><p class="body">${r.body}</p></details>` :
        h`<small>${T('Describe la idea y cómo contactar contigo si quieres coordinaros.', 'Describe your idea and add a way to contact you if you want to coordinate.')}</small>`}
      ${field('body',T('Mensaje privado','Private message'),2000,review?30:20,draft,(review?'30':'20')+T('–2000 caracteres','–2000 characters'),'area')}
      ${notice()}`,T('Revisar antes de enviar','Review before sending'),id))
}
function newRequest() {
  const {me,community:g} = home
  const languages=me.languages.filter(l=>g.languages.includes(l))
  if(!languages.length) {
    modal(T('Revisa tus idiomas','Check your languages'),h`<p>${message({code:'language'})}</p>${tags(g.languages,[])}${button('profile',T('Editar perfil','Edit profile'))}`)
    return
  }
  modal(T('Pedir una reseña','Ask for feedback'),form('request',h`
    <small>${T('Todo el grupo verá tu pregunta. Las respuestas llegan a tu bandeja.', 'The whole group will see your question. Replies go to your inbox.')}</small>
    ${field('title',T('Título','Title'),100,3)}
    ${field('body',T('¿Qué te gustaría mejorar?','What would you like to improve?'),2000,20,'',T('20–2000 caracteres','20–2000 characters'),'area')}
    ${select('language',T('Idioma','Language'),languages,codeName)}${select('topic',T('Tema','Topic'),me.interests)}
    `,T('Publicar en el grupo','Post to group')))
}
const csv = text => text.split(',').map(s=>s.trim()).filter(Boolean)
async function submitted({action,id},form) {
  const f = Object.fromEntries(new FormData(form))
  for (const key of Object.keys(f)) if(key!=='password') f[key]=f[key].trim()
  switch(action) {
    case 'signin': return api.signin(f.email,f.password)
    case 'signup': return api.signup(f.email,f.password)
    case 'reset':
      await api.resetPassword(f.email)
      return modal(T('Revisa tu correo','Check your inbox'),h`<p>${T('Si existe una cuenta con ese correo, recibirás un enlace para cambiar la contraseña.', 'If an account exists for this address, you’ll receive a password reset link.')}</p>${button('login',T('Entrar','Sign in'))}`)
    case 'save': {
      const current=session
      const selected = csv(f.languages)
      const intended = one(groups,intent?.id)
      if(intended && !selected.some(v=>intended.languages.includes(v.split('-')[0].toLowerCase()))) throw {code:'language'}
      await api.saveProfile({...f,languages:selected,interests:csv(f.interests)})
      const p=await api.profile()
      if(current!==session) return
      profile=p
      shell()
      if(intent) {
        const g=one(groups,intent.id)
        if(g && !g.languages.some(l=>profile.languages.includes(l))) throw {code:'language'}
        return begin(intent.action,intent.id)
      }
      dismiss()
      toast(T('Perfil guardado.', 'Profile saved.'))
      return refresh()
    }
    case 'create': return enter(await api.create({...f,languages:csv(f.languages),topics:csv(f.topics)}))
    case 'join': await api.join(id); return enter(id)
    case 'invited': return enter(await api.invited(f.code))
    case 'request': return perform('request',f)
    case 'review':
    case 'propose': {
      const review=action==='review', target=review?one(home.requests,id).memberId:id
      if(f.body.length < (review?30:20)) throw {code:'invalid'}
      return confirmAction(T('Confirmar envío','Confirm message'),h`<b>${T('Para','To')} · ${person(target)}</b>
        <p class="body">${f.body}</p>${notice()}`,T('Enviar en privado','Send privately'),
      ()=>perform(action,review ? {requestId:id,body:f.body} : {to:id,body:f.body}), ()=>compose(action,id,f.body))
    }
    case 'pair':
      await api.pair(clubId,f.code)
      dismiss()
      return refresh()
  }
}
async function clicked({action,id}) {
  switch(action) {
    case 'lang':
      lang=T('en','es')
      try { localStorage.setItem('cr-lang',lang) } catch {}
      draw()
      return
    case 'start':
    case 'discover':
    case 'sample':
    case 'mine': return go(action)
    case 'open': return go('group',id)
    case 'pending': {
      inbox=home.proposals.some(q=>q.state==='pending' && q.from===id) ? 'received' : 'sent'
      id='inbox'
      return go('group',clubId,id)
    }
    case 'tab': {
      tab=id
      history.pushState({next:'group',id:clubId,section:tab},'',location.pathname)
      panel()
      document.querySelector('.tabs [aria-current]')?.focus({preventScroll:true})
      return
    }
    case 'folder': inbox=id; return panel()
    case 'clear': filters={q:'',language:'',topic:''}; return directory()
    case 'reload': return refresh()
    case 'login': return intent ? auth() : begin('login')
    case 'signup':
    case 'reset': return auth(action)
    case 'google': return api.google()
    case 'logout': return api.logout()
    case 'retry-session': {
      const user=account
      account=undefined
      if(!intent) dismiss()
      return sessionChanged(user)
    }
    case 'cancel': return dismiss()
    case 'yes': return confirmation.run()
    case 'edit': return confirmation.back()
    case 'account': return modal(T('Mi cuenta','My account'),h`<div class="stack"><b>${profile?.name || account.name}</b>
      <small>${account.email}</small>${button('profile',T('Editar perfil','Edit profile'),'primary')}
      ${button('logout',T('Cerrar sesión','Sign out'))} ${notice()}</div>`)
    case 'profile': return editProfile()
    case 'create':
    case 'invite':
    case 'join': return begin(action,id)
    case 'youtube': {
      const result = await api.youtube()
      if(!$('#channel-info')) return
      $('input[name="channel"]').value = result.channel
      $('#channel-info').textContent = result.title + T(' · Guarda el perfil para aplicar el cambio.',' · Save your profile to apply the change.')
      return
    }
    case 'daily': {
      const current=version
      const data=await api.daily(clubId)
      if(current===version) { home=data; panel() }
      return
    }
    case 'request': return newRequest()
    case 'review':
    case 'propose': return compose(action,id)
    case 'close': return confirmAction(T('¿Cerrar la solicitud?','Close request?'),h`<p>${one(home.requests,id).title}</p>`,T('Cerrar solicitud','Close request'),()=>perform('close',{id}))
    case 'confirm':
    case 'reject':
    case 'respond':
    case 'decline': {
      const review = action==='confirm' || action==='reject', accept=action==='confirm' || action==='respond'
      const item=one(review?home.reviews:home.proposals,id)
      const label = review ? (accept ? T('Marcar como útil','Mark helpful') : T('Marcar como no útil','Mark unhelpful')) :
        (accept? T('Aceptar propuesta','Accept proposal') : T('Rechazar propuesta','Decline proposal'))
      return confirmAction(label,h`<b>${person(item.from)}</b><p class="body">${item.body}</p>`,T('Confirmar','Confirm'),
        ()=>perform(review?'confirm':'respond',{id,accept}))
    }
    case 'moderate': {
      const blocked=one(home.members,id).status!=='blocked'
      return confirmAction(blocked?T('¿Bloquear a esta persona?','Block this member?'):T('¿Desbloquear a esta persona?','Unblock this member?'),
        h`<p>${person(id)}</p>`,T('Confirmar','Confirm'),()=>perform('moderate',{id,blocked}))
    }
    case 'copy':
      try { await navigator.clipboard.writeText(home.invite); toast(T('Código copiado.', 'Code copied.')) }
      catch { toast(T('Selecciona el código para copiarlo manualmente.', 'Select the code to copy it manually.')) }
      return
    case 'away': return perform('away',{away:home.me.status!=='away'})
    case 'rotate': return confirmAction(T('¿Renovar código?','Replace code?'),h`<p>${T('El anterior dejará de funcionar.', 'The previous code will stop working.')}</p>`,T('Renovar','Replace'),()=>perform('rotate'))
    case 'leave': return confirmAction(T('¿Salir de este grupo?','Leave this group?'),h`<p>${home.community.name}</p>`,T('Salir del grupo','Leave group'),()=>perform('leave'))
    case 'pair': return modal(T('Vincular asistente','Connect assistant'),form('pair',h`
      <strong>${T('Usa únicamente el código que has generado en tu propia terminal. Nunca autorices códigos de terceros.', 'Only use the code you generated in your own terminal. Never authorize anyone else’s code.')}</strong>
      ${field('code',T('Código de vinculación','Pairing code'),200,1,'','','text',h`autocomplete="off" spellcheck="false"`)}
      <small>${T('Autorizas la lectura de perfiles y solicitudes y la ejecución de la ronda en este grupo.', 'Authorizes reading profiles and requests and running this group’s round.')}</small>`,T('Autorizar asistente','Authorize assistant')))
    case 'unpair': return confirmAction(T('¿Desvincular asistente?','Disconnect assistant?'),h`<p>${home.community.name}</p>`,T('Desvincular','Disconnect'),
      async()=>{await api.unpair(clubId); dismiss(); return refresh()})
  }
}
async function handle(el,fn) {
  if(busy) return
  busy=true
  el.disabled=true
  el.setAttribute('aria-busy','true')
  if($('#error')) $('#error').textContent=''
  try { await fn() }
  catch(error) { showError(error) }
  finally { busy=false; el.disabled=false; el.removeAttribute('aria-busy') }
}
document.addEventListener('click',event=>{
  const btn = event.target.closest('button[data-action]')
  if(btn) handle(btn,()=>clicked(btn.dataset))
})
document.addEventListener('submit',event=>{
  event.preventDefault()
  const form=event.target
  handle(form.querySelector('[type=submit]'),()=>submitted(form.dataset,form))
})
document.addEventListener('input',event=>{
  if(!event.target.closest('#filters')) return
  filters[event.target.name]=event.target.value
  results()
})
dialog.addEventListener('cancel',e=>{ e.preventDefault(); if(!busy) dismiss() })
window.addEventListener('popstate',()=>{
  dismiss()
  const {next,id,section} = history.state||{}
  go(account && next ? next : anchor(),id,section,{replace:true})
})
function anchor() {
  return ['#discover','#sample'].includes(location.hash) ? location.hash.slice(1) : 'start'
}
draw()
loadDirectory()
if(anchor()!=='start') $('#'+anchor()).scrollIntoView()
api.listen(sessionChanged)
