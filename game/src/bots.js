// Built-in deterministic bot registry for BotArena.
// Interface:
//   createBot(id, seed, seat) -> { bid(state): integer | null }
//   state = { order: { index, size, ceiling, cost }, ownCapacity, ordersLeft, ownScore, leg, seat }

import { createRng, rngInt } from './rng.js';

/**
 * Clamp an integer bid into [minBid, maxBid], returning null if impossible.
 * @param {number} value
 * @param {number} minBid
 * @param {number} maxBid
 * @returns {number|null}
 */
function clampBid(value, minBid, maxBid) {
  if (minBid > maxBid) return null;
  const rounded = Math.round(value);
  if (rounded < minBid) return minBid;
  if (rounded > maxBid) return maxBid;
  return rounded;
}

/**
 * Bot catalog. Adding a new bot only requires registering a descriptor here.
 */
export const BOTS = [
  {
    id: 'sprint',
    name: 'Sprint',
    tag: 'Volume',
    version: '1.0',
    accent: '#2dd4bf',
    summary: 'Bids aggressively close to cost to capture order volume; rarely passes unless capacity is nearly exhausted.',
    create(_seed, seat) {
      return function sprintBid(state) {
        const { order, ownCapacity, ordersLeft } = state;
        if (ownCapacity < order.size) return null;
        const minBid = order.cost + 1;
        const maxBid = order.ceiling;
        if (minBid > maxBid) return null;

        const headroom = maxBid - order.cost;
        // Only pass in extreme scarcity when headroom is tiny and plenty of orders remain
        if (ownCapacity <= 4 && ordersLeft > 10 && headroom <= 2 && order.size >= 3) {
          return null;
        }
        // Small margin over cost: +1 on tight orders, +2 on generous ones, +1 extra if seat 1 tries to undercut
        let margin = headroom >= 6 ? 2 : 1;
        if (seat === 1 && margin > 1 && headroom >= 4) {
          margin -= 1;
        }
        return clampBid(order.cost + margin, minBid, maxBid);
      };
    },
  },
  {
    id: 'marge',
    name: 'Marge',
    tag: 'Margin',
    version: '1.0',
    accent: '#f59e0b',
    summary: 'Targets high profit per order with a wide markup; skips thin orders where margin potential is below threshold.',
    create(_seed, _seat) {
      return function margeBid(state) {
        const { order, ownCapacity, ordersLeft } = state;
        if (ownCapacity < order.size) return null;
        const minBid = order.cost + 1;
        const maxBid = order.ceiling;
        if (minBid > maxBid) return null;

        const headroom = maxBid - order.cost;
        // Pass on thin orders unless endgame
        const minHeadroom = ordersLeft <= 5 ? 3 : 5;
        if (headroom < minHeadroom) return null;

        // Bid roughly 70% of available headroom above cost
        const desiredMargin = Math.max(3, Math.floor(headroom * 0.72));
        return clampBid(order.cost + desiredMargin, minBid, maxBid);
      };
    },
  },
  {
    id: 'taktik-1',
    name: 'Taktik 1.0',
    tag: 'Adaptive',
    version: '1.0',
    accent: '#38bdf8',
    summary: 'Adapts margin continuously to remaining capacity per remaining order: bids tighter when flush, wider when scarce.',
    create(_seed, seat) {
      return function taktik1Bid(state) {
        const { order, ownCapacity, ordersLeft } = state;
        if (ownCapacity < order.size) return null;
        const minBid = order.cost + 1;
        const maxBid = order.ceiling;
        if (minBid > maxBid) return null;

        const headroom = maxBid - order.cost;
        const expectedNeed = Math.max(1, ordersLeft * 1.4);
        const abundance = ownCapacity / expectedNeed; // >1 means plenty of capacity

        // Skip low-efficiency orders when capacity is tight
        const profitPerUnitCap = headroom / order.size;
        if (abundance < 0.65 && profitPerUnitCap < 2.1 && ordersLeft > 4) {
          return null;
        }

        // Scale desired fraction of headroom inversely with abundance
        const fraction = Math.max(0.22, Math.min(0.75, 0.62 - (abundance - 0.8) * 0.32));
        let bid = order.cost + Math.max(1, Math.round(headroom * fraction));
        // Seat 1 nudges down by 1 when headroom allows, to avoid losing ties
        if (seat === 1 && bid > minBid && headroom >= 4) {
          bid -= 1;
        }
        return clampBid(bid, minBid, maxBid);
      };
    },
  },
  {
    id: 'taktik-2',
    name: 'Taktik 2.0',
    tag: 'Adaptive+',
    version: '2.0',
    accent: '#a78bfa',
    summary: 'Upgraded Taktik: undercuts aggressively early to secure lead, prioritizes high-value large orders, and guards late capacity.',
    create(_seed, seat) {
      return function taktik2Bid(state) {
        const { order, ownCapacity, ordersLeft } = state;
        if (ownCapacity < order.size) return null;
        const minBid = order.cost + 1;
        const maxBid = order.ceiling;
        if (minBid > maxBid) return null;

        const headroom = maxBid - order.cost;
        const progress = (30 - ordersLeft) / 30; // 0.0 early -> 1.0 late
        const efficiency = headroom / order.size;

        // Protect capacity in the second half unless efficiency is strong or endgame
        if (progress > 0.45 && ownCapacity <= 10 && ordersLeft > 5 && efficiency < 2.4) {
          return null;
        }
        // Avoid spending big capacity on weak margin early
        if (order.size >= 4 && headroom <= 3 && ordersLeft > 6) {
          return null;
        }

        // Value large lucrative orders by bidding sharper to guarantee capture
        let fraction;
        if (order.size >= 4 && headroom >= 6) {
          fraction = 0.28;
        } else if (progress < 0.35) {
          // Undercut more aggressively early
          fraction = 0.30;
        } else if (ordersLeft <= 6 && ownCapacity >= order.size) {
          // Spend remaining capacity in endgame
          fraction = 0.24;
        } else {
          const capRatio = ownCapacity / Math.max(1, ordersLeft * 1.25);
          fraction = Math.max(0.25, Math.min(0.68, 0.54 - (capRatio - 0.75) * 0.28));
        }

        let bid = order.cost + Math.max(1, Math.round(headroom * fraction));
        if (seat === 1 && bid > minBid) {
          bid -= 1;
        }
        return clampBid(bid, minBid, maxBid);
      };
    },
  },
  {
    id: 'zufall-fix',
    name: 'Zufall-fix',
    tag: 'Stochastic',
    version: '1.0',
    accent: '#fb7185',
    summary: 'Seeded deterministic pseudo-random bidder within the valid bid interval; occasionally passes based on its seeded stream.',
    create(seed, seat) {
      const rng = createRng(`zufall-fix:${seed}:seat-${seat}`);
      return function zufallBid(state) {
        const { order, ownCapacity } = state;
        if (ownCapacity < order.size) return null;
        const minBid = order.cost + 1;
        const maxBid = order.ceiling;
        if (minBid > maxBid) return null;

        // 18% deterministic pass rate
        const roll = rng();
        if (roll < 0.18) return null;

        return rngInt(rng, minBid, maxBid);
      };
    },
  },
  {
    id: 'sparfuchs',
    name: 'Sparfuchs',
    tag: 'Selective',
    version: '1.0',
    accent: '#34d399',
    summary: 'Highly selective capacity hoarder: only bids on compact orders with strong profit per capacity unit.',
    create(_seed, seat) {
      return function sparfuchsBid(state) {
        const { order, ownCapacity, ordersLeft } = state;
        if (ownCapacity < order.size) return null;
        const minBid = order.cost + 1;
        const maxBid = order.ceiling;
        if (minBid > maxBid) return null;

        const headroom = maxBid - order.cost;
        const profitPerCap = headroom / order.size;

        // Hoard capacity: require high profit-per-capacity and prefer small orders (size <= 3)
        if (ordersLeft > 6) {
          if (order.size > 3 && profitPerCap < 2.8) return null;
          if (profitPerCap < 2.6) return null;
        } else if (profitPerCap < 1.5) {
          return null;
        }

        // Bid moderately high to protect margin, slightly lower on seat 1
        let bid = order.cost + Math.max(2, Math.floor(headroom * 0.58));
        if (seat === 1 && bid > minBid && headroom >= 5) {
          bid -= 1;
        }
        return clampBid(bid, minBid, maxBid);
      };
    },
  },
];

export const BOT_MAP = new Map(BOTS.map((bot) => [bot.id, bot]));

/**
 * Look up bot metadata by id.
 * @param {string} id
 */
export function getBotMeta(id) {
  const bot = BOT_MAP.get(id);
  if (!bot) {
    throw new Error(`Unknown bot id: ${id}`);
  }
  return bot;
}

/**
 * Factory creating a deterministic bot instance.
 * @param {string} id
 * @param {string|number} seed
 * @param {0|1} seat
 * @returns {{ bid: (state: {
 *   order: { index: number, size: number, ceiling: number, cost: number },
 *   ownCapacity: number,
 *   ordersLeft: number,
 *   ownScore: number,
 *   leg: 1|2,
 *   seat: 0|1
 * }) => number|null }}
 */
export function createBot(id, seed, seat) {
  const bot = getBotMeta(id);
  return { bid: bot.create(String(seed), seat) };
}
