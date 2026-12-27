// BotArena screens: Arena (live duel), Replay, Leaderboard, Version
// comparison and Developer (bot interface + duel-log export/import).
// Every screen is driven by the real engine in engine.js — no canned data.
// Screenshot states: ?shot=arena|replay|leaderboard|compare

import { runDuel, runLeaderboard, compareBotVersions, START_CAPACITY } from './engine.js';
import { BUILT_IN_BOTS, findBotById } from './bots.js';
import { exportDuelLogJSON, importDuelLogJSON, summarizeDuelLog } from './duel-log.js';

const screen = document.getElementById('screen');
const params = new URLSearchParams(location.search);
const shot = params.get('shot');

const state = {
  tab: ['arena', 'replay', 'leaderboard', 'compare', 'developer'].includes(shot) ? shot : 'arena',
  arena: { botA: 'sprint', botB: 'taktik', seed: 99, step: 38, playing: false, timer: null },
  replay: { botA: 'sprint', botB: 'marge', seed: 777, step: 39 },
  compare: { botX: 'sprint', botY: 'taktik' },
  importedLog: null,
  devMessage: '',
};
if (shot === 'replay') state.replay.step = 39;
if (shot === 'arena') state.arena.step = 38;

// Flatten both legs into 60 steps, tagging which bot sat in each seat.
function flattenLog(log) {
  const flat = [];
  log.legs.forEach((entries, legIdx) => {
    const seatBots = legIdx === 0 ? [log.botA, log.botB] : [log.botB, log.botA];
    entries.forEach((entry) => flat.push({ ...entry, seatBots }));
  });
  return flat;
}

// Running totals + capacity for each bot after `step` revealed orders.
function snapshotAt(log, step) {
  const flat = flattenLog(log);
  const totals = { [log.botA]: 0, [log.botB]: 0 };
  const capacity = { [log.botA]: START_CAPACITY, [log.botB]: START_CAPACITY };
  for (let i = 0; i < step && i < flat.length; i++) {
    const e = flat[i];
    if (e.orderIndex === 0) { capacity[log.botA] = START_CAPACITY; capacity[log.botB] = START_CAPACITY; }
    capacity[e.seatBots[0]] = e.capacityAfter[0];
    capacity[e.seatBots[1]] = e.capacityAfter[1];
    if (e.winnerSeat >= 0) totals[e.seatBots[e.winnerSeat]] += e.earned;
  }
  return { flat, totals, capacity, current: step > 0 ? flat[step - 1] : null };
}

function botOptions(selected) {
  return BUILT_IN_BOTS.map((b) =>
    `<option value="${b.id}"${b.id === selected ? ' selected' : ''}>${b.name}</option>`).join('');
}

function updateSeedBar(log) {
  document.getElementById('seedBig').textContent = log.seed;
  document.getElementById('hashBig').textContent = '#' + log.hash;
  const a = findBotById(log.botA), b = findBotById(log.botB);
  document.getElementById('matchBig').textContent =
    `${a.name} ${log.totals[log.botA]} — ${log.totals[log.botB]} ${b.name}`;
}

function botCard(bot, seatLabel, bid, isWinner, capacity, total) {
  const bidHtml = bid === null || bid === undefined
    ? '<span style="color:#7286c9">PASS</span>'
    : `${bid} <small>pts bid</small>`;
  return `<div class="card${isWinner ? ' winner' : ''}">
    <div class="seat">${seatLabel}${isWinner ? ' · ★ WINS ORDER' : ''}</div>
    <div class="name" style="color:${bot.color}">${bot.name}</div>
    <div class="tagline">${bot.tagline}</div>
    <div class="bid reveal">${bidHtml}</div>
    <div class="capbar"><div class="capfill" style="width:${(capacity / START_CAPACITY) * 100}%;background:${bot.color}"></div></div>
    <div class="stats"><span>Capacity <b>${capacity}</b>/${START_CAPACITY}</span><span>Score <b>${total}</b></span></div>
  </div>`;
}

