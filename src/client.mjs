import { lstat, mkdir, open, readFile, unlink } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

const root = join(homedir(), '.crearonda');
const configError = 'Use CREARONDA_URL + CREARONDA_TOKEN or a private ~/.crearonda/member.json with url and token.';

export class ClientError extends Error {}

export function safeMessage(error) {
  return error instanceof ClientError ? error.message : 'Unexpected response or local error. Check configuration and server version.';
}

async function checkPrivate(path, directory) {
  const stat = await lstat(path);
  if (!(directory ? stat.isDirectory() : stat.isFile()) ||
    (process.platform !== 'win32' && (stat.uid !== process.getuid() || (stat.mode & 0o077)))) {
    throw new ClientError('Use private, non-linked paths under ~/.crearonda (directories 700, files 600).');
  }
}

async function profile() {
  const path = join(root, 'member.json');
  try {
    await checkPrivate(root, true);
    await checkPrivate(path, false);
    return JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    if (error instanceof ClientError) throw error;
    throw new ClientError(configError);
  }
}

function origin(value, demo) {
  const url = typeof value === 'string' && URL.canParse(value) && new URL(value);
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(url?.hostname);
  if (!url || url.origin === 'null' || url.username || url.password || url.href !== url.origin + '/' ||
      !(url.protocol === 'https:' || (url.protocol === 'http:' && local)) || (demo && !local)) {
    throw new ClientError('Use an HTTPS origin without path, credentials or query. HTTP and --demo require loopback.');
  }
  return url.origin;
}

async function request(base, path, token, body) {
  const headers = { Accept: 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body) headers['Content-Type'] = 'application/json';
  let response;
  try {
    response = await fetch(base + '/api/' + path, {
      method: body ? 'POST' : 'GET', headers, body: JSON.stringify(body),
      signal: AbortSignal.timeout(20000), redirect: 'error'
    });
  } catch {
    throw new ClientError('Cannot reach CreaRonda. Check the URL, server and TLS. Check home before retrying a submission.');
  }
  if (!response.ok) {
    const hint = {
      400: 'Check the input and your profile.', 401: 'Check your member token.',
      403: 'Check membership and permissions.', 404: 'Check the target and server mode.',
      409: 'Check home for changes or duplicates.', 429: 'Try again later.'
    }[response.status] || 'Check home before retrying.';
    throw new ClientError('CreaRonda HTTP ' + response.status + '. ' + hint);
  }
  return response.json();
}

// Elegir campos explícitos para que la invitación del propietario no salga del cliente.
function digest(data, daily) {
  const { me, community, requests, matches, members, proposals, reviews } = data;
  const people = new Map(members.map(m => [m.id, m.name]));
  const byId = new Map(requests.map(r => [r.id, r.title]));
  const video = v => ({
    title: v.title, by: people.get(v.memberId), published: v.published,
    url: /^https:\/\/(?:www\.)?youtube\.com\/watch\?v=[\w-]{11}$/.test(v.url) ? v.url : ''
  });
  const pending = items => items.filter(x => x.to === me.id && x.state === 'pending')
    .map(x => ({ from: people.get(x.from), request: byId.get(x.requestId), body: x.body }));
  const languages = new Set(me.languages.map(code => code.split('-')[0].toLowerCase()));
  const reviewed = new Set(reviews.filter(r => r.from === me.id).map(r => r.requestId));
  const interests = new Set(me.interests);
  const open = requests.filter(r => r.memberId !== me.id && r.open && !reviewed.has(r.id)
    && languages.has(r.language.split('-')[0].toLowerCase()))
    .sort((a, b) => Number(interests.has(b.topic)) - Number(interests.has(a.topic)));
  return {
    community: community.name, me: { name: me.name, status: me.status },
    [daily ? 'fresh' : 'videos']: (daily ? data.fresh : data.videos).map(video),
    matches: matches.map(({ member, interests, languages, video: latest }) => ({
      id: member.id, name: member.name, interests, languages, video: latest ? video(latest) : undefined
    })),
    requests: open.map(({ id, memberId, title, body, language, topic }) =>
      ({ id, by: people.get(memberId), title, body, language, topic })),
    reviews: pending(reviews), proposals: pending(proposals)
  };
}

export async function connect({ env = process.env, demo = false } = {}) {
  const credentials = demo ? { url: env.CREARONDA_URL || 'http://127.0.0.1:4317' }
    : env.CREARONDA_URL !== undefined || env.CREARONDA_TOKEN !== undefined
      ? { url: env.CREARONDA_URL, token: env.CREARONDA_TOKEN } : await profile();
  const base = origin(credentials?.url, demo);
  const { token } = demo ? await request(base, 'demo', null, {}) : credentials;
  if (typeof token !== 'string' || !/^[\x21-\x7e]{1,2048}$/.test(token)) throw new ClientError(configError);
  return {
    async read(daily = false) {
      const data = await request(base, daily ? 'daily' : 'home', token, daily ? {} : undefined);
      const secrets = [token, data.community.invite].filter(Boolean);
      return JSON.parse(JSON.stringify(digest(data, daily), (_, value) => typeof value === 'string'
        ? secrets.reduce((s, key) => s.replaceAll(key, '[redacted]'), value)
          .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ') : value));
    },
    async review(requestId, body) { await request(base, 'review', token, { requestId, body }); },
    async propose(to, body) { await request(base, 'propose', token, { to, body }); }
  };
}

export function formatDigest(d) {
  const section = (label, items, render) => ['\n' + label + ' (' + items.length + ')', ...items.map(x => '  • ' + render(x))];
  const video = v => (v.by || '?') + ' · ' + v.title + (v.url ? '  ' + v.url : '');
  return [
    'CreaRonda · ' + d.community + ' · ' + d.me.name + ' (' + d.me.status + ')',
    ...section('Reseñas pendientes / Pending reviews', d.reviews, r => (r.from || '?') + ' · ' + (r.request || '?') + ' — ' + r.body),
    ...section('Propuestas / Proposals', d.proposals, p => (p.from || '?') + ' — ' + p.body),
    ...section(d.fresh ? 'Novedades / New videos' : 'Vídeos / Videos', d.fresh ?? d.videos, video),
    ...section('Solicitudes / Open requests', d.requests, r => (r.by || '?') + ' [' + r.language + ' · ' + r.topic + '] ' + r.title + ' — ' + r.body),
    ...section('Afinidades / Matches', d.matches, m => m.name + ' · ' + m.languages.join(', ') + ' · ' + m.interests.join(', '))
  ].join('\n') + '\n';
}

// Reservar el archivo antes de actualizar la fecha de la última ronda en el servidor.
export async function saveDaily(read, directory = root, date = new Date()) {
  const day = [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, '0')).join('-');
  const inbox = join(directory, 'inbox');
  const file = join(inbox, day + '.txt');
  let handle;
  try {
    for (const dir of [directory, inbox]) {
      await mkdir(dir, { recursive: true, mode: 0o700 });
      await checkPrivate(dir, true);
    }
    try {
      handle = await open(file, 'wx', 0o600);
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      await checkPrivate(file, false);
      return false;
    }
  } catch (error) {
    if (error instanceof ClientError) throw error;
    throw new ClientError('Check permissions for ~/.crearonda/inbox.');
  }
  try {
    await handle.writeFile(formatDigest(await read(true)));
  } catch (error) {
    await handle.close();
    await unlink(file);
    throw error;
  }
  await handle.close();
  return true;
}
