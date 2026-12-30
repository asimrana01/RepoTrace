// Called by Start ReproTrace.bat. No elevation or changes to the user's .env are needed.
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const http = require('node:http');
const { spawn, execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { setTimeout: sleep } = require('node:timers/promises');
const execute = promisify(execFile);
const root = path.resolve(__dirname, '../..');
const server = path.join(root, 'server');
const client = path.join(root, 'client');
const home = path.join(process.env.LOCALAPPDATA, 'ReproTrace', 'Desktop');
const mongoDir = path.join(home, 'mongo');
const mongoExe = path.join(process.env.USERPROFILE, '.cache', 'mongodb-binaries', 'mongod-x64-win32-7.0.24.exe');
const vite = path.join(client, 'node_modules', 'vite', 'bin', 'vite.js');
const site = 'http://localhost:5174';
const dockerBin = path.join(process.env.LOCALAPPDATA, 'Programs', 'DockerDesktop', 'resources', 'bin');
process.env.PATH = [dockerBin, path.dirname(process.execPath), process.env.PATH].join(';');

function requireFile(file, message) {
  if (!fs.existsSync(file)) throw Error(message + '  ' + file);
}

async function launch(name, executable, args, cwd, env = {}) {
  const log = fs.openSync(path.join(home, name + '-startup.log'), 'a');
  try {
    const child = spawn(executable, args, {
      cwd, detached: true, windowsHide: true, stdio: ['ignore', log, log],
      env: { ...process.env, ...env },
    });
    await new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('spawn', resolve);
    });
    child.unref();
    return child;
  } finally {
    fs.closeSync(log);
  }
}

async function waitReady(name, probe, seconds, child) {
  const until = Date.now() + seconds * 1000;
  do {
    if (await probe()) return;
    if (child && (child.exitCode !== null || child.signalCode)) break;
    await sleep(850);
  } while (Date.now() < until);
  throw Error(name + ' did not become ready. Check the startup logs and any port conflicts.');
}

function listening(port, host = 'localhost') {
  return new Promise(resolve => {
    const socket = net.createConnection({ host, port });
    function finish(ok) { socket.destroy(); resolve(ok); }
    socket.setTimeout(1500, () => finish(false));
    socket.once('connect', () => finish(true));
    socket.once('error', () => finish(false));
  });
}

async function dockerReady() {
  try {
    const { stdout } = await execute('docker.exe', ['version', '--format', '{{.Server.Os}}'],
      { timeout: 6500, windowsHide: true });
    return stdout.trim() === 'linux';
  } catch { return false; }
}

async function startDocker() {
  if (await dockerReady()) return;
  console.log('      Starting Docker Desktop. The engine may take a minute or two.');
  try {
    await execute('docker.exe', ['desktop', 'start', '--detach'], { timeout: 25000, windowsHide: true });
  } catch {
    const app = path.resolve(dockerBin, '../../Docker Desktop.exe');
    requireFile(app, 'Docker Desktop was not found.');
    await launch('docker', app, [], path.dirname(app));
  }
  await waitReady('Docker Desktop (Linux containers)', dockerReady, 150);
}

async function mongoReady() {
  const { MongoClient } = require('mongoose').mongo;
  const connection = new MongoClient('mongodb://127.0.0.1:27017', {
    serverSelectionTimeoutMS: 1700, connectTimeoutMS: 1500, socketTimeoutMS: 2500,
  });
  let actual;
  try {
    const admin = connection.db('admin');
    await admin.command({ ping: 1 });
    actual = (await admin.command({ getCmdLineOpts: 1 })).parsed?.storage?.dbPath;
  } catch { return false; }
  finally { await connection.close(); }
  if (!actual || path.resolve(actual).toLowerCase() !== path.resolve(mongoDir).toLowerCase()) {
    throw Error('A different database is using port 27017. Expected the saved demo data in ' + mongoDir);
  }
  return true;
}

