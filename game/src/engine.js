// DOM-free BotArena engine: order generation, bid validation, two-leg duels,
// round-robin league, version comparison, and import validation.

import { createRng, rngInt, hashLog, canonicalJson } from './rng.js';
import { BOTS, createBot, getBotMeta } from './bots.js';

export const ORDERS_PER_LEG = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const MIN_SIZE = 1;
export const MAX_SIZE = 5;
export const MIN_CEILING = 8;
export const MAX_CEILING = 28;
export const DUEL_VERSION = 1;

export function orderCost(size) {
  return size * COST_PER_UNIT;
}

/**
 * Deterministically generate the 30-order sequence for a duel seed.
 * Every order admits at least one valid bid: ceiling >= cost + 2.
 */
export function generateOrders(seed) {
  const rng = createRng(`orders:${seed}`);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_LEG; i++) {
    const size = rngInt(rng, MIN_SIZE, MAX_SIZE);
    const cost = orderCost(size);
    const lo = Math.max(MIN_CEILING, cost + 2);
    const ceiling = rngInt(rng, lo, MAX_CEILING);
    orders.push({ index: i + 1, size, cost, ceiling });
  }
  return orders;
}

/**
 * Validate a raw bid for an order. Invalid bids are recorded as passes with reason.
 */
export function validateBid(raw, order, capacity) {
  if (raw === null || raw === undefined) {
    return { valid: false, reason: null, pass: true };
  }
  if (!Number.isInteger(raw)) {
    return { valid: false, reason: `bid ${raw} is not an integer`, pass: false };
  }
  if (raw <= order.cost) {
    return { valid: false, reason: `bid ${raw} not above cost ${order.cost}`, pass: false };
  }
  if (raw > order.ceiling) {
    return { valid: false, reason: `bid ${raw} above ceiling ${order.ceiling}`, pass: false };
  }
  if (capacity < order.size) {
    return { valid: false, reason: `needs ${order.size} capacity but only ${capacity} left`, pass: false };
  }
  return { valid: true, reason: null, pass: false };
}

function evaluateRound(order, leg, seatOf, nameOf, bids, invalids, cap, score) {
  const keys = ['A', 'B'];
  const valid = {};
  for (const k of keys) {
    valid[k] = !invalids[k] && validateBid(bids[k], order, cap[k]).valid;
  }
  const validKeys = keys.filter((k) => valid[k]);
  let winner = null;
  let profit = 0;
  let why;

  const invalidNotes = keys
    .filter((k) => invalids[k])
    .map((k) => `${nameOf[k]} bid treated as pass (${invalids[k]})`);
  const prefix = invalidNotes.length ? `${invalidNotes.join('; ')}. ` : '';

  if (validKeys.length === 0) {
    why = `${prefix}Both bots passed: no valid bid, order left unclaimed.`;
  } else if (validKeys.length === 1) {
    winner = validKeys[0];
    profit = bids[winner] - order.cost;
    why = `${prefix}Only valid bid: ${nameOf[winner]} at ${bids[winner]} wins, profit ${profit}.`;
  } else {
    const [a, b] = validKeys;
    if (bids[a] === bids[b]) {
      const seat0Key = keys.find((k) => seatOf[k] === 0);
      winner = seat0Key;
      profit = bids[winner] - order.cost;
      why = `${prefix}Tie at ${bids[a]}: seat priority gives the order to ${nameOf[winner]} (seat 0), profit ${profit}.`;
    } else {
      winner = bids[a] < bids[b] ? a : b;
      const loser = winner === 'A' ? 'B' : 'A';
      profit = bids[winner] - order.cost;
      why = `${prefix}Lowest valid bid: ${nameOf[winner]} ${bids[winner]} beats ${nameOf[loser]} ${bids[loser]}, profit ${profit}.`;
    }
  }

  const capAfter = { A: cap.A, B: cap.B };
  const scoreAfter = { A: score.A, B: score.B };
  if (winner) {
    capAfter[winner] -= order.size;
    scoreAfter[winner] += profit;
  }

  return {
    round: (leg - 1) * ORDERS_PER_LEG + (order.index - 1),
    leg,
    order: order.index,
    size: order.size,
    ceiling: order.ceiling,
    cost: order.cost,
    seats: { A: seatOf.A, B: seatOf.B },
    bids: { A: bids.A, B: bids.B },
    invalid: { A: invalids.A ?? null, B: invalids.B ?? null },
    winner,
    winnerKey: winner,
    profit,
    capacityAfter: capAfter,
    scoreAfter,
    why,
    _cap: capAfter,
    _score: scoreAfter,
  };
}

