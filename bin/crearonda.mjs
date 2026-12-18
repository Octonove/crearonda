#!/usr/bin/env node
import { ClientError, connect, formatDigest, safeMessage, saveDaily } from '../src/client.mjs';

const help = `CreaRonda · Node >=24.13.0
  crearonda demo                         Local sample server
  crearonda serve                        Community server
  crearonda home  [--demo] [--json]      Private overview, no check-in
  crearonda daily [--demo] [--json]      Check in and get new videos
  crearonda daily --inbox                Save once per local day under ~/.crearonda/inbox
  crearonda mcp   [--demo]               Start MCP over stdio

Client: CREARONDA_URL + CREARONDA_TOKEN or private ~/.crearonda/member.json.
--demo uses a local demo server, default http://127.0.0.1:4317.
Never pass tokens as arguments. Home and daily print private data unless using --inbox.
See docs/agents.md for setup, scheduling and optional private writes.`;

const [command = 'help', ...args] = process.argv.slice(2);
const options = new Map([
  ['home', ['--demo', '--json']], ['daily', ['--demo', '--json', '--inbox']],
  ['mcp', ['--demo']], ['demo', []], ['serve', []]
]);
const allowed = options.get(command);
if (['help', '--help', '-h'].includes(command) || args.includes('--help')) {
  console.log(help);
} else if (!allowed || args.some(flag => !allowed.includes(flag)) ||
    (args.includes('--inbox') && args.length !== 1)) {
  console.error('Invalid command or arguments. See crearonda --help.');
  process.exitCode = 2;
} else if (command === 'demo' || command === 'serve') {
  const { start } = await import('../src/server.mjs');
  await start({ demo: command === 'demo' });
} else {
  try {
    const api = await connect({ demo: args.includes('--demo') });
    if (command === 'mcp') {
      const { startMcp } = await import('../src/mcp.mjs');
      await startMcp(api);
    } else if (args.includes('--inbox')) {
      console.log(await saveDaily(api.read) ? 'Private digest saved.' : 'Today’s file already exists. Skipped.');
    } else {
      const data = await api.read(command === 'daily');
      process.stdout.write(args.includes('--json') ? JSON.stringify(data) + '\n' : formatDigest(data));
    }
  } catch (error) {
    console.error(safeMessage(error));
    process.exitCode = error instanceof ClientError ? 2 : 1;
  }
}
