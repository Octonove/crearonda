#!/usr/bin/env node
import { config } from '../config.js';
import { panel } from './client.mjs';
import { deviceStore } from './storage.mjs';
import { format, message, t } from './messages.mjs';

const [command, flag, ...rest] = process.argv.slice(2);
const store = deviceStore(config.projectId);
const usage = 'node platform/agent/cli.mjs connect | home | daily [--inbox] | mcp | disconnect';

async function main() {
  if (rest.length || (flag !== undefined && !(command === 'daily' && flag === '--inbox')) ||
      !['connect', 'home', 'daily', 'mcp', 'disconnect'].includes(command)) {
    console.log(usage);
    if (command && !['help', '--help', '-h'].includes(command)) process.exitCode = 2;
    return;
  }
  if (command === 'disconnect') {
    await store.disconnect();
    console.log(t('Sesión local borrada. Revoca el permiso en el panel.',
      'Local session deleted. Revoke access in the dashboard.'), panel);
    return;
  }
  // El SDK de Auth también emite avisos directos con detalles de la sesión.
  console.warn = () => {};
  const { connectDevice, readDevice } = await import('./firebase.mjs');
  if (command === 'connect') {
    const code = await store.connect(connectDevice);
    console.log(t('Vincula este equipo en el panel de tu grupo en los próximos 10 minutos.',
      'Pair this device in your group dashboard within 10 minutes.'), panel);
    console.log(t('No compartas este código.', 'Do not share this code.'), code);
    return;
  }
  const read = (daily, render) => store.read((device, rotate) => readDevice(device, rotate, daily), render);
  if (command === 'mcp') {
    const { startMcp } = await import('./mcp.mjs');
    await startMcp(read);
  } else if (flag === '--inbox') {
    const { inbox, duplicate } = await read(true, format);
    console.log(duplicate ? t('Ya existe', 'Already saved') : t('Guardado', 'Saved'), inbox);
  } else {
    process.stdout.write(format(await read(command === 'daily')));
  }
}

try { await main(); }
catch (error) { console.error(message(error)); process.exitCode = 1; }
