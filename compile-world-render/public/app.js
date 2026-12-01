/* 译世界2 前端 */
const $ = s => document.querySelector(s);
const el = (tag, cls, html) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (html != null) n.innerHTML = html;
  return n;
};
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const PROTO = {
  Chaos: { zh: '混沌', en: 'Chaos', icon: '🌀', color: '#8b5cf6' },
  Clarity: { zh: '明晰', en: 'Clarity', icon: '👁', color: '#22a7f0' },
  Corruption: { zh: '腐化', en: 'Corruption', icon: '🦠', color: '#7ea832' },
  Courage: { zh: '勇气', en: 'Courage', icon: '🛡', color: '#f08c1e' },
  Fear: { zh: '恐惧', en: 'Fear', icon: '🕷', color: '#5b6b7c' },
  Ice: { zh: '坚冰', en: 'Ice', icon: '❄', color: '#4fb9cc' },
  Luck: { zh: '幸运', en: 'Luck', icon: '🎲', color: '#d9a300' },
  Mirror: { zh: '镜像', en: 'Mirror', icon: '🪞', color: '#8792a8' },
  Peace: { zh: '和平', en: 'Peace', icon: '🕊', color: '#4f9e6a' },
  Smoke: { zh: '烟雾', en: 'Smoke', icon: '💨', color: '#6b7280' },
  Time: { zh: '时间', en: 'Time', icon: '⏳', color: '#d94f8a' },
  War: { zh: '战争', en: 'War', icon: '⚔', color: '#c9302c' }
};

const S = {
  code: '', pid: -1, token: '', view: null,
  sel: null, faceUp: true, es: null, detail: null, draftSel: false,
  targetSide: 0, lan: []
};

/* ── 网络 ── */
async function api(path, body) {
  const r = await fetch(path, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status));
  return j;
}

function connect() {
  if (S.es) S.es.close();
  const es = new EventSource(`/api/events?code=${encodeURIComponent(S.code)}&token=${S.token}`);
  let got = false;
  es.onopen = () => {
    setConn(true);
    // 某些隧道/代理会缓冲 SSE：5 秒没收到任何数据就改用轮询
    if (S.watch) clearTimeout(S.watch);
    S.watch = setTimeout(() => {
      if (!got) { try { es.close(); } catch (e) {} S.sseDead = true; }
    }, 5000);
  };
  es.onerror = () => { if (!got) setConn(false); };
  es.onmessage = ev => {
    got = true;
    S.sseDead = false;
    try {
      const msg = JSON.parse(ev.data);
      if (msg.type === 'state') { S.view = msg.view; render(); }
    } catch (e) { fatal('状态解析失败: ' + e.message); }
  };
  S.es = es;
}

function fatal(msg) {
  let b = document.getElementById('fatal');
  if (!b) {
    b = document.createElement('div');
    b.id = 'fatal';
    document.body.appendChild(b);
  }
  b.textContent = '页面错误：' + msg + ' —— 请刷新页面重试';
  b.style.display = 'block';
}

function setConn(ok) {
  const d = document.getElementById('connDot');
  if (!d) return;
  d.className = 'conn-dot ' + (ok ? 'on' : 'off');
  d.title = ok ? '已连接' : '连接已断开，正在重连…';
}

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.add('hidden'), 2600);
}

/* ── 大厅 ── */
function boot() {
  bootLobby();
}

