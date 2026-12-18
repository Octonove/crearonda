'use strict';

const $ = selector => document.querySelector(selector);
const app = $('#app'), modal = $('dialog');
let lang = localStorage.getItem('cr-lang') || (navigator.language.startsWith('en') ? 'en' : 'es');
let token = sessionStorage.getItem('cr-token');
let info, data, page, fresh, busy = false, toastTimer;
let filter = { topic:'', language:'', query:'' }, box = 'received', scope = 'all';
const t = (es,en) => lang === 'en' ? en : es;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#'+c.charCodeAt(0)+';');
const base = s => s.toLowerCase().split('-')[0];
const date = v => new Date(v).toLocaleDateString(lang,{day:'numeric', month:'short', year:'numeric'});
const lists = s => [...new Set(s.split(',').map(p => p.trim()).filter(Boolean))];
const who = id => data.members.find(m => m.id === id);
const nameOf = id => esc(who(id)?.name || t('Miembro anterior','Former member'));
const mine = id => id === data.me.id;
const owner = () => data.me.role === 'owner';
const icons = {
  arrow:'M4 12h16m-6-6 6 6-6 6', up:'M6 18 18 6M6 6h12v12',
  close:'M6 6l12 12M6 18 18 6', plus:'M4 12h16M12 4v16', check:'m4 12 5 5 11-11',
  copy:'M9 9h12v12H9zM3 15V3h12', lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 15v2',
  play:'M8 5v14l11-7z', people:'M2 21v-2a7 7 0 0 1 14 0v2M5 7a4 4 0 1 0 8 0 4 4 0 1 0-8 0m12-3a4 4 0 0 1 0 7m1 3q4 1 4 7',
  pen:'M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4', mail:'M3 5h18v14H3zM3 6l9 7 9-7',
  pulse:'M2 12h5l3-9 4 18 3-9h5', refresh:'M21 5v6h-6m6 0a9 9 0 1 0-2 7',
  globe:'M2 12h20M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20m0 0q-8 10 0 20 8-10 0-20',
  note:'M4 4h16v13H9l-5 4zM8 9h8M8 13h5', spark:'M11 3q1 8 8 9-7 1-8 9-1-8-8-9 7-1 8-9M19 2v5m-2.5-2.5h5'
};
const icon = k => k ? `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="${icons[k]}"/></svg>` : '';
const btn = (act,label,id='',cls='',ic='') => `<button type="button" class="${cls}" data-action="${act}" data-id="${esc(id)}">${icon(ic)}${esc(label)}</button>`;
const link = (to,label,cls='link') => `<a href="#${to}" class="${cls}">${esc(label)} ${icon('arrow')}</a>`;
const empty = (msg,extra='') => `<div class="empty">${icon('spark')}<p>${msg}</p>${extra}</div>`;
const titles = () => ({home:t('Inicio','Home'),people:t('Explorar','Explore'),requests:t('Reseñas','Reviews'),inbox:t('Bandeja','Inbox'),community:t('Comunidad','Community'),profile:t('Mi perfil','My profile')});
const state = s => ({
  active:t('Activo','Active'), new:t('Nuevo','New'), away:t('Ausente','Away'),idle:t('Inactivo','Idle'),
  offline:t('Sin conexión','Offline'),paused:t('En pausa','Paused'), blocked:t('Bloqueado','Blocked'),
  pending:t('Pendiente','Pending'),confirmed:t('Confirmada','Confirmed'),declined:t('Rechazada','Declined'), accepted:t('Aceptada','Accepted')
})[s] || esc(s);
const avatar = m => {
  const initials = m.name.trim().split(/\s+/).slice(0,2).map(p=>Array.from(p)[0]).join('');
  const n = data.members.findIndex(x=>x.id===m.id);
  return `<span aria-hidden="true" class="avatar tone${(n+5)%5}">${esc(initials)}</span>`;
};
const verified = m => m.verified ? ` <span role="img" class="verified" aria-label="${t('Canal verificado','Verified channel')}" title="${t('Canal verificado','Verified channel')}">${icon('check')}</span>` : '';
const tags = items => `<div class="tags">${items.map(x=>`<span>${esc(x)}</span>`).join('')}</div>`;
const langs = a => esc(a.join(' · ').toUpperCase());
const pending = () => [...data.reviews,...data.proposals].filter(p=>mine(p.to)&&p.state==='pending').length;
const header = () => {
  const unread = data && pending();
  return `<a href="#main" class="skip">${t('Saltar al contenido','Skip to content')}</a><header><div class="wrap bar">
    <a class="brand" href="#home"><img src="mark.svg" width="40" height="40" alt="">CreaRonda</a>
    ${data ? `<nav>${Object.entries(titles()).slice(0,5).map(([v,n])=>`<a href="#${v}" ${page===v?'aria-current="page"':''}>${n}${v==='inbox'&&unread?`<b>${unread}</b>`:''}</a>`).join('')}</nav>` : ''}
    <div class="tools">${info?.demo?'<span class="demo">Demo</span>':''}
    <button class="plain" data-action="lang" aria-label="${t('Switch to English','Cambiar a español')}">${icon('globe')}${t('EN','ES')}</button>
    ${data?`<a href="#profile" title="${titles().profile}" aria-label="${titles().profile}">${avatar(data.me)}</a>`:''}</div></div></header>`;
};

