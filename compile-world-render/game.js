/* 译世界2 引擎 v2：轮抽 → 对局 → 编译 → 胜负 */
const { PROTOCOLS, BY_PROTOCOL, CARD_BY_KEY } = require('./data');

const LINES = [0, 1, 2];
const HAND_LIMIT = 5;
const THRESHOLD = 10;

const shuffle = a => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const rnd = n => Math.floor(Math.random() * n);
const other = p => 1 - p;
const keyOf = cid => cid.split('|')[0];

const defOf = cid => CARD_BY_KEY[keyOf(cid)];
const nameOf = (g, cid) => {
  const d = defOf(cid);
  return PROTOCOLS[d.p].zh + d.v;
};
const isCovered = (g, pid, line, idx) => idx < g.P[pid].stacks[line].length - 1;


function log(g, text, kind) {
  g.log.push({ text, kind: kind || 'info', turn: g.turn, at: Date.now() });
  if (g.log.length > 400) g.log.splice(0, g.log.length - 400);
  if (g.io && g.io.onLog) g.io.onLog();
}

function makePlayer(name) {
  return { name, protocols: [], deck: [], hand: [], trash: [], stacks: [[], [], []] };
}

function createGame(names) {
  return {
    stage: 'lobby', P: [makePlayer(names[0] || '玩家1'), makePlayer(names[1] || '玩家2')],
    cards: {}, draft: null, turn: 0, round: 1, control: null,
    log: [], prompt: null, winner: null, reveals: {}, trigDepth: 0
  };
}

/* ───────── 查询 ───────── */
function hasPassive(g, pid, passive) {
  for (const line of LINES) {
    for (const cid of g.P[pid].stacks[line]) {
      const c = g.cards[cid];
      if (!c.faceUp) continue;
      const def = defOf(cid);
      if (def && def.passive === passive) return line;
    }
  }
  return -1;
}

function lineValue(g, pid, line) {
  const st = g.P[pid].stacks[line];
  let v = 0;
  for (const cid of st) v += g.cards[cid].faceUp ? g.cards[cid].value : 2;
  for (const cid of st) {
    const c = g.cards[cid];
    if (!c.faceUp) continue;
    const def = defOf(cid);
    if (!def) continue;
    if (def.passive === 'clarity0') v += g.P[pid].hand.length;
    if (def.passive === 'mirror0') v += g.P[other(pid)].stacks[line].length;
    if (def.passive === 'smoke2') v += st.filter(x => !g.cards[x].faceUp).length;
  }
  return Math.max(0, v);
}

const higherLines = (g, pid) => LINES.filter(l => lineValue(g, pid, l) > lineValue(g, other(pid), l)).length;

function checkWin(g) {
  for (const pid of [0, 1]) {
    if (g.P[pid].protocols.length === 3 && g.P[pid].protocols.every(p => p.compiled)) {
      g.winner = pid;
      log(g, `🏆 ${g.P[pid].name} 编译完成全部 3 个协议 —— 获得胜利！`, 'win');
      return true;
    }
  }
  return false;
}

/* ───────── 抽 / 弃 / 移 ───────── */
async function reshuffle(g, pid, why) {
  if (!g.P[pid].trash.length) return false;
  g.P[pid].deck = shuffle(g.P[pid].deck.concat(g.P[pid].trash));
  g.P[pid].trash = [];
  log(g, `${g.P[pid].name} 把弃牌堆洗回牌库${why ? '（' + why + '）' : ''}`);
  await fireTrigger(g, 'selfShuffle', pid);
  return true;
}

async function drawCards(g, pid, n, opts = {}) {
  const drawn = [];
  for (let i = 0; i < n; i++) {
    if (hasPassive(g, pid, 'ice6') >= 0 && g.P[pid].hand.length > 0) {
      log(g, `${g.P[pid].name} 受「坚冰 6」限制：手中有牌不能抽牌`);
      break;
    }
    if (!g.P[pid].deck.length && !(await reshuffle(g, pid))) break;
    if (!g.P[pid].deck.length) break;
    const cid = g.P[pid].deck.pop();
    g.P[pid].hand.push(cid);
    drawn.push(cid);
  }
  if (drawn.length) log(g, `${g.P[pid].name} 抽了 ${drawn.length} 张牌`);
  if (!opts.skipTrigger) await fireTrigger(g, 'oppDraw', pid);
  return drawn;
}

async function discardCards(g, pid, cids) {
  let n = 0;
  for (const cid of cids) {
    const i = g.P[pid].hand.indexOf(cid);
    if (i >= 0) { g.P[pid].hand.splice(i, 1); g.P[pid].trash.push(cid); n++; }
  }
  if (!n) return;
  log(g, `${g.P[pid].name} 弃了 ${n} 张牌`);
  await fireTrigger(g, 'selfDiscard', pid);
  if (g.turn !== pid) await fireTrigger(g, 'selfDiscardOnOppTurn', pid);
  await fireTrigger(g, 'oppDiscard', pid);
}

function trashCard(g, cid) {
  const owner = g.cards[cid].owner;
  g.P[owner].trash.push(cid);
}

async function removeFromStack(g, pid, line, idx) {
  const st = g.P[pid].stacks[line];
  if (idx < 0 || idx >= st.length) return null;
  const wasTop = idx === st.length - 1;
  const [cid] = st.splice(idx, 1);
  if (wasTop) await maybeUncover(g, pid, line);
  return cid;
}

async function maybeUncover(g, pid, line) {
  const st = g.P[pid].stacks[line];
  if (!st.length) return;
  const cid = st[st.length - 1];
  const c = g.cards[cid];
  if (!c.faceUp) return;
  const def = defOf(cid);
  if (!def || !def.play || !def.play.length) return;
  const fearOwner = other(pid);
  if (hasPassive(g, fearOwner, 'fear0') >= 0 && g.turn === fearOwner) {
    log(g, `「恐惧 0」压制：露出的牌不结算中间指令`);
    return;
  }
  log(g, `露出：${g.P[pid].name} 链路${line + 1}「${nameOf(g, cid)}」结算中间指令`);
  await runOps(g, { p: c.owner, line, card: def, cardId: cid }, def.play);
}