// Shared duel stage used by Arena and Replay.
function duelStage(log, step) {
  const { flat, totals, capacity, current } = snapshotAt(log, step);
  const botA = findBotById(log.botA), botB = findBotById(log.botB);
  const shown = current || flat[0];
  const bidOf = (botId) => {
    if (!current) return null;
    return current.bids[current.seatBots.indexOf(botId)];
  };
  const winnerId = current && current.winnerSeat >= 0 ? current.seatBots[current.winnerSeat] : null;
  const total = Math.max(1, totals[log.botA] + totals[log.botB]);
  const chips = flat.map((e, i) => {
    let cls = 'chip';
    if (i < step && e.winnerSeat >= 0) cls += e.seatBots[e.winnerSeat] === log.botA ? ' done-a' : ' done-b';
    if (i === step - 1) cls += ' now';
    return `<div class="${cls}" title="Leg ${e.leg} order ${e.orderIndex + 1}">${e.orderIndex + 1}</div>`;
  }).join('');
  const finished = step >= flat.length;
  const verdict = finished
    ? (log.winner === 'draw' ? '🤝 Draw — totals are equal.' : `🏆 ${findBotById(log.winner).name} wins the duel ${log.totals[log.winner]} pts!`)
    : `Leg ${shown.leg} of 2 · order ${shown.orderIndex + 1} of 30 · step ${step}/60`;
  return `
  <div class="stage">
    ${botCard(botA, current && current.seatBots[0] === log.botA ? 'SEAT 0 · TIE PRIORITY' : 'SEAT 1', bidOf(log.botA), winnerId === log.botA, capacity[log.botA], totals[log.botA])}
    <div class="ticket">
      <div class="tlabel">DELIVERY ORDER</div>
      <div class="orderno">#${shown.orderIndex + 1} · LEG ${shown.leg}</div>
      <div class="size">${shown.size} <span style="font-size:22px">capacity units</span></div>
      <div class="ceil">Ceiling ${shown.ceiling} pts · cost ${shown.cost} pts</div>
      <div class="why">${current ? current.why : 'Press play or step forward to reveal the first sealed bids.'}</div>
      <div style="font-weight:900">${verdict}</div>
    </div>
    ${botCard(botB, current && current.seatBots[0] === log.botB ? 'SEAT 0 · TIE PRIORITY' : 'SEAT 1', bidOf(log.botB), winnerId === log.botB, capacity[log.botB], totals[log.botB])}
  </div>
  <div class="race">
    <div class="rlabel"><span style="color:${botA.color}">${botA.name} ${totals[log.botA]}</span><span>SCORE RACE</span><span style="color:${botB.color}">${totals[log.botB]} ${botB.name}</span></div>
    <div class="racebar"><div style="width:${(totals[log.botA] / total) * 100}%;background:${botA.color}"></div><div style="width:${(totals[log.botB] / total) * 100}%;background:${botB.color}"></div></div>
  </div>
  <div class="chips">${chips}</div>`;
}

function renderArena() {
  const s = state.arena;
  const log = runDuel(findBotById(s.botA), findBotById(s.botB), s.seed);
  updateSeedBar(log);
  screen.innerHTML = `
    <div class="controls">
      <label>BOT A</label><select id="arenaA">${botOptions(s.botA)}</select>
      <label>BOT B</label><select id="arenaB">${botOptions(s.botB)}</select>
      <label>SEED</label><input type="number" id="arenaSeed" value="${s.seed}">
      <button class="btn primary" id="arenaNew">New duel</button>
      <button class="btn" id="arenaBack">◀ Step back</button>
      <button class="btn primary" id="arenaPlay">${s.playing ? '⏸ Pause' : '▶ Play'}</button>
      <button class="btn" id="arenaFwd">Step forward ▶</button>
      <button class="btn" id="arenaRestart">↺ Restart</button>
    </div>
    ${duelStage(log, s.step)}`;
  const restart = () => { stopArena(); s.step = 0; render(); };
  document.getElementById('arenaNew').onclick = () => {
    s.botA = document.getElementById('arenaA').value;
    s.botB = document.getElementById('arenaB').value;
    s.seed = parseInt(document.getElementById('arenaSeed').value, 10) || 0;
    restart();
  };
  document.getElementById('arenaBack').onclick = () => { stopArena(); s.step = Math.max(0, s.step - 1); render(); };
  document.getElementById('arenaFwd').onclick = () => { stopArena(); s.step = Math.min(60, s.step + 1); render(); };
  document.getElementById('arenaRestart').onclick = restart;
  document.getElementById('arenaPlay').onclick = () => {
    if (s.playing) { stopArena(); render(); return; }
    if (s.step >= 60) s.step = 0;
    s.playing = true;
    s.timer = setInterval(() => {
      s.step += 1;
      if (s.step >= 60) stopArena();
      render();
    }, 650);
    render();
  };
}

function stopArena() {
  state.arena.playing = false;
  if (state.arena.timer) clearInterval(state.arena.timer);
  state.arena.timer = null;
}