function bootLobby() {
  const params = new URLSearchParams(location.search);
  const room = (params.get('room') || '').toUpperCase();
  if (room) { $('#joinCode').value = room; $('#lobbyHint').textContent = '已带上房间码，输入称呼即可加入'; }

  const savedName = localStorage.getItem('cx_name') || '';
  $('#createName').value = savedName;
  $('#joinName').value = savedName;

  $('#btnCreate').onclick = async () => {
    const name = $('#createName').value.trim() || '玩家1';
    localStorage.setItem('cx_name', name);
    try {
      const r = await api('/api/create', { name });
      S.code = r.code; S.pid = r.pid; S.token = r.token;
      history.replaceState(null, '', `/?room=${r.code}`);
      enterGame();
    } catch (e) { $('#lobbyHint').textContent = '创建失败：' + e.message; }
  };

  $('#btnJoin').onclick = async () => {
    const name = $('#joinName').value.trim() || '玩家2';
    const code = $('#joinCode').value.trim().toUpperCase();
    if (code.length < 3) { $('#lobbyHint').textContent = '请输入房间码'; return; }
    localStorage.setItem('cx_name', name);
    try {
      const r = await api('/api/join', { code, name });
      S.code = r.code; S.pid = r.pid; S.token = r.token;
      history.replaceState(null, '', `/?room=${r.code}`);
      enterGame();
    } catch (e) {
      $('#lobbyHint').textContent = e.message.includes('房间已满')
        ? '房间已满：如果你和房主在同一台电脑，请用无痕窗口或另一个浏览器加入。'
        : '加入失败：' + e.message;
    }
  };

  // 断线重连（座位存在 sessionStorage：同一台电脑的两个窗口互不串号）
  if (room) {
    const saved = JSON.parse(sessionStorage.getItem('cx_seat_' + room) || 'null');
    if (saved) {
      S.code = room; S.pid = saved.pid; S.token = saved.token;
      api(`/api/state?code=${room}&token=${saved.token}`).then(r => {
        S.view = r.view; enterGame();
      }).catch(() => {});
    }
  }
}

function enterGame() {
  sessionStorage.setItem('cx_seat_' + S.code, JSON.stringify({ pid: S.pid, token: S.token }));
  $('#lobby').classList.add('hidden');
  $('#game').classList.remove('hidden');
  $('#roomInfo').innerHTML = `<span id="connDot" class="conn-dot" title="连接中…"></span>房间 <b>${esc(S.code)}</b> <button class="ghost" id="btnCopy">复制邀请链接</button>`;
  $('#btnCopy').onclick = () => {
    const url = `${location.origin}/?room=${S.code}`;
    navigator.clipboard.writeText(url).then(() => toast('链接已复制：' + url)).catch(() => prompt('复制这个链接给对手：', url));
  };
  fetch('/api/config').then(r => r.json()).then(cfg => {
    S.lan = cfg.lan || [];
    const bar = document.createElement('div');
    bar.className = 'lan-hint';
    if (cfg.publicUrl) {
      bar.innerHTML = `公网地址：<code>${cfg.publicUrl}/?room=${S.code}</code>`;
      $('#statusBar').parentNode.insertBefore(bar, $('#statusBar'));
    } else if (S.lan.length) {
      bar.innerHTML = `同一局域网可用：${S.lan.map(u => `<code>${u}/?room=${S.code}</code>`).join(' ')}`;
      $('#statusBar').parentNode.insertBefore(bar, $('#statusBar'));
    }
  }).catch(() => {});
  const navRules = document.getElementById('navRules');
  const navCards = document.getElementById('navCards');
  if (navRules) navRules.href = `/rules.html?room=${encodeURIComponent(S.code)}`;
  if (navCards) navCards.href = `/cards.html?room=${encodeURIComponent(S.code)}`;
  connect();
  refreshState();
  if (S.pollTimer) clearInterval(S.pollTimer);
  S.pollTimer = setInterval(refreshState, 2000);
}

function viewKey(v) {
  const seats = v.lobby && v.lobby.seats ? v.lobby.seats.map(x => x ? (x.name + ':' + x.online) : '-').join('|') : '';
  return [
    v.stage, v.turn, v.round, v.winner,
    v.prompt ? v.prompt.id : '-',
    v.log.length,
    v.you.hand.map(c => c.id).join(','),
    v.you.values.join(','), v.opp.values.join(','),
    v.you.stacks.map(x => x.length).join(','), v.opp.stacks.map(x => x.length).join(','),
    seats
  ].join('~');
}

async function refreshState() {
  if (!S.code || !S.token) return;
  try {
    const st = await api(`/api/state?code=${encodeURIComponent(S.code)}&token=${S.token}`);
    if (!st || !st.view) return;
    setConn(true);
    if (viewKey(st.view) === S.key) return;
    S.view = st.view;
    render();
  } catch (e) {
    setConn(false);
    if (/房间不存在|座位无效/.test(e.message || '')) {
      if (S.pollTimer) clearInterval(S.pollTimer);
      fatal('房间已失效（服务器可能重启过），请刷新页面后重新创建房间');
    }
  }
}