async function placeCard(g, pid, line, cid, faceUp) {
  const st = g.P[pid].stacks[line];
  if (st.length) {
    const belowId = st[st.length - 1];
    const below = g.cards[belowId];
    if (below.faceUp) {
      const bdef = defOf(belowId);
      if (bdef.cover && bdef.cover.length) {
        log(g, `「${nameOf(g, belowId)}」被遮盖前的效果`);
        await runOps(g, { p: below.owner, line, card: bdef, cardId: belowId }, bdef.cover);
      }
    }
  }
  g.cards[cid].faceUp = faceUp;
  st.push(cid);
  const ownerName = g.P[g.cards[cid].owner].name;
  if (faceUp) log(g, `${ownerName} 将「${nameOf(g, cid)}」打到链路${line + 1}（点数 ${g.cards[cid].value}）`);
  else log(g, `${ownerName} 在链路${line + 1} 面朝下打出 1 张牌（点数 2）`);
}

async function flipCard(g, cid, opts = {}) {
  const loc = findLoc(g, cid);
  if (!loc) return;
  const c = g.cards[cid];
  const def = defOf(cid);
  if (def.flags && def.flags.noFlip) { log(g, `「${nameOf(g, cid)}」不能被翻面`); return; }
  c.faceUp = !c.faceUp;
  log(g, `${g.P[loc.owner].name} 链路${loc.line + 1} 的「${nameOf(g, cid)}」被翻面（${c.faceUp ? '正面' : '背面'}）`);
  if (c.faceUp && !opts.ignoreMiddle && def.play && def.play.length) {
    await runOps(g, { p: c.owner, line: loc.line, card: def, cardId: cid }, def.play);
  }
}

function findLoc(g, cid) {
  for (const pid of [0, 1]) for (const line of LINES) {
    const i = g.P[pid].stacks[line].indexOf(cid);
    if (i >= 0) return { owner: pid, line, idx: i };
  }
  return null;
}

async function shiftCardTo(g, ctx, cid, line) {
  const loc = findLoc(g, cid);
  if (!loc || loc.line === line) return;
  const p = loc.owner;
  const c = g.cards[cid];
  g.P[p].stacks[loc.line].splice(loc.idx, 1);
  log(g, `移动：${g.P[p].name} 链路${loc.line + 1} → 链路${line + 1}`);
  await maybeUncover(g, p, loc.line);
  await placeCard(g, p, line, cid, c.faceUp);
}

async function shiftCard(g, ctx, cid) {
  const loc = findLoc(g, cid);
  if (!loc) return;
  const line = await pickLine(g, ctx, LINES.filter(l => l !== loc.line), '移动到哪条链路');
  await shiftCardTo(g, ctx, cid, line);
}

async function returnCardToHand(g, pid, line, idx) {
  const st = g.P[pid].stacks[line];
  if (idx < 0 || idx >= st.length) return;
  const wasTop = idx === st.length - 1;
  const [cid] = st.splice(idx, 1);
  const x = findPassiveOwner(g, 'corruption1');
  if (x >= 0 && pid === other(x)) {
    g.P[pid].deck.push(cid);
    log(g, `「腐化 1」替代：该牌面朝下置于 ${g.P[pid].name} 牌库顶，不进入手牌`);
  } else {
    g.P[pid].hand.push(cid);
    log(g, `归还：1 张牌进入 ${g.P[pid].name} 的手牌`);
  }
  if (wasTop) await maybeUncover(g, pid, line);
}

function findPassiveOwner(g, passive) {
  for (const p of [0, 1]) if (hasPassive(g, p, passive) >= 0) return p;
  return -1;
}

/* ───────── 触发 ───────── */
async function fireTrigger(g, event, actor) {
  if (g.trigDepth > 6) return;
  g.trigDepth++;
  try {
    const selfEvents = ['selfDiscard', 'selfRefresh', 'selfShuffle', 'selfDiscardOnOppTurn'];
    const oppEvents = ['oppDraw', 'oppDiscard', 'oppRefresh', 'oppCompile'];
    const hits = [];
    for (const pid of [0, 1]) for (const line of LINES) {
      const st = g.P[pid].stacks[line];
      for (let idx = 0; idx < st.length; idx++) {
        const cid = st[idx];
        const c = g.cards[cid];
        if (!c.faceUp) continue;
        const def = defOf(cid);
        if (!def || !def.trig) continue;
        for (const t of def.trig) {
          if (t.on !== event) continue;
          if (selfEvents.includes(event) && pid !== actor) continue;
          if (oppEvents.includes(event) && pid === actor) continue;
          if (event === 'oppPlayInThisLine') {
            if (pid === actor) continue;
            if (t.line !== undefined && t.line !== line) continue;
          }
          hits.push({ pid, line, cid, def, ops: t.ops, selfTriggered: pid === actor });
        }
      }
    }
    for (const h of hits) {
      log(g, `触发「${nameOf(g, h.cid)}」的持续效果`);
      await runOps(g, { p: h.pid, line: h.line, card: h.def, cardId: h.cid }, h.ops);
    }
  } finally { g.trigDepth--; }
}

/* ───────── 选择 ───────── */
function candidates(g, ctx, sel) {
  const p = ctx.p, res = [];
  for (const s of [p, other(p)]) {
    if (sel.side === 'self' && s !== p) continue;
    if (sel.side === 'opp' && s === p) continue;
    for (const l of LINES) {
      if (sel.line === 'this' && l !== ctx.line) continue;
      if (typeof sel.line === 'number' && l !== sel.line) continue;
      const st = g.P[s].stacks[l];
      st.forEach((cid, idx) => {
        const c = g.cards[cid];
        const covered = idx < st.length - 1;
        if (sel.face === 'up' && !c.faceUp) return;
        if (sel.face === 'down' && c.faceUp) return;
        const covRule = sel.covered === undefined ? false : sel.covered;
        if (covRule === true && !covered) return;
        if (covRule === false && covered) return;
        if (sel.excludeThis && ctx.cardId && cid === ctx.cardId) return;
        if (sel.valueEq != null && c.value !== sel.valueEq) return;
        if (sel.where === 'oppHigherLine' && !(lineValue(g, s, l) > lineValue(g, ctx.p, l))) return;
        res.push({ owner: s, line: l, idx, id: cid });
      });
    }
  }
  return res;
}

function cardLabel(g, o) {
  const c = g.cards[o.id];
  return `${nameOf(g, o.id)} · ${g.P[o.owner].name}链路${o.line + 1}${c.faceUp ? '' : '（背面）'}`;
}