/**
 * Run a full deterministic duel: 30 orders, played twice with seats swapped.
 */
export function runDuel({ botA = 'taktik-1', botB = 'taktik-2', seed = '42' } = {}) {
  const metaA = getBotMeta(botA);
  const metaB = getBotMeta(botB);
  const seedStr = String(seed);
  const orders = generateOrders(seedStr);
  const nameOf = { A: metaA.name, B: metaB.name };
  const rounds = [];
  const legs = [];

  for (let leg = 1; leg <= 2; leg++) {
    const seatOf = leg === 1 ? { A: 0, B: 1 } : { A: 1, B: 0 };
    const botFns = {
      A: createBot(botA, seedStr, seatOf.A),
      B: createBot(botB, seedStr, seatOf.B),
    };
    let cap = { A: START_CAPACITY, B: START_CAPACITY };
    let score = { A: 0, B: 0 };
    const legRounds = [];

    for (let i = 0; i < ORDERS_PER_LEG; i++) {
      const order = orders[i];
      const ordersLeft = ORDERS_PER_LEG - i;
      const bids = {};
      const invalids = {};
      for (const k of ['A', 'B']) {
        const state = {
          order: { ...order },
          ownCapacity: cap[k],
          ordersLeft,
          ownScore: score[k],
          leg,
          seat: seatOf[k],
        };
        let raw = botFns[k].bid(state);
        if (raw === undefined) raw = null;
        bids[k] = raw;
        const check = validateBid(raw, order, cap[k]);
        invalids[k] = check.valid || check.pass ? null : check.reason;
      }
      const entry = evaluateRound(order, leg, seatOf, nameOf, bids, invalids, cap, score);
      cap = entry._cap;
      score = entry._score;
      delete entry._cap;
      delete entry._score;
      legRounds.push(entry);
      rounds.push(entry);
    }

    legs.push({
      leg,
      seats: seatOf,
      totals: { A: score.A, B: score.B },
      rounds: legRounds,
    });
  }

  const totals = {
    A: legs[0].totals.A + legs[1].totals.A,
    B: legs[0].totals.B + legs[1].totals.B,
  };
  let winner = 'draw';
  if (totals.A > totals.B) winner = 'A';
  else if (totals.B > totals.A) winner = 'B';

  const log = {
    version: DUEL_VERSION,
    kind: 'botarena-duel',
    seed: seedStr,
    botA,
    botB,
    names: { A: metaA.name, B: metaB.name },
    orders,
    legs,
    rounds,
    totals,
    result: { winner, margin: Math.abs(totals.A - totals.B) },
  };
  log.hash = hashLog({ ...log, hash: undefined });
  return log;
}

function duelWinnerKey(log, who) {
  // who is 'A' or 'B' (bot slot in log)
  return log.result.winner === who ? 'win' : log.result.winner === 'draw' ? 'draw' : 'loss';
}

/**
 * Leaderboard: round-robin over all built-in bots, two duels per pair
 * (one per seat assignment) with deterministically derived seeds.
 */