function field(label,key,value='',options='',type='text',help='') {
  return `<label>${label}${type==='area'?`<textarea name="${key}" ${options}>${esc(value)}</textarea>`:`<input type="${type}" name="${key}" value="${esc(value)}" ${options}>`}${help?`<small>${help}</small>`:''}</label>`;
}
const choices = (key,label,values,current='',all='') => `<label>${label}<select name="${key}">${all?`<option value="">${all}</option>`:''}${values.map(v=>`<option ${v===current?'selected':''} value="${esc(v)}">${esc(v)}</option>`).join('')}</select></label>`;
const form = (action,inner,label,id='') => `<form method="post" data-form="${action}" data-id="${esc(id)}">${inner}<div class="error" role="alert"></div><button class="primary" type="submit">${label}${icon('arrow')}</button></form>`;
const language = () => t('Idioma','Language');
const topic = () => t('Tema','Topic');
const languagesHelp = () => t('Códigos separados por comas, por ejemplo es, en, pt-BR.','Comma-separated codes, for example en, es, pt-BR.');
const profile = (m={}) => field(t('Nombre visible','Display name'),'name',m.name,'required maxlength="60" autocomplete="nickname"')
  +field(t('Idiomas','Languages'),'languages',m.languages?.join(', ') || lang,'required maxlength="250"','text',languagesHelp())
  +field(t('Temas de interés','Interests'),'interests',m.interests?.join(', '),'required maxlength="460"','text',t('Hasta 12, separados por comas. Usa las mismas etiquetas que tu comunidad.','Up to 12, separated by commas. Use the same tags as your community.'))
  +field(t('Sobre ti (opcional)','About you (optional)'),'bio',m.bio,'maxlength="300" rows="3"','area')
  +field(t('ID de canal de YouTube (opcional)','YouTube channel ID (optional)'),'channel',m.channel,'pattern="UC[A-Za-z0-9_\\-]{22}" maxlength="24"','text',t('Empieza por UC y tiene 24 caracteres. Si lo cambias, tendrás que volver a verificarlo.','Starts with UC and has 24 characters. Changing it requires verification again.'));
function access() {
  const labels = {login:t('Entrar','Sign in'),join:t('Unirme','Join'),create:t('Crear comunidad','Create community')};
  if(info?.demo) delete labels.create;
  const action = Object.hasOwn(labels,page)?page:'login';
  let fields = field(t('Token personal','Personal token'),'token','','required autocomplete="current-password"','password',t('La sesión dura hasta cerrar esta pestaña.','Your session lasts until you close this tab.'));
  if (action==='create') fields = field(t('Clave del servidor','Server admin key'),'adminKey','','required autocomplete="off"','password')
    +field(t('Nombre de la comunidad','Community name'),'community','','required maxlength="60"')
    +field(t('Idiomas permitidos','Allowed languages'),'allowed',lang,'required','text',languagesHelp())+profile();
  if (action==='join') fields = field(t('Código de invitación','Invitation code'),'invite','','required autocomplete="off"','password')+profile();
  return `<div class="access"><div class="hero"><div><p class="eyebrow">${icon('lock')}${t('Solo por invitación','Invitation only')}</p>
    <h1>${t('Crea en buena compañía.','Create in good company.')}</h1>
    <p>${t('Encuentra a otros creadores, pide una segunda opinión y propón colaboraciones en privado.','Meet other creators, ask for a second opinion and propose collaborations privately.')}</p></div><img src="ronda.svg" alt=""></div>
    <section class="card"><div class="tabs">${Object.entries(labels).map(([a,s])=>`<a href="#${a}" ${action===a?'aria-current="page"':''}>${s}</a>`).join('')}</div>
    ${info?.demo ? btn('demo',t('Abrir la demo','Open demo'),'','yellow','play'):''}
    ${form(action,fields,labels[action])}</section></div>`;
}

