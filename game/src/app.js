// BotArena UI: arena, replay, leaderboard, version comparison, developer.
// Every screen is driven by the real engine in engine.js — no canned data.
import { runDuel, exportDuelLog, importDuelLog, START_CAPACITY } from './engine.js';
import { BOTS, VERSIONS, botById } from './bots.js';

const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const params = new URLSearchParams(location.search);

// ---------- shared duel viewer (arena + replay) ----------
function botOptions(selected, list = BOTS) {
  return list.map((b) => `<option value="${b.id}" ${b.id === selected ? 'selected' : ''}>${b.name}</option>`).join('');
}

function viewerHTML(prefix, botX, botY, seed) {
  return `<div class="card">
    <div class="row">
      <label>Bot X (seat A first)<select id="${prefix}-x">${botOptions(botX)}</select></label>
      <label>Bot Y (seat B first)<select id="${prefix}-y">${botOptions(botY)}</select></label>
      <label>Seed<input id="${prefix}-seed" value="${esc(seed)}" size="12"></label>
      <button class="btn" id="${prefix}-load">Load duel</button>
      <span class="seedhash mono" id="${prefix}-meta"></span>
    </div>
    <div class="row" style="margin-top:12px">
      <button class="btn" id="${prefix}-back">⏮ Back</button>
      <button class="btn" id="${prefix}-play">▶ Play</button>
      <button class="btn" id="${prefix}-step">Step ⏭</button>
      <input type="range" id="${prefix}-range" min="0" max="59" value="0">
      <span id="${prefix}-pos" class="mono"></span>
    </div>
    <div id="${prefix}-stage"></div>
  </div>`;
}

function mountViewer(prefix, initial) {
  const el = $(`#tab-${prefix === 'arena' ? 'arena' : 'replay'}`);
  el.innerHTML = viewerHTML(prefix, initial.x, initial.y, initial.seed);
  let log = null, pos = initial.pos ?? 0, timer = null;
  const flat = () => log.playings.flatMap((p) => p.rows);

  function render() {
    const rows = flat();
    const row = rows[pos];
    const seatA = row.playing === 1 ? botById(log.botX) : botById(log.botY);
    const seatB = row.playing === 1 ? botById(log.botY) : botById(log.botX);
    $(`#${prefix}-meta`).textContent = `seed ${log.seed} · log #${log.hash}`;
    $(`#${prefix}-pos`).textContent = `playing ${row.playing}/2 · order ${row.index + 1}/30`;
    $(`#${prefix}-range`).value = pos;
    const card = (seat, bot, bid, note, cap, score) => `
      <div class="botcard ${seat} ${row.winner === seat ? 'winner' : ''}">
        <div class="muted">Seat ${seat}${row.playing === 2 ? ' (swapped)' : ''}</div>
        <div class="big">${esc(bot.name)}</div>
        <div class="bid">${bid === null ? 'PASS' : bid}</div>
        <div class="muted">${bid === null ? esc(note || 'passed') : `profit if won: ${bid - row.cost}`}</div>
        <div>Capacity left: <b>${cap}</b> / ${START_CAPACITY}</div>
        <div class="bar"><i style="width:${(cap / START_CAPACITY) * 100}%"></i></div>
        <div style="margin-top:6px">Score this playing: <b>${score}</b></div>
      </div>`;
    const strip = log.playings[row.playing - 1].rows.map((r, i) =>
      `<div class="${i === row.index ? 'cur' : r.winner ? 'w' + r.winner : ''}" title="order ${i + 1}">${r.size}</div>`).join('');
    const done = pos === 59;
    $(`#${prefix}-stage`).innerHTML = `
      <div class="row" style="margin-top:14px">
        <span class="big">Order ${row.index + 1}: ${row.size} capacity units</span>
        <span>ceiling <b>${row.ceiling}</b> · cost <b>${row.cost}</b> (3/unit) · valid bid: ${row.cost + 1}–${row.ceiling}</span>
      </div>
      <div class="orderstrip">${strip}</div>
      <div class="vs">
        ${card('A', seatA, row.bidA, row.noteA, row.capacityA, row.scoreA)}
        <div style="align-self:center" class="big">VS</div>
        ${card('B', seatB, row.bidB, row.noteB, row.capacityB, row.scoreB)}
      </div>
      <p class="reason">${row.winner ? '🏆 ' : ''}${esc(row.reason)}${row.winner ? ` Profit <b class="win">+${row.profit}</b>.` : ''}</p>
      ${done ? `<p class="big">Duel result: ${esc(botById(log.botX).name)} ${log.totalX} — ${log.totalY} ${esc(botById(log.botY).name)}${log.winner ? ` · winner: ${esc(botById(log.winner).name)}` : ' · draw'}</p>` : ''}`;
  }

  function load(keepPos = false) {
    log = runDuel($(`#${prefix}-seed`).value || '1', botById($(`#${prefix}-x`).value), botById($(`#${prefix}-y`).value));
    if (!keepPos) pos = 0;
    render();
  }
  $(`#${prefix}-load`).onclick = () => load();
  $(`#${prefix}-step`).onclick = () => { pos = Math.min(59, pos + 1); render(); };
  $(`#${prefix}-back`).onclick = () => { pos = Math.max(0, pos - 1); render(); };
  $(`#${prefix}-range`).oninput = (e) => { pos = Number(e.target.value); render(); };
  $(`#${prefix}-play`).onclick = (e) => {
    if (timer) { clearInterval(timer); timer = null; e.target.textContent = '▶ Play'; return; }
    e.target.textContent = '⏸ Pause';
    timer = setInterval(() => {
      if (pos >= 59) { clearInterval(timer); timer = null; e.target.textContent = '▶ Play'; return; }
      pos++; render();
    }, 650);
  };
  load(true);
  return { setLog(newLog) { log = newLog; pos = 0; render(); }, getLog: () => log };
}