/* ── 渲染 ── */
function render() {
  const v = S.view;
  if (!v) return;
  renderStatus(v);
  renderExit(v);
  renderLog(v);
  if (v.stage === 'draft') {
    $('#board').classList.add('hidden');
    $('#draftPane').classList.remove('hidden');
    $('#hand').innerHTML = '';
    $('#bottom').classList.add('hidden');
    renderDraft(v);
  } else if (v.stage === 'lobby') {
    $('#draftPane').classList.add('hidden');
    $('#board').classList.remove('hidden');
    $('#bottom').classList.add('hidden');
    S.sel = null; S.exitArmed = false;
    renderLobby(v);
    $('#hand').innerHTML = '';
  } else if (v.stage === 'play' || v.stage === 'over') {
    $('#draftPane').classList.add('hidden');
    $('#board').classList.remove('hidden');
    $('#bottom').classList.remove('hidden');
    renderBoard(v);
    renderHand(v);
  }
  renderPrompt(v);
  if (v.stage === 'over') renderOver(v);
}

async function voteEnd(agree) {
  try {
    await api('/api/vote-end', { code: S.code, token: S.token, agree });
    await refreshState();
    if (S.view) render();
  } catch (e) {
    toast('操作失败：' + e.message);
  }
}

function renderExit(v) {
  const slot = document.getElementById('exitSlot');
  if (!slot) return;
  const inGame = v.stage !== 'lobby';
  if (!inGame) { slot.innerHTML = ''; return; }
  const ev = v.endVote || [false, false];
  const mine = !!ev[S.pid];
  const theirs = !!ev[1 - S.pid];
  if (v.stage === 'over') { slot.innerHTML = ''; return; }
  if (mine) {
    slot.innerHTML = '<span class="exit-hint">已申请结束，等待对手…</span><button class="ghost" id="btnVoteCancel">取消申请</button>';
  } else if (theirs) {
    slot.innerHTML = '<span class="exit-hint warn">对手申请结束</span><button class="ghost" id="btnVoteYes">同意</button><button class="ghost" id="btnVoteNo">继续</button>';
  } else if (S.exitArmed) {
    slot.innerHTML = '<button class="ghost warn" id="btnExit">再点一次确认结束</button><button class="ghost" id="btnExitCancel">取消</button>';
  } else {
    slot.innerHTML = '<button class="ghost" id="btnExit">退出对局</button>';
  }
  const yes = document.getElementById('btnVoteYes');
  if (yes) yes.onclick = () => voteEnd(true);
  const no = document.getElementById('btnVoteNo');
  if (no) no.onclick = () => voteEnd(false);
  const cancel = document.getElementById('btnVoteCancel');
  if (cancel) cancel.onclick = () => voteEnd(false);
  const exit = document.getElementById('btnExit');
  if (exit) exit.onclick = () => {
    if (!S.exitArmed) { S.exitArmed = true; render(); return; }
    S.exitArmed = false;
    voteEnd(true);
  };
  const exitCancel = document.getElementById('btnExitCancel');
  if (exitCancel) exitCancel.onclick = () => { S.exitArmed = false; render(); };
}

function renderStatus(v) {
  const myTurn = v.turn === S.pid;
  const bits = [];
  if (v.stage === 'draft') {
    bits.push(`<span class="tag on">轮抽中</span>`);
    bits.push(`<span>你已选 ${v.draft ? v.draft.myPicks.length : 0}/3</span>`);
  } else if (v.stage === 'lobby') {
    bits.push(`<span class="tag">等待对手</span>`);
  } else if (v.stage === 'over') {
    bits.push(`<span class="tag gold">${v.draw ? '平局' : '对局结束'}</span>`);
  } else {
    bits.push(`<span class="tag ${myTurn ? 'on' : ''}">${myTurn ? '你的回合' : '等待 ' + esc(v.opp.name)}</span>`);
  }
  bits.push(`<span>第 ${v.round} 回合</span>`);
  bits.push(`<span class="muted">你：${esc(v.you.name)} · 对手：${esc(v.opp.name)}</span>`);
  if (v.control != null) bits.push(`<span class="tag gold">控制权：${v.control === S.pid ? '你' : esc(v.opp.name)}</span>`);
  const need = v.stage === 'play' && v.lines && v.lines.some(l => l.mine >= 10 && l.mine > l.theirs);
  if (need) bits.push(`<span class="tag gold">可编译！</span>`);
  if (v.endVote && v.stage !== 'lobby' && v.stage !== 'over') {
    if (v.endVote[1 - S.pid] && !v.endVote[S.pid]) bits.push('<span class="tag warn">对手申请结束对局</span>');
    if (v.endVote[S.pid] && !v.endVote[1 - S.pid]) bits.push('<span class="tag">已申请结束</span>');
  }
  $('#statusBar').innerHTML = bits.join('');
}

