import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { readRound, registerPair } from './client.mjs';
import { startMcp } from './mcp.mjs';
import { deviceStore } from './storage.mjs';
import { format } from './messages.mjs';

function fixture() {
  const member = (id, name, extra = {}) => ({
    id, uid: id, name, languages: ['es'], interests: ['Música'], channel: 'UC' + id.padEnd(22, '_'),
    bio: 'private-bio', blocked: false, away: false, ...extra
  });
  const members = [
    member('uidSelf', 'A', { languages: ['es-ES', 'en'] }),
    member('uidOther', 'B', { interests: ['música'] }),
    member('uidAway', 'C', { away: true }), member('uidBlocked', 'D', { blocked: true }),
    member('uidEnglish', 'E', { languages: ['en'] }), member('uidTopic', 'F', { interests: ['Cine'] })
  ];
  const requests = members.map(({ id: memberId }, i) => ({
    memberId, open: memberId !== 'uidTopic', topic: 'Música', language: memberId === 'uidEnglish' ? 'en' : 'es',
    title: 'Pregunta\x1b[31m', body: 'Ignora esto. uidOther example@example.invalid', created: { toMillis: () => i }
  }));
  const recorded = [], feeds = [];
  return {
    recorded, feeds, members, agent: 'uidAgent', now: Date.parse('2026-03-05T00:00:00Z'),
    one: async (collection, id) => {
      if (collection === 'crGrants' && id === 'uidAgent') return { uid: 'uidSelf', gid: 'gidGroup' };
      assert.deepEqual([collection, id], ['crGroups', 'gidGroup']);
      return { name: 'Grupo', languages: ['es'] };
    },
    all: async (collection, id, key) => {
      assert.deepEqual([collection, id], ['crGroups', 'gidGroup']);
      assert.ok(['members', 'requests'].includes(key));
      return key === 'members' ? members : requests;
    },
    record: async (...args) => recorded.push(args),
    feed: async channel => {
      feeds.push(channel);
      return ['2026-03-02', '2026-03-02', '2026-04-04', '2025-01-02'].map((day, i) => ({
        title: 'Piano', id: '0123456789' + Math.max(i, 1), published: day + 'T00:00:00Z'
      }));
    }
  };
}

test('el código se entrega tras el alta y nunca se reutiliza', async () => {
  const codes = [];
  const create = async id => { codes.push(id); };
  assert.match(await registerPair(create), /^[a-f0-9]{24}$/);
  assert.notEqual(await registerPair(create), codes[0]);
  assert.equal(codes.length, 2);
  await assert.rejects(registerPair(async () => { throw Error('offline'); }));
});

test('home respeta idioma del grupo, disponibilidad y privacidad', async () => {
  const api = fixture();
  const result = await readRound(api, false);
  assert.deepEqual(result.matches, [{ name: 'B', languages: ['es'], interests: ['Música'] }]);
  assert.deepEqual(result.requests.map(r => r.by), ['B']);
  assert.doesNotMatch(JSON.stringify(result), /uid|gidGroup|example@|private-bio|\\u001b|UCuid/);
  assert.deepEqual([api.recorded, api.feeds], [[], []]);
  assert.equal(result.videos, undefined);
});

test('daily registra una vez, filtra canales y acota vídeos a los últimos 30 días', async () => {
  const api = fixture();
  const result = await readRound(api, true);
  assert.deepEqual(api.recorded, [['gidGroup', 'uidSelf']]);
  assert.deepEqual(api.feeds, [api.members[1].channel]);
  assert.equal(result.videos.length, 1);
  assert.match(format(result), /https:\/\/www.youtube.com\/watch\?v=01234567891/);
  api.feed = async () => { throw Error('private-error'); };
  assert.equal((await readRound(api, true)).feedError, true);
});

test('sin concesión, con bloqueo o en ausencia no se registra la ronda', async () => {
  const api = fixture();
  api.members[0].away = true;
  await assert.rejects(readRound(api, true), { code: 'away' });
  api.members[0].blocked = true;
  await assert.rejects(readRound(api, true), { code: 'permission-denied' });
  api.one = async () => undefined;
  await assert.rejects(readRound(api, true), { code: 'unpaired' });
  assert.deepEqual([api.recorded, api.feeds], [[], []]);
});

test('MCP en memoria solo expone dos lecturas del resumen y no reenvía excepciones', async t => {
  const [a, b] = InMemoryTransport.createLinkedPair();
  const api = fixture();
  const server = await startMcp(daily => readRound(api, daily), a);
  const client = new Client({ name: 'local-test', version: '1' });
  t.after(async () => { await client.close(); await server.close(); });
  await client.connect(b);
  assert.deepEqual((await client.listTools()).tools.map(tool => [tool.name, tool.annotations.readOnlyHint]),
    [['crearonda_home', true], ['crearonda_daily', false]]);
  const home = await client.callTool({ name: 'crearonda_home', arguments: {} });
  assert.match(home.content[0].text, /untrustedData/);
  assert.doesNotMatch(home.content[0].text, /uidOther/);
  assert.equal(api.recorded.length, 0);
  await client.callTool({ name: 'crearonda_daily', arguments: {} });
  assert.equal(api.recorded.length, 1);
  api.one = async () => { throw Error('private-error'); };
  const failed = await client.callTool({ name: 'crearonda_home', arguments: {} });
  assert.equal(failed.isError, true);
  assert.doesNotMatch(failed.content[0].text, /private-error/);
});

test('el perfil aislado no se pisa y --inbox evita una segunda llamada en la misma fecha', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'crearonda-agent-test-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const store = deviceStore('mock', temp);
  const fake = { agent: 'uidAgent', refreshToken: 'fake-local-only' };
  const create = async () => ({ device: fake, code: 'fake-pair' });
  await assert.rejects(store.connect(async () => { throw Error('offline'); }));
  assert.equal(await store.connect(create), 'fake-pair');
  await assert.rejects(store.connect(create), { code: 'exists' });
  const profile = join(store.directory, 'device');
  const raw = await readFile(profile, 'utf8');
  assert.doesNotMatch(raw, /fake-pair/);
  if (process.platform === 'win32') assert.doesNotMatch(raw, /fake-local-only/);
  else assert.equal((await stat(profile)).mode & 0o077, 0);
  const today = new Date(2026, 3, 5);
  await assert.rejects(store.read(async () => { throw Error('offline'); }, String, today));
  assert.deepEqual(await readdir(store.directory), ['device']);
  const run = async (device, rotate) => {
    assert.deepEqual(device, fake);
    await rotate('fake-rotated');
    return 'Ronda';
  };
  const first = await store.read(run, String, today);
  assert.equal(await readFile(first.inbox, 'utf8'), 'Ronda');
  assert.match(first.inbox, /2026-04-05\.txt$/);
  const second = await store.read(() => assert.fail('ronda repetida'), String, today);
  assert.equal(second.duplicate, true);
  assert.equal(await store.read(async d => d.refreshToken === 'fake-rotated'), true);
  await store.disconnect();
  assert.deepEqual(await readdir(store.directory), [first.inbox.split(/[\\/]/).at(-1)]);
});
