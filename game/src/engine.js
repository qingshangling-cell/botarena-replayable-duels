// BotArena duel engine: sealed-bid delivery orders, fully deterministic.
// A duel is exactly 30 orders played twice with the seats swapped.

export const ORDERS_PER_PLAYING = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
// Fixed seat priority on equal bids: seat A wins ties. Shown in the UI.
export const TIE_PRIORITY = 'A';

export function hashSeed(text) {
  let h = 2166136261 >>> 0;
  for (const ch of String(text)) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seedInt) {
  let a = seedInt >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The 30 orders of a duel: size 1-5 capacity units, ceiling 8-28 points.
// A large order with a low ceiling may admit no bid above cost; it then
// goes to nobody. Same seed -> same orders, always.
export function generateOrders(seed) {
  const rng = mulberry32(hashSeed(`orders:${seed}`));
  return Array.from({ length: ORDERS_PER_PLAYING }, (_, i) => ({
    index: i,
    size: 1 + Math.floor(rng() * 5),
    ceiling: 8 + Math.floor(rng() * 21),
  }));
}

function validBid(bot, state) {
  const raw = bot.bid(state);
  if (raw === null || raw === undefined) return { bid: null, note: 'passed' };
  const bid = Math.round(raw);
  if (!Number.isFinite(bid)) return { bid: null, note: 'invalid bid, treated as pass' };
  if (state.capacityLeft < state.size) return { bid: null, note: 'not enough capacity' };
  if (bid <= state.cost) return { bid: null, note: `bid ${bid} not above cost ${state.cost}` };
  if (bid > state.ceiling) return { bid: null, note: `bid ${bid} above ceiling ${state.ceiling}` };
  return { bid, note: '' };
}

// One playing of the order sequence. seatA/seatB are bot objects with
// { id, name, bid(state) }. Bots see only the order and their own state.
export function runPlaying(orders, seatA, seatB, seed, playingNo) {
  const bots = { A: seatA, B: seatB };
  const capacity = { A: START_CAPACITY, B: START_CAPACITY };
  const score = { A: 0, B: 0 };
  const rows = orders.map((order) => {
    const cost = COST_PER_UNIT * order.size;
    const bids = {};
    for (const seat of ['A', 'B']) {
      const state = {
        seed, playing: playingNo, seat,
        orderIndex: order.index, ordersLeft: ORDERS_PER_PLAYING - order.index,
        size: order.size, ceiling: order.ceiling, cost,
        capacityLeft: capacity[seat], score: score[seat],
        rng: mulberry32(hashSeed(`${seed}:${playingNo}:${order.index}:${bots[seat].id}`)),
      };
      bids[seat] = validBid(bots[seat], state);
    }
    let winner = null;
    let reason;
    const a = bids.A.bid, b = bids.B.bid;
    if (a === null && b === null) reason = 'No valid bid — order goes to nobody.';
    else if (b === null) { winner = 'A'; reason = `${seatA.name} is the only valid bidder.`; }
    else if (a === null) { winner = 'B'; reason = `${seatB.name} is the only valid bidder.`; }
    else if (a < b) { winner = 'A'; reason = `${seatA.name} underbids ${seatB.name} (${a} < ${b}).`; }
    else if (b < a) { winner = 'B'; reason = `${seatB.name} underbids ${seatA.name} (${b} < ${a}).`; }
    else { winner = TIE_PRIORITY; reason = `Equal bids at ${a} — fixed seat priority gives it to seat ${TIE_PRIORITY}.`; }
    let profit = 0;
    if (winner) {
      profit = bids[winner].bid - cost;
      capacity[winner] -= order.size;
      score[winner] += profit;
    }
    return {
      playing: playingNo, index: order.index, size: order.size, ceiling: order.ceiling, cost,
      bidA: a, bidB: b, noteA: bids.A.note, noteB: bids.B.note,
      winner, winnerBot: winner ? bots[winner].id : null, profit, reason,
      capacityA: capacity.A, capacityB: capacity.B, scoreA: score.A, scoreB: score.B,
    };
  });
  return { rows, scoreA: score.A, scoreB: score.B, capacityA: capacity.A, capacityB: capacity.B };
}

// A full duel: the same 30 orders twice, seats swapped in playing 2.
// Bot X sits in seat A first, then seat B. Higher total wins; equal = draw.
export function runDuel(seed, botX, botY) {
  const orders = generateOrders(seed);
  const p1 = runPlaying(orders, botX, botY, seed, 1);
  const p2 = runPlaying(orders, botY, botX, seed, 2);
  const totalX = p1.scoreA + p2.scoreB;
  const totalY = p1.scoreB + p2.scoreA;
  const log = {
    format: 'botarena-duel/1', seed: String(seed),
    botX: botX.id, botY: botY.id, tiePriority: TIE_PRIORITY,
    orders, playings: [p1, p2], totalX, totalY,
    winner: totalX > totalY ? botX.id : totalY > totalX ? botY.id : null,
  };
  log.hash = duelLogHash(log);
  return log;
}

// Short stable hash of the whole duel log (FNV-1a over canonical JSON).
export function duelLogHash(log) {
  const { hash, ...rest } = log;
  const text = JSON.stringify(rest);
  let h1 = 2166136261 >>> 0, h2 = 4246732601 >>> 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619);
    h2 = Math.imul(h2 ^ (c + i), 16777619);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

export function exportDuelLog(log) {
  return JSON.stringify(log, null, 2);
}

export function importDuelLog(text) {
  const log = JSON.parse(text);
  if (log.format !== 'botarena-duel/1') throw new Error('Not a botarena-duel/1 log.');
  if (!Array.isArray(log.orders) || log.orders.length !== ORDERS_PER_PLAYING) throw new Error('Log must hold 30 orders.');
  if (!Array.isArray(log.playings) || log.playings.length !== 2) throw new Error('Log must hold two playings.');
  const expected = duelLogHash(log);
  if (log.hash !== expected) throw new Error(`Hash mismatch: log says ${log.hash}, recomputed ${expected}.`);
  return log;
}