function renderLog(v) {
  const box = $('#logList');
  box.innerHTML = '';
  v.log.forEach(r => {
    const d = el('div', 'row ' + (r.kind || ''), esc(r.text));
    box.appendChild(d);
  });
  box.scrollTop = box.scrollHeight;
}

/* ── 房间大厅 ── */
function renderLobby(v) {
  const L = v.lobby || {};
  const link = `${location.origin}/?room=${S.code}`;
  const seats = [0, 1].map(i => {
    const seat = L.seats && L.seats[i];
    if (!seat) {
      return `<div class="seat empty">
        <span class="dot"></span>
        <div><b>等待玩家</b><p class="tiny muted">把邀请链接发给对手</p></div>
      </div>`;
    }
    return `<div class="seat ${seat.you ? 'you' : ''} ${seat.online ? 'online' : ''}">
      <span class="dot ${seat.online ? 'on' : ''}"></span>
      <div><b>${esc(seat.name)}${seat.you ? '（你）' : ''}</b>
      <p class="tiny muted">${seat.online ? '在线' : '已加入 · 未连接'}</p></div>
      ${seat.ready ? '<span class="ready">已准备</span>' : ''}
    </div>`;
  }).join('');

  const both = L.bothSeated != null ? L.bothSeated : !!(L.seats && L.seats[0] && L.seats[1]);
  const youReady = !!L.youReady;
  let action;
  if (!both) action = '<button class="primary" disabled>等待对手加入…</button>';
  else if (youReady) action = '<button class="ghost" id="btnReady">取消准备</button>';
  else action = '<button class="primary" id="btnReady">准备开始</button>';

  const hint = !both
    ? '对手加入后，双方各点一次「准备开始」；两人都准备好才会开局。'
    : youReady
      ? (L.allReady ? '双方已准备，正在开始…' : '你已准备，等待对手……')
      : '还需要对手也点「准备开始」——双方同意后才会开局。';

  $('#board').innerHTML = `<div class="lobby-room">
      <h2>房间 <span class="code">${esc(S.code)}</span></h2>
      <div class="seats">${seats}</div>
      <div class="lobby-actions">${action}</div>
      <p class="tiny muted" style="text-align:center">${hint}</p>
      <div class="invite">
        <code>${esc(link)}</code>
        <button class="ghost" id="btnCopyLobby">复制邀请链接</button>
      </div>
    </div>`;

  const readyBtn = document.getElementById('btnReady');
  if (readyBtn) {
    readyBtn.onclick = async () => {
      readyBtn.disabled = true;
      try {
        await api('/api/ready', { code: S.code, token: S.token, ready: !youReady });
        await refreshState();
        if (S.view) render();
      } catch (e) {
        readyBtn.disabled = false;
        toast('操作失败：' + e.message);
      }
    };
  }
  const cp = document.getElementById('btnCopyLobby');
  if (cp) {
    cp.onclick = () => navigator.clipboard.writeText(link)
      .then(() => toast('链接已复制：' + link))
      .catch(() => prompt('复制这个链接给对手：', link));
  }
}

/* ── 轮抽 ── */
function renderDraft(v) {
  const d = v.draft;
  const p = v.prompt;
  const pane = $('#draftPane');
  pane.innerHTML = '';
  const head = el('div', 'draft-status');
  head.innerHTML = p && p.kind === 'protocols'
    ? `<b style="color:var(--cyan)">轮到你选协议（从 ${d.pool.length} 个中选 1 个）</b>`
    : `<span class="muted">等待对手选择协议…</span>`;
  pane.appendChild(head);

  const grid = el('div', 'draft-grid');
  grid.style.marginTop = '12px';
  const pool = (p && p.kind === 'protocols') ? (p.pool || d.pool) : d.pool;
  // 已选走的协议也显示为灰
  const all = Object.keys(PROTO);
  all.forEach(k => {
    const pr = PROTO[k];
    const taken = !pool.includes(k);
    const card = el('div', 'draft-card ' + (taken ? 'dead' : (p && p.kind === 'protocols' ? 'pickable' : '')));
    card.style.setProperty('--c', pr.color);
    card.innerHTML = `<div class="t">${pr.icon} ${pr.zh}</div>
      <div class="e">${pr.en.toUpperCase()}</div>
      <div class="tag">${draftTag(k)}</div>
      <div class="vals">${draftVals(k)}</div>`;
    if (!taken && p && p.kind === 'protocols') {
      card.onclick = () => answer(p.id, [k]);
    }
    grid.appendChild(card);
  });
  pane.appendChild(grid);

  const side = el('div', 'draft-side');
  side.innerHTML = `<span class="draft-chip">你的协议：${d.myPicks.map(k => PROTO[k].zh).join(' / ') || '—'}</span>
    <span class="draft-chip">对手协议：${d.oppPicks.map(k => PROTO[k].zh).join(' / ') || '—'}</span>`;
  pane.appendChild(side);
}

