import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { ElicitRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { connect, saveDaily } from '../src/client.mjs';
import { application } from '../src/server.mjs';
import { Store } from '../src/store.mjs';

const bin = fileURLToPath(new URL('../bin/crearonda.mjs', import.meta.url));
const run = promisify(execFile);

async function listen(t, server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    return new Promise(resolve => server.close(resolve));
  });
  return 'http://127.0.0.1:' + server.address().port;
}

async function fixture(t) {
  const token = randomUUID();
  const invite = randomUUID();
  const member = { id: 'm2', name: 'Leo' };
  const request = { id: 'r1', memberId: 'm2', title: 'Ritmo', body: 'Entrada', open: true, language: 'es' };
  const sample = {
    me: { id: 'm1', name: 'Vega', status: 'active', languages: ['es-MX'] },
    community: { name: 'Taller', invite }, members: [member],
    matches: [{ member, languages: ['es'], interests: ['cine'] }],
    videos: [{ title: 'Archivo', url: 'https://example.org' }],
    fresh: [{ title: 'Nuevo', url: 'https://www.youtube.com/watch?v=abcdefghijk' }],
    requests: [request, { ...request, id: 'r2', language: 'it' }, { ...request, id: 'r3', open: false }],
    reviews: [{ from: 'm2', to: 'm1', state: 'pending', body: 'Bien\n' + token + invite }],
    proposals: [{ from: 'm1', to: 'm2', state: 'pending', body: 'Outgoing' }]
  };
  const calls = [];
  const server = createServer(async (req, res) => {
    let text = '';
    for await (const chunk of req) text += chunk;
    calls.push([req.method, req.url, text && JSON.parse(text)]);
    res.setHeader('content-type', 'application/json');
    if (req.url === '/api/demo' && !req.headers.authorization) return res.end(JSON.stringify({ token }));
    if (req.headers.authorization !== 'Bearer ' + token) {
      res.statusCode = 401;
      return res.end(JSON.stringify({ error: invite }));
    }
    return res.end(JSON.stringify(sample));
  });
  const env = { CREARONDA_URL: await listen(t, server), CREARONDA_TOKEN: token };
  return { env, calls, clean: data => {
    assert.ok(!data.includes(token) && !data.includes(invite) && !data.includes('Outgoing'));
  } };
}

test('real in-memory demo and CLI share the last round, home does not consume new videos', async t => {
  const store = new Store(':memory:');
  const server = application({ store, demo: true });
  server.once('close', () => store.close());
  const env = { CREARONDA_URL: await listen(t, server) };
  async function demo(command) {
    const result = await run(process.execPath, [bin, command, '--demo', '--json'], { env });
    return JSON.parse(result.stdout);
  }
  const home = await demo('home');
  assert.equal(home.me.name, 'Vega');
  assert.ok(home.matches.length && home.proposals.length && home.reviews.length);
  assert.ok((await demo('daily')).fresh.length > 0);
  assert.deepEqual((await demo('daily')).fresh, []);
});

test('CLI demo, private daily projection and cursor-free home', async t => {
  const { env, calls, clean } = await fixture(t);
  const home = await run(process.execPath, [bin, 'home', '--demo', '--json'], { env });
  clean(home.stdout + home.stderr);
  const view = JSON.parse(home.stdout);
  assert.equal(view.videos[0].url, '');
  assert.equal(view.reviews[0].body, 'Bien [redacted][redacted]');
  assert.deepEqual(view.requests.map(r => r.id), ['r1']);
  const daily = await run(process.execPath, [bin, 'daily'], { env });
  clean(daily.stdout + daily.stderr);
  assert.match(daily.stdout, /Nuevo.*youtube/);
  assert.doesNotMatch(daily.stdout, /Archivo/);
  assert.deepEqual(calls, [
    ['POST', '/api/demo', {}], ['GET', '/api/home', ''], ['POST', '/api/daily', {}]
  ]);
});

test('refuses remote HTTP, nonlocal demo, credentials in URL and private error bodies', async t => {
  const { env, clean } = await fixture(t);
  for (const url of ['http://example.org', 'https://user@example.org', 'https://example.org/path']) {
    await assert.rejects(connect({ env: { ...env, CREARONDA_URL: url } }), /HTTPS/);
  }
  await assert.rejects(connect({ demo: true, env: { CREARONDA_URL: 'https://example.org' } }), /loopback/);
  env.CREARONDA_TOKEN = randomUUID();
  await assert.rejects(run(process.execPath, [bin, 'home'], { env }), error => {
    clean(error.stderr + error.stdout);
    return error.stderr.includes('401') && !error.stderr.includes(env.CREARONDA_TOKEN);
  });
});

test('daily inbox reserves a local date before making a request and releases it on failure', async t => {
  const { env, calls, clean } = await fixture(t);
  const dir = await mkdtemp(join(tmpdir(), 'crearonda-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const api = await connect({ env });
  const date = new Date(2026, 11, 18);
  await assert.rejects(saveDaily(async () => { throw new Error('test'); }, dir, date), /test/);
  assert.equal(await saveDaily(api.read, dir, date), true);
  assert.equal(await saveDaily(api.read, dir, date), false);
  assert.equal(calls.length, 1);
  const content = await readFile(join(dir, 'inbox', '2026-12-18.txt'), 'utf8');
  clean(content);
  assert.match(content, /Vega/);
});

async function agent(t, env, writes, confirm) {
  const client = new Client({ name: 'fixture', version: '1' }, {
    capabilities: confirm ? { elicitation: { form: {} } } : {}
  });
  if (confirm) client.setRequestHandler(ElicitRequestSchema, confirm);
  const transport = new StdioClientTransport({
    command: process.execPath, args: [bin, 'mcp'], env: { ...env, CREARONDA_ALLOW_WRITES: writes ? '1' : '0' }
  });
  t.after(() => client.close());
  await client.connect(transport);
  return client;
}

test('MCP stdio exposes only home and daily by default', async t => {
  const { env, clean } = await fixture(t);
  const client = await agent(t, env, false);
  const tools = (await client.listTools()).tools;
  assert.deepEqual(tools.map(x => x.name).sort(), ['crearonda_daily', 'crearonda_home']);
  for (const { name } of tools) {
    const result = await client.callTool({ name, arguments: {} });
    clean(JSON.stringify(result));
    assert.equal(JSON.parse(result.content[0].text).me.name, 'Vega');
  }
});

test('opt-in MCP writes require interactive confirmation bound to recipient and message', async t => {
  const { env, calls } = await fixture(t);
  const body = 'La entrada ganaría claridad con un ejemplo al principio.';
  const review = { name: 'crearonda_review', arguments: { requestId: 'r1', body } };
  const unattended = await agent(t, env, true);
  assert.ok((await unattended.callTool(review)).isError);
  let send = false;
  const prompts = [];
  const client = await agent(t, env, true, async ({ params }) => {
    prompts.push(params.message);
    return { action: 'accept', content: { send } };
  });
  const result = await client.callTool(review);
  assert.deepEqual(JSON.parse(result.content[0].text), { sent: false });
  assert.ok(calls.every(([method]) => method === 'GET'));
  send = true;
  await client.callTool(review);
  await client.callTool({ name: 'crearonda_propose', arguments: { to: 'm2', body } });
  assert.equal(prompts.length, 3);
  assert.ok(prompts.every(message => message.includes(body) && message.includes('Leo')));
  assert.deepEqual(calls.filter(([method]) => method === 'POST'), [
    ['POST', '/api/review', { requestId: 'r1', body }],
    ['POST', '/api/propose', { to: 'm2', body }]
  ]);
});
