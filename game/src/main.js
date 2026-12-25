import { runDuel, runLeague, runCompare, validateLog, verifyLogHash } from './engine.js';
import { renderScreen } from './render.js';

const tabs = ['arena','replay','leaderboard','compare','developer'];
const query = new URLSearchParams(location.search);
const shot = query.get('shot');
const seed = (query.get('seed') || '42').slice(0,160);
const screen = document.getElementById('screen');
const state = {
  tab: tabs.includes(shot) ? shot : tabs.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'arena',
  seed, log:runDuel({seed}), cursor:shot === 'replay' ? 48 : shot === 'arena' ? 14 : 0,
  playing:false, speed:700, league:null, comparison:null,
};
let timer = null;
let seedCounter = 42;

function draw() {
  if (state.tab === 'leaderboard' && state.league === null) state.league = runLeague(state.seed);
  if (state.tab === 'compare' && state.comparison === null) state.comparison = runCompare(undefined,undefined,undefined,state.seed);
  const active = document.activeElement;
  const focusAction = screen.contains(active) ? active?.dataset?.action : null;
  screen.innerHTML = renderScreen(state);
  for (const link of document.querySelectorAll('.tabs a')) {
    if (link.hash === `#${state.tab}`) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  if (focusAction) screen.querySelector(`[data-action="${focusAction}"]`)?.focus({preventScroll:true});
  document.documentElement.dataset.ready = 'true';
}

function stop() {
  clearInterval(timer);
  timer = null;
  state.playing = false;
}

function play() {
  if (state.playing) { stop(); draw(); return; }
  if (state.cursor === 60) state.cursor = 0;
  state.playing = true;
  timer = setInterval(() => {
    state.cursor = Math.min(60,state.cursor + 1);
    if (state.cursor === 60) stop();
    draw();
  },state.speed);
  draw();
}

function navigate(tab) {
  stop();
  state.tab = tabs.includes(tab) ? tab : 'arena';
  draw();
}

function feedback(message, error = false) {
  let node = document.getElementById('feedback');
  if (!node) {
    node = document.createElement('p');
    node.id = 'feedback';
    node.setAttribute('role','status');
    screen.prepend(node);
  }
  node.className = `feedback${error ? ' error' : ''}`;
  node.textContent = message;
}

function readLog() {
  const text = document.getElementById('log-json').value;
  if (new TextEncoder().encode(text).length > 1048576) throw new Error('Log exceeds 1 MiB. Choose a smaller duel JSON.');
  let log;
  try { log = JSON.parse(text); } catch { throw new Error('Invalid JSON. Paste a complete exported duel log.'); }
  const validation = validateLog(log);
  if (!validation.ok) throw new Error(validation.errors.slice(0,5).join('; '));
  const verified = verifyLogHash(log);
  if (!verified.matches) throw new Error('Replay mismatch. Log does not match its seed and bot versions.');
  return log;
}

screen.addEventListener('submit', event => {
  if (event.target.id !== 'setup') return;
  event.preventDefault();
  try {
    const form = new FormData(event.target);
    const nextSeed = String(form.get('seed') || '').trim();
    if (!nextSeed || nextSeed.length > 160) throw new Error('Enter a seed between 1 and 160 characters.');
    stop();
    if (state.tab === 'arena' || state.tab === 'replay') {
      state.log = runDuel({botA:String(form.get('botA')),botB:String(form.get('botB')),seed:nextSeed});
      state.cursor = state.tab === 'replay' ? 1 : 0;
    }
    state.seed = nextSeed;
    state.league = null;
    state.comparison = null;
    draw();
  } catch (error) { feedback(error.message,true); }
});

screen.addEventListener('click', event => {
  const target = event.target.closest('button');
  if (!target || target.disabled) return;
  const action = target.dataset.action;
  try {
    if (target.dataset.round) { stop(); state.cursor = Number(target.dataset.round); draw(); return; }
    if (action === 'seed') {
      const input = screen.querySelector('[name="seed"]');
      input.value = String(++seedCounter);
      return;
    }
    if (action === 'play') { play(); return; }
    if (['reset','back','step'].includes(action)) {
      stop();
      state.cursor = action === 'reset' ? 0 : Math.max(0,Math.min(60,state.cursor + (action === 'back' ? -1 : 1)));
      draw();
      return;
    }
    if (action === 'replay') {
      location.hash = 'replay';
      if (state.tab !== 'replay') navigate('replay');
      return;
    }
    if (action === 'export') {
      document.getElementById('log-json').value = JSON.stringify(state.log,null,2);
      feedback(`Export refreshed. Seed ${state.log.seed}; hash ${state.log.hash}.`);
    }
    if (action === 'download') {
      const url = URL.createObjectURL(new Blob([JSON.stringify(state.log,null,2)],{type:'application/json'}));
      const link = document.createElement('a');
      link.href = url;
      link.download = `botarena-${state.log.hash}.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url),1000);
      feedback('Duel JSON downloaded.');
    }
    if (action === 'validate' || action === 'import') {
      const log = readLog();
      if (action === 'validate') feedback(`Verified: all 60 rounds match. Recorded and recomputed hash: ${log.hash}.`);
      else {
        stop();
        state.log = log;
        state.seed = log.seed;
        state.league = null;
        state.comparison = null;
        state.cursor = 1;
        location.hash = 'replay';
        navigate('replay');
      }
    }
  } catch (error) { feedback(error.message,true); }
});

screen.addEventListener('change', async event => {
  const target = event.target;
  if (target.id === 'scrubber') { stop(); state.cursor = Number(target.value); draw(); }
  if (target.id === 'speed') {
    const wasPlaying = state.playing;
    stop();
    state.speed = Number(target.value);
    if (wasPlaying) play();
  }
  if (target.id === 'log-file') {
    const file = target.files?.[0];
    if (!file) return;
    if (file.size > 1048576) { feedback('File exceeds 1 MiB. Choose a smaller duel JSON.',true); return; }
    try {
      const text = await file.text();
      const textarea = document.getElementById('log-json');
      if (!textarea) return;
      textarea.value = text;
      feedback('Local file loaded. Validate or import to check every round.');
    } catch { feedback('File could not be read. Choose a readable JSON file.',true); }
  }
});

window.addEventListener('hashchange', () => navigate(location.hash.slice(1)));
window.addEventListener('pagehide', stop);
document.addEventListener('visibilitychange', () => { if (document.hidden && state.playing) { stop(); draw(); } });
draw();