const TAGLINE = {
  Chaos: '不可预测，小心。', Clarity: '我看得清自己的路。', Corruption: '一颗烂苹果坏一筐。',
  Courage: '逆境中的一团烈焰。', Fear: '快逃。', Ice: '冰冷、坚固、滑不留手。',
  Luck: '掷骰子吧。', Mirror: '真相的倒影。', Peace: '能安宁一刻便是一刻。',
  Smoke: '一层遮蔽视线的幕布。', Time: '从未来回到过去。', War: '战火燎原，但为了什么？'
};
function draftTag(k) { return TAGLINE[k] || ''; }
function draftVals(k) { return PROTO[k] ? '6 张指令牌 · 点数 0-6' : ''; }

/* ── 对局板 ── */
function protoEl(key, compiled, side) {
  const pr = PROTO[key] || { zh: key, icon: '?', color: '#445' };
  const n = el('div', 'proto' + (compiled ? ' compiled' : ''));
  n.style.setProperty('--c', pr.color);
  n.innerHTML = `<div class="pi">${pr.icon}</div><div class="pn">${pr.zh}</div>
    <div class="pe">${pr.en.toUpperCase()}</div>
    <div class="loading">${compiled ? '已编译' : '加载中…'}</div>
    ${compiled ? '<div class="chk">✔</div>' : ''}`;
  n.title = `${pr.zh} ${pr.en}`;
  return n;
}

function cardEl(card, small) {
  if (!card) return el('div', 'card down');
  if (!card.faceUp) {
    if (card.proto) {
      const pr = PROTO[card.proto] || { zh: card.proto, icon: '', color: '#556' };
      const n = el('div', 'card ghost');
      n.style.setProperty('--c', pr.color);
      n.innerHTML = `<div class="hd"><span class="v">2</span><span class="nm">${pr.zh}</span></div>
        <div class="txt">
          ${card.top && card.top.zh ? `<div class="sec t">${esc(card.top.zh)}</div>` : ''}
          ${card.middle && card.middle.zh ? `<div class="sec m">${esc(card.middle.zh)}</div>` : ''}
          ${card.bottom && card.bottom.zh ? `<div class="sec b">${esc(card.bottom.zh)}</div>` : ''}
        </div>
        <div class="ic">${pr.icon}</div><div class="k">背面</div>`;
      n.title = '背面朝下（点数按 2 计，不会触发技能）\n' +
        [card.top && card.top.zh, card.middle && card.middle.zh, card.bottom && card.bottom.zh].filter(Boolean).join('\n');
      n.onmouseenter = () => showDetail(card);
      return n;
    }
    const n = el('div', 'card down');
    n.title = '背面朝下的牌（点数按 2 计）';
    return n;
  }
  const pr = PROTO[card.proto] || { zh: card.proto, icon: '', color: '#556' };
  const n = el('div', 'card up');
  n.style.setProperty('--c', pr.color);
  const mid = card.middle ? card.middle.zh : '';
  n.innerHTML = `<div class="hd"><span class="v">${card.value}</span><span class="nm">${pr.zh}</span></div>
    <div class="txt">
      ${card.top && card.top.zh ? `<div class="sec t">${esc(card.top.zh)}</div>` : ''}
      ${mid ? `<div class="sec m">${esc(mid)}</div>` : ''}
      ${card.bottom && card.bottom.zh ? `<div class="sec b">${esc(card.bottom.zh)}</div>` : ''}
    </div>
    <div class="ic">${pr.icon}</div>`;
  n.title = `${pr.zh}${card.value}\n${[card.top && card.top.zh, mid, card.bottom && card.bottom.zh].filter(Boolean).join('\n')}`;
  n.onmouseenter = () => showDetail(card);
  return n;
}