async function pickCards(g, ctx, sel, o) {
  const cand = candidates(g, ctx, sel);
  const count = o.count != null ? o.count : 1;
  if (!cand.length) { log(g, `${o.promptZh || '选择'}：没有合法目标`); return []; }
  if (!o.optional && cand.length <= count) {
    log(g, `${o.promptZh || '自动选择'}：${cand.map(c => cardLabel(g, c)).join('、')}`);
    return cand.map(c => c.id);
  }
  const ans = await g.ask({
    for: ctx.p, kind: 'cards', promptZh: o.promptZh || '选择场上的牌',
    options: cand.map(c => ({ value: c.id, label: cardLabel(g, c) })),
    cards: cand.map(c => cardView(g, c.id, g.cards[c.id].faceUp || c.owner === ctx.p)),
    count, optional: !!o.optional
  });
  let ids = Array.isArray(ans) ? ans : (ans ? [ans] : []);
  ids = ids.filter(id => cand.some(c => c.id === id)).slice(0, count);
  if (!o.optional && !ids.length) ids = cand.slice(0, count).map(c => c.id);
  return ids;
}

const pickOne = async (g, ctx, sel, o) => (await pickCards(g, ctx, sel, Object.assign({ count: 1 }, o)))[0] || null;

async function pickLine(g, ctx, lines, promptZh) {
  if (!lines.length) return 0;
  if (lines.length === 1) return lines[0];
  const ans = await g.ask({
    for: ctx.p, kind: 'choice', promptZh,
    options: lines.map(l => ({ value: l, label: `链路 ${l + 1}` }))
  });
  return lines.includes(Number(ans)) ? Number(ans) : lines[0];
}

async function confirm(g, ctx, promptZh) {
  const ans = await g.ask({
    for: ctx.p, kind: 'choice', promptZh,
    options: [{ value: 1, label: '是，结算' }, { value: 0, label: '否，跳过' }]
  });
  return Number(ans) === 1;
}

async function pickFromHand(g, pid, n, promptZh, optional) {
  if (!g.P[pid].hand.length) return [];
  if (!optional && g.P[pid].hand.length <= n) return g.P[pid].hand.slice();
  const ans = await g.ask({
    for: pid, kind: 'cards', promptZh: promptZh || '选择手牌',
    options: g.P[pid].hand.map(cid => ({ value: cid, label: nameOf(g, cid) })),
    cards: g.P[pid].hand.map(cid => cardView(g, cid, true)),
    count: n, optional: !!optional, hand: true
  });
  let ids = Array.isArray(ans) ? ans : (ans ? [ans] : []);
  return ids.filter(id => g.P[pid].hand.includes(id)).slice(0, n);
}

/* ───────── 解释器 ───────── */
async function runOps(g, ctx, ops) {
  if (!ops) return;
  for (const op of ops) { await runOp(g, ctx, op); }
}

