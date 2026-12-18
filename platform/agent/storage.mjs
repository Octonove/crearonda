import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdir, open, readFile, rename, unlink } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { failure } from './client.mjs';

const hash = text => createHash('sha256').update(text).digest('hex').slice(0, 16);
const windows = process.platform === 'win32';
const valid = device => typeof device?.refreshToken === 'string' && device.refreshToken.length &&
  typeof device.agent === 'string' && /^[\w-]{1,128}$/.test(device.agent);

function powershell(script, input = '') {
  try {
    const root = join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0');
    return execFileSync(join(root, 'powershell.exe'),
      ['-NoProfile', '-NonInteractive', '-Command', "$ErrorActionPreference='Stop';" + script],
      { input, windowsHide: true, timeout: 10000, stdio: 'pipe', encoding: 'utf8',
        env: { ...process.env, PSModulePath: join(root, 'Modules') } }).trim();
  } catch { throw failure('storage'); }
}

// Node ignora chmod en Windows. Limitar la carpeta desde el principio y cifrar además con DPAPI.
function windowsAccess(path, create) {
  powershell(`
    $path = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadToEnd()))
    $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User
    $acl = [IO.Directory]::GetAccessControl($path)
    if (${create ? '$true' : '$false'}) {
      $acl.SetAccessRuleProtection($true, $false)
      $rule = [Security.AccessControl.FileSystemAccessRule]::new(
        $sid, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')
      $acl.SetAccessRule($rule)
      [IO.Directory]::SetAccessControl($path, $acl)
      $acl = [IO.Directory]::GetAccessControl($path)
    }
    if (!$acl.AreAccessRulesProtected) { throw 'ACL' }
    foreach ($rule in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])) {
      if ($rule.AccessControlType -eq 'Allow' -and $rule.IdentityReference -ne $sid) { throw 'ACL' }
    }
  `, Buffer.from(path).toString('base64'));
}

function protect(text, encrypt) {
  if (!windows) return text;
  const data = powershell(`
    Add-Type -AssemblyName System.Security
    $b = [Convert]::FromBase64String([Console]::In.ReadToEnd())
    $out = [Security.Cryptography.ProtectedData]::${encrypt ? 'Protect' : 'Unprotect'}($b, $null, 'CurrentUser')
    [Console]::Write([Convert]::ToBase64String($out))
  `, encrypt ? Buffer.from(text).toString('base64') : text);
  return encrypt ? data : Buffer.from(data, 'base64').toString('utf8');
}

async function exists(path, directory = false) {
  try {
    const stat = await lstat(path);
    if (!(directory ? stat.isDirectory() : stat.isFile() && stat.nlink === 1) ||
      (!windows && (stat.uid !== process.getuid() || (stat.mode & 0o077)))) throw failure('storage');
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

async function publish(path, text) {
  const tmp = path + '.' + randomUUID();
  const handle = await open(tmp, 'wx', 0o600);
  try {
    try { await handle.writeFile(text); await handle.sync(); }
    finally { await handle.close(); }
    await rename(tmp, path);
  } catch (error) {
    await unlink(tmp).catch(() => {});
    throw error;
  }
}

export function deviceStore(project, base = homedir()) {
  const directory = join(base, '.crearonda-web-' + hash(project + ':' + import.meta.dirname));
  const file = join(directory, 'device');
  const lock = join(directory, 'busy');

  async function exclusive(create, action) {
    let created = false;
    if (!await exists(directory, true)) {
      if (!create) throw failure('missing');
      await mkdir(directory, { mode: 0o700 });
      created = true;
    }
    if (windows) windowsAccess(directory, created);
    const handle = await open(lock, 'wx', 0o600).catch(error => {
      if (error.code === 'EEXIST') throw failure('busy');
      throw error;
    });
    try { return await action(); }
    finally { await handle.close(); await unlink(lock); }
  }
  async function load() {
    if (!await exists(file)) throw failure('missing');
    try {
      const device = JSON.parse(protect(await readFile(file, 'utf8'), false));
      if (valid(device)) return device;
    } catch { /* No sustituir una sesión que no se puede descifrar. */ }
    throw failure('storage');
  }
  async function save({ agent, refreshToken }) {
    if (!valid({ agent, refreshToken })) throw failure('storage');
    await publish(file, protect(JSON.stringify({ agent, refreshToken }), true));
  }
  return {
    directory,
    connect: create => exclusive(true, async () => {
      if (await exists(file)) throw failure('exists');
      const { device, code } = await create();
      await save(device);
      return code;
    }),
    disconnect: () => exclusive(false, async () => { await load(); await unlink(file); }),
    read: (run, render, date = new Date()) => exclusive(false, async () => {
      const device = await load();
      const day = [date.getFullYear(), date.getMonth() + 1, date.getDate()]
        .map(n => String(n).padStart(2, '0')).join('-');
      const inbox = join(directory, 'inbox-' + hash(device.agent) + '-' + day + '.txt');
      if (render && await exists(inbox)) return { inbox, duplicate: true };
      const value = await run(device, async refreshToken => {
        if (refreshToken !== device.refreshToken) await save({ agent: device.agent, refreshToken });
      });
      if (!render) return value;
      await publish(inbox, render(value));
      return { inbox, duplicate: false };
    })
  };
}