function renderBoard(v) {
  const board = $('#board');
  board.innerHTML = '';
  const p = v.prompt;
  const myTurn = v.turn === S.pid;
  const chooseAction = p && p.kind === 'action' && p.id !== S.answeredPrompt && Date.now() > (S.lockUntil || 0);
  const canPlay = chooseAction && S.sel;

  for (let i = 0; i < 3; i++) {
    const line = el('div', 'line');
    const myStack = el('div', 'stack mine');
    const oppStack = el('div', 'stack opp');

    const myProto = v.you.protocols[i];
    const oppProto = v.opp.protocols[i];

    // 对手协议 + 牌堆
    line.appendChild(protoEl(oppProto ? oppProto.key : '—', oppProto && oppProto.compiled));

    (v.opp.stacks[i] || []).forEach(c => oppStack.appendChild(cardEl(c)));
    if (!v.opp.stacks[i].length) oppStack.appendChild(el('div', 'empty', '空'));
    oppStack.title = `${v.opp.name} 链路${i + 1}`;
    line.appendChild(oppStack);

    const vals = el('div', 'vals');
    const myV = v.you.values[i], opV = v.opp.values[i];
    vals.innerHTML = `<span class="theirs">${opV}</span><span class="colon">:</span><span class="mine">${myV}</span>`;
    if (myV > opV) vals.classList.add('win-mine');
    line.appendChild(vals);

    (v.you.stacks[i] || []).forEach(c => myStack.appendChild(cardEl(c)));
    if (!v.you.stacks[i].length) myStack.appendChild(el('div', 'empty', '空'));
    myStack.title = `你的链路${i + 1}`;
    line.appendChild(myStack);

    line.appendChild(protoEl(myProto ? myProto.key : '—', myProto && myProto.compiled));

    // 出牌交互
    if (canPlay) {
      const card = S.sel;
      const valid = S.faceUp
        ? (card.flags && card.flags.anyLine) || (myProto && myProto.key === card.proto)
        : true;
      if (valid) {
        line.classList.add('drop-ok');
        line.onclick = () => playCard(card.id, i, S.faceUp);
      } else line.classList.add('drop-no');
    }
    board.appendChild(line);
  }
}

function renderHand(v) {
  const hand = $('#hand');
  hand.innerHTML = '';
  const p = v.prompt;
  const chooseAction = p && p.kind === 'action' && p.id !== S.answeredPrompt && Date.now() > (S.lockUntil || 0);
  $('#handTitle').textContent = p && p.kind === 'action' && p.id === S.answeredPrompt
    ? '已提交，等待对手…'
    : `手牌 ${v.you.hand.length}/5`;
  $('#btnFace').textContent = S.faceUp ? '正面打出' : '背面打出';
  $('#btnFace').classList.toggle('on', S.faceUp);
  $('#btnRefresh').disabled = !chooseAction || !p.canRefresh;

  v.you.hand.forEach(c => {
    const n = cardEl(c);
    if (chooseAction) {
      n.classList.add('playable');
      n.onclick = e => {
        e.stopPropagation();
        if (S.sel && S.sel.id === c.id) { S.sel = null; }
        else { S.sel = c; showDetail(c); }
        renderHand(v);
        renderBoard(v);
      };
      if (S.sel && S.sel.id === c.id) n.classList.add('sel');
    }
    hand.appendChild(n);
  });

  $('#btnRefresh').onclick = async () => {
    if (!p || p.kind !== 'action') return;
    await answer(p.id, { type: 'refresh' });
  };
  $('#btnFace').onclick = () => {
    S.faceUp = !S.faceUp;
    renderHand(v);
    renderBoard(v);
  };

  // 腐化 0 一类「可打到对手侧」的牌
  const oldSide = document.getElementById('btnSide');
  if (oldSide) oldSide.remove();
  if (S.sel && S.sel.flags && S.sel.flags.anySide && S.faceUp) {
    const b = el('button', 'ghost' + (S.targetSide === 1 ? ' on' : ''), S.targetSide === 1 ? '打到对手侧' : '打到自己侧');
    b.id = 'btnSide';
    b.onclick = () => { S.targetSide = S.targetSide === 1 ? 0 : 1; renderHand(S.view); renderBoard(S.view); };
    $('.hand-tools').appendChild(b);
  } else {
    S.targetSide = 0;
  }
}

