// Manage only the Desktop demo's ngrok agent. Keep credentials out of the repo and process arguments.
const fs = require('node:fs');
const path = require('node:path');
const { spawn, execFile } = require('node:child_process');
const execute = require('node:util').promisify(execFile);
const { setTimeout: sleep } = require('node:timers/promises');
const home = path.join(process.env.LOCALAPPDATA, 'ReproTrace', 'Desktop');
const tokenFile = path.join(home, 'ngrok.dpapi');
const domainFile = path.join(home, 'ngrok-url.txt');
const config = path.join(home, 'ngrok-demo.yml');
const policy = path.join(home, 'ngrok-webhook.json');
const address = '127.0.0.1:4047';
const upstream = 'http://127.0.0.1:3000';
const name = 'reprotrace-desktop';
const ps = path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const exe = path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WindowsApps', 'ngrok.exe');
const options = { windowsHide: true, timeout: 15000 };

async function agent() {
  const script = [
    "$ErrorActionPreference = 'Stop'",
    "Get-CimInstance Win32_Process -Filter \"Name='ngrok.exe'\" | ForEach-Object {",
    "  if ($_.CommandLine -and $_.CommandLine.Contains('--config=' + $env:RT_CONFIG) -and",
    "      $_.CommandLine.Contains('--name=reprotrace-desktop')) { $_.ProcessId }",
    "}",
  ].join('\n');
  const { stdout } = await execute(ps, ['-NoProfile', '-NonInteractive', '-Command', script],
    { ...options, env: { ...process.env, RT_CONFIG: config } });
  if (!stdout.trim()) return null;
  if (!/^\d+$/.test(stdout.trim())) throw Error('Multiple demo agents found. Close the duplicate before retrying.');
  return Number(stdout.trim());
}

async function status() {
  try {
    const res = await fetch('http://' + address + '/api/tunnels', {
      redirect: 'error', signal: AbortSignal.timeout(1800),
    });
    if (!res.ok) return null;
    const tunnel = (await res.json()).tunnels.find(t => t.name === name && t.config?.addr === upstream);
    return tunnel?.public_url || null;
  } catch { return null; }
}

async function stop(check = false) {
  const pid = await agent();
  if (!pid) return console.log('  ReproTrace ngrok is already stopped.');
  if (check) return console.log('  Would close the ReproTrace ngrok tunnel (PID ' + pid + ').');
  console.log('  Closing the ReproTrace ngrok tunnel...');
  try {
    process.kill(pid);
    for (let i = 0; i < 50; i++) {
      await sleep(150);
      process.kill(pid, 0);
    }
  } catch (e) {
    if (e.code === 'ESRCH') return;
    throw e;
  }
  throw Error('ngrok did not stop. Run Stop ReproTrace again.');
}

async function launch(url) {
  // Windows Store execution aliases can launch even when fs.existsSync returns false.
  try { await execute(exe, ['version'], options); }
  catch { throw Error('Install ngrok from the Microsoft Store first.'); }
  if (!fs.existsSync(tokenFile)) {
    await execute(ps, ['-NoProfile', '-STA', '-File', path.join(__dirname, 'connect-ngrok.ps1')],
      { windowsHide: true });
    if (!fs.existsSync(tokenFile)) return false;
  }
  // The inspector stays on loopback. The edge drops all other methods and paths.
  fs.writeFileSync(config, 'version: 3\nagent:\n  web_addr: ' + address + '\n');
  fs.writeFileSync(policy, JSON.stringify({ on_http_request: [{
    expressions: ["req.method != 'POST' || req.url.path != '/webhook'"],
    actions: [{ type: 'custom-response', config: { status_code: 404, body: 'Route unavailable' } }],
  }] }));
  const args = ['http', upstream, '--name=' + name, '--inspect=false', '--log=false',
    '--config=' + config, '--traffic-policy-file=' + policy];
  if (url) args.push('--url=' + url);
  // Decrypt with Windows DPAPI under the signed-in Windows user, via a private pipe.
  const read = "$ErrorActionPreference='Stop'; Import-Module (Join-Path $PSHOME 'Modules/Microsoft.PowerShell.Security'); " +
    "$s=ConvertTo-SecureString ([IO.File]::ReadAllText($env:RT_FILE)); " +
    "[Console]::Write([Net.NetworkCredential]::new('', $s).Password)";
  const { stdout } = await execute(ps, ['-NoProfile', '-NonInteractive', '-Command', read],
    { ...options, env: { ...process.env, RT_FILE: tokenFile } })
    .catch(() => { throw Error('Cannot unlock the ngrok token. Sign in as the Windows user who set it up.'); });
  if (!stdout) throw Error('Could not unlock the saved ngrok authorization.');
  const child = spawn(exe, args, {
    cwd: home, detached: true, windowsHide: true, stdio: 'ignore',
    env: { ...process.env, NGROK_AUTHTOKEN: stdout },
  });
  await new Promise((resolve, reject) => {
    child.once('spawn', resolve);
    child.once('error', reject);
  });
  child.unref();
  return child;
}

async function start() {
  const pinned = fs.existsSync(domainFile) ? fs.readFileSync(domainFile, 'utf8').trim() : '';
  const valid = url => /^https:\/\/[a-z0-9-]+\.ngrok-free\.(dev|app)$/i.test(url);
  if (pinned && !valid(pinned)) throw Error('Invalid saved demo domain in ' + domainFile);
  const existing = await agent();
  let child;
  if (!existing) {
    await new Promise((resolve, reject) => {
      const probe = require('node:net').createServer();
      probe.once('error', () => reject(Error('Port 4047 is occupied. Leaving the other service alone.')));
      probe.listen(4047, '127.0.0.1', () => probe.close(resolve));
    });
    child = await launch(pinned);
    if (!child) return console.log('        Skipped ngrok. Local dashboard only.');
  }
  try {
    for (let i = 0; i < 60; i++) {
      if (child && (child.exitCode !== null || child.signalCode)) break;
      const url = await status();
      if (url) {
        if (!valid(url) || (pinned && url !== pinned)) throw Error('Unexpected ngrok domain. Check your account.');
        if (!pinned) fs.writeFileSync(domainFile, url + '\n', { flag: 'wx' });
        console.log('        REPROTRACE_URL = ' + url);
        return url;
      }
      await sleep(750);
    }
    throw Error('ngrok did not connect. Check internet access and the assigned domain, then retry.');
  } catch (error) {
    if (child && child.exitCode === null && !child.signalCode) child.kill();
    throw error;
  }
}

module.exports = { start, stop };