function requestCard(r,compact=false) {
  const m = who(r.memberId);
  const own = mine(r.memberId);
  const sent = data.reviews.some(v=>mine(v.from) && v.requestId===r.id);
  const canRead = data.me.languages.some(l=>base(l)===base(r.language));
  const review = r.open && !own && canRead && !sent;
  const control = !r.open ? t('Cerrada','Closed') :
    own ? btn('close',t('Cerrar solicitud','Close request'),r.id,'small') :
    sent ? btn('message',t('Reseña enviada','Review sent'),'sent','link') :
    review ? btn('review',t('Escribir reseña','Write review'),r.id,'small','pen') : t('Sin idioma común','No shared language');
  return `<article class="card request"><div class="row">${m?avatar(m):''}<div class="grow"><strong>${nameOf(r.memberId)}</strong>${m?verified(m):''}<small>${date(r.created)}</small></div>
    ${tags([r.topic,r.language.toUpperCase()])}</div><h3>${esc(r.title)}</h3>
    <p class="body ${compact?'clamp':''}">${esc(r.body)}</p><div class="row ends">
    ${compact?btn('read',t('Ver solicitud','View request'),r.id,'link'):''}<div class="row">${control}</div></div></article>`;
}
const available = () => ['active','idle','new'].includes(data.me.status);
const newRequest = () => !available() ? link('profile',state(data.me.status)) : btn('request',t('Pedir reseña','Request review'),'','primary','plus');
const propose = id => data.proposals.some(p=>p.from===id&&mine(p.to)&&p.state==='pending')
  ? btn('message',t('Ver propuesta recibida','View incoming proposal'),'received','link')
  : data.proposals.some(p=>mine(p.from)&&p.to===id&&p.state==='pending')
  ? btn('message',t('Propuesta enviada','Proposal sent'),'sent','link') : !available() ? link('profile',state(data.me.status)) : btn('propose',t('Proponer colaboración','Propose collaboration'),id,'small','mail');
function person(m,compact=false,match=null) {
  const topics = compact && match ? match.interests : m.interests;
  return `<article class="${compact?'mini':'card person'}">
    <div class="row">${avatar(m)}<div class="grow"><h3>${esc(m.name)}${verified(m)}</h3><small>${langs(compact && match ? match.languages : m.languages)} · ${state(m.status)}</small></div>
    ${compact?btn('person',t('Ver perfil de ','View profile of ')+m.name,m.id,'round','arrow'):''}</div>
    ${compact?'':`<p class="body">${esc(m.bio)}</p>`}${tags(topics)}
    ${compact?'':`<div class="row">${btn('person',t('Ver perfil','View profile'),m.id,'link')}${match ? propose(m.id):''}</div>`}</article>`;
}
function videos(list) {
  return list.map(v=>{
    const content = `<div class="row video">${icon('play')}<div class="grow"><strong>${esc(v.title)}</strong><small>${nameOf(v.memberId)} · ${date(v.published)}</small></div>`;
    return /^https:\/\/(?:www\.)?youtube\.com\//i.test(v.url)?`<a target="_blank" rel="noopener noreferrer" href="${esc(v.url)}">${content}${icon('up')}</div></a>`:`${content}</div>`;
  }).join('');
}
const matchHelp = () => t('Las coincidencias combinan idioma y tema. Cambian cada día y dan prioridad a las contribuciones confirmadas.','Matches share a language and a topic. They rotate daily and favor confirmed contributions.');
const noMatches = () => empty(t('Todavía no hay coincidencias. Revisa tus idiomas y temas.','No matches yet. Check your languages and topics.'), link('profile',titles().profile));
function home() {
  const requests = data.requests.filter(r=>r.open && !mine(r.memberId) && data.me.languages.some(l=>base(l)===base(r.language)));
  return `<section class="hero"><div>
    <p class="eyebrow">${icon('lock')}${esc(data.community.name)}</p><h1>${t('Tu ronda de hoy','Your daily round')}<em>.</em></h1>
    <p>${t('Hola, ','Hi, ')}${esc(data.me.name)}. ${t('Marca tu presencia y descubre los últimos vídeos de tu comunidad.','Check in and discover the latest videos from your community.')}</p>
    ${btn('daily',fresh?t('Actualizar ronda','Refresh round'):t('Iniciar ronda','Start round'),'','yellow','play')}
    </div><img src="ronda.svg" alt=""></section>
    ${fresh?`<section class="card block"><div class="row ends"><h2>${t('Nuevos vídeos','New videos')}</h2>${btn('dismiss',t('Ocultar','Dismiss'),'','small','close')}</div>${videos(fresh)||`<p>${t('Presencia registrada. No hay vídeos nuevos.','Checked in. No new videos.')}</p>`}</section>`:''}
    <div class="split"><section><div class="row ends heading"><h2>${t('Reseñas abiertas','Open reviews')}</h2>${newRequest()}</div>
    ${requests.slice(0,3).map(r=>requestCard(r,true)).join('') || empty(t('No hay solicitudes abiertas de otros creadores en tus idiomas.','No open requests from other creators in your languages.'))}
    ${link('requests',t('Todas las solicitudes','All requests'))}</section>
    <aside><div class="row ends heading"><h2>${t('Creadores afines','Creator matches')}</h2>${link('people',t('Explorar','Explore'))}</div>
    <div class="card matches">${data.matches.slice(0,4).map(x=>person(x.member,true,x)).join('')||noMatches()}<p class="hint">${matchHelp()}</p></div>
    ${data.videos.length?`<section class="card"><h3>${t('Últimos vídeos','Latest videos')}</h3>${videos(data.videos.slice(0,4))}</section>`:''}</aside></div>`;
}

