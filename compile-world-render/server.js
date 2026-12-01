/* 译世界2 线上对局服务器（零依赖） */
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { createGame, draft, gameLoop, viewFor } = require('./game');

const PORT = Number(process.env.PORT || 61800);
const HOST = process.env.HOST || '0.0.0.0';
const PUBLIC_URL = (process.env.PUBLIC_URL || '').replace(/\/+$/, '') || null;
const PUB = path.join(__dirname, 'public');
const rooms = new Map();

function lanUrls() {
  const out = [];
  for (const addrs of Object.values(os.networkInterfaces())) {
    for (const a of addrs || []) {
      if (a.family === 'IPv4' && !a.internal) out.push(`http://${a.address}:${PORT}`);
    }
  }
  return out;
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon'
};

function makeCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s;
  do {
    s = Array.from({ length: 4 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
  } while (rooms.has(s));
  return s;
}
const token = () => crypto.randomBytes(9).toString('hex');

const ABORT = new Error('game aborted');

function makeGame(room, names) {
  const g = createGame(names);
  g.io = { onLog() { scheduleBroadcast(room); } };
  g.ask = payload => new Promise((resolve, reject) => {
    if (g.aborted) return reject(ABORT);
    const finish = value => {
      if (g.aborted) return reject(ABORT);
      resolve(value);
    };
    g.prompt = Object.assign({ id: crypto.randomBytes(4).toString('hex'), at: Date.now(), resolve: finish }, payload);
    scheduleBroadcast(room);
  });
  return g;
}

function abortGame(g) {
  if (!g || g.aborted) return;
  g.aborted = true;
  const pending = g.prompt;
  g.prompt = null;
  if (pending && pending.resolve) pending.resolve(null);
}

function createRoom() {
  const code = makeCode();
  const room = {
    code, seats: [null, null], ready: [false, false], endVote: [false, false],
    started: false, clients: [new Set(), new Set()], createdAt: Date.now()
  };
  room.g = makeGame(room, ['玩家1', '玩家2']);
  rooms.set(code, room);
  return room;
}

function lobbyView(room, pid) {
  const seats = [0, 1].map(i => room.seats[i] ? {
    name: room.seats[i].name,
    you: i === pid,
    online: room.clients[i].size > 0
  } : null);
  seats.forEach((seat, i) => { if (seat) seat.ready = !!room.ready[i]; });
  const bothSeated = !!(room.seats[0] && room.seats[1]);
  return {
    code: room.code,
    seats,
    ready: room.ready.slice(),
    bothSeated,
    allReady: bothSeated && room.ready[0] && room.ready[1],
    youReady: !!room.ready[pid],
    started: !!room.started,
    host: pid === 0
  };
}

function viewOf(room, pid) {
  const v = viewFor(room.g, pid);
  v.lobby = lobbyView(room, pid);
  v.endVote = room.endVote.slice();
  v.youReady = !!room.ready[pid];
  return v;
}

function broadcast(room) {
  const g = room.g;
  for (const pid of [0, 1]) {
    if (!room.seats[pid]) continue;
    const payload = JSON.stringify({ type: 'state', pid, view: viewOf(room, pid) });
    for (const res of room.clients[pid]) {
      try { res.write(`data: ${payload}\n\n`); } catch (e) { /* ignore */ }
    }
  }
}
let bTimer = null;
function scheduleBroadcast(room) {
  if (bTimer) return;
  bTimer = setTimeout(() => {
    bTimer = null;
    for (const r of rooms.values()) broadcast(r);
  }, 40);
}

function answer(room, pid, promptId, value) {
  const g = room.g;
  if (!g.prompt || g.prompt.for !== pid || g.prompt.id !== promptId) return false;
  const resolve = g.prompt.resolve;
  g.prompt = null;
  resolve(value);
  setTimeout(() => broadcast(room), 10);
  return true;
}

function startRoom(room) {
  if (room.started) return;
  if (!room.seats[0] || !room.seats[1]) return;
  room.started = true;
  room.ready = [true, true];
  room.endVote = [false, false];
  const g = room.g;
  broadcast(room);
  (async () => {
    try {
      await draft(g);
      await gameLoop(g);
    } catch (e) {
      if (e === ABORT || g.aborted || room.g !== g) return;
      console.error('game error', e);
      g.error = String(e && e.stack || e);
      g.stage = 'over';
    }
    broadcast(room);
  })();
}

function resetToLobby(room) {
  abortGame(room.g);
  const names = room.seats.map(x => x ? x.name : '玩家');
  room.g = makeGame(room, names);
  room.started = false;
  room.ready = [false, false];
  room.endVote = [false, false];
  broadcast(room);
}

function json(res, obj, code = 200) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', c => { data += c; if (data.length > 1e6) req.destroy(); });
    req.on('end', () => {
      try { resolve(data ? JSON.parse(data) : {}); } catch (e) { reject(e); }
    });
  });
}

