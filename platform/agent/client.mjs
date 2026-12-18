import { randomBytes } from 'node:crypto';

export const panel = 'https://crearonda.web.app';
export const failure = code => Object.assign(new Error(code), { code });

export async function registerPair(create) {
  const code = randomBytes(12).toString('hex');
  await create(code);
  return code;
}

const normal = value => String(value).trim().normalize('NFC').toLowerCase();
const languages = values => values.map(v => normal(v).split(/[-_]/)[0]);
const intersection = (left, right) => {
  const allowed = new Set(right.map(normal));
  return [...new Set(left.filter(v => allowed.has(normal(v))))];
};
const available = member => member && !member.blocked && !member.away;
const validId = id => typeof id === 'string' && /^[\w-]{1,128}$/.test(id);
const channelId = id => typeof id === 'string' && /^UC[\w-]{22}$/.test(id);

// Lecturas limitadas a la concesión del dispositivo, el grupo, sus miembros y solicitudes.
export async function readRound({ agent, one, all, record, feed, now = Date.now() }, daily) {
  const grant = await one('crGrants', agent);
  if (!validId(grant?.uid) || !validId(grant?.gid)) throw failure('unpaired');
  const { uid, gid } = grant;
  const [group, members, requests] = await Promise.all([
    one('crGroups', gid), all('crGroups', gid, 'members'), all('crGroups', gid, 'requests')
  ]);
  const people = new Map(members.map(m => [m.id, m]));
  const me = people.get(uid);
  if (!group || !me || me.blocked) throw failure('permission-denied');
  if (daily && me.away) throw failure('away');
  const allowed = intersection(languages(me.languages), languages(group.languages));
  const others = members.filter(m => m.id !== uid && available(m));
  const matches = others.map(m => ({
    name: m.name, languages: intersection(allowed, languages(m.languages)),
    interests: intersection(me.interests, m.interests), channel: m.channel
  })).filter(m => m.languages.length && m.interests.length)
    .sort((a, b) => b.interests.length - a.interests.length);

  const open = requests.filter(r => r.open === true && r.memberId !== uid &&
    available(people.get(r.memberId)) && allowed.includes(normal(r.language)))
    .sort((a, b) => b.created.toMillis() - a.created.toMillis());
  const result = {
    community: group.name, away: Boolean(me.away),
    matches: matches.slice(0, 40).map(({ name, languages, interests }) => ({ name, languages, interests })),
    requests: open.slice(0, 15).map(r => ({
      by: people.get(r.memberId).name, language: r.language, topic: r.topic, title: r.title, body: r.body
    })),
    moreMatches: Math.max(0, matches.length - 40), moreRequests: Math.max(0, open.length - 15)
  };
  if (daily) {
    await record(gid, uid);
    const channels = new Map();
    for (const { name, channel } of matches) {
      if (channelId(channel) && channel !== me.channel && !channels.has(channel)) channels.set(channel, name);
    }
    const queue = [...channels].slice(0, 12);
    const videos = new Map();
    result.moreChannels = channels.size - queue.length;
    result.feedError = false;
    // Impide que una lista extensa de coincidencias dispare cientos de descargas en paralelo.
    async function worker() {
      while (queue.length) {
        const [channel, by] = queue.shift();
        try {
          for (const { id, title, published } of await feed(channel)) {
            const time = Date.parse(published);
            if (/^[\w-]{11}$/.test(id) && time <= now && time > now - 30 * 86400000) {
              videos.set(id, { by, title, published, url: 'https://www.youtube.com/watch?v=' + id });
            }
          }
        } catch { result.feedError = true; }
      }
    }
    await Promise.all(Array.from({ length: 4 }, worker));
    result.videos = [...videos.values()].sort((a, b) => b.published.localeCompare(a.published)).slice(0, 20);
  }
  // Solo campos seleccionados. Neutraliza controles de terminal y direcciones pegadas en el texto.
  const privateIds = new Set([agent, gid, ...people.keys()]);
  return JSON.parse(JSON.stringify(result, (_, value) => {
    if (typeof value !== 'string') return value;
    return value.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ')
      .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/gu, '[…]')
      .replace(/[\w-]+/g, token => privateIds.has(token) ? '[…]' : token);
  }));
}