const tabs = (action,labels,active) => `<div class="tabs">${Object.entries(labels).map(([id,label])=>`<button data-action="${action}" data-id="${id}" aria-pressed="${active===id}">${label}</button>`).join('')}</div>`;
const heading = (title,action='',desc='') => `<div class="row ends heading"><h1>${title}</h1>${action}</div>${desc?`<p class="lead">${desc}</p>`:''}`;
function people() {
  const members = data.members.filter(m=>!mine(m.id)&&m.status!=='blocked');
  const topics = [...new Set(members.flatMap(m=>m.interests))].sort();
  const languages = [...new Set(members.flatMap(m=>m.languages.map(base)))].sort();
  return heading(titles().people,'',matchHelp())+`<div class="filters">
    ${field(t('Buscar','Search'),'query',filter.query,'maxlength="60"','search')}
    ${choices('topic',topic(),topics,filter.topic,t('Todos','All'))}
    ${choices('language',language(),languages,filter.language,t('Todos','All'))}
    ${btn('reset',t('Limpiar','Reset'),'','small')}</div><div id="results" class="grid">${results()}</div>`;
}
function results() {
  return data.members.filter(m=>!mine(m.id)&&m.status!=='blocked'&&(!filter.topic||m.interests.includes(filter.topic))
    && (!filter.language||m.languages.some(l=>base(l)===filter.language)) && m.name.toLowerCase().includes(filter.query.toLowerCase().trim()))
    .sort((a,b)=>rank(a)-rank(b)).map(m=>person(m,false,data.matches.find(x=>x.member.id===m.id))).join('')
    || empty(t('No hay creadores con estos filtros.','No creators match these filters.'),btn('reset',t('Limpiar filtros','Clear filters')));
}
function rank(m) {
  const n=data.matches.findIndex(x=>x.member.id===m.id);
  return n<0?Infinity:n;
}
function requests() {
  const list = data.requests.filter(r=>scope==='mine'?mine(r.memberId):r.open&&(scope==='all'||data.me.languages.some(l=>base(l)===base(r.language))));
  return heading(t('Solicitudes de reseña','Review requests'),newRequest(),t('Tu solicitud es visible para tu comunidad. Solo tú y la persona que te responda veréis la reseña.','Your community can see your request. Each review stays between you and its author.'))
    +tabs('scope',{all:t('Abiertas','Open'),language:t('Mis idiomas','My languages'),mine:t('Mis solicitudes','My requests')},scope)
    +`<div class="column">${list.map(r=>requestCard(r)).join('') || empty(t('No hay solicitudes en esta sección.','No requests in this section.'),newRequest())}</div>`;
}
function inbox() {
  const messages = [...data.reviews,...data.proposals].filter(p=>mine(box==='received'?p.to:p.from)).sort((a,b)=>b.created.localeCompare(a.created));
  return heading(t('Bandeja privada','Private inbox'),btn('reload',t('Actualizar','Refresh'),'','','refresh'),t('Confirma las reseñas que te hayan resultado útiles. Solo cuentan las contribuciones confirmadas.','Confirm reviews that helped you. Only confirmed contributions count.'))
    +tabs('box',{received:t('Recibidas','Received')+(pending()?' ('+pending()+')':''),sent:t('Enviadas','Sent')},box)
    +`<div class="column">${messages.map(p=>{
      const review = Boolean(p.requestId), request = data.requests.find(r=>r.id===p.requestId);
      const incoming = mine(p.to);
      return `<article class="card"><div class="row ends"><span class="label">${review?t('Reseña','Review'):t('Propuesta','Proposal')} · ${incoming?t('De','From'):t('Para','To')} ${nameOf(incoming?p.from:p.to)}</span>
        ${tags([state(p.state)])}</div><small>${date(p.created)}</small>${request?`<h3>${esc(request.title)}</h3>`:''}
        <p class="body">${esc(p.body)}</p>${incoming&&p.state==='pending'?`<div class="row">
        ${btn(review?'confirm':'respond',review?t('Confirmar aporte','Confirm contribution'):t('Aceptar','Accept'),p.id,'primary','check')}
        ${btn(review?'declineReview':'declineProposal',t('Rechazar','Decline'),p.id)}</div>`:''}</article>`;
    }).join('') || empty(t('Aún no tienes mensajes aquí.','No messages here yet.'),link('people',titles().people))}</div>`;
}
function community() {
  return heading(esc(data.community.name),btn('reload',t('Actualizar','Refresh'),'','','refresh'),langs(data.community.allowed))
    +`<div class="split"><section class="card"><h2>${t('Miembros','Members')} · ${data.members.length}</h2>
      ${data.members.map(m=>`<div class="row member">${avatar(m)}<div class="grow"><strong>${esc(m.name)}</strong>${verified(m)}<small>${m.role==='owner'?t('Responsable · ','Owner · '):''}${state(m.status)} · ${langs(m.languages)}</small>
        ${owner()?`<small>${t('Rondas','Rounds')} ${m.roundDays}/7 · ${t('Aportes','Contributors helped')} ${m.confirmed}</small>`:''}</div>
        ${btn(mine(m.id)?'myProfile':'person',t('Perfil','Profile'),m.id,'link')}
        ${owner()&&!mine(m.id)?btn(m.status==='blocked'?'unblock':'block',m.status==='blocked'?t('Desbloquear','Unblock'):t('Bloquear','Block'),m.id,'small'):''}</div>`).join('')}</section>
      <aside>${owner()?`<section class="card"><h2>${t('Invitaciones','Invitations')}</h2><p>${t('Comparte el código solo con quienes quieras admitir. Si se filtra, genera otro.','Share the code only with people you want to admit. Replace it if it leaks.')}</p>
        <div class="row">${btn('copyInvite',t('Copiar invitación','Copy invite'),'','primary','copy')}${btn('invite',t('Renovar código','Replace code'),'','link')}</div></section>`:''}
        <section class="card"><h2>${t('Cómo participar','How it works')}</h2><p>${t('Pide una reseña concreta o aporta una observación útil. Una persona puede escribir una reseña por solicitud.','Ask for specific feedback or offer a useful observation. Each person can write one review per request.')}</p>
        <p>${t('Las propuestas necesitan un tema y un idioma compartidos. Las reseñas y propuestas son privadas. Nada se publica en YouTube.','Proposals require a shared topic and language. Reviews and proposals stay private. Nothing is posted on YouTube.')}</p></section></aside>
      </div>`;
}
function account() {
  const m = data.me;
  const away = m.status==='away';
  const statusNote = {
    away:t('Vuelve a activar tu perfil para recibir propuestas y abrir solicitudes.','Return to receive proposals and open requests.'),
    paused:t('Puedes seguir escribiendo reseñas. Cuando se confirme tu ayuda podrás volver a pedirlas.','You can still write reviews. A confirmed contribution lets you request reviews again.'),
    offline:t('Marca tu presencia para actualizar tu estado tras siete días sin actividad.','Check in to update your status after seven days of inactivity.')
  }[m.status];
  return heading(titles().profile,btn('logout',t('Cerrar sesión','Sign out')))
    +`<div class="split"><section class="card">${form('profile',profile(m),t('Guardar perfil','Save profile'))}</section>
      <aside><section class="card"><div class="row">${avatar(m)}<div class="grow"><h2>${esc(m.name)}${verified(m)}</h2><small>${state(m.status)} · ${t('Aportes confirmados','Confirmed contributions')} · ${m.confirmed}</small></div></div>
      <small>${t('Se cuentan los creadores distintos que han confirmado tu ayuda en los últimos 30 días.','Counts distinct creators who confirmed your help in the last 30 days.')}</small>
      ${statusNote?`<p>${statusNote}</p>`:''}
      <p>${t('Última presencia','Last check-in')} · ${m.lastSeen?date(m.lastSeen):t('Sin registrar','None')}</p>
      <p>${t('Días con ronda en la última semana','Days with a round this week')} · ${m.roundDays}/7</p>
      <div class="row">${away?'':btn('heartbeat',t('Marcar presencia','Check in'),'','small','pulse')}
      ${btn('away',away?t('Volver','Return'):t('Marcar ausencia','Set away'),'','small')}</div></section>
      ${m.channel?`<section class="card"><h3>YouTube</h3><p>${m.verified?t('Canal verificado','Verified channel'):t('Canal sin verificar','Unverified channel')}</p>
      <p>${t('Última sincronización','Last sync')} · ${m.sync?.at?date(m.sync.at)+' · '+(m.sync.ok?t('Correcta','Successful'):t('Fallida','Failed')):t('Sin datos','No data')}</p>
      ${!m.verified?(data.oauth?btn('verify',t('Verificar con Google','Verify with Google'),'','','up'):`<small>${t('El servidor no tiene activada la verificación con Google.','Google verification is disabled on this server.')}</small>`):''}</section>`:''}
      <section class="card"><h3>${t('Acceso personal','Personal access')}</h3>
      <p>${t('Guarda tu token en un gestor de contraseñas antes de cerrar esta pestaña. Permite entrar en tu cuenta.','Save your token in a password manager before closing this tab. It gives access to your account.')}</p>
      <div class="row">${btn('copyToken',t('Copiar token','Copy token'),'','primary','copy')}${btn('rotate',t('Renovar token','Replace token'),'','link')}</div></section>
      ${!owner()?btn('leave',t('Abandonar comunidad','Leave community'),'','danger'):''}</aside></div>`;
}