// ---------- leaderboard: round-robin, every pair, both seat orders ----------
function renderBoard() {
  const seeds = Array.from({ length: 12 }, (_, i) => `league-${i + 1}`);
  const table = new Map(BOTS.map((b) => [b.id, { bot: b, w: 0, d: 0, l: 0, pts: 0, score: 0, games: 0 }]));
  for (let i = 0; i < BOTS.length; i++) for (let j = i + 1; j < BOTS.length; j++) {
    for (const seed of seeds) {
      const log = runDuel(seed, BOTS[i], BOTS[j]); // duel itself swaps seats
      const a = table.get(BOTS[i].id), b = table.get(BOTS[j].id);
      a.score += log.totalX; b.score += log.totalY; a.games++; b.games++;
      if (log.winner === BOTS[i].id) { a.w++; b.l++; a.pts += 3; }
      else if (log.winner === BOTS[j].id) { b.w++; a.l++; b.pts += 3; }
      else { a.d++; b.d++; a.pts++; b.pts++; }
    }
  }
  const rows = [...table.values()].sort((x, y) => y.pts - x.pts || y.score / y.games - x.score / x.games);
  $('#tab-board').innerHTML = `<div class="card">
    <div class="big">Leaderboard — round-robin</div>
    <p class="muted">Every pair of built-in bots, ${seeds.length} seeds, each duel played twice with seats swapped (both seat orders). 3 points per win, 1 per draw.</p>
    <table><tr><th>#</th><th>Bot</th><th>Style</th><th>W</th><th>D</th><th>L</th><th>League points</th><th>Avg score</th></tr>
    ${rows.map((r, i) => `<tr><td>${i + 1}</td><td><b>${esc(r.bot.name)}</b></td><td class="muted">${esc(r.bot.blurb)}</td><td>${r.w}</td><td>${r.d}</td><td>${r.l}</td><td><b>${r.pts}</b></td><td>${(r.score / r.games).toFixed(1)}</td></tr>`).join('')}
    </table></div>`;
}

// ---------- version comparison ----------
function renderCompare(xId = 'taktik-v1', yId = 'taktik-v2') {
  const opponents = BOTS.filter((b) => !['taktik', 'marge'].includes(b.id)).slice(0, 3);
  const seeds = Array.from({ length: 8 }, (_, i) => `cmp-${i + 1}`);
  const X = botById(xId), Y = botById(yId);
  let changed = [], sumX = 0, sumY = 0, winsX = 0, winsY = 0, draws = 0;
  const perOpp = opponents.map((opp) => {
    let sx = 0, sy = 0;
    for (const seed of seeds) {
      const lx = runDuel(seed, X, opp), ly = runDuel(seed, Y, opp);
      sx += lx.totalX; sy += ly.totalX; sumX += lx.totalX; sumY += ly.totalX;
      if (lx.winner === X.id) winsX++; else if (!lx.winner) draws++;
      if (ly.winner === Y.id) winsY++;
      lx.playings.forEach((p, pi) => p.rows.forEach((r, ri) => {
        const other = ly.playings[pi].rows[ri];
        if (r.winnerBot !== other.winnerBot && changed.length < 14) {
          changed.push({ opp: opp.name, seed, playing: pi + 1, order: ri + 1, size: r.size, ceiling: r.ceiling,
            xBid: r.bidA, yBid: other.bidA, xWin: r.winnerBot === X.id, yWin: other.winnerBot === Y.id });
        }
      }));
    }
    return { opp, sx, sy };
  });
  $('#tab-compare').innerHTML = `<div class="card">
    <div class="big">Version comparison</div>
    <p class="muted">Two versions against the same three opponents on the same ${seeds.length} seeds each. Identical tasks — only the bot changed.</p>
    <div class="row">
      <label>Version X<select id="cmp-x">${botOptions(xId, VERSIONS)}</select></label>
      <label>Version Y<select id="cmp-y">${botOptions(yId, VERSIONS)}</select></label>
      <button class="btn" id="cmp-run">Compare</button>
      <span class="big">${esc(X.name)} ${sumX} pts (${winsX} duel wins) · ${esc(Y.name)} ${sumY} pts (${winsY} duel wins) · diff <span class="${sumY >= sumX ? 'win' : 'err'}">${sumY - sumX >= 0 ? '+' : ''}${sumY - sumX}</span></span>
    </div>
    <table style="margin-top:12px"><tr><th>Opponent</th><th>${esc(X.name)} total</th><th>${esc(Y.name)} total</th><th>Difference (Y−X)</th></tr>
    ${perOpp.map((r) => `<tr><td>${esc(r.opp.name)}</td><td>${r.sx}</td><td>${r.sy}</td><td>${r.sy - r.sx >= 0 ? '+' : ''}${r.sy - r.sx}</td></tr>`).join('')}
    </table>
    <h3>Orders where the result changed</h3>
    <table><tr><th>Opponent</th><th>Seed</th><th>Playing</th><th>Order</th><th>Size / ceiling</th><th>${esc(X.name)} bid</th><th>${esc(Y.name)} bid</th><th>Outcome</th></tr>
    ${changed.map((c) => `<tr><td>${esc(c.opp)}</td><td class="mono">${esc(c.seed)}</td><td>${c.playing}</td><td>${c.order}</td><td>${c.size} / ${c.ceiling}</td><td>${c.xBid ?? 'PASS'}</td><td>${c.yBid ?? 'PASS'}</td><td>${c.yWin && !c.xWin ? 'Y now wins it' : c.xWin && !c.yWin ? 'X won it, Y lost it' : 'winner changed'}</td></tr>`).join('') || '<tr><td colspan="8">No order changed hands.</td></tr>'}
    </table></div>`;
  $('#cmp-run').onclick = () => renderCompare($('#cmp-x').value, $('#cmp-y').value);
}

