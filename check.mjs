import assert from 'node:assert/strict';
import { BOTS, createBot } from './game/src/bots.js';
import { runDuel, generateOrders, runLeague, runCompare, validateLog, verifyLogHash } from './game/src/engine.js';
const log = runDuel({ seed: '42' });
assert(log.totals.A + log.totals.B > 0, 'valid bids must produce scores');
assert.deepEqual(log, runDuel({ seed: '42' }));
assert.equal(typeof createBot('sprint', '42', 0).bid, 'function');
for (let seed = 0; seed < 20; seed++) {
  const orders = generateOrders(seed);
  assert.equal(orders.length, 30);
  assert(orders.every(o => o.size >= 1 && o.size <= 5 && o.cost === o.size * 3 && o.ceiling >= Math.max(8, o.cost + 2) && o.ceiling <= 28));
  for (const bot of BOTS) {
    const duel = runDuel({ botA: bot.id, botB: 'sprint', seed });
    assert.equal(duel.rounds.length, 60);
    let scores = { A: 0, B: 0 }, capacities = { A: 24, B: 24 };
    duel.rounds.forEach((r, i) => {
      if (i === 30) { scores = { A: 0, B: 0 }; capacities = { A: 24, B: 24 }; }
      assert.equal(r.round, i);
      assert.deepEqual(r.seats, i < 30 ? { A: 0, B: 1 } : { A: 1, B: 0 });
      const valid = ['A', 'B'].filter(k => Number.isInteger(r.bids[k]) && r.bids[k] > r.cost && r.bids[k] <= r.ceiling && capacities[k] >= r.size);
      valid.sort((a, b) => r.bids[a] - r.bids[b] || r.seats[a] - r.seats[b]);
      assert.equal(r.winner, valid[0] ?? null);
      if (r.winner) { capacities[r.winner] -= r.size; scores[r.winner] += r.bids[r.winner] - r.cost; }
      assert.deepEqual(r.capacityAfter, capacities);
      assert.deepEqual(r.scoreAfter, scores);
    });
  }
}
assert(validateLog(log).ok);
assert(verifyLogHash(log).matches);
const corrupted = structuredClone(log);
corrupted.rounds[0].bids.A = 999;
assert(!validateLog(corrupted).ok);
assert(!verifyLogHash(corrupted).matches);
assert(!validateLog({ ...log, rounds: Array(60).fill(null) }).ok);
const league = runLeague('42');
assert.equal(league.duels.length, 30);
assert.equal(league.rows.reduce((n, r) => n + r.points, 0), league.duels.reduce((n, d) => n + (d.winner === 'draw' ? 2 : 3), 0));
assert(league.rows.every(r => r.played === 10 && r.points === 3 * r.wins + r.draws && r.wins + r.draws + r.losses === r.played));
const comparison = runCompare();
assert(comparison.changed.length > 0);
assert(comparison.changed.every(r => r.profitDiff === r.profitY - r.profitX));
assert.equal(comparison.changed.reduce((n, r) => n + r.profitDiff, 0), comparison.diff);
console.log(`PASS: 120 duels; order bounds, seats, capacities, winners, replay/hash, tamper rejection; 30 league duels; ${comparison.changed.length} changed orders.`);
console.log(`Seed 42: ${log.hash}; scores ${log.totals.A}:${log.totals.B}`);