async function startMongo() {
  requireFile(path.join(mongoDir, 'WiredTiger'), 'Cannot find your saved MongoDB database. Expected');
  if (await listening(27017, '127.0.0.1')) {
    if (!(await mongoReady())) throw Error('Cannot verify the MongoDB server on port 27017.');
    return;
  }
  requireFile(mongoExe, 'Missing the local MongoDB executable.');
  const child = await launch('mongo', mongoExe, [
    '--dbpath', mongoDir, '--bind_ip', '127.0.0.1', '--port', '27017',
    '--logpath', path.join(home, 'mongo.log'), '--logappend',
  ], home);
  await waitReady('MongoDB', mongoReady, 60, child);
}

async function probeWeb(port, kind) {
  try {
    const origin = 'http://localhost:' + port;
    const get = route => fetch(origin + route, {
      redirect: 'manual', signal: AbortSignal.timeout(3500), headers: { Connection: 'close' },
    });
    if (kind !== 'api') {
      const page = await get('/');
      if (kind === 'callback' && page.status === 302 && page.headers.get('location') === site + '/') return true;
      if (!page.ok || !(await page.text()).includes('<title>ReproTrace')) return false;
    }
    const response = await get('/api/me');
    return response.status === 401 && (await response.json()).error === 'Not authenticated.';
  } catch { return false; }
}

async function startWeb(port, kind, args, cwd, env) {
  const probe = () => probeWeb(port, kind);
  if (await listening(port)) {
    if (!(await probe())) throw Error('Port ' + port + ' is already in use and did not respond as ReproTrace.');
    return;
  }
  const child = await launch(kind, process.execPath, args, cwd, env);
  await waitReady(kind + ' on port ' + port, probe, 45, child);
}

// The registered GitHub callback uses port 5173. Cookies on localhost are shared across ports.
// Keep this local redirect available even after the starter window closes.
function callbackRelay() {
  http.createServer((req, res) => {
    const route = req.url.split('?')[0];
    if (req.method !== 'GET' || !['/', '/auth/github/callback'].includes(route)) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(302, { Location: site + req.url, 'Cache-Control': 'no-store' }).end();
  }).listen(5173, '127.0.0.1');
}

async function main() {
  requireFile(path.join(root, '.env'), 'Missing ReproTrace environment file.');
  requireFile(vite, 'Client dependencies are missing. Run npm ci in the client folder.');
  requireFile(path.join(server, 'node_modules', 'mongoose'), 'Run npm ci in the server folder.');
  const guard = net.createServer(socket => socket.end());
  await new Promise((resolve, reject) => {
    guard.once('error', () => reject(Error('Another ReproTrace launcher is already running.')));
    guard.listen('\\\\.\\pipe\\ReproTrace-Desktop-Startup', resolve);
  });
  try {
    console.log('  [1/5] Checking Docker Desktop...');
    await startDocker();
    console.log('        Docker engine ready.');
    console.log('  [2/5] Checking your saved MongoDB database...');
    await startMongo();
    console.log('        MongoDB ready on port 27017.');
    console.log('  [3/5] Checking the ReproTrace API...');
    await startWeb(3000, 'api', ['index.js'], server, {
      CLIENT_URL: site, PORT: '3000', REPROTRACE_DESKTOP_ACTIONS: '1',
    });
    console.log('        Backend ready on port 3000.');
    console.log('  [4/5] Checking the dashboard and GitHub callback...');
    await startWeb(5174, 'frontend', [vite, '--host', 'localhost', '--port', '5174', '--strictPort'], client, { CI: 'true' });
    await startWeb(5173, 'callback', [__filename, '--callback'], root);
    console.log('        Frontend and GitHub callback ready.');
    console.log('  [5/5] Connecting the fixed ngrok webhook...');
    await require('./ngrok-demo.cjs').start();
  } finally {
    guard.close();
  }
}

if (process.argv[2] === '--callback') callbackRelay();
else main().catch(error => {
  console.error('\n  ERROR: ' + error.message);
  process.exitCode = 1;
});