function roomByCode(q) {
  return rooms.get(String(q || '').toUpperCase());
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const p = url.pathname;

  if (p === '/api/create' && req.method === 'POST') {
    const body = await readBody(req);
    const room = createRoom();
    const t = token();
    room.seats[0] = { name: String(body.name || '玩家1').slice(0, 12), token: t, joinedAt: Date.now() };
    room.g.P[0].name = room.seats[0].name;
    return json(res, { code: room.code, pid: 0, token: t });
  }

  if (p === '/api/join' && req.method === 'POST') {
    const body = await readBody(req);
    const room = roomByCode(body.code);
    if (!room) return json(res, { error: '房间不存在' }, 404);
    if (room.seats[1]) return json(res, { error: '房间已满' }, 409);
    const t = token();
    room.seats[1] = { name: String(body.name || '玩家2').slice(0, 12), token: t, joinedAt: Date.now() };
    room.g.P[1].name = room.seats[1].name;
    room.ready = room.ready || [false, false];
    json(res, { code: room.code, pid: 1, token: t });
    scheduleBroadcast(room);
    return;
  }

  if (p === '/api/ready' && req.method === 'POST') {
    const body = await readBody(req);
    const room = roomByCode(body.code);
    if (!room) return json(res, { error: '房间不存在' }, 404);
    const pid = seatOf(room, body.token);
    if (pid < 0) return json(res, { error: '座位无效' }, 403);
    if (room.started) return json(res, { error: '对局已经开始' }, 409);
    room.ready[pid] = !!body.ready;
    const allReady = room.seats[0] && room.seats[1] && room.ready[0] && room.ready[1];
    if (allReady) startRoom(room);
    else scheduleBroadcast(room);
    return json(res, { ok: true, ready: room.ready.slice(), started: room.started });
  }

  if (p === '/api/vote-end' && req.method === 'POST') {
    const body = await readBody(req);
    const room = roomByCode(body.code);
    if (!room) return json(res, { error: '房间不存在' }, 404);
    const pid = seatOf(room, body.token);
    if (pid < 0) return json(res, { error: '座位无效' }, 403);
    if (room.g.stage === 'lobby') return json(res, { error: '对局还没开始' }, 409);
    room.endVote[pid] = !!body.agree;
    if (room.endVote[0] && room.endVote[1]) {
      resetToLobby(room);
      return json(res, { ok: true, ended: true });
    }
    scheduleBroadcast(room);
    return json(res, { ok: true, ended: false, endVote: room.endVote.slice() });
  }

  if (p === '/api/config') {
    return json(res, {
      port: PORT,
      publicUrl: PUBLIC_URL,
      lan: PUBLIC_URL ? [] : lanUrls()
    });
  }

  if (p === '/healthz') {
    return json(res, { ok: true, rooms: rooms.size, uptime: Math.round(process.uptime()) });
  }

  if (p === '/api/state') {
    const room = roomByCode(url.searchParams.get('code'));
    if (!room) return json(res, { error: '房间不存在' }, 404);
    const pid = seatOf(room, url.searchParams.get('token'));
    if (pid < 0) return json(res, { error: '座位无效' }, 403);
    return json(res, { pid, code: room.code, view: viewOf(room, pid) });
  }

  if (p === '/api/events') {
    const room = roomByCode(url.searchParams.get('code'));
    if (!room) { res.writeHead(404); return res.end('no room'); }
    const pid = seatOf(room, url.searchParams.get('token'));
    if (pid < 0) { res.writeHead(403); return res.end('bad seat'); }
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no'
    });
    res.write('retry: 2000\n\n');
    room.clients[pid].add(res);
    broadcast(room);
    const hb = setInterval(() => { try { res.write(': ping\n\n'); } catch (e) {} }, 15000);
    req.on('close', () => { clearInterval(hb); room.clients[pid].delete(res); if (!room.started) room.ready[pid] = false; scheduleBroadcast(room); });
    return;
  }

  if (p === '/api/answer' && req.method === 'POST') {
    const body = await readBody(req);
    const room = roomByCode(body.code);
    if (!room) return json(res, { error: '房间不存在' }, 404);
    const pid = seatOf(room, body.token);
    if (pid < 0) return json(res, { error: '座位无效' }, 403);
    const ok = answer(room, pid, body.promptId, body.value);
    return json(res, { ok });
  }

  if (p === '/api/restart' && req.method === 'POST') {
    const body = await readBody(req);
    const room = roomByCode(body.code);
    if (!room) return json(res, { error: '房间不存在' }, 404);
    const pid = seatOf(room, body.token);
    if (pid < 0) return json(res, { error: '座位无效' }, 403);
    if (room.g.stage !== 'over' && !room.g.winner) return json(res, { error: '对局尚未结束' }, 400);
    resetToLobby(room);
    return json(res, { ok: true });
  }

  // static
  let file = p === '/' ? '/index.html' : p;
  const full = path.join(PUB, path.normalize(file).replace(/^([/\\])+/, ''));
  if (!full.startsWith(PUB)) { res.writeHead(403); return res.end(); }
  fs.readFile(full, (err, data) => {
    if (err) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(full)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

function seatOf(room, t) {
  if (!t) return -1;
  return room.seats.findIndex(s => s && s.token === t);
}

setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) {
    const idle = now - room.createdAt;
    const empty = room.clients[0].size === 0 && room.clients[1].size === 0;
    if ((room.g.stage === 'over' && idle > 1000 * 60 * 60 * 6) || (empty && idle > 1000 * 60 * 60)) {
      rooms.delete(code);
    }
  }
}, 60000);

// 反向代理（Nginx / Cloudflare / Render 等）下的保持连接设置
server.keepAliveTimeout = 65000;
server.headersTimeout = 66000;

server.listen(PORT, HOST, () => {
  console.log(`译世界2 服务器已启动: http://127.0.0.1:${PORT} (监听 ${HOST}:${PORT})`);
  if (PUBLIC_URL) console.log('  公网地址:', PUBLIC_URL);
  for (const u of lanUrls()) console.log('  局域网地址:', u);
});