function render(focus=false) {
  document.documentElement.lang = lang;
  const views = {home,people,requests,inbox,community,profile:account};
  page = location.hash.slice(1);
  if (data&&!Object.hasOwn(views,page)) page='home';
  document.title = (data?titles()[page]+' · ':'')+'CreaRonda';
  if(modal.open) modal.close();
  app.innerHTML = header()+`<main id="main" class="wrap" tabindex="-1">${data?views[page]():access()}</main>
    <footer class="wrap">${info?.demo?t('Demo con datos ficticios · ','Demo with fictional data · '):''}CreaRonda ${esc(info?.version)} · ${t('Sin acciones automáticas en YouTube','No automated actions on YouTube')}</footer>`;
  if(focus){window.scrollTo(0,0);$('#main').focus({preventScroll:true});}
}
function go(where) {
  history.pushState(null,'','#'+where);
  render(true);
}
function show(title,html) {
  modal.innerHTML = `<div class="row ends"><h2 id="modal-title">${title}</h2>${btn('cancel',t('Cerrar','Close'),'','round','close')}</div>${html}`;
  if(!modal.open) modal.showModal();
  modal.scrollTop=0;
  (modal.querySelector('input,textarea')||modal.querySelector('button')).focus();
}
function notify(msg) {
  clearTimeout(toastTimer);
  const toast = $('#toast');
  toast.textContent = msg;
  toastTimer = setTimeout(()=>toast.textContent='',4500);
}
function explain(error) {
  const messages = {
    invalid:t('Revisa los datos, los códigos de idioma y la longitud de los campos.','Check your details, language codes and field lengths.'),
    unauthorized:t('Token no válido. Vuelve a entrar.','Invalid token. Sign in again.'),
    forbidden:t('No tienes permiso para esta acción.','You cannot perform this action.'),
    language:t('El idioma debe ser compatible con el de la comunidad o la solicitud.','Check that the language matches the community or request.'),
    channel:t('Revisa el ID de tu canal de YouTube.','Check your YouTube channel ID.'),
    duplicate:t('Ya existe una entrada igual o pendiente.','A matching or pending entry already exists.'),
    unavailable:t('Acción no disponible ahora mismo. Actualiza el panel.','Unavailable right now. Refresh the panel.'),
    not_found:t('Este elemento ya no existe. Actualiza el panel.','Item not found. Refresh the panel.'),
    too_many:t('Has alcanzado el límite. Cierra solicitudes antiguas o inténtalo más tarde.','Limit reached. Close older requests or try again later.'),
    invite:t('Código de invitación incorrecto.','Invalid invitation code.'),
    admin_key:t('Clave del servidor incorrecta.','Invalid server admin key.'),
    conflict:t('Ya hay una operación incompatible. Actualiza el panel.','A conflicting entry exists. Refresh the panel.'),
    inactive:t('Revisa tu estado en el perfil e inicia una ronda. Si estás en pausa, puedes aportar reseñas.','Check your profile status and start a round. While paused you can still write reviews.'),
    oauth:t('No se pudo verificar el canal.','Could not verify the channel.'),
    server_error:t('Error del servidor. Inténtalo más tarde.','Server error. Try later.'),
    clipboard:t('No se pudo copiar. Permite el acceso al portapapeles en una conexión segura.','Could not copy. Allow clipboard access over a secure connection.')
  };
  return messages[error.code] || t('Comprueba la conexión y vuelve a intentarlo.','Check your connection and try again.');
}
async function api(path,body) {
  const headers = {Accept:'application/json'};
  if(token) headers.Authorization = 'Bearer '+token;
  if(body) headers['Content-Type']='application/json';
  const response = await fetch('/api/'+path,{method:body?'POST':'GET',headers,body:JSON.stringify(body),cache:'no-store',signal:AbortSignal.timeout(20000)});
  const result = await response.json();
  if(!response.ok) throw Object.assign(new Error(),{code:result.code});
  return result;
}
function saveToken(value) {
  sessionStorage.setItem('cr-token',value);
  token=value;
}
function clearSession() {
  token=data=fresh=null;
  filter={query:'',topic:'',language:''}; box='received';scope='all';
  sessionStorage.removeItem('cr-token');
  go('login');
}
function reminder() {
  show(t('Guarda tu token','Save your token'),`<p>${t('Lo necesitarás para volver a entrar cuando cierres esta pestaña. Cópialo ahora y guárdalo en tu gestor de contraseñas. También está en tu perfil.','You will need it to sign in again after closing this tab. Copy it now and store it in your password manager. It is also available on your profile.')}</p>
    <div class="row">${btn('copyToken',t('Copiar token','Copy token'),'','primary','copy')}${btn('cancel',t('Continuar','Continue'))}</div><div role="status" class="copy-status"></div>`);
}
async function boot() {
  try {
    info=await api('info');
    if(!token&&info.demo&&location.hash!=='#login') saveToken((await api('demo',{})).token);
    if(token) data=await api('home');
    const verified = new URLSearchParams(location.search).get('verified');
    if(verified!==null) {
      history.replaceState(null,'',location.pathname+'#profile');
      notify(verified==='1'?t('Canal verificado','Channel verified'):t('No se ha podido verificar el canal','Channel verification failed'));
    }
    render();
  } catch(error) {
    if(error.code==='unauthorized') {clearSession();notify(explain(error));return;}
    app.innerHTML=`<main class="wrap">${empty(explain(error),btn('retry',t('Reintentar','Retry')))}</main>`;
  }
}