function renderReplay() {
  const s = state.replay;
  const log = state.importedLog || runDuel(findBotById(s.botA), findBotById(s.botB), s.seed);
  updateSeedBar(log);
  const { current } = snapshotAt(log, s.step);
  screen.innerHTML = `
    <div class="controls">
      <label>BOT A</label><select id="replayA">${botOptions(s.botA)}</select>
      <label>BOT B</label><select id="replayB">${botOptions(s.botB)}</select>
      <label>SEED</label><input type="number" id="replaySeed" value="${s.seed}">
      <button class="btn primary" id="replayLoad">Open replay from seed</button>
      <button class="btn" id="replayBack">◀ Prev order</button>
      <button class="btn primary" id="replayFwd">Next order ▶</button>
      <label>STEP ${s.step}/60</label>
      <input type="range" id="replayRange" min="0" max="60" value="${s.step}" style="flex:1">
    </div>
    ${duelStage(log, s.step)}
    <div class="panel" style="margin-top:12px;padding:12px 20px">
      <p><b style="color:#facc15">Why:</b> ${current ? current.why : 'Step forward to see why each order was won or lost.'}
      &nbsp;·&nbsp; ${summarizeDuelLog(log, (id) => findBotById(id).name)}</p>
    </div>`;
  document.getElementById('replayLoad').onclick = () => {
    state.importedLog = null;
    s.botA = document.getElementById('replayA').value;
    s.botB = document.getElementById('replayB').value;
    s.seed = parseInt(document.getElementById('replaySeed').value, 10) || 0;
    s.step = 0; render();
  };
  document.getElementById('replayBack').onclick = () => { s.step = Math.max(0, s.step - 1); render(); };
  document.getElementById('replayFwd').onclick = () => { s.step = Math.min(60, s.step + 1); render(); };
  document.getElementById('replayRange').oninput = (e) => { s.step = parseInt(e.target.value, 10); render(); };
}

function renderLeaderboard() {
  const rows = runLeaderboard(BUILT_IN_BOTS);
  const top = rows[0];
  updateSeedBar(runDuel(top.bot, rows[1].bot, 42));
  document.getElementById('matchBig').textContent = `👑 ${top.bot.name} leads the league`;
  screen.innerHTML = `
    <div class="panel">
      <h2>🏆 League leaderboard</h2>
      <p>Round-robin: every pair meets in both seat orders on seeds 11, 42 and 777
      (${rows[0].played} duels per bot). League points: 3 per win, 1 per draw.</p>
      <table>
        <tr><th>#</th><th>BOT</th><th>PLAYED</th><th>W</th><th>D</th><th>L</th><th>LEAGUE PTS</th><th>AVG SCORE</th><th>STYLE</th></tr>
        ${rows.map((r, i) => `<tr class="${i === 0 ? 'first' : ''}">
          <td>${i + 1}</td>
          <td style="color:${r.bot.color};font-size:24px">${i === 0 ? '👑 ' : ''}${r.bot.name}</td>
          <td>${r.played}</td><td>${r.wins}</td><td>${r.draws}</td><td>${r.losses}</td>
          <td style="font-size:26px">${r.leaguePoints}</td><td>${r.avgScore.toFixed(1)}</td>
          <td style="color:#aebcf2;font-size:15px">${r.bot.tagline}</td></tr>`).join('')}
      </table>
    </div>`;
}