export function runLeague(leagueSeed = '42') {
  const seedStr = String(leagueSeed);
  const table = new Map(
    BOTS.map((b) => [b.id, { botId: b.id, name: b.name, tag: b.tag, accent: b.accent, played: 0, wins: 0, draws: 0, losses: 0, points: 0, totalScore: 0, avgScore: 0 }]),
  );
  const duels = [];
  for (let i = 0; i < BOTS.length; i++) {
    for (let j = i + 1; j < BOTS.length; j++) {
      const a = BOTS[i].id;
      const b = BOTS[j].id;
      for (let d = 0; d < 2; d++) {
        const seed = `league:${seedStr}:${a}:${b}:${d}`;
        // d=0: a is slot A (seat 0 in leg 1); d=1: swap bot order in log
        const log = d === 0 ? runDuel({ botA: a, botB: b, seed }) : runDuel({ botA: b, botB: a, seed });
        const slotOf = d === 0 ? { a: 'A', b: 'B' } : { a: 'B', b: 'A' };
        for (const [id, slot] of [[a, slotOf.a], [b, slotOf.b]]) {
          const row = table.get(id);
          row.played += 1;
          row.totalScore += log.totals[slot];
          const res = duelWinnerKey(log, slot);
          if (res === 'win') { row.wins += 1; row.points += 3; }
          else if (res === 'draw') { row.draws += 1; row.points += 1; }
          else row.losses += 1;
        }
        duels.push({ a, b, d, seed, hash: log.hash, totals: log.totals, winner: log.result.winner, log });
      }
    }
  }
  const rows = [...table.values()].map((r) => ({
    ...r,
    avgScore: r.played ? Math.round((r.totalScore / r.played) * 100) / 100 : 0,
  }));
  rows.sort((x, y) => y.points - x.points || y.avgScore - x.avgScore || x.name.localeCompare(y.name));
  rows.forEach((r, idx) => { r.rank = idx + 1; });
  return { leagueSeed: seedStr, rows, duels, bots: BOTS.length, pairs: (BOTS.length * (BOTS.length - 1)) / 2 };
}

/**
 * Compare bot X and bot Y against the same opponents on the same seeds.
 */
export function runCompare(xId = 'taktik-1', yId = 'taktik-2', opponents = ['sprint', 'marge', 'zufall-fix'], seed = '42') {
  const seedStr = String(seed);
  const opps = opponents.filter((o) => o !== xId && o !== yId);
  const perOpponent = [];
  const changed = [];
  let xTotal = 0;
  let yTotal = 0;

  for (const opp of opps) {
    const oppMeta = getBotMeta(opp);
    const duelSeed = `compare:${seedStr}:${opp}`;
    const logX = runDuel({ botA: xId, botB: opp, seed: duelSeed });
    const logY = runDuel({ botA: yId, botB: opp, seed: duelSeed });
    const xAll = logX.totals.A;
    const yAll = logY.totals.A;
    xTotal += xAll;
    yTotal += yAll;
    perOpponent.push({
      opponent: opp,
      opponentName: oppMeta.name,
      seed: duelSeed,
      xScore: xAll,
      yScore: yAll,
      diff: yAll - xAll,
      xResult: duelWinnerKey(logX, 'A'),
      yResult: duelWinnerKey(logY, 'A'),
      xHash: logX.hash,
      yHash: logY.hash,
      xLegs: logX.legs.map((l) => l.totals.A),
      yLegs: logY.legs.map((l) => l.totals.A),
    });

    for (let r = 0; r < Math.min(logX.rounds.length, logY.rounds.length); r++) {
      const rx = logX.rounds[r];
      const ry = logY.rounds[r];
      const wonX = rx.winner === 'A';
      const wonY = ry.winner === 'A';
      const profitX = wonX ? rx.profit : 0;
      const profitY = wonY ? ry.profit : 0;
      if (wonX !== wonY || profitX !== profitY) {
        let detail;
        if (wonX && !wonY) detail = `X wins for +${profitX}; Y ${ry.winner ? 'loses to ' + oppMeta.name : 'passes/loses'}`;
        else if (!wonX && wonY) detail = `Y wins for +${profitY}; X ${rx.winner ? 'loses to ' + oppMeta.name : 'passes/loses'}`;
        else detail = `Both win: X +${profitX} vs Y +${profitY}`;
        changed.push({
          opponent: opp,
          opponentName: oppMeta.name,
          leg: rx.leg,
          order: rx.order,
          size: rx.size,
          ceiling: rx.ceiling,
          xBid: rx.bids.A,
          yBid: ry.bids.A,
          wonX,
          wonY,
          profitX,
          profitY,
          profitDiff: profitY - profitX,
          detail,
          xWhy: rx.why,
          yWhy: ry.why,
        });
      }
    }
  }

  let overall = 'even';
  if (yTotal > xTotal) overall = 'y';
  else if (xTotal > yTotal) overall = 'x';
  return { seed: seedStr, xId, yId, xName: getBotMeta(xId).name, yName: getBotMeta(yId).name, perOpponent, changed, xTotal, yTotal, diff: yTotal - xTotal, overall };
}

