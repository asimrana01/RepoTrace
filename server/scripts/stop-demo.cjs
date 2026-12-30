// Stop only this Desktop demo. --check reports what would happen without stopping anything.
const path = require('node:path');
const net = require('node:net');
const execute = require('node:util').promisify(require('node:child_process').execFile);
const { setTimeout: sleep } = require('node:timers/promises');
const { MongoClient } = require('mongoose').mongo;
const root = path.resolve(__dirname, '../..');
const home = path.join(process.env.LOCALAPPDATA, 'ReproTrace', 'Desktop');
const docker = path.join(process.env.LOCALAPPDATA, 'Programs', 'DockerDesktop', 'resources', 'bin', 'docker.exe');
const check = process.argv[2] === '--check';
const same = (a, b) => a && path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();

async function listeners() {
  const script = [
    "$ErrorActionPreference = 'Stop'",
    'Get-NetTCPConnection -State Listen | Where-Object { $_.LocalPort -in 5173,5174,3000,27017 } | ForEach-Object {',
    '  $proc = Get-CimInstance Win32_Process -Filter ("ProcessId=" + $_.OwningProcess)',
    '  [pscustomobject]@{ port=$_.LocalPort; pid=$_.OwningProcess; name=$proc.Name; cmd=$proc.CommandLine }',
    '} | ConvertTo-Json -Compress',
  ].join('\n');
  const { stdout } = await execute('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script],
    { windowsHide: true, timeout: 25000 });
  return stdout.trim() ? [].concat(JSON.parse(stdout)) : [];
}

function alive(pid) {
  try { process.kill(pid, 0); return true; }
  catch (err) { if (err.code === 'ESRCH') return false; throw err; }
}

async function waitExit(pid, name) {
  for (let i = 0; i < 150; i++) {
    if (!alive(pid)) return;
    await sleep(200);
  }
  throw Error(name + ' is still shutting down. Please wait and retry.');
}

async function isDemo(proc) {
  if (proc.name?.toLowerCase() !== 'node.exe') return false;
  const args = (proc.cmd || '').match(/"[^"]*"|\S+/g)?.map(s => s.replaceAll('"', '')) || [];
  if (proc.port === 5173) return same(args[1], path.join(root, 'server/scripts/start-demo.cjs')) && args[2] === '--callback';
  if (proc.port === 5174) return same(args[1], path.join(root, 'client/node_modules/vite/bin/vite.js'));
  // The starter and npm both run "node index.js" with a relative path. Confirm the API as well.
  if (args[1] !== 'index.js' && !same(args[1], path.join(root, 'server/index.js'))) return false;
  const res = await fetch('http://localhost:3000/api/me', { signal: AbortSignal.timeout(4000), redirect: 'manual' });
  return res.status === 401 && (await res.json()).error === 'Not authenticated.';
}

async function stopNode(rows, port, name) {
  const group = rows.filter(row => row.port === port);
  if (!group.length) return console.log('  ' + name + ' is already stopped.');
  if (new Set(group.map(row => row.pid)).size > 1 || !(await isDemo(group[0]))) {
    if (port === 3000) throw Error('Cannot verify the API on port 3000. Leaving it and MongoDB running.');
    return console.log('  Leaving the separate service on port ' + port + ' running.');
  }
  const { pid } = group[0];
  console.log('  ' + (check ? 'Would stop ' : 'Stopping ') + name + ' (PID ' + pid + ').');
  if (!check && alive(pid)) {
    process.kill(pid);
    await waitExit(pid, name);
  }
}

async function stopApp() {
  let rows = await listeners();
  const mongo = rows.find(row => row.port === 27017);
  const db = new MongoClient('mongodb://127.0.0.1:27017/reprotrace', {
    directConnection: true, serverSelectionTimeoutMS: 3000, socketTimeoutMS: 10000,
  });
  try {
    const admin = db.db('admin');
    if (mongo) {
      const opts = await admin.command({ getCmdLineOpts: 1 });
      const status = await admin.command({ serverStatus: 1 });
      if (Number(status.pid) !== mongo.pid || !same(opts.parsed?.storage?.dbPath, path.join(home, 'mongo'))) {
        throw Error('The database on port 27017 does not match the saved demo. Leaving it running.');
      }
      if (rows.some(row => row.port === 3000)) {
        const active = () => db.db().collection('runs').findOne({ status: 'running' }, { projection: { _id: 1 } });
        if (await active()) {
          console.log('  Waiting for the current test run to finish...');
          if (check) return;
          const deadline = Date.now() + 180000;
          while (await active()) {
            if (Date.now() >= deadline) throw Error('A test is still running. Retry after it finishes.');
            await sleep(2000);
          }
          rows = await listeners();
        }
      }
    }
    await stopNode(rows, 5174, 'ReproTrace frontend');
    await stopNode(rows, 5173, 'GitHub callback relay');
    await stopNode(rows, 3000, 'ReproTrace backend');
    if (!mongo) return console.log('  MongoDB is already stopped.');
    console.log(check ? '  Would shut down the saved demo database.' : '  Shutting down MongoDB cleanly...');
    if (check) return;
    // MongoDB closes the connection during normal shutdown. Verify the process actually exited.
    try { await admin.command({ shutdown: 1, timeoutSecs: 5 }); }
    catch (err) { if (!err.name.startsWith('MongoNetwork')) throw err; }
    await waitExit(mongo.pid, 'MongoDB');
  } finally {
    await db.close();
  }
}

async function stopDocker() {
  const cli = async (...args) => (await execute(docker, args, { windowsHide: true, timeout: 100000 })).stdout.trim();
  const status = JSON.parse(await cli('desktop', 'status', '--format', 'json')).Status;
  if (status === 'stopped') return console.log('  Docker Desktop is already stopped.');
  if (status !== 'running') throw Error('Docker Desktop is ' + status + '. Retry when ready.');
  if (await cli('--context', 'desktop-linux', 'ps', '-q')) {
    console.log('  Docker Desktop left open because containers are still running.');
    return;
  }
  if (check) return console.log('  Would close idle Docker Desktop.');
  console.log('  Closing Docker Desktop...');
  await cli('desktop', 'stop', '--timeout', '90');
}

async function main() {
  const guard = net.createServer(socket => socket.end());
  await new Promise((resolve, reject) => {
    guard.once('error', () => reject(Error('Another ReproTrace launcher is active. Please retry shortly.')));
    guard.listen('\\\\.\\pipe\\ReproTrace-Desktop-Startup', resolve);
  });
  try {
    if (check) console.log('  Preview only. Nothing will be stopped.');
    await require('./ngrok-demo.cjs').stop(check);
    await stopApp();
    await stopDocker();
  } finally { guard.close(); }
}

main().catch(error => {
  console.error('\n  ERROR: ' + error.message);
  process.exitCode = 1;
});