async function playCard(cardId, line, faceUp) {
  const p = S.view.prompt;
  if (!p || p.kind !== 'action') return;
  const card = S.sel;
  const payload = { type: 'play', cardId, line, faceUp };
  if (faceUp && card && card.flags && card.flags.anySide) payload.side = S.targetSide;
  S.sel = null;
  await answer(p.id, payload);
}

function showDetail(card) {
  S.detail = card;
  const d = $('#detail');
  if (!card) { d.innerHTML = '<p class="muted">把鼠标移到牌上查看全文。</p>'; return; }
  const pr = PROTO[card.proto] || { zh: card.proto };
  d.innerHTML = `<div class="big">${pr.zh}${card.value}${card.faceUp ? '' : '（背面）'}</div>
    ${card.faceUp ? '' : '<div class="row"><div class="lab">状态</div>背面朝下：场上点数按 2 计，技能不生效；你可以查看它的内容。</div>'}
    ${card.top && card.top.zh ? `<div class="row"><div class="lab">持续 / 触发（上方）</div>${esc(card.top.zh)}</div>` : ''}
    ${card.middle && card.middle.zh ? `<div class="row"><div class="lab">打出 / 翻开（中间）</div>${esc(card.middle.zh)}</div>` : ''}
    ${card.bottom && card.bottom.zh ? `<div class="row"><div class="lab">辅助（下方）</div>${esc(card.bottom.zh)}</div>` : ''}
    <div class="rule">编译需要本链路点数 ≥10 且高于对手。编译时双方该链路所有牌进弃牌堆，协议翻至“已编译”。先翻完 3 个协议者获胜。</div>`;
}

/* ── 弹窗 ── */
let modalState = null;
function renderPrompt(v) {
  const p = v.prompt;
  if (!p) { $('#modal').classList.add('hidden'); modalState = null; return; }
  if (p.kind === 'action') { $('#modal').classList.add('hidden'); modalState = null; return; }
  if (p.kind === 'protocols') { $('#modal').classList.add('hidden'); return; }

  const box = $('#modal');
  box.classList.remove('hidden');
  const title = { cards: '选择卡牌', choice: '做出选择', number: '选择数字', reorder: '调整顺序' }[p.kind] || '请选择';
  $('#modalTitle').textContent = p.promptZh || title;
  $('#modalDesc').textContent = p.kind === 'cards'
    ? `需要选择 ${p.count || 1} 张${p.optional ? '（可以跳过）' : ''}`
    : (p.kind === 'reorder' ? '调整为你想要的顺序后确认' : '');
  const body = $('#modalBody');
  const foot = $('#modalFoot');
  body.innerHTML = ''; foot.innerHTML = '';

  if (p.kind === 'cards' && p.cards && p.cards.length) {
    const multi = (p.count || 1) > 1;
    const chosen = new Set();
    const grid = el('div', 'pick-grid');
    const byId = {};
    p.cards.forEach(c => { byId[c.id] = c; });
    (p.options || []).forEach(o => {
      const card = byId[o.value] || { id: o.value, faceUp: false };
      const n = cardEl(card);
      n.classList.add('pick-card');
      n.title = o.label;
      n.onclick = async () => {
        if (multi) {
          const max = p.count || 99;
          if (chosen.has(o.value)) { chosen.delete(o.value); n.classList.remove('sel'); }
          else if (chosen.size < max) { chosen.add(o.value); n.classList.add('sel'); }
          if (chosen.size === max) await answer(p.id, Array.from(chosen));
        } else {
          await answer(p.id, [o.value]);
        }
      };
      grid.appendChild(n);
    });
    body.appendChild(grid);
    if (multi || p.optional) {
      const ok = el('button', 'primary', '确认');
      ok.style.width = 'auto';
      ok.onclick = () => answer(p.id, Array.from(chosen));
      foot.appendChild(ok);
      if (p.optional) {
        const skip = el('button', 'ghost', '跳过');
        skip.onclick = () => answer(p.id, []);
        foot.appendChild(skip);
      }
    }
  } else if (p.kind === 'cards' || p.kind === 'choice' || p.kind === 'number') {
    const multi = p.kind === 'cards' && (p.count || 1) > 1;
    const chosen = new Set();
    const opts = el('div', 'opts');
    (p.options || []).forEach(o => {
      const b = el('button', 'opt', esc(o.label));
      b.onclick = async () => {
        if (p.kind !== 'cards') { await answer(p.id, o.value); return; }
        if (multi) {
          const max = p.count || 99;
          if (chosen.has(o.value)) { chosen.delete(o.value); b.classList.remove('sel'); }
          else if (chosen.size < max) { chosen.add(o.value); b.classList.add('sel'); }
          if (chosen.size === max) { await answer(p.id, Array.from(chosen)); }
        } else {
          await answer(p.id, [o.value]);
        }
      };
      opts.appendChild(b);
    });
    body.appendChild(opts);
    if (multi || p.optional) {
      const ok = el('button', 'primary', '确认');
      ok.style.width = 'auto';
      ok.onclick = () => answer(p.id, Array.from(chosen));
      foot.appendChild(ok);
      if (p.optional) {
        const skip = el('button', 'ghost', '跳过');
        skip.onclick = () => answer(p.id, []);
        foot.appendChild(skip);
      }
    }
  } else if (p.kind === 'reorder') {
    const cur = (p.current || []).slice();
    const list = el('div');
    const draw = () => {
      list.innerHTML = '';
      cur.forEach((k, i) => {
        const row = el('div', 'reorder-row');
        row.innerHTML = `<span class="k">${PROTO[k] ? PROTO[k].zh : k}</span>`;
        const up = el('button', '', '↑'), down = el('button', '', '↓');
        up.onclick = () => { if (i > 0) { [cur[i - 1], cur[i]] = [cur[i], cur[i - 1]]; draw(); } };
        down.onclick = () => { if (i < cur.length - 1) { [cur[i + 1], cur[i]] = [cur[i], cur[i + 1]]; draw(); } };
        row.appendChild(up); row.appendChild(down);
        list.appendChild(row);
      });
    };
    draw();
    body.appendChild(list);
    const ok = el('button', 'primary', '确认顺序');
    ok.style.width = 'auto';
    ok.onclick = () => answer(p.id, cur);
    foot.appendChild(ok);
  }
}