const bodyField = (label,min) => field(label,'body','',`required minlength="${min}" maxlength="2000" rows="5"`,'area',t('Entre ','Between ')+min+t(' y 2000 caracteres.',' and 2000 characters.'));
function openRequest() {
  const title=t('Pedir una reseña','Request a review');
  show(title,form('request',`<p>${t('Tu comunidad podrá leer esta solicitud. Puedes tener hasta tres abiertas.','Your community can read this request. You can have up to three open requests.')}</p>`
    +field(t('Título','Title'),'title','','required maxlength="100"')+choices('language',language(),data.me.languages.filter(l=>data.community.allowed.includes(l)))
    +choices('topic',topic(),data.me.interests)+bodyField(t('¿Qué te gustaría mejorar?','What would you like to improve?'),20),title));
}
function openPerson(id) {
  const m=who(id);
  const channel = !data.demo && /^UC[\w-]{22}$/.test(m.channel)?`<a class="link" href="https://www.youtube.com/channel/${m.channel}" target="_blank" rel="noopener noreferrer">YouTube ${icon('up')}</a>`:'';
  const match = data.matches.find(x=>x.member.id===id);
  show(esc(m.name)+verified(m),`<small>${langs(m.languages)} · ${state(m.status)} · ${t('Aportes confirmados','Confirmed contributions')} · ${m.confirmed}</small><p class="body">${esc(m.bio)}</p>
    ${tags(m.interests)}${channel}${videos(data.videos.filter(v=>v.memberId===id).slice(0,4))}
    <div class="block">${match?propose(id):`<p>${t('Solo puedes enviar propuestas a los creadores afines de tu ronda.','You can send proposals only to creators matched in your round.')}</p>`}</div>`);
}
async function copy(value) {
  if(!value) throw {code:'unavailable'};
  try {await navigator.clipboard.writeText(value);}
  catch {throw {code:'clipboard'};}
  const msg=t('Copiado al portapapeles','Copied to clipboard');
  if(modal.open) $('.copy-status').textContent=msg;
  else notify(msg);
}
async function reload() {
  data=await api('home');
  render();
}
async function action(a,id) {
  if(a==='cancel') return modal.close();
  if(a==='lang') {
    const formNode = app.querySelector('form');
    const edits = formNode && new FormData(formNode);
    lang=t('en','es');
    localStorage.setItem('cr-lang',lang);
    render();
    if(edits) for(const [key,value] of edits) app.querySelector('form').elements[key].value=value;
    app.querySelector('[data-action=lang]').focus({preventScroll:true});
    return;
  }
  if(a==='retry') return boot();
  if(a==='demo') {
    saveToken((await api('demo',{})).token);
    data=await api('home');
    return go('home');
  }
  if(a==='reset') { filter={language:'',query:'',topic:''}; return render(); }
  if(a==='box'||a==='scope'){
    if(a==='box') box=id;
    else scope=id;
    render();
    $('.tabs [aria-pressed=true]').focus({preventScroll:true});
    return;
  }
  if(a==='message'){ box=id; return go('inbox'); }
  if(a==='myProfile') return go('profile');
  if(a==='person') return openPerson(id);
  if(a==='dismiss') {fresh=null;return render();}
  if(a==='daily') {
    data=await api('daily',{});
    fresh=data.fresh;
    return render();
  }
  if(a==='copyInvite'||a==='copyToken') return copy(a==='copyToken'?token:data.community.invite);
  if(a==='reload') return reload();
  if(a==='verify') {
    const {url}=await api('verify',{});
    if(new URL(url).origin!=='https://accounts.google.com') throw {code:'oauth'};
    location.assign(url);
    return;
  }
  if(a==='request') return openRequest();
  if(a==='read'||a==='review') {
    const r=data.requests.find(x=>x.id===id);
    return show(esc(r.title),a==='read'?requestCard(r):form('review',`<p class="body">${esc(r.body)}</p>`
      +bodyField(t('Reseña privada para ','Private review for ')+nameOf(r.memberId),30),t('Enviar reseña','Send review'),id));
  }
  if(a==='propose') return show(t('Colaboración con ','Collaborate with ')+nameOf(id),
    form('propose',`<p>${t('Incluye una vía de contacto para coordinaros si acepta.','Include a way to get in touch so you can coordinate if they accept.')}</p>`+bodyField(t('Tu propuesta privada','Your private proposal'),20),t('Enviar propuesta','Send proposal'),id));
  const warnings={
    logout:t('Si aún no has guardado el token, cópialo antes desde tu perfil. ¿Cerrar sesión?','Save your token from your profile first. Sign out?'),
    invite:t('El código anterior dejará de funcionar. ¿Renovarlo?','The old invitation code will stop working. Replace it?'),
    rotate:t('El token actual dejará de funcionar en todos tus dispositivos y agentes. ¿Renovarlo?','Your current token will stop working across all devices and agents. Replace it?'),
    block:t('¿Bloquear a esta persona y quitarle el acceso?','Block this member and remove access?'),
    leave:t('Vas a eliminar tu membresía. Esta acción es irreversible. ¿Continuar?','Your membership will be deleted permanently. Continue?'),
    close:t('No podrás recibir más reseñas en esta solicitud. ¿Cerrarla?','This request will stop accepting reviews. Close it?'),
    declineReview:t('¿Rechazar esta reseña? No se podrá deshacer.','Decline this review? This cannot be undone.'),
    declineProposal:t('¿Rechazar esta propuesta? No se podrá deshacer.','Decline this proposal? This cannot be undone.'),
    confirm:t('¿Confirmar esta reseña como aporte útil?','Confirm this review as helpful?'),
    respond:t('¿Aceptar esta propuesta?','Accept this proposal?')
  };
  if(warnings[a]&&!confirm(warnings[a])) return;
  if(a==='logout') return clearSession();
  const routes={
    leave:['leave',{}],rotate:['rotate',{}],invite:['invite',{}],close:['close',{id}],
    block:['moderate',{id,blocked:true}],unblock:['moderate',{id,blocked:false}],
    confirm:['confirm',{id,accept:true}],respond:['respond',{id,accept:true}],
    declineReview:['confirm',{id,accept:false}],declineProposal:['respond',{id,accept:false}],
    away:['away',{away:data.me.status!=='away'}],heartbeat:['heartbeat',{}]
  };
  if(!Object.hasOwn(routes,a)) return;
  const result=await api(...routes[a]);
  if(a==='leave') return clearSession();
  if(a==='rotate') {saveToken(result.token);return reminder();}
  if(a==='invite') data.community.invite=result.invite;
  await reload();
  notify(a==='heartbeat'?t('Presencia registrada','Checked in'):t('Cambios guardados','Changes saved'));
}
async function submit(formNode) {
  const values=Object.fromEntries(new FormData(formNode));
  const {form:a,id}=formNode.dataset;
  for(const key of ['interests','languages','allowed']) if(key in values) values[key]=lists(values[key]);
  if(a==='login'){
    const value=values.token.trim();
    if(!/^[\w-]+$/.test(value)) throw {code:'unauthorized'};
    saveToken(value);
    data=await api('home');
    return go('home');
  }
  if(a==='profile'&&data.me.verified&&values.channel!==data.me.channel&&!confirm(t('El canal perderá la verificación. ¿Continuar?','Your channel will lose verification. Continue?'))) return;
  if(a==='review') values.requestId=id;
  if(a==='propose') values.to=id;
  const result = await api(a,values);
  if(result.token) saveToken(result.token);
  if(modal.open) modal.close();
  data=await api('home');
  if(result.token){ go('home');return reminder(); }
  if(a==='profile') render();
  else if(a==='request'){scope='mine';go('requests');}
  else {box='sent';go('inbox');}
  notify(t('Guardado','Saved'));
}
async function run(button,fn) {
  if(busy) return;
  busy=true;
  const errorBox = button.closest('form')?.querySelector('.error');
  if(errorBox) errorBox.textContent='';
  button.setAttribute('aria-busy','true');
  button.disabled=true;
  try { await fn(); }
  catch(error) {
    if(error.code==='unauthorized'&&token) {clearSession();notify(explain(error));}
    else if(errorBox?.isConnected) errorBox.textContent=explain(error);
    else if(modal.open) {
      let alert=modal.querySelector('[role="alert"],.copy-status');
      if(!alert){alert=document.createElement('p');alert.setAttribute('role','alert');modal.append(alert);}
      alert.textContent=explain(error);
    } else notify(explain(error));
  } finally {
    button.disabled=false;
    button.removeAttribute('aria-busy');
    busy=false;
  }
}
document.addEventListener('click',event=>{
  const button=event.target.closest('button[data-action]');
  const anchor=event.target.closest('a[href^="#"]');
  if(anchor&&modal.open) modal.close();
  if(anchor?.hash==='#inbox'&&page!=='inbox') box='received';
  if(anchor?.hash==='#requests'&&page!=='requests') scope='all';
  if(anchor?.classList.contains('skip')) {event.preventDefault();$('#main').focus();}
  if(button) run(button,()=>action(button.dataset.action,button.dataset.id));
});
document.addEventListener('submit',e=>{
  e.preventDefault();
  run(e.submitter || e.target.querySelector('button'),()=>submit(e.target));
});
document.addEventListener('input',e=>{
  if(e.target.closest('.filters')){
    filter[e.target.name]=e.target.value;
    $('#results').innerHTML=results();
  }
});
window.addEventListener('hashchange',()=>render(true));
modal.addEventListener('close',()=>{
  if(!modal.open) modal.replaceChildren();
});
boot();