async function runOp(g, ctx, op) {
  const tag = op[0], p = ctx.p;
  switch (tag) {
    /* 基础 */
    case 'draw': await drawCards(g, p, op[1]); break;
    case 'drawOpp': {
      const t = other(p);
      for (let i = 0; i < op[1]; i++) {
        if (!g.P[t].deck.length) await reshuffle(g, t);
        if (!g.P[t].deck.length) break;
        const cid = g.P[t].deck.pop();
        g.P[p].hand.push(cid);
        log(g, `${g.P[p].name} 从对手牌库顶抽走 1 张牌（获得所有权）`);
      }
      await fireTrigger(g, 'oppDraw', t);
      break;
    }
    case 'oppDrawsMine': {
      for (let i = 0; i < op[1]; i++) {
        if (!g.P[p].deck.length) await reshuffle(g, p);
        if (!g.P[p].deck.length) break;
        const cid = g.P[p].deck.pop();
        g.P[other(p)].hand.push(cid);
        log(g, `${g.P[other(p)].name} 从对手牌库顶抽走 1 张牌（获得所有权）`);
      }
      await fireTrigger(g, 'oppDraw', p);
      break;
    }
    case 'discard': {
      const ids = await pickFromHand(g, p, op[1], `你弃 ${op[1]} 张牌`);
      if (ids.length) await discardCards(g, p, ids);
      break;
    }
    case 'discardAny': {
      const ids = await pickFromHand(g, p, 99, '弃任意张牌（可不弃）', true);
      if (ids.length) await discardCards(g, p, ids);
      break;
    }
    case 'discardHand': {
      if (g.P[p].hand.length) await discardCards(g, p, g.P[p].hand.slice());
      break;
    }
    case 'bothDiscardHand':
      await discardCards(g, 0, g.P[0].hand.slice());
      await discardCards(g, 1, g.P[1].hand.slice());
      break;
    case 'discardHandThenDraw': {
      const n = g.P[p].hand.length;
      if (n) await discardCards(g, p, g.P[p].hand.slice());
      if (n) await drawCards(g, p, n);
      break;
    }
    case 'oppDiscard': {
      const t = other(p);
      const ids = await pickFromHand(g, t, op[1], `对手的效果：你弃 ${op[1]} 张牌`);
      if (ids.length) await discardCards(g, t, ids);
      break;
    }
    case 'oppDiscardRandom': {
      const t = other(p), ids = [];
      for (let i = 0; i < op[1] && g.P[t].hand.length; i++) ids.push(g.P[t].hand[rnd(g.P[t].hand.length)]);
      if (ids.length) await discardCards(g, t, ids);
      break;
    }
    case 'oppDiscardHand': {
      const t = other(p);
      if (g.P[t].hand.length) await discardCards(g, t, g.P[t].hand.slice());
      break;
    }
    case 'oppDiscardHandDrawMinus1': {
      const t = other(p), n = g.P[t].hand.length;
      if (n) await discardCards(g, t, g.P[t].hand.slice());
      if (n - 1 > 0) await drawCards(g, t, n - 1);
      break;
    }
    case 'discardTopDeck': {
      for (let i = 0; i < op[1]; i++) {
        if (!g.P[p].deck.length) await reshuffle(g, p);
        if (!g.P[p].deck.length) break;
        g.P[p].trash.push(g.P[p].deck.pop());
        log(g, `${g.P[p].name} 弃掉牌库顶 1 张牌`);
      }
      break;
    }
    case 'discardDeck': {
      const n = g.P[p].deck.length;
      g.P[p].trash.push(...g.P[p].deck);
      g.P[p].deck = [];
      log(g, `${g.P[p].name} 弃掉整个牌库（${n} 张）`);
      break;
    }
    case 'delete': {
      const ids = await pickCards(g, ctx, op[1], { promptZh: op[2] || '选择要删除的牌' });
      for (const id of ids) { const l = findLoc(g, id); if (l) { const c = await removeFromStack(g, l.owner, l.line, l.idx); if (c) trashCard(g, c); } }
      break;
    }
    case 'flip': {
      const ids = await pickCards(g, ctx, op[1], { promptZh: op[2] || '选择要翻面的牌' });
      for (const id of ids) await flipCard(g, id);
      ctx.last = ids[ids.length - 1] || null;
      break;
    }
    case 'shift': {
      const ids = await pickCards(g, ctx, op[1], { promptZh: op[2] || '选择要移动的牌' });
      for (const id of ids) await shiftCard(g, ctx, id);
      ctx.last = ids[ids.length - 1] || null;
      break;
    }
    case 'return': {
      const ids = await pickCards(g, ctx, op[1], { promptZh: op[2] || '选择要归还的牌' });
      for (const id of ids) { const l = findLoc(g, id); if (l) await returnCardToHand(g, l.owner, l.line, l.idx); }
      break;
    }
    case 'playDown': {
      for (let i = 0; i < op[1]; i++) {
        if (!g.P[p].hand.length) break;
        const ids = await pickFromHand(g, p, 1, '面朝下打出 1 张牌');
        if (!ids.length) break;
        const line = await pickLine(g, ctx, LINES, '选择面朝下打出的链路');
        await removeFromHand(g, p, ids[0]);
        await placeCard(g, p, line, ids[0], false);
        await fireTrigger(g, 'oppPlayInThisLine', p);
      }
      break;
    }
    case 'playDownInLineWithDown': {
      await playDownWithCondition(g, ctx, l => g.P[p].stacks[l].some(cid => !g.cards[cid].faceUp));
      break;
    }
    case 'playTopDown': {
      for (let i = 0; i < op[1]; i++) {
        if (!g.P[p].deck.length) await reshuffle(g, p);
        if (!g.P[p].deck.length) break;
        const line = await pickLine(g, ctx, LINES, '选择面朝下打出的链路');
        if (!g.P[p].deck.length) break;
        const cid = g.P[p].deck.pop();
        await placeCard(g, p, line, cid, false);
        await fireTrigger(g, 'oppPlayInThisLine', p);
      }
      break;
    }
    case 'playTopDownInLinesWithDown': {
      const lines = LINES.filter(l => g.P[p].stacks[l].some(cid => !g.cards[cid].faceUp));
      if (!lines.length) { log(g, '没有含面朝下牌的链路'); break; }
      for (const line of lines) {
        if (!g.P[p].deck.length) await reshuffle(g, p);
        if (!g.P[p].deck.length) break;
        const cid = g.P[p].deck.pop();
        await placeCard(g, p, line, cid, false);
        await fireTrigger(g, 'oppPlayInThisLine', p);
      }
      break;
    }
    case 'luckFlipTopDown': {
      if (!g.P[p].deck.length) await reshuffle(g, p);
      if (!g.P[p].deck.length) break;
      const line = await pickLine(g, ctx, LINES, '选择面朝下打出的链路');
      if (!g.P[p].deck.length) break;
      const cid = g.P[p].deck.pop();
      await placeCard(g, p, line, cid, false);
      log(g, '翻面该牌（忽略其中间指令）');
      await flipCard(g, cid, { ignoreMiddle: true });
      break;
    }
    case 'revealHand': {
      const t = op[1] === 'self' ? p : other(p);
      log(g, `${g.P[t].name} 展示手牌：${g.P[t].hand.map(c => nameOf(g, c)).join('、') || '（空）'}`);
      g.reveals[t] = { hand: g.P[t].hand.slice(), at: Date.now() };
      break;
    }
    case 'revealDeck': {
      log(g, `${g.P[p].name} 展示牌库：${g.P[p].deck.map(c => nameOf(g, c)).join('、') || '（空）'}`);
      g.reveals[p] = { deck: g.P[p].deck.slice(), at: Date.now() };
      break;
    }
    case 'revealTopDeck': {
      if (!g.P[p].deck.length) await reshuffle(g, p);
      if (!g.P[p].deck.length) break;
      const cid = g.P[p].deck[g.P[p].deck.length - 1];
      log(g, `${g.P[p].name} 展示牌库顶：${nameOf(g, cid)}`);
      g.reveals[p] = { top: cid, at: Date.now() };
      break;
    }
    case 'shuffleDeck':
      g.P[p].deck = shuffle(g.P[p].deck);
      log(g, `${g.P[p].name} 洗牌`);
      await fireTrigger(g, 'selfShuffle', p);
      break;
    case 'shuffleTrash': await reshuffle(g, p); break;
    case 'rearrange': await rearrange(g, ctx, op[1]); break;
    case 'swapStacks': {
      const a = await pickLine(g, ctx, LINES, '选择第一个堆叠');
      const rest = LINES.filter(l => l !== a);
      const b = await pickLine(g, ctx, rest, '选择第二个堆叠');
      const t = g.P[p].stacks[a]; g.P[p].stacks[a] = g.P[p].stacks[b]; g.P[p].stacks[b] = t;
      log(g, `${g.P[p].name} 交换了链路${a + 1} 与链路${b + 1} 的整叠牌`);
      break;
    }
    case 'playFromTrash': {
      if (!g.P[p].trash.length) { log(g, '弃牌堆为空'); break; }
      const cid = await g.ask({
        for: p, kind: 'choice', promptZh: '从弃牌堆选择 1 张牌打出',
        options: g.P[p].trash.map(c => ({ value: c, label: nameOf(g, c) }))
      });
      if (!g.P[p].trash.includes(cid)) break;
      g.P[p].trash.splice(g.P[p].trash.indexOf(cid), 1);
      await playChosenCard(g, p, cid, ctx);
      break;
    }
    case 'trashToDownOtherLine': {
      if (!g.P[p].trash.length) { log(g, '弃牌堆为空'); break; }
      const cid = await g.ask({
        for: p, kind: 'choice', promptZh: '从弃牌堆展示 1 张牌',
        options: g.P[p].trash.map(c => ({ value: c, label: nameOf(g, c) }))
      });
      if (!g.P[p].trash.includes(cid)) break;
      g.P[p].trash.splice(g.P[p].trash.indexOf(cid), 1);
      const line = await pickLine(g, ctx, LINES.filter(l => l !== ctx.line), '选择另一条链路（面朝下）');
      await placeCard(g, p, line, cid, false);
      break;
    }
    case 'refresh': await doRefresh(g, p); break;
    case 'may': {
      if (await confirm(g, ctx, op[2] || '是否结算这个可选效果？')) await runOps(g, ctx, op[1]);
      break;
    }
    case 'if': {
      if (typeof op[1] === 'function' ? op[1](g, ctx) : true) await runOps(g, ctx, op[2]);
      else if (op[3]) await runOps(g, ctx, op[3]);
      break;
    }
    case 'log': log(g, op[1]); break;
    /* 具名 */
    case 'flipEachLineCovered': {
      for (const line of LINES) {
        const ids = await pickCards(g, ctx, { side: 'any', line, covered: true },
          { promptZh: `链路 ${line + 1}：选择 1 张被遮盖的牌翻面` });
        for (const id of ids) await flipCard(g, id);
      }
      break;
    }
    case 'mayFlipThis': if (ctx.cardId && await confirm(g, ctx, '是否翻面此牌？')) await flipCard(g, ctx.cardId); break;
    case 'shiftOrFlip': {
      const id = await pickOne(g, ctx, op[1], { promptZh: '选择 1 张牌' });
      if (!id) break;
      const which = await g.ask({
        for: p, kind: 'choice', promptZh: '要移动还是翻面？',
        options: [{ value: 'shift', label: '移动' }, { value: 'flip', label: '翻面' }]
      });
      if (which === 'shift') await shiftCard(g, ctx, id); else await flipCard(g, id);
      break;
    }
    case 'mayShiftThis': if (ctx.cardId && await confirm(g, ctx, '是否移动此牌？')) await shiftCard(g, ctx, ctx.cardId); break;
    case 'mayShiftLast': if (ctx.last && await confirm(g, ctx, '是否移动刚才那张牌？')) await shiftCard(g, ctx, ctx.last); break;
    case 'ifCoveredMayShiftThis': {
      if (!ctx.cardId) break;
      const l = findLoc(g, ctx.cardId);
      if (!l || !isCovered(g, l.owner, l.line, l.idx)) break;
      if (await confirm(g, ctx, '此牌被遮盖，是否移动它？')) await shiftCard(g, ctx, ctx.cardId);
      break;
    }
    case 'mayShiftThisToOppHighest': {
      if (!ctx.cardId) break;
      if (!await confirm(g, ctx, '是否移动到对手总点数最高的链路？')) break;
      const t = other(p);
      let best = 0;
      for (const l of LINES) if (lineValue(g, t, l) > lineValue(g, t, best)) best = l;
      await shiftCardTo(g, ctx, ctx.cardId, best);
      break;
    }
    case 'ifHandEmptyDraw': if (g.P[p].hand.length === 0) await drawCards(g, p, op[1]); break;
    case 'ifOppHigherDraw':
      if (lineValue(g, other(p), ctx.line) > lineValue(g, p, ctx.line)) await drawCards(g, p, op[1]);
      break;
    case 'ifOppHigherFlipThis':
      if (ctx.cardId && lineValue(g, other(p), ctx.line) > lineValue(g, p, ctx.line)) await flipCard(g, ctx.cardId);
      break;
    case 'ifHandMoreThanFlipThis':
      if (ctx.cardId && g.P[p].hand.length > op[1]) await flipCard(g, ctx.cardId);
      break;
    case 'eitherDiscardOrDeleteThis': {
      const ch = await g.ask({
        for: p, kind: 'choice', promptZh: '弃 1 张牌，还是删除此牌？',
        options: [{ value: 'discard', label: '弃 1 张牌' }, { value: 'delete', label: '删除此牌' }]
      });
      if (ch === 'discard') {
        const ids = await pickFromHand(g, p, 1, '弃 1 张牌');
        if (ids.length) await discardCards(g, p, ids);
      } else if (ctx.cardId) {
        const l = findLoc(g, ctx.cardId);
        if (l) { const cid = await removeFromStack(g, l.owner, l.line, l.idx); if (cid) trashCard(g, cid); }
      }
      break;
    }
    case 'mayDiscardThenOppDiscard': {
      if (!await confirm(g, ctx, '是否弃 1 张牌，令对手也弃 1 张？')) break;
      const ids = await pickFromHand(g, p, 1, '弃 1 张牌');
      if (!ids.length) break;
      await discardCards(g, p, ids);
      const oids = await pickFromHand(g, other(p), 1, '对手效果：弃 1 张牌');
      if (oids.length) await discardCards(g, other(p), oids);
      break;
    }
    case 'flipSameLineOpp': {
      const ids = await pickCards(g, ctx, { side: 'opp', line: 'this' }, { promptZh: '翻面同一链路中对手的 1 张牌' });
      for (const id of ids) await flipCard(g, id);
      break;
    }
    case 'flipGreaterThanHand': {
      const n = g.P[p].hand.length;
      const ids = await pickCards(g, ctx, { side: 'any', face: 'any', covered: 'any' },
        { promptZh: `翻面 1 张点数大于你手牌数（${n}）的牌` });
      const hit = ids.find(id => g.cards[id].value > n);
      if (hit) await flipCard(g, hit);
      break;
    }
    case 'mirrorCopyCommand': {
      const id = await pickOne(g, ctx, { side: 'opp', face: 'up', covered: false },
        { promptZh: '选择对手 1 张正面牌，复制其中间指令' });
      if (!id) break;
      const dd = defOf(id);
      if (!dd.play || !dd.play.length) { log(g, '该牌没有中间指令'); break; }
      log(g, `镜像复制「${nameOf(g, id)}」的中间指令`);
      await runOps(g, { p, line: ctx.line, card: dd, cardId: id }, dd.play);
      break;
    }
    case 'discardAnyThenRefresh': {
      const ids = await pickFromHand(g, p, 99, '弃任意张牌（可不弃）', true);
      if (ids.length) await discardCards(g, p, ids);
      await doRefresh(g, p);
      break;
    }
    case 'drawValue': {
      const i = g.P[p].deck.findIndex(cid => g.cards[cid].value === op[1]);
      if (i < 0) { log(g, `牌库中没有点数 ${op[1]} 的牌`); break; }
      const [cid] = g.P[p].deck.splice(i, 1);
      g.P[p].hand.push(cid);
      log(g, `${g.P[p].name} 抽到点数为 ${op[1]} 的牌`);
      break;
    }
    case 'mayPlayValue': {
      const cand = g.P[p].hand.filter(cid => g.cards[cid].value === op[1]);
      if (!cand.length) break;
      if (!await confirm(g, ctx, `是否打出 1 张点数 ${op[1]} 的牌？`)) break;
      const cid = cand[0];
      await removeFromHand(g, p, cid);
      await playChosenCard(g, p, cid, ctx);
      break;
    }
    case 'luckNumber': {
      const n = Number(await g.ask({
        for: p, kind: 'number', promptZh: '说出一个数字（0-6）',
        options: [0, 1, 2, 3, 4, 5, 6].map(v => ({ value: v, label: String(v) }))
      }));
      const drawn = await drawCards(g, p, 3);
      const hit = drawn.find(cid => g.cards[cid].value === n);
      if (!hit) { log(g, `没有点数为 ${n} 的牌被抽出`); break; }
      log(g, `揭示「${nameOf(g, hit)}」`);
      if (await confirm(g, ctx, '是否打出这张牌？')) {
        await removeFromHand(g, p, hit);
        await playChosenCard(g, p, hit, ctx);
      }
      break;
    }
    case 'luckGuessProto': {
      const guess = await g.ask({
        for: p, kind: 'choice', promptZh: '说出一个协议',
        options: Object.keys(PROTOCOLS).map(k => ({ value: k, label: PROTOCOLS[k].zh }))
      });
      const t = other(p);
      if (!g.P[t].deck.length) await reshuffle(g, t);
      if (!g.P[t].deck.length) break;
      const cid = g.P[t].deck.pop();
      g.P[t].trash.push(cid);
      const hit = keyOf(cid).startsWith(guess + '-');
      log(g, `弃掉对手牌库顶「${nameOf(g, cid)}」${hit ? '—— 命中！' : ''}`);
      if (hit) {
        const ids = await pickCards(g, ctx, { side: 'any' }, { promptZh: '删除 1 张牌' });
        for (const id of ids) { const l = findLoc(g, id); if (l) { const c = await removeFromStack(g, l.owner, l.line, l.idx); if (c) trashCard(g, c); } }
      }
      break;
    }
    case 'luckDeleteSameValue': {
      if (!g.P[p].deck.length) await reshuffle(g, p);
      if (!g.P[p].deck.length) break;
      const cid = g.P[p].deck.pop();
      const v = g.cards[cid].value;
      g.P[p].trash.push(cid);
      log(g, `弃掉牌库顶「${nameOf(g, cid)}」（点数 ${v}）`);
      const ids = await pickCards(g, ctx, { side: 'any', covered: 'any', valueEq: v }, { promptZh: `删除 1 张点数 ${v} 的牌` });
      for (const id of ids) { const l = findLoc(g, id); if (l) { const c = await removeFromStack(g, l.owner, l.line, l.idx); if (c) trashCard(g, c); } }
      break;
    }
    case 'discardTopThenDrawValue': {
      if (!g.P[p].deck.length) await reshuffle(g, p);
      if (!g.P[p].deck.length) break;
      const cid = g.P[p].deck.pop();
      const v = g.cards[cid].value;
      g.P[p].trash.push(cid);
      log(g, `弃掉牌库顶（点数 ${v}），抽 ${v} 张`);
      if (v > 0) await drawCards(g, p, v);
      break;
    }
    default: log(g, `未实现的效果：${tag}`);
  }
}