/**
 * Validate an imported duel log object. Returns { ok, errors }.
 */
export function validateLog(obj) {
  const errors = [];
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return { ok: false, errors: ['Log must be a JSON object'] };
  if (obj.kind !== 'botarena-duel') errors.push('kind must be "botarena-duel"');
  if (obj.version !== DUEL_VERSION) errors.push(`version must be ${DUEL_VERSION}`);
  if (typeof obj.seed !== 'string' || !obj.seed) errors.push('seed must be a non-empty string');
  if (!obj.botA || !obj.botB) errors.push('botA and botB are required');
  else {
    try { getBotMeta(obj.botA); } catch { errors.push(`unknown botA: ${obj.botA}`); }
    try { getBotMeta(obj.botB); } catch { errors.push(`unknown botB: ${obj.botB}`); }
  }
  if (!Array.isArray(obj.orders) || obj.orders.length !== ORDERS_PER_LEG) errors.push(`orders must have ${ORDERS_PER_LEG} entries`);
  else {
    obj.orders.forEach((o, i) => {
      if (!o || typeof o !== 'object') { errors.push(`orders[${i}] not an object`); return; }
      if (!Number.isInteger(o.size) || o.size < MIN_SIZE || o.size > MAX_SIZE) errors.push(`orders[${i}].size out of range`);
      if (o.cost !== orderCost(o.size)) errors.push(`orders[${i}].cost inconsistent with size`);
      if (!Number.isInteger(o.ceiling) || o.ceiling < MIN_CEILING || o.ceiling > MAX_CEILING) errors.push(`orders[${i}].ceiling out of range`);
    });
  }
  if (!Array.isArray(obj.legs) || obj.legs.length !== 2) errors.push('legs must have 2 entries');
  else {
    obj.legs.forEach((leg, i) => {
      if (!leg || !Array.isArray(leg.rounds) || leg.rounds.length !== ORDERS_PER_LEG) errors.push(`legs[${i}].rounds must have ${ORDERS_PER_LEG} entries`);
    });
  }
  if (!Array.isArray(obj.rounds) || obj.rounds.length !== ORDERS_PER_LEG * 2) errors.push(`rounds must have ${ORDERS_PER_LEG * 2} entries`);
  if (!obj.totals || !Number.isFinite(obj.totals.A) || !Number.isFinite(obj.totals.B)) errors.push('totals.A and totals.B must be numbers');
  if (typeof obj.hash !== 'string' || !/^[0-9a-f]{16}$/.test(obj.hash)) errors.push('hash must be 16 lowercase hex chars');
  if (!errors.length) {
    try {
      const expected = runDuel({ botA: obj.botA, botB: obj.botB, seed: obj.seed });
      if (canonicalJson(obj) !== canonicalJson(expected)) errors.push('Log differs from deterministic replay; altered or unsupported content');
    } catch { errors.push('Unable to reconstruct log'); }
  }
  return { ok: errors.length === 0, errors };
}

/**
 * Recompute a duel from the log's own parameters and compare hashes.
 */
export function verifyLogHash(log) {
  if (!log || !log.seed || !log.botA || !log.botB) return { matches: false, recomputed: null };
  let recomputed;
  try {
    recomputed = runDuel({ botA: log.botA, botB: log.botB, seed: log.seed });
  } catch {
    return { matches: false, recomputed: null };
  }
  return { matches: canonicalJson(log) === canonicalJson(recomputed), recomputed: recomputed.hash, duel: recomputed };
}

export { canonicalJson, hashLog };