// ---------- developer page ----------
function renderDev(arena) {
  $('#tab-dev').innerHTML = `<div class="card">
    <div class="big">Developer — write your own bot</div>
    <p>A bot is a JavaScript object whose <code>bid(state)</code> returns an integer bid in points, or <code>null</code> to pass.
    The state is everything a bot may see: the order and its own remaining capacity. Bids must be above cost
    (3 points per capacity unit) and at most the ceiling; anything else counts as a pass.</p>
    <pre>// game/src/bots.js — add yours to BOTS and it appears everywhere.
{
  id: 'my-bot', name: 'MyBot', blurb: 'What it does.',
  bid(state) {
    // state: { seed, playing, seat, orderIndex, ordersLeft,
    //          size, ceiling, cost, capacityLeft, score, rng }
    if (state.capacityLeft &lt; state.size) return null;      // pass
    const margin = state.ordersLeft &gt; 10 ? 2 : 1;          // adapt
    return Math.min(state.ceiling, state.cost + margin);   // integer bid
  }
}</pre>
    <h3>Duel log — JSON export / import</h3>
    <p class="muted">Export the current arena duel as a full JSON log (seed, orders, both playings, hash).
    Importing a log verifies its hash and loads it into Replay, so a loss can be stepped through move by move.</p>
    <div class="row">
      <button class="btn" id="dev-export">Export arena duel log</button>
      <label>Import log file<input type="file" id="dev-file" accept=".json,application/json"></label>
      <span id="dev-msg"></span>
    </div>
    <textarea id="dev-json" rows="8" style="width:100%;margin-top:10px" placeholder="…or paste a duel log JSON here"></textarea>
    <div class="row" style="margin-top:8px"><button class="btn" id="dev-import">Import pasted log into Replay</button></div>
  </div>`;
  $('#dev-export').onclick = () => {
    const text = exportDuelLog(arena.getLog());
    $('#dev-json').value = text;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = `botarena-duel-${arena.getLog().seed}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const doImport = (text) => {
    try {
      const log = importDuelLog(text);
      replay.setLog(log);
      switchTab('replay');
      $('#dev-msg').innerHTML = `<span class="win">Imported duel seed ${esc(log.seed)} (#${log.hash}) into Replay.</span>`;
    } catch (err) {
      $('#dev-msg').innerHTML = `<span class="err">Import failed: ${esc(err.message)}</span>`;
    }
  };
  $('#dev-import').onclick = () => doImport($('#dev-json').value);
  $('#dev-file').onchange = async (e) => { if (e.target.files[0]) doImport(await e.target.files[0].text()); };
}

// ---------- boot ----------
function switchTab(name) {
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === name));
  document.querySelectorAll('main section').forEach((s) => s.classList.toggle('on', s.id === `tab-${name}`));
}
document.querySelectorAll('#tabs button').forEach((b) => { b.onclick = () => switchTab(b.dataset.tab); });

const seed = params.get('seed') || 'arena-7';
const arena = mountViewer('arena', { x: 'taktik', y: 'sprint', seed, pos: Number(params.get('pos') || 17) });
const replay = mountViewer('replay', { x: 'marge', y: 'taktik', seed, pos: Number(params.get('rpos') || 41) });
renderBoard();
renderCompare();
renderDev(arena);
if (params.get('tab')) switchTab(params.get('tab'));