async function playDownWithCondition(g, ctx, lineOk) {
  const p = ctx.p;
  const lines = LINES.filter(lineOk);
  if (!lines.length) { log(g, '没有满足条件的链路'); return; }
  const ids = await pickFromHand(g, p, 1, '面朝下打出 1 张牌');
  if (!ids.length) return;
  const line = await pickLine(g, ctx, lines, '选择面朝下打出的链路');
  await removeFromHand(g, p, ids[0]);
  await placeCard(g, p, line, ids[0], false);
  await fireTrigger(g, 'oppPlayInThisLine', p);
}

async function playChosenCard(g, pid, cid, ctx) {
  const def = defOf(cid);
  const lines = LINES.filter(l => g.P[pid].protocols[l].key === def.p);
  if (lines.length) {
    const line = await pickLine(g, ctx, lines, `正面打出到「${PROTOCOLS[def.p].zh}」所在链路`);
    await placeCard(g, pid, line, cid, true);
    await resolvePlayedMiddle(g, pid, line, cid);
  } else {
    const line = await pickLine(g, ctx, LINES, '没有匹配协议，选择面朝下打出的链路');
    await placeCard(g, pid, line, cid, false);
  }
}

async function rearrange(g, ctx, who) {
  const p = ctx.p;
  const target = who === 'opp' ? other(p) : p;
  if (g.P[target].protocols.length < 2) return;
  const cur = g.P[target].protocols.map(x => x.key);
  const ans = await g.ask({
    for: p, kind: 'reorder', promptZh: `重排 ${g.P[target].name} 的协议顺序（必须改变）`,
    current: cur, allowSame: false
  });
  let order = Array.isArray(ans) ? ans.filter(k => cur.includes(k)) : [];
  if (order.length !== cur.length) order = shuffle(cur.slice());
  if (order.join('|') === cur.join('|')) order = shuffle(cur.slice());
  const map = {};
  g.P[target].protocols.forEach(x => map[x.key] = x);
  g.P[target].protocols = order.map(k => map[k]);
  log(g, `${g.P[target].name} 的协议顺序变为：${order.map(k => PROTOCOLS[k].zh).join(' / ')}`);
}

