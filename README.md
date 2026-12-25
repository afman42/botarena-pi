# botarena-pi

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/afman42/botarena-pi/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/afman42/botarena-pi/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

BotArena is an offline delivery-auction lab. Six autonomous strategies compete for contracts; every outcome can be replayed and explained. Original application source and CSS artwork, system fonts, no runtime dependencies, network calls, or build step. The unchanged make.fun dossier helper lives outside the game in `vendor/`.

## Open

Requires Node.js 22.18+ (native erasable TypeScript support) or Node.js 24.

```sh
node serve.ts
```

Open **http://localhost:8080** in desktop Chrome. Optional: `PORT=8090 node serve.ts`. The server binds only to localhost. The entry page is `game/index.html`; use the local server rather than double-clicking it because Chrome restricts ES modules on `file://` URLs.

## Rules

- Generate 30 orders from the seed: size 1–5, cost `3 * size`, ceiling 8–28 and at least `cost + 2`.
- Each bot starts each leg with 24 capacity. Its hidden bid is an integer or `null` (pass).
- A valid bid is strictly above cost, at or below ceiling, and requires enough remaining capacity. Invalid bids become passes with a recorded reason.
- Lowest valid bid wins. Equal bids favor seat 0. No valid bid leaves the contract unclaimed.
- Winner spends order size in capacity and earns `bid - cost`; loser spends nothing.
- Play the same orders twice. Leg 1: A in seat 0. Leg 2: B in seat 0. Reset capacity and scores between legs. Combined profit determines winner or draw.

## Five screens

| Screen | Controls and evidence |
| --- | --- |
| Arena | Bot selectors, seed, deterministic next-seed button, new duel, Play/Pause, Back, Step, Reset, speed, slider, capacity meters, bid reveal, timeline and cumulative-profit chart. Final result includes per-leg totals and Open in Replay. |
| Replay | Reconstruct from bots and seed, or import a log. Inspect all 60 orders with reversible steps, slider, timeline, Play/Pause, bids, capacities, scores and readable explanations. |
| Leaderboard | Six-bot round-robin: two duels per pair, 30 duels total, 10 played per bot. Win 3 points, draw 1. Sort by points, average profit, then name. |
| Compare | Taktik 1.0 and Taktik 2.0 face Sprint, Marge and Zufall-fix on matching seeds. Scores, win/draw/loss outcomes and actual changed contracts; delta means 2.0 minus 1.0. |
| Developer | Bot contract, registration guide, strategy descriptions, full JSON export/download, paste/file import, full replay validation and recorded/recomputed hash match. |

## Determinism and hashes

`rng.js` provides seeded Mulberry32, inclusive integer sampling, canonical JSON and a 16-hex replay fingerprint. Engine and bots never use `Math.random`, time, network, or DOM state. Same seed, bot IDs and source version produce identical full logs. Randomized Zufall-fix gets a private seeded stream per seat and leg factory. New seed increments a fixed UI counter; it is not an entropy source.

Both Arena and Replay show seed and complete log hash. Import validation reconstructs the duel and compares canonical content, not merely the stored hash. The fingerprint is not a cryptographic signature or proof of authorship.

League seeds use `league:<seed>:<bot-a>:<bot-b>:<duel-index>`. Comparison seeds use `compare:<seed>:<opponent>` for both candidates. Each comparison duel includes both seat assignments.

## Bot interface

```js
import { createBot } from './game/src/bots.js';
const bot = createBot('taktik-2', '42', 0);
const bid = bot.bid({
  order: { index: 1, size: 2, ceiling: 20, cost: 6 },
  ownCapacity: 24,
  ordersLeft: 30,
  ownScore: 0,
  leg: 1,
  seat: 0,
});
// Integer bid or null. No opponent bids are exposed.
```

### Add a bot

Append a unique descriptor to `BOTS` in `game/src/bots.js`: `id`, `name`, `tag`, `version`, hex `accent`, `summary`, and `create(seed, seat)`. The descriptor's `create` returns a bidding function; public `createBot` wraps it as `{ bid }`. Put private state inside the factory. Use `createRng` from `rng.js` if randomness is needed. Keep the strategy synchronous and independent of clock/DOM/network. Selectors and league registry derive from `BOTS`. Update comparison opponents explicitly if desired. Existing logs require their original bot implementations to replay exactly.

## Checks

```sh
for f in game/src/*.js; do node --check "$f" || exit; done
node check.mjs
node check-ui.mjs
node check-support.mjs
```

Checks cover 120 duels, independently calculated winners/capacities/scores, deterministic replay, malformed/tampered-log rejection, league accounting, comparison differences, escaped rendering, five screens, timeline controls, package copying and static-server boundaries. Render checks are not browser visual tests.

## Screenshot routes

Open at 1280×720. Fixed useful state renders immediately, without a running timer:

- `/?shot=arena&seed=42`: leg 1, order 14.
- `/?shot=replay&seed=42`: leg 2, order 18.
- `/?shot=leaderboard&seed=42`: computed full standings.
- `/?shot=compare&seed=42`: computed version comparison and changed orders.

`shots.json` maps routes to four JPEG names. Screenshots are intentionally deferred; `screenshots/.gitkeep` preserves the folder. Add real captures, each at most 262144 bytes, before packaging for submission.

## Package

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts
```

Copies `game/` and `screenshots/`, then writes `dossier.json` using unchanged `buildDossier`. Default output is `/output`. Caps: 163840 text bytes, four screenshots of at most 262144 bytes each, 993 game files, 50331648 game bytes, 1000 bytes per game path. Without real screenshots, copying succeeds but dossier generation reports `screenshots/ holds no image` and exits 1. Output must not overlap source directories. Use an empty output directory for a fresh package; copies preserve existing unrelated output files.

License: MIT. No push or submission is performed by any command above.