function renderCompare() {
  const s = state.compare;
  const botX = findBotById(s.botX), botY = findBotById(s.botY);
  const opponents = BUILT_IN_BOTS.filter((b) => b.id !== s.botX && b.id !== s.botY).slice(0, 3);
  const result = compareBotVersions(botX, botY, opponents);
  updateSeedBar(runDuel(botX, botY, 42));
  document.getElementById('matchBig').textContent =
    `${botY.name} vs ${botX.name}: ${result.diff >= 0 ? '+' : ''}${result.diff} pts`;
  screen.innerHTML = `
    <div class="controls">
      <label>VERSION X</label><select id="cmpX">${botOptions(s.botX)}</select>
      <label>VERSION Y</label><select id="cmpY">${botOptions(s.botY)}</select>
      <button class="btn primary" id="cmpRun">Compare on identical tasks</button>
      <span style="font-weight:800">Same 3 opponents · same seeds 7, 42, 2026 · both seat orders inside every duel</span>
    </div>
    <div class="panel">
      <h2>⇄ <span style="color:${botX.color}">${botX.name}</span> → <span style="color:${botY.color}">${botY.name}</span>
        <span class="${result.diff >= 0 ? 'diff-pos' : 'diff-neg'}">${result.diff >= 0 ? '+' : ''}${result.diff} pts total</span></h2>
      <table>
        <tr><th>OPPONENT</th><th>${botX.name.toUpperCase()} (X)</th><th>${botY.name.toUpperCase()} (Y)</th><th>DIFF Y−X</th></tr>
        ${result.rows.map((r) => `<tr><td style="color:${r.opponent.color};font-size:23px">${r.opponent.name}</td>
          <td>${r.scoreX}</td><td>${r.scoreY}</td>
          <td class="${r.diff >= 0 ? 'diff-pos' : 'diff-neg'}" style="font-size:24px">${r.diff >= 0 ? '+' : ''}${r.diff}</td></tr>
          `).join('')}
        <tr><td>TOTAL</td><td>${result.totalX}</td><td>${result.totalY}</td>
          <td class="${result.diff >= 0 ? 'diff-pos' : 'diff-neg'}" style="font-size:26px">${result.diff >= 0 ? '+' : ''}${result.diff}</td></tr>
      </table>
      <p style="margin-top:12px"><b>${result.changedOrders.length} orders changed hands</b> between versions — first ${Math.min(14, result.changedOrders.length)}:</p>
      <div class="changed">
        ${result.changedOrders.slice(0, 14).map((c) =>
          `<span>vs ${c.opponent} · seed ${c.seed} · L${c.leg}#${c.orderIndex + 1} (size ${c.size}, ceil ${c.ceiling}) · X bid ${c.bidX ?? 'pass'} → Y bid ${c.bidY ?? 'pass'} · ${c.result}</span>`).join('')}
      </div>
    </div>`;
  document.getElementById('cmpRun').onclick = () => {
    s.botX = document.getElementById('cmpX').value;
    s.botY = document.getElementById('cmpY').value;
    if (s.botX === s.botY) s.botY = BUILT_IN_BOTS.find((b) => b.id !== s.botX).id;
    render();
  };
}

function renderDeveloper() {
  const log = runDuel(findBotById(state.arena.botA), findBotById(state.arena.botB), state.arena.seed);
  updateSeedBar(log);
  screen.innerHTML = `
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px">
      <div class="panel">
        <h2>&lt;/&gt; Write your own bot</h2>
        <p>A bot is one object with a <b>decideBid(visibleState)</b> function. It sees only the
        order size, ceiling, cost and its own capacity — never the rival bid. Return an integer
        bid above cost and at or below the ceiling, or <b>null</b> to pass. Keep it deterministic.</p>
        <pre>export const myBot = {
  id: 'my-bot', name: 'MyBot', color: '#38bdf8',
  tagline: 'Bids halfway to the ceiling.',
  decideBid(state) {
    // state: orderIndex, ordersLeft, size, ceiling,
    // cost, capacityLeft, ownScore, seed, leg, seat
    if (state.capacityLeft &lt; state.size) return null;
    const margin = state.ceiling - state.cost;
    return state.cost + Math.max(1, Math.round(margin / 2));
  },
};
// then add myBot to BUILT_IN_BOTS in src/bots.js</pre>
        <p style="margin-top:10px">Built-ins: ${BUILT_IN_BOTS.map((b) => `<b style="color:${b.color}">${b.name}</b>`).join(' · ')}</p>
      </div>
      <div class="panel">
        <h2>⇅ Duel-log export / import</h2>
        <p><b>exportDuelLogJSON(log)</b> serialises the full duel (seed, orders, every bid, hash).
        <b>importDuelLogJSON(text)</b> validates it — hash included — and loads it into Replay.</p>
        <textarea id="logText">${exportDuelLogJSON(log).slice(0, 900)}…</textarea>
        <div class="controls" style="margin-top:10px">
          <button class="btn primary" id="exportBtn">Export current duel JSON</button>
          <button class="btn" id="downloadBtn">Download .json</button>
          <button class="btn" id="importBtn">Import into Replay</button>
        </div>
        <p id="devMsg" style="color:#facc15;font-weight:700">${state.devMessage}</p>
      </div>
    </div>`;
  const area = document.getElementById('logText');
  document.getElementById('exportBtn').onclick = () => {
    area.value = exportDuelLogJSON(log);
    state.devMessage = `Exported ${summarizeDuelLog(log, (id) => findBotById(id).name)}`;
    document.getElementById('devMsg').textContent = state.devMessage;
  };
  document.getElementById('downloadBtn').onclick = () => {
    const blob = new Blob([exportDuelLogJSON(log)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `botarena-seed-${log.seed}-${log.hash}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  document.getElementById('importBtn').onclick = () => {
    try {
      state.importedLog = importDuelLogJSON(area.value);
      state.replay.step = 0;
      state.tab = 'replay';
      render();
    } catch (err) {
      document.getElementById('devMsg').textContent = err.message;
    }
  };
}

function render() {
  document.querySelectorAll('#tabs button').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === state.tab);
  });
  if (state.tab !== 'arena') stopArena();
  ({ arena: renderArena, replay: renderReplay, leaderboard: renderLeaderboard,
     compare: renderCompare, developer: renderDeveloper })[state.tab]();
}

document.querySelectorAll('#tabs button').forEach((btn) => {
  btn.onclick = () => { state.tab = btn.dataset.tab; render(); };
});

// First paint is already mid-duel, so the arena looks alive immediately.
render();