/* ───────── 手牌与出牌 ───────── */
async function removeFromHand(g, pid, cid) {
  const i = g.P[pid].hand.indexOf(cid);
  if (i >= 0) g.P[pid].hand.splice(i, 1);
}

async function resolvePlayedMiddle(g, pid, line, cid) {
  const c = g.cards[cid];
  const def = defOf(cid);
  if (!c.faceUp || !def.play || !def.play.length) return;
  const fearOwner = other(pid);
  if (hasPassive(g, fearOwner, 'fear0') >= 0 && g.turn === fearOwner) {
    log(g, '「恐惧 0」压制：中间指令不结算');
    return;
  }
  await runOps(g, { p: c.owner, line, card: def, cardId: cid }, def.play);
}

/* ───────── 刷新 / 编译 ───────── */
async function doRefresh(g, pid) {
  const need = HAND_LIMIT - g.P[pid].hand.length;
  if (need <= 0) { log(g, `${g.P[pid].name} 手牌已满，不能刷新`); return; }
  log(g, `${g.P[pid].name} 刷新手牌（补到 ${HAND_LIMIT} 张）`);
  await drawCards(g, pid, need, { skipTrigger: true });
  await fireTrigger(g, 'oppDraw', pid);
  if (g.control === pid) {
    g.control = null;
    log(g, `控制权标记交回中立，可重排一方协议`);
    if (await confirm(g, { p: pid, line: 0 }, '是否重排一方的协议？')) {
      const who = await g.ask({
        for: pid, kind: 'choice', promptZh: '重排哪一方的协议？',
        options: [{ value: 'self', label: '自己' }, { value: 'opp', label: '对手' }]
      });
      await rearrange(g, { p: pid, line: 0 }, who === 'opp' ? 'opp' : 'self');
    }
  }
  await fireTrigger(g, 'oppRefresh', pid);
  await fireTrigger(g, 'selfRefresh', pid);
}

