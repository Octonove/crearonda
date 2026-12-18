import { DatabaseSync } from 'node:sqlite'
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'

export const DAY = 86_400_000
export const channelPattern = /^UC[\w-]{22}$/
export const secret = () => randomBytes(32).toString('base64url')
export const digest = s => createHash('sha256').update(s).digest('hex')
export const equal = (a,b) => typeof a === 'string' && typeof b === 'string' &&
  timingSafeEqual(Buffer.from(digest(a)),Buffer.from(digest(b)))
const inviteCode = () => randomBytes(16).toString('base64url')
export class Problem extends Error {
  constructor(status,code,message) { super(message); this.status=status; this.code=code }
}
export function check(test, code='invalid', msg='Check the supplied fields.', status=400) {
  if (!test) throw new Problem(status,code,msg)
}
function clean(s,max,min=1) {
  check(typeof s === 'string')
  s = s.normalize('NFC').trim()
  check(s.length >= min && s.length <= max && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(s))
  return s
}
const line = (s,max) => clean(s,max).replace(/\s+/gu,' ')
const language = s => {
  const tag = line(s,35)
  check(/^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(tag),'language','Invalid language code.')
  try { return new Intl.Locale(tag).language }
  catch { throw new Problem(400,'language','Invalid language code.') }
}
const topic = s => line(s,36).toLowerCase().replace(/^#(?=.)/u,'')
const tags = (list,fn) => {
  check(Array.isArray(list) && list.length > 0 && list.length <= 12)
  return [...new Set(list.map(fn))]
}
const overlap = (a,b) => a.filter(v=>b.includes(v))
const json = JSON.stringify
const list = JSON.parse
const present = v => {check(v,'not_found','Item not found.',404);return v}
const canReceive = m => ['new','active','idle'].includes(m.status)
const requireAccess = ok => check(ok,'forbidden','This action is not available.',403)
const inactive = () => new Problem(409,'inactive','Resume your round or contribute before making a new request.')
const unique = ok => check(ok,'duplicate','Already exists.',409)
const transition = result => check(result.changes===1,'conflict','Item unavailable or already handled.',409)
const iso = n => new Date(n).toISOString()

export function statusOf(row,now) {
  if (row.blocked) return 'blocked'
  if (row.away) return 'away'
  const silence = now - Date.parse(row.lastSeen || row.created)
  if (silence >= 7*DAY) return 'offline'
  if (!row.credit && row.opportunity && !row.pending) return 'paused'
  if (silence >= 3*DAY) return 'idle'
  if (!row.credit || !row.lastSeen) return 'new'
  return 'active'
}

export class Store {
  constructor(path=':memory:',clock=Date.now) {
    this.clock=clock
    this.db=new DatabaseSync(path)
    this.db.exec(`
      PRAGMA foreign_keys=ON;
      PRAGMA busy_timeout=5000;
      PRAGMA journal_mode=WAL;
      PRAGMA secure_delete=ON;
      CREATE TABLE IF NOT EXISTS circles (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, allowed TEXT NOT NULL, invite TEXT UNIQUE NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS members (
        id TEXT PRIMARY KEY, circle TEXT NOT NULL REFERENCES circles(id) ON DELETE CASCADE,
        auth TEXT UNIQUE NOT NULL, role TEXT NOT NULL, name TEXT NOT NULL, bio TEXT NOT NULL,
        languages TEXT NOT NULL, interests TEXT NOT NULL, channel TEXT NOT NULL,
        verified TEXT, created TEXT NOT NULL, lastSeen TEXT, daily TEXT,
        away INTEGER DEFAULT 0, blocked INTEGER DEFAULT 0, opportunity TEXT
      ) STRICT;
      CREATE INDEX IF NOT EXISTS group_idx ON members(circle);
      CREATE TABLE IF NOT EXISTS rounds (
        member TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
        day TEXT NOT NULL, PRIMARY KEY(member,day)
      ) STRICT;
      CREATE UNIQUE INDEX IF NOT EXISTS verified_channel ON members(circle,channel) WHERE verified IS NOT NULL;
      CREATE TABLE IF NOT EXISTS requests (
        id TEXT PRIMARY KEY, memberId TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
        title TEXT NOT NULL, body TEXT NOT NULL, language TEXT NOT NULL, topic TEXT NOT NULL,
        created TEXT NOT NULL, open INTEGER DEFAULT 1
      ) STRICT;
      CREATE INDEX IF NOT EXISTS requests_by_user ON requests(memberId);
      CREATE TABLE IF NOT EXISTS reviews (
        id TEXT PRIMARY KEY, requestId TEXT NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
        sender TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
        recipient TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
        body TEXT NOT NULL, state TEXT DEFAULT 'pending', created TEXT NOT NULL, decided TEXT,
        UNIQUE(requestId,sender)
      ) STRICT;
      CREATE INDEX IF NOT EXISTS reviewer ON reviews(sender,state);
      CREATE INDEX IF NOT EXISTS recipient ON reviews(recipient);
      CREATE TABLE IF NOT EXISTS proposals (
        id TEXT PRIMARY KEY, sender TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
        recipient TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
        body TEXT NOT NULL, state TEXT DEFAULT 'pending', created TEXT NOT NULL
      ) STRICT;
      CREATE INDEX IF NOT EXISTS proposal_from ON proposals(sender);
      CREATE INDEX IF NOT EXISTS proposal_to ON proposals(recipient);
      CREATE TABLE IF NOT EXISTS feeds (channel TEXT PRIMARY KEY, at TEXT NOT NULL, ok INTEGER NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS videos (
        channel TEXT NOT NULL, id TEXT NOT NULL, title TEXT NOT NULL, published TEXT NOT NULL, found TEXT NOT NULL,
        PRIMARY KEY(channel,id)
      ) STRICT;
    `)
  }
  close(){ this.db.close() }
  one(sql,...values){ return this.db.prepare(sql).get(...values) }
  all(sql,...values){ return this.db.prepare(sql).all(...values) }
  run(sql,...values){ return this.db.prepare(sql).run(...values) }
  transaction(fn) {
    this.db.exec('BEGIN IMMEDIATE')
    try {const value=fn();this.db.exec('COMMIT');return value}
    catch (e) { this.db.exec('ROLLBACK');throw e }
  }
  now(){return iso(this.clock())}
  profile(input,allowed) {
    const name=line(input.name,60)
    const bio=clean(input.bio??'',300,0)
    const languages=tags(input.languages,language)
    const interests=tags(input.interests,topic)
    check(overlap(languages,allowed).length,'language','Choose a language used in this circle.')
    const channel=clean(input.channel??'',24,0)
    check(!channel || channelPattern.test(channel),'channel','Use a YouTube channel ID starting with UC.')
    return [name,bio,json(languages),json(interests),channel]
  }
  register(input,owner=false) {
    return this.transaction(()=>{
      let circle
      if(owner) {
        circle={id:randomUUID(),name:line(input.community,60),allowed:json(tags(input.allowed,language)),invite:inviteCode()}
        this.run('INSERT INTO circles VALUES(?,?,?,?)',circle.id,circle.name,circle.allowed,circle.invite)
      } else {
        circle=this.one('SELECT * FROM circles WHERE invite=?',clean(input.invite,64))
        check(circle,'invite','Invalid invitation.',403)
      }
      const fields=this.profile(input,list(circle.allowed))
      const token=secret()
      this.run(`INSERT INTO members(id,circle,auth,role,name,bio,languages,interests,channel,created)
        VALUES(?,?,?,?,?,?,?,?,?,?)`,randomUUID(),circle.id,digest(token),owner?'owner':'member',...fields,this.now())
      return {token}
    })
  }
  auth(token) {
    const m=typeof token==='string' && this.one('SELECT * FROM members WHERE auth=?',digest(token))
    check(m && !m.blocked,'unauthorized','Missing or invalid membership.',401)
    return m
  }
  circle(m) {
    const c=present(this.one('SELECT * FROM circles WHERE id=?',m.circle))
    if (m.role!=='owner') delete c.invite
    return {...c,allowed:list(c.allowed)}
  }
  members(m) {
    const now=this.clock(), since=iso(now-30*DAY), pendingSince=iso(now-7*DAY)
    return this.all(`SELECT id,name,bio,channel,languages,interests,role,lastSeen,daily,created,blocked,away,verified,
      (SELECT COUNT(*) FROM rounds WHERE member=u.id AND day>=?) AS roundDays,
      (opportunity IS NOT NULL AND opportunity<=?) AS opportunity,
      (SELECT COUNT(DISTINCT r.recipient) FROM reviews r JOIN members other ON r.recipient=other.id
        WHERE r.sender=u.id AND r.state='confirmed' AND r.decided>? AND other.blocked=0) AS credit,
      EXISTS(SELECT 1 FROM reviews r WHERE r.sender=u.id AND r.state='pending' AND r.created>?) AS pending
      FROM members u WHERE circle=? AND (blocked=0 OR ?='owner') ORDER BY created,id`,
      iso(now-6*DAY).slice(0,10),since,since,pendingSince,m.circle,m.role).map(row=>{
        const {blocked,away,opportunity,credit,pending,...rest}=row
        if(m.role!=='owner' && row.id!==m.id) {
          delete rest.roundDays
          delete rest.daily
          delete rest.lastSeen
        }
        return {...rest,languages:list(row.languages),interests:list(row.interests),
          priority:statusOf(row,now)==='active' && !!row.daily && now-Date.parse(row.daily)<3*DAY,
          verified:!!row.verified && row.verified>since,confirmed:credit,status:statusOf(row,now)}
      })
  }
  home(m, daily=false) {
    const community=this.circle(m), members=this.members(m), me=members.find(u=>u.id===m.id)
    const sync=me.channel && this.one('SELECT at,ok FROM feeds WHERE channel=?',me.channel)
    me.sync={at:sync?.at??null,ok:!!sync?.ok}
    const rows=this.all(`SELECT v.*,u.id memberId FROM videos v JOIN members u ON v.channel=u.channel
      WHERE u.circle=? AND u.blocked=0 AND v.published>? ORDER BY v.published DESC LIMIT 300`,m.circle,iso(this.clock()-30*DAY))
    const videos=rows.map(({id,title,published,memberId})=>({id,title,published,memberId,
      url:id.startsWith('example-')?'':'https://www.youtube.com/watch?v='+id}))
    const matches=members.filter(u=>u.id!==m.id && canReceive(u)).map(member=>({
      member,languages:overlap(overlap(me.languages,member.languages),community.allowed),
      interests:overlap(me.interests,member.interests),video:videos.find(v=>v.memberId===member.id)
    })).filter(v=>v.languages.length && v.interests.length)
    // El orden se mantiene durante un día. Cada persona ve una rotación propia.
    const day=this.now().slice(0,10)
    const score = item => (item.member.priority?4:0) + Math.min(item.interests.length,3)
      + parseInt(digest(day+m.id+item.member.id).slice(0,8),16)/0x100000000
    matches.sort((a,b)=>score(b)-score(a))
    const requests=this.all(`SELECT q.* FROM requests q JOIN members u ON q.memberId=u.id
      WHERE u.circle=? AND u.blocked=0 ORDER BY q.created DESC`,m.circle).map(q=>({...q,open:!!q.open}))
    const privateItems = table => this.all(`SELECT id,sender AS "from",recipient AS "to",body,state,created
      ${table==='reviews'?',requestId':''} FROM ${table} WHERE sender=? OR recipient=? ORDER BY created DESC`,m.id,m.id)
    const reviews=privateItems('reviews'), proposals=privateItems('proposals')
    const result={me,community,members,matches,videos,requests,reviews,proposals}
    if (daily) {
      const after=m.daily||iso(this.clock()-7*DAY)
      const matched=new Set(matches.map(x=>x.member.id))
      result.fresh=videos.filter((v,i)=>matched.has(v.memberId) && rows[i].found>after && (m.daily || v.published>=after))
    }
    return result
  }
  // Solo cuenta una oportunidad real que el miembro haya recibido en una ronda.
  daily(m) {
    const now=this.now()
    const before=this.home(m)
    this.run('DELETE FROM rounds WHERE member=? AND day<?',m.id,iso(this.clock()-6*DAY).slice(0,10))
    this.run('INSERT OR IGNORE INTO rounds VALUES(?,?)',m.id,now.slice(0,10))
    const opportunity=before.requests.some(q=>q.open && q.memberId!==m.id &&
      before.me.languages.includes(q.language) && before.me.interests.includes(q.topic) &&
      !before.reviews.some(r=>r.requestId===q.id && r.from===m.id))
    this.run(`UPDATE members SET lastSeen=?,daily=?,opportunity=CASE WHEN ? AND away=0
      THEN COALESCE(opportunity,?) ELSE opportunity END WHERE id=?`,now,now,Number(opportunity),now,m.id)
    return this.home({...m,lastSeen:now},true)
  }
  command(action,m,data) {
    const id=randomUUID(), now=this.now()
    switch(action) {
      case 'profile': {
        const fields=this.profile(data,this.circle(m).allowed)
        this.run(`UPDATE members SET name=?,bio=?,languages=?,interests=?,channel=?,
         verified=CASE WHEN channel=? THEN verified ELSE NULL END WHERE id=?`,...fields,fields[4],m.id)
        break
      }
      case 'rotate': {
        const token=secret()
        this.run('UPDATE members SET auth=? WHERE id=?',digest(token),m.id)
        return {token}
      }
      case 'away':
        check(typeof data.away==='boolean')
        this.run('UPDATE members SET away=? WHERE id=?',Number(data.away),m.id)
        break
      case 'heartbeat':
        this.run('UPDATE members SET lastSeen=? WHERE id=?',now,m.id)
        break
      case 'daily': return this.daily(m)
      case 'invite': {
        requireAccess(m.role==='owner')
        const invite=inviteCode()
        this.run('UPDATE circles SET invite=? WHERE id=?',invite,m.circle)
        return {invite}
      }
      case 'moderate':
        requireAccess(m.role==='owner')
        check(typeof data.blocked==='boolean')
        transition(this.run("UPDATE members SET blocked=? WHERE circle=? AND id=? AND role='member'",
          Number(data.blocked),m.circle,line(data.id,50)))
        break
      case 'leave':
        requireAccess(m.role!=='owner')
        this.run('DELETE FROM members WHERE id=?',m.id)
        break
      case 'request': {
        const me=this.members(m).find(u=>u.id===m.id)
        if (!canReceive(me)) throw inactive()
        const lang=language(data.language),tag=topic(data.topic)
        check(me.languages.includes(lang) && this.circle(m).allowed.includes(lang),'language','Unsupported language.')
        check(me.interests.includes(tag))
        check(this.one('SELECT COUNT(*) n FROM requests WHERE memberId=? AND open=1',m.id).n<3,
          'too_many','Close an existing request first.',409)
        this.run('INSERT INTO requests VALUES(?,?,?,?,?,?,?,1)',id,m.id,line(data.title,100),clean(data.body,2000,20),lang,tag,now)
        return {id}
      }
      case 'close':
        transition(this.run('UPDATE requests SET open=0 WHERE memberId=? AND id=? AND open=1',m.id,line(data.id,50)))
        break
      case 'review': {
        const q=present(this.one(`SELECT q.* FROM requests q JOIN members u ON q.memberId=u.id
          WHERE q.id=? AND u.circle=? AND u.blocked=0 AND q.open=1`,line(data.requestId,50),m.circle))
        requireAccess(q.memberId!==m.id)
        check(list(m.languages).includes(q.language),'language','No shared language.')
        const body=clean(data.body,2000,30)
        unique(!this.one('SELECT 1 FROM reviews WHERE sender=? AND (requestId=? OR body=?)',m.id,q.id,body))
        this.run('INSERT INTO reviews(id,requestId,sender,recipient,body,created) VALUES(?,?,?,?,?,?)',id,q.id,m.id,q.memberId,body,now)
        return {id}
      }
      case 'confirm': {
        check(typeof data.accept==='boolean')
        const item=line(data.id,50)
        transition(this.run(`UPDATE reviews SET state=?,decided=? WHERE id=? AND recipient=? AND state='pending'
          AND sender IN (SELECT id FROM members WHERE circle=? AND blocked=0)`,data.accept?'confirmed':'declined',now,item,m.id,m.circle))
        if (data.accept) this.run('UPDATE members SET opportunity=NULL WHERE id=(SELECT sender FROM reviews WHERE id=?)',item)
        break
      }
      case 'propose': {
        const h=this.home(m)
        if(!canReceive(h.me)) throw inactive()
        const to=line(data.to,50)
        requireAccess(h.matches.some(x=>x.member.id===to))
        unique(!this.one(`SELECT 1 FROM proposals WHERE state='pending' AND
          ((sender=? AND recipient=?) OR (sender=? AND recipient=?))`,m.id,to,to,m.id))
        this.run('INSERT INTO proposals(id,sender,recipient,body,created) VALUES(?,?,?,?,?)',id,m.id,to,clean(data.body,2000,20),now)
        return {id}
      }
      case 'respond':
        check(typeof data.accept==='boolean')
        transition(this.run(`UPDATE proposals SET state=? WHERE id=? AND recipient=? AND state='pending'
          AND sender IN (SELECT id FROM members WHERE circle=? AND blocked=0)`,data.accept?'accepted':'declined',line(data.id,50),m.id,m.circle))
        break
      default: throw new Problem(404,'not_found','Unknown action.')
    }
    return {ok:true}
  }
}
