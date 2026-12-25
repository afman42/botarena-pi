import assert from 'node:assert/strict';
import { renderScreen, escapeHtml } from './game/src/render.js';
import { runDuel, runLeague, runCompare } from './game/src/engine.js';
const state = { tab:'arena', log:runDuel(), cursor:14, playing:false, speed:700, league:runLeague(), comparison:runCompare(), seed:'42' };
assert.equal(escapeHtml('<img "x">&'), '&lt;img &quot;x&quot;&gt;&amp;');
const recent = state.log.rounds.slice(state.cursor - 5, state.cursor);
const winsA = recent.filter(r => r.winner === 'A').length;
const winsB = recent.filter(r => r.winner === 'B').length;
const momentum = winsA === winsB ? 'Even' : state.log.names[winsA > winsB ? 'A' : 'B'];
assert(renderScreen(state).includes(`Last 5 · ${momentum} · ${winsA}:${winsB}`), 'Momentum reflects last five revealed contracts');
assert(renderScreen({...state,cursor:0}).includes('Momentum · Awaiting bids'));
for (const tab of ['arena','replay','leaderboard','compare','developer']) {
  const html = renderScreen({...state,tab});
  assert(html.length > 500, tab);
  assert(!html.includes('undefined'), tab);
  if (tab === 'arena' || tab === 'replay') {
    assert(html.includes(state.log.hash));
    assert(html.includes('data-action="play"'));
    assert(html.includes('id="scrubber"'));
    assert.equal((html.match(/data-round=/g)||[]).length,60);
  }
  if (tab === 'leaderboard') assert(html.includes('Sparfuchs'));
  if (tab === 'compare') assert(html.includes('Changed orders') && html.includes('Zufall-fix'));
  if (tab === 'developer') assert(html.includes('id="log-json"') && html.includes('createBot'));
}
console.log('PASS: five rendered screens, escaped input, replay controls, 60 timeline rounds, seed/hash, league, comparison, Developer JSON.');