async function compileLine(g, pid, line) {
  const my = g.P[pid], op = g.P[other(pid)];
  const mine = my.stacks[line].splice(0), theirs = op.stacks[line].splice(0);
  for (const cid of mine.concat(theirs)) trashCard(g, cid);
  log(g, `⚙ 编译链路${line + 1}：双方该链路所有牌被删除（你 ${mine.length} 张 / 对手 ${theirs.length} 张）`, 'compile');
  const proto = my.protocols[line];
  if (proto.compiled) {
    log(g, `该协议已编译 → 改为抽取对手牌库顶 1 张牌`);
    if (!op.deck.length) await reshuffle(g, other(pid));
    if (op.deck.length) {
      const cid = op.deck.pop();
      my.hand.push(cid);
      log(g, `${g.P[pid].name} 获得对手牌库顶 1 张牌的所有权`);
    }
  } else {
    proto.compiled = true;
    log(g, `✅ ${g.P[pid].name} 将「${PROTOCOLS[proto.key].zh}」翻至已编译面`, 'compile');
  }
  const hadControl = g.control === pid;
  if (hadControl) {
    g.control = null;
    log(g, '控制权标记交回中立，可重排一方协议');
  }
  checkWin(g);
  await fireTrigger(g, 'oppCompile', pid);
  if (hadControl && g.winner === null) {
    if (await confirm(g, { p: pid, line: 0 }, '是否使用控制权重排一方的协议？')) {
      const who = await g.ask({
        for: pid, kind: 'choice', promptZh: '重排哪一方的协议？',
        options: [{ value: 'self', label: '自己' }, { value: 'opp', label: '对手' }]
      });
      await rearrange(g, { p: pid, line: 0 }, who === 'opp' ? 'opp' : 'self');
    }
  }
}

/* ───────── 回合 ───────── */
async function startPhase(g, pid) {
  for (const line of LINES) {
    for (const cid of g.P[pid].stacks[line].slice()) {
      const c = g.cards[cid];
      if (!c.faceUp) continue;
      const def = defOf(cid);
      if (def.start && def.start.length) {
        log(g, `起始效果「${nameOf(g, cid)}」`);
        await runOps(g, { p: pid, line, card: def, cardId: cid }, def.start);
      }
    }
  }
}

async function controlCheck(g, pid) {
  if (higherLines(g, pid) >= 2) {
    if (g.control !== pid) log(g, `🎛 ${g.P[pid].name} 取得控制权标记`);
    g.control = pid;
  } else if (g.control === pid) {
    g.control = null;
    log(g, `🎛 ${g.P[pid].name} 失去控制权标记`);
  }
}

async function compilePhase(g, pid) {
  const eligible = LINES.filter(l => lineValue(g, pid, l) >= THRESHOLD && lineValue(g, pid, l) > lineValue(g, other(pid), l));
  if (!eligible.length) return false;
  let line = eligible[0];
  if (eligible.length > 1) {
    const ans = await g.ask({
      for: pid, kind: 'choice', promptZh: '满足编译条件，选择本回合编译的链路（每回合最多 1 条）',
      options: eligible.map(l => ({ value: l, label: `链路 ${l + 1}（你 ${lineValue(g, pid, l)} / 对手 ${lineValue(g, other(pid), l)}）` }))
    });
    if (eligible.includes(Number(ans))) line = Number(ans);
  }
  await compileLine(g, pid, line);
  return true;
}

async function actionPhase(g, pid) {
  const errors = [];
  for (;;) {
    const payload = await g.ask({
      for: pid, kind: 'action', promptZh: '你的行动：打出 1 张牌，或刷新手牌',
      errors: errors.slice(), canRefresh: g.P[pid].hand.length < HAND_LIMIT
    });
    errors.length = 0;
    if (payload.type === 'refresh') {
      if (g.P[pid].hand.length >= HAND_LIMIT) { errors.push('手牌已满，不能刷新'); continue; }
      await doRefresh(g, pid);
      return;
    }
    if (payload.type !== 'play') { errors.push('未知操作'); continue; }
    const { cardId, line, faceUp, side } = payload;
    if (!g.P[pid].hand.includes(cardId)) { errors.push('这张牌不在你手里'); continue; }
    const def = defOf(cardId);
    const sl = Number(line);
    if (!LINES.includes(sl)) { errors.push('链路无效'); continue; }
    if (faceUp) {
      const targetOwner = def.flags && def.flags.anySide ? Number(side == null ? pid : side) : pid;
      if (!(def.flags && def.flags.anyLine) && g.P[pid].protocols[sl].key !== def.p) {
        errors.push(`正面打出必须匹配协议「${PROTOCOLS[def.p].zh}」`); continue;
      }
      await removeFromHand(g, pid, cardId);
      await placeCard(g, targetOwner, sl, cardId, true);
      await resolvePlayedMiddle(g, pid, sl, cardId);
      await fireTrigger(g, 'oppPlayInThisLine', pid);
    } else {
      await removeFromHand(g, pid, cardId);
      await placeCard(g, pid, sl, cardId, false);
      await fireTrigger(g, 'oppPlayInThisLine', pid);
    }
    return;
  }
}

async function cachePhase(g, pid) {
  while (g.P[pid].hand.length > HAND_LIMIT) {
    const over = g.P[pid].hand.length - HAND_LIMIT;
    const ids = await pickFromHand(g, pid, over, `清理缓存：弃掉 ${over} 张（手牌上限 5）`);
    if (!ids.length) break;
    await discardCards(g, pid, ids);
  }
}