async function answer(promptId, value) {
  try {
    S.answeredPrompt = promptId;
    S.lockUntil = Date.now() + 1500;
    await api('/api/answer', { code: S.code, token: S.token, promptId, value });
    $('#modal').classList.add('hidden');
    S.sel = null;
    if (value && value.type === 'refresh') toast('已刷新，本回合结束，轮到对手');
  } catch (e) { toast('操作失败：' + e.message); }
}

function showToastFromPrompt(v) {
  if (v.prompt && v.prompt.kind === 'action' && v.prompt.errors && v.prompt.errors.length) {
    const msg = v.prompt.errors[0];
    if (msg !== showToastFromPrompt._last) { showToastFromPrompt._last = msg; toast(msg); }
  } else {
    showToastFromPrompt._last = null;
  }
}

function renderOver(v) {
  $('#modal').classList.add('hidden');
  $('#board').style.position = 'relative';
  const old = $('#overLayer');
  if (old) old.remove();
  const layer = el('div', 'overlay-card');
  layer.id = 'overLayer';
  const win = v.winner === S.pid;
  const title = v.draw ? '平局' : (win ? '你赢了' : '你输了');
  const desc = v.draw ? '回合数达到上限，双方都没能完成全部编译。'
    : (win ? '三个协议全部编译完成，现实被重写。' : esc(v.opp.name) + ' 先完成了全部编译。');
  layer.innerHTML = `<div class="inner">
      <h2>${title}</h2>
      <p class="muted">${desc}</p>
      <button class="ghost" id="btnAgain" style="margin-top:14px">回到大厅</button>
    </div>`;
  $('#board').appendChild(layer);
  $('#btnAgain').onclick = async () => {
    try { await api('/api/restart', { code: S.code, token: S.token }); layer.remove(); }
    catch (e) { toast(e.message); }
  };
}

/* 渲染节流：SSE 更新频繁时合并 */
let renderTimer = null;
function scheduleRender() {
  if (renderTimer) return;
  renderTimer = requestAnimationFrame(() => { renderTimer = null; render(); });
}

const _render = render;
render = function () {
  const v = S.view;
  if (!v) return;
  try {
    S.key = viewKey(v);
    _render();
    showToastFromPrompt(v);
  } catch (e) {
    fatal(e && e.message ? e.message : String(e));
  }
};

boot();

if (typeof window !== 'undefined' && window.addEventListener) { window.addEventListener('error', function (e) { fatal(e.message || '未知错误'); }); }