async function endPhase(g, pid) {
  for (const line of LINES) {
    for (const cid of g.P[pid].stacks[line].slice()) {
      const c = g.cards[cid];
      if (!c.faceUp) continue;
      const def = defOf(cid);
      if (def.end && def.end.length) {
        log(g, `结束效果「${nameOf(g, cid)}」`);
        await runOps(g, { p: pid, line, card: def, cardId: cid }, def.end);
        if (g.winner !== null) return;
      }
    }
  }
}

/* ───────── 轮抽与流程 ───────── */
async function draft(g) {
  g.stage = 'draft';
  g.draft = { pool: Object.keys(PROTOCOLS), picks: [[], []] };
  const order = [[0, 1], [1, 2], [0, 2], [1, 1]];
  for (const [pid, count] of order) {
    for (let i = 0; i < count; i++) {
      const ans = await g.ask({
        for: pid, kind: 'protocols', promptZh: '轮抽：从剩余协议中选择 1 个',
        pool: g.draft.pool.slice(), count: 1
      });
      const key = Array.isArray(ans) ? ans[0] : ans;
      if (!key || !g.draft.pool.includes(key)) continue;
      g.draft.pool.splice(g.draft.pool.indexOf(key), 1);
      g.draft.picks[pid].push(key);
      log(g, `${g.P[pid].name} 选中「${PROTOCOLS[key].zh}」`);
    }
  }
  for (const pid of [0, 1]) {
    g.P[pid].protocols = g.draft.picks[pid].map(k => ({ key: k, compiled: false }));
    g.P[pid].deck = []; g.P[pid].hand = []; g.P[pid].trash = []; g.P[pid].stacks = [[], [], []];
    for (const k of g.draft.picks[pid]) for (const def of BY_PROTOCOL[k]) {
      const id = `${k}-${def.v}|${pid}`;
      g.cards[id] = { id, owner: pid, key: `${k}-${def.v}`, proto: k, value: def.v, faceUp: true };
      g.P[pid].deck.push(id);
    }
    g.P[pid].deck = shuffle(g.P[pid].deck);
    for (let i = 0; i < 5; i++) g.P[pid].hand.push(g.P[pid].deck.pop());
    log(g, `${g.P[pid].name} 的协议：${g.P[pid].protocols.map(x => PROTOCOLS[x.key].zh).join(' / ')}`);
  }
  g.stage = 'play'; g.turn = 0; g.round = 1;
  log(g, '对局开始！先手：' + g.P[0].name, 'turn');
}

function isStuck(g) {
  for (const p of [0, 1]) {
    if (g.P[p].hand.length || g.P[p].deck.length || g.P[p].trash.length) return false;
  }
  for (const p of [0, 1]) {
    for (const l of LINES) {
      if (lineValue(g, p, l) >= THRESHOLD && lineValue(g, p, l) > lineValue(g, other(p), l)) return false;
    }
  }
  return true;
}

async function gameLoop(g) {
  let pid = 0;
  while (g.winner === null) {
    if (isStuck(g)) {
      g.draw = true; g.stage = 'over'; g.phase = 'over';
      log(g, '双方都已无牌可动，本局判为平局', 'win');
      return;
    }
    if (g.round > 120) {
      g.draw = true; g.stage = 'over'; g.phase = 'over';
      log(g, '回合数达到上限（120），本局判为平局', 'win');
      return;
    }
    g.turn = pid;
    log(g, `—— 第 ${g.round} 回合 · ${g.P[pid].name} ——`, 'turn');
    g.phase = 'start'; await startPhase(g, pid);
    if (g.winner !== null) break;
    g.phase = 'control'; await controlCheck(g, pid);
    g.phase = 'compile';
    const compiled = await compilePhase(g, pid);
    if (g.winner !== null) break;
    if (!compiled) { g.phase = 'action'; await actionPhase(g, pid); }
    if (g.winner !== null) break;
    g.phase = 'cache'; await cachePhase(g, pid);
    g.phase = 'end'; await endPhase(g, pid);
    if (g.winner !== null) break;
    pid = other(pid);
    if (pid === 0) g.round++;
  }
  g.stage = 'over'; g.phase = 'over';
}

/* ───────── 视图 ───────── */
function cardView(g, cid, reveal) {
  const c = g.cards[cid];
  if (!c.faceUp && !reveal) return { id: cid, faceUp: false };
  const def = CARD_BY_KEY[keyOf(cid)];
  return {
    id: cid, faceUp: c.faceUp, proto: c.proto, value: c.value,
    top: def.t || null, middle: def.m || null, bottom: def.b || null,
    passive: def.passive || null, flags: def.flags || null
  };
}

function viewFor(g, pid) {
  const o = other(pid), me = g.P[pid], op = g.P[o];
  return {
    stage: g.stage, phase: g.phase, turn: g.turn, round: g.round,
    winner: g.winner, draw: !!g.draw, control: g.control,
    log: g.log.slice(-70),
    prompt: g.prompt && g.prompt.for === pid ? (({ resolve, ...rest }) => rest)(g.prompt) : null,
    you: {
      name: me.name, hand: me.hand.map(c => cardView(g, c, true)),
      deck: me.deck.length, trash: me.trash.length,
      protocols: me.protocols.map(x => ({ key: x.key, compiled: x.compiled })),
      stacks: me.stacks.map(st => st.map(c => cardView(g, c, true))),
      values: LINES.map(l => lineValue(g, pid, l)),
      trashCards: me.trash.map(c => cardView(g, c, true)),
      reveal: g.reveals[pid] || null
    },
    opp: {
      name: op.name, hand: op.hand.length, deck: op.deck.length, trash: op.trash.length,
      protocols: op.protocols.map(x => ({ key: x.key, compiled: x.compiled })),
      stacks: op.stacks.map(st => st.map(c => cardView(g, c, g.cards[c].faceUp))),
      values: LINES.map(l => lineValue(g, o, l)),
      reveal: g.reveals[o] || null
    },
    draft: g.draft ? { pool: g.draft.pool, myPicks: g.draft.picks[pid], oppPicks: g.draft.picks[o] } : null,
    lines: LINES.map(l => ({ mine: lineValue(g, pid, l), theirs: lineValue(g, o, l) }))
  };
}

module.exports = {
  createGame, draft, gameLoop, viewFor, lineValue, higherLines, checkWin,
  LINES, HAND_LIMIT, THRESHOLD, other, log
};
