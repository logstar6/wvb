import { loadModel, price, lineup, american, expit } from './engine.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pct = (p, d = 1) => (p * 100).toFixed(d) + '%';
const sgn = (x, d = 1) => (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(d);
const CA = 'var(--a)', CB = 'var(--b)';
// ---------- team colours: primaries; if too similar, the second team uses its secondary; then nudged lighter/darker until readable ----------
const hex = (h) => { h = String(h || '#888').replace('#', ''); if (h.length === 3) h = h.split('').map((c) => c + c).join(''); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) || 0); };
const toHex = (c) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
const lumi = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
const contrast = (x, y) => { const a = lumi(x), b = lumi(y); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
const lab = (c) => { let [r, g, b] = c.map((v) => { v /= 255; return v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92; }); let x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047, y = r * 0.2126 + g * 0.7152 + b * 0.0722, z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883; const F = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116); x = F(x); y = F(y); z = F(z); return [116 * y - 16, 500 * (x - y), 200 * (y - z)]; };
const dE = (p, q) => { const A = lab(p), B = lab(q); return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]); };
const isDark = () => matchMedia('(prefers-color-scheme: dark)').matches;
function readable(c) { const dk = isDark(), bg = dk ? [28, 28, 30] : [255, 255, 255], tgt = dk ? [255, 255, 255] : [0, 0, 0]; let x = c.slice(); for (let i = 0; i < 12 && contrast(x, bg) < 2.3; i++) x = x.map((v, k) => v + (tgt[k] - v) * 0.12); return x; }
const hsv = (c) => { const [r, g, b] = c.map((v) => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let h = 0; if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return [(h * 60 + 360) % 360, mx ? d / mx : 0]; };
// similar = close in Lab, or the same hue family (e.g. two blues, red vs orange-red)
const similar = (p, q) => { if (dE(p, q) < 45) return true; const [h1, s1] = hsv(p), [h2, s2] = hsv(q); const dh = Math.min(Math.abs(h1 - h2), 360 - Math.abs(h1 - h2)); return s1 > 0.25 && s2 > 0.25 && dh < 32; };
function teamColors() {
  const A = team(S.a), B = team(S.b), pa = hex(A.col?.[0]), pb = hex(B.col?.[0]), sa = hex(A.col?.[1]), sb = hex(B.col?.[1]), R = readable, W = isDark() ? [255, 255, 255] : [60, 60, 67];
  let ca = pa, cb = pb;
  if (similar(R(pa), R(pb))) {
    if (!similar(R(pa), R(sb))) cb = sb; else if (!similar(R(sa), R(pb))) ca = sa; else cb = W;
    if (similar(R(ca), R(cb))) cb = W;
  }
  ca = R(ca); cb = R(cb);
  const r = document.documentElement.style; r.setProperty('--a', toHex(ca)); r.setProperty('--b', toHex(cb)); r.setProperty('--a-ink', lumi(ca) > 0.45 ? '#000' : '#fff'); r.setProperty('--b-ink', lumi(cb) > 0.45 ? '#000' : '#fff');
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => M && render());
let M = null;
const LS = { get: (k, d) => { try { return JSON.parse(localStorage.getItem('wvb.' + k)) ?? d; } catch { return d; } }, set: (k, v) => localStorage.setItem('wvb.' + k, JSON.stringify(v)) };
const S = { tab: 'match', a: null, b: null, site: 'neutral', side: 'a', ov: LS.get('ov', {}), tot: null, spr: null, ml: ['', ''], bracket: null };
const save = () => { LS.set('ov', S.ov); LS.set('sel', { a: S.a, b: S.b, site: S.site }); };
const ovOf = (tid) => S.ov[tid] || {};
const nEdits = (tid) => Object.keys(ovOf(tid)).length;

// ---------- helpers ----------
const team = (id) => M.team(id);
const logoURL = (t, v = 'bgl') => t?.seo ? 'https://www.ncaa.com/sites/default/files/images/logos/schools/' + v + '/' + t.seo + '.svg' : '';
const initials = (n) => String(n || '?').replace(/[^A-Za-z& ]/g, '').split(' ').filter(Boolean).map((w) => w[0]).join('').slice(0, 3).toUpperCase();
function logo(t, cls = '') {
  return '<div class="logo ' + cls + '"><picture><source media="(prefers-color-scheme: dark)" srcset="' + logoURL(t, 'bgd') + '"><img src="' + logoURL(t) + '" alt="" onerror="this.closest(\'.logo\').classList.add(\'nologo\');this.closest(\'picture\').replaceWith(document.createTextNode(\'' + initials(t?.name) + '\'))"></picture></div>';
}
const rank = () => { if (!M._rank) { M._rank = new Map([...M.teams].sort((x, y) => y.r - x.r).map((t, i) => [t.id, i + 1])); } return M._rank; };
const confName = (s) => String(s || '').split('-').map((w) => (w.length <= 4 && !/\d/.test(w) && !['big', 'ten', 'east', 'west', 'sun', 'belt', 'mid', 'ivy', 'sky', 'pac', 'coast'].includes(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1))).join(' ');
const rec = (t) => (t.w ?? 0) + '-' + (t.l ?? 0);
const siteLabel = () => (S.site === 'neutral' ? 'Neutral site' : team(S.site === 'a' ? S.a : S.b).name + ' home');
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('on'), 1600); }
const haptic = () => { try { navigator.vibrate && navigator.vibrate(8); } catch {} };
const cur = () => price(M, S.a, S.b, S.site, ovOf(S.a), ovOf(S.b));
const dflt = () => price(M, S.a, S.b, S.site, {}, {});

// ---------- sheet ----------
function openSheet(html, onMount) {
  const old = $('#sheet-body'), nb = old.cloneNode(false); old.replaceWith(nb);   // fresh node: no listeners left over from earlier sheets
  nb.innerHTML = html; $('#sheet').classList.add('open'); $('#sheet').setAttribute('aria-hidden', 'false');
  $('#sheet-body').scrollTop = 0; onMount && onMount($('#sheet-body'));
}
function closeSheet() { $('#sheet').classList.remove('open'); $('#sheet').setAttribute('aria-hidden', 'true'); }
$('#sheet .sheet-bg').addEventListener('click', closeSheet);
(() => { // swipe down to close
  const c = $('#sheet .sheet-card'); let y0 = null, dy = 0;
  c.addEventListener('touchstart', (e) => { if ($('#sheet-body').scrollTop <= 0) { y0 = e.touches[0].clientY; dy = 0; } }, { passive: true });
  c.addEventListener('touchmove', (e) => { if (y0 == null) return; dy = e.touches[0].clientY - y0; if (dy > 0) { c.style.transition = 'none'; c.style.transform = 'translateY(' + dy + 'px)'; } }, { passive: true });
  c.addEventListener('touchend', () => { c.style.transition = ''; c.style.transform = ''; if (y0 != null && dy > 110) closeSheet(); y0 = null; });
})();

function pickTeam(which) {
  const alive = bracketAlive();
  const all = [...M.teams].sort((x, y) => y.r - x.r);
  const rowHtml = (t) => '<button class="li" data-id="' + t.id + '" data-q="' + esc((t.name + ' ' + t.full + ' ' + t.conf).toLowerCase()) + '">' + logo(t, 'sm') +
    '<div class="k" style="text-align:left"><div style="font-weight:600">' + esc(t.name) + '</div><div class="tiny">' + esc(confName(t.conf)) + ' · ' + rec(t) + '</div></div><div class="v">#' + rank().get(t.id) + '<small>rating</small></div></button>';
  openSheet('<h3>Choose ' + (which === 'a' ? 'first' : which === 'b' ? 'second' : 'a') + ' team</h3><input class="search" placeholder="Search teams or conferences" autocomplete="off">' +
    (alive.length ? '<div class="sec">Still alive — NCAA tournament</div><div class="list al">' + alive.map((id) => rowHtml(team(id))).join('') + '</div>' : '') +
    '<div class="sec">All teams · by model rating</div><div class="list all">' + all.map(rowHtml).join('') + '</div>', (b) => {
    const inp = $('.search', b);
    inp.addEventListener('input', () => { const q = inp.value.trim().toLowerCase(); b.querySelectorAll('.li').forEach((li) => { li.style.display = !q || li.dataset.q.includes(q) ? '' : 'none'; }); });
    b.addEventListener('click', (e) => {
      const li = e.target.closest('.li[data-id]'); if (!li) return; const id = +li.dataset.id; if (!M.teamIx.has(id)) return;
      if (which === 's') { S.schedTeam = id; closeSheet(); haptic(); render(); return; }
      if (which === 'a') { if (id === S.b) S.b = S.a; S.a = id; } else { if (id === S.a) S.a = S.b; S.b = id; }
      S.tot = S.spr = null; save(); closeSheet(); haptic(); render();
    });
  });
}

// ---------- bracket ----------
function bracketGames() { return M.bracket?.games || []; }
const idByName = (n) => { const t = M.teams.find((x) => x.name === n); return t ? t.id : null; };
function bracketAlive() {
  const g = bracketGames(); if (!g.length) return [];
  const out = new Set(); const lost = new Set();
  g.forEach((x) => x.teams.forEach((t) => { if (x.state === 'F' && !t.win) lost.add(t.name); }));
  g.forEach((x) => x.teams.forEach((t) => { if (!lost.has(t.name)) out.add(t.name); }));
  return [...out].map(idByName).filter(Boolean).sort((x, y) => team(y).r - team(x).r);
}
function hostFor(pos) {    // regional host = seed-1 team among the third-round games feeding this quarterfinal (or the quarterfinal itself)
  const g = bracketGames(); const q = pos >= 400 && pos < 500 ? pos : pos >= 300 && pos < 400 ? g.find((x) => x.pos === pos)?.to : null;
  if (!q) return null;
  const feeders = g.filter((x) => x.to === q);
  for (const f of feeders) for (const t of f.teams) if (t.seed === 1) return idByName(t.name);
  return null;
}
function upcoming() {
  return bracketGames().filter((x) => x.state !== 'F' && x.teams.length === 2).map((x) => {
    const [t1, t2] = x.teams.map((t) => idByName(t.name)); const h = hostFor(x.pos);
    const a = h === t2 ? t2 : t1, b = a === t1 ? t2 : t1;
    return { a, b, site: h && (h === a) ? 'a' : 'neutral', date: x.date, pos: x.pos };
  }).filter((x) => x.a && x.b).sort((x, y) => x.date.localeCompare(y.date) || x.pos - y.pos);
}
const roundName = (pos) => (pos < 400 ? 'Regional semi' : pos < 500 ? 'Regional final' : pos < 600 ? 'Semifinal' : 'Final');
const dshort = (d) => { const [m, dd] = d.split('/'); return ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m] + ' ' + +dd; };

// ---------- charts ----------
function scoreChart(s, A, B) {
  const W = 340, H = 170, labs = ['3-0', '3-1', '3-2', '2-3', '1-3', '0-3'], mx = Math.max(...s) * 1.18, bw = 40, gap = (W - 6 * bw) / 7;
  let g = '';
  s.forEach((v, i) => {
    const h = (v / mx) * (H - 44), x = gap + i * (bw + gap), y = H - 24 - h, col = i < 3 ? CA : CB;
    g += '<rect class="grow-bar" style="animation-delay:' + i * 40 + 'ms" x="' + x + '" y="' + y + '" width="' + bw + '" height="' + h + '" rx="7" fill="' + col + '" opacity="' + (i === 2 || i === 3 ? .7 : 1) + '"/>' +
      '<text class="val" x="' + (x + bw / 2) + '" y="' + (y - 6) + '" text-anchor="middle">' + Math.round(v * 100) + '%</text>' +
      '<text x="' + (x + bw / 2) + '" y="' + (H - 6) + '" text-anchor="middle" style="font-weight:600">' + labs[i] + '</text>';
  });
  return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '">' + g + '</svg><div class="row tiny" style="justify-content:space-between;margin-top:4px"><span><span class="dot" style="background:' + CA + '"></span> ' + esc(A) + ' wins</span><span>' + esc(B) + ' wins <span class="dot" style="background:' + CB + '"></span></span></div>';
}
function pmfChart(id, xs, ps, lineX, leftCol, rightCol) {      // area pmf with split at lineX (x.5)
  const W = 340, H = 140, x0 = xs[0], x1 = xs[xs.length - 1], mx = Math.max(...ps) * 1.1;
  const X = (x) => 6 + ((x - x0) / (x1 - x0)) * (W - 12), Y = (p) => H - 22 - (p / mx) * (H - 34);
  let L = '', R = '';
  xs.forEach((x, i) => { const bx = X(x - .5), bw = Math.max(X(x + .5) - X(x - .5) - .6, .8), y = Y(ps[i]); const r = '<rect x="' + bx.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + bw.toFixed(2) + '" height="' + (H - 22 - y).toFixed(1) + '"/>'; if (x > lineX) R += r; else L += r; });
  const ticks = []; const step = (x1 - x0) > 120 ? 30 : (x1 - x0) > 50 ? 10 : 5; for (let t = Math.ceil(x0 / step) * step; t <= x1; t += step) ticks.push(t);
  return '<svg class="chart" id="' + id + '" viewBox="0 0 ' + W + ' ' + H + '"><g class="L" fill="' + leftCol + '" opacity=".55">' + L + '</g><g class="R" fill="' + rightCol + '">' + R + '</g>' +
    '<line class="mk" x1="' + X(lineX) + '" x2="' + X(lineX) + '" y1="6" y2="' + (H - 20) + '" stroke="var(--tx)" stroke-width="2" stroke-dasharray="4 3"/>' +
    ticks.map((t) => '<text x="' + X(t) + '" y="' + (H - 4) + '" text-anchor="middle">' + t + '</text>').join('') + '</svg>';
}
function updatePmf(svg, xs, lineX) {
  const W = 340, x0 = xs[0], x1 = xs[xs.length - 1], X = (x) => 6 + ((x - x0) / (x1 - x0)) * (W - 12);
  const L = svg.querySelector('.L'), R = svg.querySelector('.R'); const all = [...L.children, ...R.children];
  all.sort((p, q) => +p.getAttribute('x') - +q.getAttribute('x'));
  all.forEach((r, i) => (xs[i] > lineX ? R : L).appendChild(r));
  const mk = svg.querySelector('.mk'); mk.setAttribute('x1', X(lineX)); mk.setAttribute('x2', X(lineX));
}
function lineChart(series, opts = {}) {   // series: [{pts:[[x,y]], col, dots, w}]
  const W = 340, H = opts.h || 170, all = series.flatMap((s) => s.pts); if (!all.length) return '';
  const xa = all.map((p) => p[0]), ya = all.map((p) => p[1]);
  const x0 = opts.x0 ?? Math.min(...xa), x1 = opts.x1 ?? Math.max(...xa), y0 = opts.y0 ?? Math.min(...ya), y1 = opts.y1 ?? Math.max(...ya);
  const X = (x) => 30 + ((x - x0) / (x1 - x0 || 1)) * (W - 40), Y = (y) => H - 20 - ((y - y0) / (y1 - y0 || 1)) * (H - 32);
  let g = '';
  (opts.hlines || []).forEach((h) => (g += '<line x1="30" x2="' + (W - 10) + '" y1="' + Y(h.y) + '" y2="' + Y(h.y) + '" stroke="var(--sep)" stroke-width="1" ' + (h.dash ? 'stroke-dasharray="3 3"' : '') + '/><text x="26" y="' + (Y(h.y) + 4) + '" text-anchor="end">' + h.label + '</text>'));
  (opts.diag ? ['<line x1="' + X(x0) + '" y1="' + Y(x0) + '" x2="' + X(x1) + '" y2="' + Y(x1) + '" stroke="var(--tx3)" stroke-dasharray="4 3"/>'] : []).forEach((d) => (g += d));
  series.forEach((s) => {
    if (s.dots) s.pts.forEach((p) => (g += '<circle cx="' + X(p[0]).toFixed(1) + '" cy="' + Y(p[1]).toFixed(1) + '" r="' + (s.r || 3) + '" fill="' + s.col + '" opacity="' + (s.op ?? .45) + '"/>'));
    if (s.line && s.pts.length > 1) g += '<path d="' + s.pts.map((p, i) => (i ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1)).join('') + '" fill="none" stroke="' + s.col + '" stroke-width="' + (s.w || 3) + '" stroke-linejoin="round" stroke-linecap="round"/>';
  });
  (opts.xlabels || []).forEach((l) => (g += '<text x="' + X(l.x) + '" y="' + (H - 4) + '" text-anchor="middle">' + l.t + '</text>'));
  return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '">' + g + '</svg>';
}

// ---------- MATCH ----------
function renderMatch(v) {
  const A = team(S.a), B = team(S.b), r = cur(), s = r.score, pA = r.pA, pB = 1 - pA, d0 = dflt();
  const up = upcoming();
  const edits = nEdits(S.a) + nEdits(S.b);
  const flags = [...r.la.rows.filter((x) => x.flag === 'out').map((x) => [A, x]), ...r.lb.rows.filter((x) => x.flag === 'out').map((x) => [B, x])];
  const dl = pA - d0.pA;
  v.innerHTML =
    '<h1>Match Selection</h1>' + (LS.get('tipDone', false) ? '' : '<div class="card tip"><b>How it works</b><ol><li>Tap an upcoming game, or tap a <b>team card</b> to choose any team (⇅ swaps them).</li><li>Check <b>Lineups</b> to mark players in or out.</li><li>See odds and totals in <b>Betting</b>.</li></ol><div class="tiny">Swipe left or right to move between tabs.</div><button id="tipx" class="tipx">Got it</button></div>') +
    (up.length ? '<div class="sec" style="margin-top:4px">Upcoming games · ' + up.length + '</div><div class="games">' + up.map((u, i) => '<button class="game' + (u.a === S.a && u.b === S.b ? ' on' : '') + '" data-up="' + i + '"><div class="gd">' + dshort(u.date) + ' · ' + roundName(u.pos) + '</div>' +
      '<div class="gt2"><span class="lg2">' + logo(team(u.a), 'xs') + logo(team(u.b), 'xs') + '</span><span class="gn">' + esc(team(u.a).name) + ' <i>v</i> ' + esc(team(u.b).name) + '</span></div></button>').join('') + '</div><div class="sec">Or pick any two teams</div>' : '') +
    '<div class="teams"><button class="tpick" data-pick="a"><div class="bar" style="background:' + CA + '"></div>' + logo(A) + '<div class="nm">' + esc(A.name) + '</div><div class="meta">' + rec(A) + ' · #' + rank().get(A.id) + '</div><div class="tchg">Change team ›</div></button>' +
    '<button class="swap" id="swap" aria-label="swap"><svg viewBox="0 0 24 24"><path d="M7 4v16M3 8l4-4 4 4M17 20V4M13 16l4 4 4-4"/></svg></button>' +
    '<button class="tpick" data-pick="b"><div class="bar" style="background:' + CB + '"></div>' + logo(B) + '<div class="nm">' + esc(B.name) + '</div><div class="meta">' + rec(B) + ' · #' + rank().get(B.id) + '</div><div class="tchg">Change team ›</div></button></div>' +
    '<div class="seg" id="site"><button data-s="a" class="' + (S.site === 'a' ? 'on' : '') + '">@ ' + esc(A.name) + '</button><button data-s="neutral" class="' + (S.site === 'neutral' ? 'on' : '') + '">Neutral</button><button data-s="b" class="' + (S.site === 'b' ? 'on' : '') + '">@ ' + esc(B.name) + '</button></div>' +
    '<div class="card hero"><div class="pcts"><div class="big" style="color:' + CA + '">' + pct(pA, 1) + '</div><div class="big" style="color:' + CB + '">' + pct(pB, 1) + '</div></div>' +
    '<div class="split"><div style="width:' + pA * 100 + '%;background:' + CA + '"></div><div style="width:' + pB * 100 + '%;background:' + CB + '"></div></div>' +
    '<div class="lbl"><span>' + esc(A.name) + '</span><span class="tiny">win probability</span><span>' + esc(B.name) + '</span></div>' +
    '<div class="kv"><span>Expected share of points</span><span>' + pct(r.share) + ' – ' + pct(1 - r.share) + '</span></div>' +
    (edits ? '<div class="kv"><span>Your lineup edits</span><span style="color:' + (dl >= 0 ? 'var(--green)' : 'var(--red)') + '">' + sgn(dl * 100) + ' pts for ' + esc(A.name) + '</span></div>' : '') + '</div>' +
    (flags.length ? '<button class="card row" id="goL" style="width:100%;text-align:left"><span class="pill pr">' + flags.length + ' assumed out</span><span class="grow sub">' + flags.map(([t, x]) => esc(x.ln) + ' (' + esc(t.name) + ')').join(', ') + '</span><span class="sub">›</span></button>' : '') +
    '<h2>Final score</h2><div class="card">' + scoreChart(s, A.name, B.name) + '</div>' +
    compareHtml() + '<div class="next2"><button class="btn" id="goLin">Lineups ›</button><button class="btn fill" id="goBet">Odds & totals ›</button></div>' +'<details class="inp"><summary>Model inputs ›</summary><div class="list">' +
    kv('Rating ' + A.name, sgn(A.r, 3)) + kv('Rating ' + B.name, sgn(B.r, 3)) + kv('Home court', sgn(r.hfa, 3)) + kv('Style nudge', sgn(r.nudge, 3)) +
    kv('Lineup vs average ' + A.name, sgn(r.la.adj, 3)) + kv('Lineup vs average ' + B.name, sgn(r.lb.adj, 3)) + kv('Uncertainty (sd)', Math.sqrt(r.var).toFixed(3)) + kv('Site', siteLabel()) + '</div></details>';
  v.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => pickTeam(b.dataset.pick)));
  $('#swap').addEventListener('click', () => { [S.a, S.b] = [S.b, S.a]; S.site = S.site === 'a' ? 'b' : S.site === 'b' ? 'a' : 'neutral'; S.tot = null; save(); haptic(); render(); });
  v.querySelectorAll('#site button').forEach((b) => b.addEventListener('click', () => { S.site = b.dataset.s; save(); haptic(); render(); }));
  v.querySelectorAll('[data-up]').forEach((b) => b.addEventListener('click', () => { const u = up[+b.dataset.up]; S.a = u.a; S.b = u.b; S.site = u.site; S.tot = null; save(); haptic(); render(); const h = $('.hero'); h && requestAnimationFrame(() => scrollTo({ top: h.getBoundingClientRect().top + scrollY - 260, behavior: 'smooth' })); }));
  const gl = $('#goL'); gl && gl.addEventListener('click', () => go('lineups'));
  $('#goBet').addEventListener('click', () => go('betting')); $('#goLin').addEventListener('click', () => go('lineups'));
  const tx_ = $('#tipx'); tx_ && tx_.addEventListener('click', () => { LS.set('tipDone', true); haptic(); render(); });
}

// ---------- BETTING ----------
const impl = (o) => (o > 0 ? 100 / (o + 100) : -o / (-o + 100));
const decOf = (o) => (o > 0 ? 1 + o / 100 : 1 + 100 / -o);
const oddsIn = (id, sign, val, ph) => '<div class="oin"><button class="sgn" data-for="' + id + '">' + (sign < 0 ? '−' : '+') + '</button><input id="' + id + '" inputmode="decimal" placeholder="' + ph + '" value="' + esc(val) + '"></div>';
function readOdds(id) { const el = $('#' + id); if (!el) return NaN; const n = parseFloat(el.value); if (!isFinite(n) || n < 100) return NaN; return (S.sg[id] ?? -1) < 0 ? -n : n; }
function mlCard(A, B, pA) {
  const side = (t, p, col, al) => '<div class="mls ' + al + '">' + '<div class="mlt">' + (al === 'l' ? logo(t, 'xs') : '') + '<span>' + esc(t.name) + '</span>' + (al === 'r' ? logo(t, 'xs') : '') + '</div><div class="mlp" style="color:' + col + '">' + pct(p) + '</div><div class="mlo">' + american(p) + '</div></div>';
  return '<h2>Moneyline</h2><div class="card mlc"><div class="mlrow">' + side(A, pA, CA, 'l') + '<div class="mlvs">to win</div>' + side(B, 1 - pA, CB, 'r') + '</div>' +
    '<div class="split" style="margin:12px 0 0"><div style="width:' + pA * 100 + '%;background:' + CA + '"></div><div style="width:' + (1 - pA) * 100 + '%;background:' + CB + '"></div></div></div>';
}
function setsCard(A, B, s) {
  const cell = (p, col) => '<div class="mc' + (p >= .5 ? ' fav' : '') + '" style="--c:' + col + '"><b>' + pct(p) + '</b><span>' + american(p) + '</span></div>';
  const line = (lab, sub, pa, pb) => '<div class="mrow2"><div class="ml2"><b>' + lab + '</b><span>' + sub + '</span></div>' + cell(pa, CA) + cell(pb, CB) + '</div>';
  const head = '<div class="mrow2 mh"><div class="ml2"></div><div class="mhc" style="color:' + CA + '">' + esc(A.name) + '</div><div class="mhc" style="color:' + CB + '">' + esc(B.name) + '</div></div>';
  const tile = (lab, sub, p) => '<div class="tt"><div class="ttl">' + lab + '</div><div class="tts">' + sub + '</div><b>' + pct(p) + '</b><span>' + american(p) + '</span></div>';
  const o35 = 1 - s[0] - s[5], o45 = s[2] + s[3];
  return '<h2>Set spread</h2><div class="card mgrid">' + head +
    line('−1.5', 'win 3-0 or 3-1', s[0] + s[1], s[4] + s[5]) +
    line('+1.5', 'win, or lose 2-3', 1 - s[4] - s[5], 1 - s[0] - s[1]) +
    line('−2.5', 'sweep 3-0', s[0], s[5]) + '</div>' +
    '<h2>Total sets</h2><div class="tgrid">' + tile('Over 3.5', '4 or 5 sets', o35) + tile('Under 3.5', 'sweep', 1 - o35) + tile('Over 4.5', 'goes to 5', o45) + tile('Under 4.5', '3 or 4 sets', 1 - o45) + '</div>';
}
// ---------- PORTAL (transfer portal tracker; data/portal.json written by portal/portal.mjs on SimPC) ----------
const NTFY = 'https://ntfy.sh/wvb-portal-mkb8epm6alx9';
async function loadPortal() {
  try { const r = await fetch('data/portal.json?t=' + Date.now(), { cache: 'no-store' }); if (!r.ok) return; S.portal = await r.json(); } catch { return; }
  S.portal.entries = (S.portal.entries || []).filter((e) => M.teamIx.has(e.tid) && (M.players[e.tid] || [])[e.i]);
  for (const e of S.portal.entries) if (e.status === 'committed' && e.to && e.to === team(e.tid).name) { e.status = 'entered'; e.to = ''; }   // a commitment to her own school is a parsing mistake
  M._portalKey = new Map(S.portal.entries.map((e) => [e.tid + '|' + e.i, e]));
  portalBanner(); if (S.tab === 'portal') render();
}
const schoolName = (s) => String(s || '').replace(/\bUniversity\b/g, 'Univ.').replace(/\bInstitute\b/g, 'Inst.').replace(/\bCollege\b/g, 'Coll.');
const portalOf = (tid, i) => (M._portalKey ? M._portalKey.get(tid + '|' + i) : null);
const agoTxt = (iso) => { const h = (Date.now() - new Date(iso)) / 36e5; return h < 1 ? 'just now' : h < 24 ? Math.round(h) + 'h ago' : Math.round(h / 24) + 'd ago'; };
function portalBanner() {
  const old = $('#pbanner'); old && old.remove();
  if (!S.portal) return;
  let seen = LS.get('portalSeen', null);
  if (!seen) { seen = new Date(Date.now() - 864e5).toISOString(); LS.set('portalSeen', seen); }     // first use on this device: only the last 24h count as new
  const notable = (e) => (isStar(e.tid, { i: e.i }) || (skillPct(e.tid, e.i) ?? 0) >= 96) && (skillPct(e.tid, e.i) ?? 0) >= 65 && teamValPct(e.tid, e.i) >= 70;
  const evt = (e) => (e.status === 'committed' && e.cfound ? e.cfound : e.found);
  const fresh = S.portal.entries.filter((e) => evt(e) > seen && notable(e)).sort((a, b) => evt(b).localeCompare(evt(a)));
  if (!fresh.length) return;
  const txt = fresh.length === 1 ? esc(M.players[fresh[0].tid][fresh[0].i].fn + ' ' + M.players[fresh[0].tid][fresh[0].i].ln) + ' (' + esc(team(fresh[0].tid).name) + ') ' + (fresh[0].status === 'committed' ? 'committed to ' + esc(fresh[0].to) : 'entered the transfer portal')
    : fresh.length + ' top players have new transfer news';
  document.body.insertAdjacentHTML('afterbegin', '<div id="pbanner" class="pbanner"><button class="pbt" id="pbgo"><span class="pbstar">\u2605</span><span>' + txt + '</span></button><button class="pbx" id="pbx" aria-label="dismiss">\u00d7</button></div>');
  const mark = () => { LS.set('portalSeen', evt(fresh[0]) > S.portal.checked ? evt(fresh[0]) : S.portal.checked); $('#pbanner') && $('#pbanner').remove(); };
  $('#pbx').addEventListener('click', () => { mark(); haptic(); });
  $('#pbgo').addEventListener('click', () => { mark(); go('portal'); });
}
function renderPortal(v) {
  const P = S.portal;
  const head = '<h1>Transfer Portal</h1>';
  if (!P) { v.innerHTML = head + '<div class="card row"><div class="spin" style="width:22px;height:22px"></div><span class="sub">Loading…</span></div>'; loadPortal(); return; }
  const now = Date.now(), evt = (e) => (e.status === 'committed' && e.cfound ? e.cfound : e.found);
  const rows = P.entries.map((e) => ({ e, p: M.players[e.tid][e.i], r: skillPct(e.tid, e.i), tv: teamValPct(e.tid, e.i), isNew: now - new Date(evt(e)) < 864e5 }))
    .filter((x) => x.r != null && x.r >= 65 && x.tv >= 70);
  const byR = (a, b) => ((b.r ?? -1) - (a.r ?? -1)), com = (x) => x.e.status === 'committed';
  const fresh = rows.filter((x) => x.isNew).sort((a, b) => com(a) - com(b) || byR(a, b));
  const rest = rows.filter((x) => !x.isNew).sort((a, b) => com(a) - com(b) || byR(a, b));   // committed players sink to the bottom
  const ago = (iso) => { const h = (now - new Date(iso)) / 36e5; return h < 1 ? 'now' : h < 24 ? Math.round(h) + 'h' : Math.round(h / 24) + 'd'; };
  const row = (x) => { const [col, ink] = teamInk(x.e.tid), T = team(x.e.tid), c = com(x), to = c ? M.teams.find((q) => q.name === x.e.to) : null;
    return '<button class="prow2" data-t="' + x.e.tid + '" data-j="' + x.e.i + '"><span class="pav' + (isStar(x.e.tid, { i: x.e.i }) ? ' star' : '') + '" style="background:' + col + ';color:' + ink + '">' + avTxt(x.p) + '</span>' +
      '<span class="pnm"><b>' + esc((x.p.fn ? x.p.fn[0] + '. ' : '') + x.p.ln) + '</b></span><span class="ppos">' + esc(x.p.pos || '') + '</span>' +
      '<span class="pfrom">' + logo(T, 'xs') + '</span>' +
      '<span class="pto2">' + (c ? '<span class="parr">\u2192</span>' + esc(schoolName(x.e.to || '?')) : '') + '</span>' +
      '<span class="pago">' + ago(evt(x.e)) + '</span><span class="cpct">' + pill_(x.r) + '</span></button>'; };
  const hdr = '<div class="prow2 phead"><span class="pav"></span><span class="pnm">Player</span><span class="ppos">Pos</span><span class="pfrom">From</span><span class="pto2">To</span><span class="pago"></span><span class="cpct">Rating</span></div>';
  const busy = S.portalReq && now - S.portalReq < 6 * 60e3;
  v.innerHTML = head +
    (fresh.length ? '<div class="sec">New · last 24 hours</div><div class="list plist">' + hdr + fresh.map(row).join('') + '</div>' : '') +
    (rest.length ? '<div class="sec">Transfer portal</div><div class="list plist">' + hdr + rest.map(row).join('') + '</div>' : '') +
    (!rows.length ? '<div class="card sub">No players yet.</div>' : '') +
    '<div class="card prow" style="margin-top:18px"><div class="grow"><div class="tiny">Last checked</div><b>' + agoTxt(P.checked) + '</b></div><button class="pref" id="pref"' + (busy ? ' disabled' : '') + '>' + (busy ? '<span class="spin" style="width:16px;height:16px;border-width:2px"></span> Checking…' : '\u21bb Check now') + '</button></div>';
  v.querySelectorAll('[data-t]').forEach((b) => b.addEventListener('click', () => playerSheet(+b.dataset.t, +b.dataset.j)));
  $('#pref').addEventListener('click', async () => {
    const sent = await (async () => {   // three ways to reach the checker; any one is enough
      try { const r = await fetch(NTFY, { method: 'POST', body: 'run', cache: 'no-store' }); if (r.ok) return true; } catch {}
      try { if (navigator.sendBeacon && navigator.sendBeacon(NTFY, 'run')) return true; } catch {}
      try { await fetch(NTFY + '/publish?message=run', { mode: 'no-cors', cache: 'no-store' }); return true; } catch {}
      return false; })();
    if (!sent) { toast(navigator.onLine === false ? 'You\u2019re offline' : 'Could not reach the checker'); return; }
    S.portalReq = Date.now(); const before = P.checked; haptic(); toast('Check requested'); render();
    const t0 = Date.now(), poll = setInterval(async () => { await loadPortal(); if ((S.portal && S.portal.checked !== before) || Date.now() - t0 > 6 * 60e3) { clearInterval(poll); S.portalReq = 0; if (S.tab === 'portal') render(); if (S.portal.checked !== before) toast('Portal updated'); } }, 20000);
  });
}

function renderBetting(v) {
  const A = team(S.a), B = team(S.b), r = cur(), s = r.score, pA = r.pA, pB = 1 - pA;
  S.oc = S.oc || LS.get('oc', { k: 'am', v: '' });
  const tx = [], tp = []; let c = 0; for (let j = 0; j < r.tot.length; j++) { c += r.tot[j]; if (c > .003 && c < .997) { tx.push(r.t0 + j); tp.push(r.tot[j]); } }
  if (S.tot == null || S.tot < tx[0] || S.tot > tx[tx.length - 1]) S.tot = r.med;
  v.innerHTML = '<h1>Betting</h1>' +
    mlCard(A, B, pA) + setsCard(A, B, s) +
    '<h2>Total points</h2><div class="card">' + pmfChart('totc', tx, tp, S.tot + .5, 'var(--tx3)', 'var(--green)') +
    '<div class="linebig" id="totl"></div><input class="slider" id="tots" type="range" min="' + tx[0] + '" max="' + tx[tx.length - 1] + '" step="1" value="' + S.tot + '">' +
    '<div class="ou"><div><b id="toto"></b><span id="totoo"></span></div><div><b id="totu"></b><span id="totuo"></span></div></div><div class="note">Median ' + r.med + ' · drag to set the line</div></div>' +
    '<h2>Odds converter</h2><div class="list oc"><div class="li ocr" data-k="am"><label for="ocam">American</label><button class="pm" id="ocpm" aria-label="toggle sign">±</button><input id="ocam" inputmode="decimal" placeholder="-110" autocomplete="off"></div>' +
    '<div class="li ocr" data-k="pct"><label for="ocpct">Implied</label><input id="ocpct" inputmode="decimal" placeholder="52.38" autocomplete="off"><span class="unit">%</span></div></div><div class="note">Type in either box; the other updates.</div><div id="brk"></div><div id="abt"></div>';
  function updTot() {
    const L = +$('#tots').value; S.tot = L; const o = r.overT(L + .5);
    $('#totl').textContent = 'Line ' + (L + .5); $('#toto').textContent = pct(o); $('#totoo').textContent = 'Over · ' + american(o); $('#totu').textContent = pct(1 - o); $('#totuo').textContent = 'Under · ' + american(1 - o);
    updatePmf($('#totc'), tx, L + .5);
  }
  updTot(); $('#tots').addEventListener('input', updTot);
  const F = { am: $('#ocam'), pct: $('#ocpct') };
  const num = (x) => { x = String(x).replace(/[^\d.\-+]/g, ''); return x === '' || x === '-' || x === '+' ? NaN : parseFloat(x); };
  const trim = (x) => (x.includes('.') ? x.replace(/0+$/, '').replace(/\.$/, '') : x);
  const toP = { am: (x) => (x >= 100 ? 100 / (x + 100) : x <= -100 ? -x / (-x + 100) : NaN), pct: (x) => (x > 0 && x < 100 ? x / 100 : NaN) };
  const fromP = { am: (p) => { const q = p > .5 ? -100 * p / (1 - p) : 100 * (1 - p) / p; return (q > 0 ? '+' : '') + Math.round(q); }, pct: (p) => trim((p * 100).toFixed(2)) };
  function upd(k) {
    v.querySelectorAll('.ocr').forEach((rw) => rw.classList.toggle('active', rw.dataset.k === k));
    const raw = F[k].value.trim(), x = num(raw), p = toP[k](x), ok = isFinite(p) && p > 0 && p < 1, partial = k === 'am' && Math.abs(x) < 100;
    F[k].closest('.ocr').classList.toggle('bad', raw !== '' && !ok && !partial && !isNaN(x));
    for (const o in F) if (o !== k) F[o].value = ok ? fromP[o](p) : '';
    S.oc = { k, v: F[k].value }; LS.set('oc', S.oc);
  }
  for (const k in F) { F[k].addEventListener('input', () => upd(k)); F[k].addEventListener('focus', () => F[k].select()); }
  $('#ocpm').addEventListener('click', () => { let x = F.am.value.trim(); x = x.startsWith('-') ? '+' + x.slice(1) : x.startsWith('+') ? '-' + x.slice(1) : '-' + x; F.am.value = x; haptic(); upd('am'); });
  if (S.oc.v) { F[S.oc.k].value = S.oc.v; upd(S.oc.k); }
  fillBracket($('#brk')); fillAbout($('#abt'));
}
const mrow = (k, p, side, sub) => '<div class="li"><div class="k"><div style="font-weight:600">' + esc(k) + '</div><div class="tiny">' + esc(sub) + '</div></div><div class="v"><span class="pill ' + (side === 'a' ? 'pa' : side === 'b' ? 'pb' : 'pg') + '">' + pct(p) + '</span><small>' + american(p) + '</small></div></div>';
const kv = (k, v) => '<div class="li"><div class="k">' + esc(k) + '</div><div class="v">' + esc(v) + '</div></div>';

// ---------- LINEUPS ----------
function statLine(p) {
  const b = p.box; if (!b) return 'no 2026 box line';
  const pos = (p.pos || '').toUpperCase();
  if (pos.startsWith('S')) return b.aps.toFixed(1) + ' ast/s · ' + b.dps.toFixed(1) + ' dig/s · ' + b.sp + ' sets';
  if (pos === 'L' || pos === 'DS') return b.dps.toFixed(2) + ' dig/s · ' + b.re + ' rec err / ' + b.ra + ' · ' + b.sp + ' sets';
  return b.kps.toFixed(2) + ' k/s · ' + (b.eff == null ? '—' : b.eff.toFixed(3).replace('0.', '.')) + ' · ' + b.bps.toFixed(2) + ' blk/s · ' + b.sp + ' sets';
}
function renderLineups(v) {
  const tid = S.side === 'a' ? S.a : S.b, T = team(tid), col = S.side === 'a' ? CA : CB, ink = S.side === 'a' ? 'var(--a-ink)' : 'var(--b-ink)';
  const r = cur(), d0 = dflt(), L = S.side === 'a' ? r.la : r.lb;
  const rows = L.rows.filter((p) => p.full >= 0.05 || p.lock || p.last || (p.box && p.box.sp > 0) || p.ov);
  rows.sort((x, y) => (y.e - x.e) || (y.full - x.full));
  const inL = rows.filter((p) => p.e >= 0.25), bench = rows.filter((p) => p.e < 0.25);
  const dl = r.pA - d0.pA;
  const chip = (p) => { const out = p.e === 0, full = p.e >= p.full - 1e-9; return '<span class="pill ' + (p.ov ? (out ? 'pr' : 'pg') : out ? 'pr' : full ? 'pg' : 'py') + '">' + (out ? 'Out' : full ? 'In' : Math.round(p.e / p.full * 100) + '%') + '</span>'; };
  const row = (p) => '<button class="li lr" data-i="' + p.i + '"><div class="av' + (isStar(tid, p) ? ' star' : '') + '" style="background:' + col + ';color:' + ink + '">' + avTxt(p) + '</div><div class="k" style="text-align:left"><div style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(p.fn + ' ' + p.ln) + (p.ov ? ' <span class="dot" style="background:var(--acc)"></span>' : p.flag === 'out' ? ' <span class="dot" style="background:var(--red)"></span>' : '') + '</div><div class="tiny">' + esc(p.pos || '—') + ' · ' + esc(shortStat(p)) + '</div></div>' + '<span class="cpct">' + pctPill(tid, p) + '</span><span class="cpct">' + skPill(tid, p) + '</span><span class="cst">' + chip(p) + '</span><span class="chev">›</span></button>';
  const open = S.benchOpen;
  const lhead = '<div class="li lr lhead"><span class="grow"></span><span class="cpct">Team<br>Value</span><span class="cpct">Rating</span><span class="cst">Status</span><span class="chev"></span></div>';
  v.innerHTML = '<h1>Lineups</h1><div class="seg" id="side"><button data-s="a" class="' + (S.side === 'a' ? 'on' : '') + '">' + esc(team(S.a).name) + (nEdits(S.a) ? ' •' : '') + '</button><button data-s="b" class="' + (S.side === 'b' ? 'on' : '') + '">' + esc(team(S.b).name) + (nEdits(S.b) ? ' •' : '') + '</button></div>' +
    '' +'<div class="sec">Lineup · ' + inL.length + '</div><div class="list">' + lhead + inL.map(row).join('') + '</div>' +
    '<button class="sec" id="bench" style="display:flex;width:100%;justify-content:space-between"><span>Rotation & bench · ' + bench.length + '</span><span>' + (open ? 'Hide' : 'Show') + '</span></button>' + (open ? '<div class="list">' + lhead + bench.map(row).join('') + '</div>' : '') +
    (nEdits(tid) ? '<button class="btn red" id="reset">Reset ' + esc(T.name) + ' lineup</button>' : '') + (Object.keys(S.ov).length > (nEdits(tid) ? 1 : 0) ? '<button class="btn red" id="resetall">Reset all lineup edits (' + Object.keys(S.ov).length + ' teams)</button>' : '') + '<div id="ldr" class="psearch"><div class="pshead"><span class="psico"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4.2-4.2"/></svg></span><div><b>Player search</b></div></div><div class="sbox"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4.2-4.2"/></svg><input id="ldrq" placeholder="Name or school" autocomplete="off" autocorrect="off" spellcheck="false" value="' + esc(S.ldrQ || '') + '"><button id="ldrx" class="sclear" aria-label="clear"' + (S.ldrQ ? '' : ' hidden') + '>\u00d7</button></div><div id="ldrl"></div></div>' + '<button class="btn fill" id="nxt">Odds & totals ›</button>';
  { const el = $('#ldr'), q_ = $('#ldrq'), x_ = $('#ldrx'); const upd = () => { S.ldrQ = q_.value; x_.hidden = !q_.value; fillLeaders(el); }; fillLeaders(el); q_.addEventListener('input', upd); x_.addEventListener('click', () => { q_.value = ''; upd(); q_.focus(); }); el.addEventListener('click', (e) => { const c = e.target.closest('[data-sq]'); if (!c) return; q_.value = c.dataset.sq; upd(); haptic(); }); }
  $('#nxt').addEventListener('click', () => go('betting'));
  v.querySelectorAll('#side button').forEach((b) => b.addEventListener('click', () => { S.side = b.dataset.s; haptic(); render(); }));
  v.querySelectorAll('.li[data-i]').forEach((el) => el.addEventListener('click', () => playerSheet(tid, +el.dataset.i)));
  $('#bench').addEventListener('click', () => { S.benchOpen = !S.benchOpen; const y = scrollY; render(); scrollTo(0, y); });
  const rs = $('#reset'); rs && rs.addEventListener('click', () => { delete S.ov[tid]; save(); haptic(); toast('Reset to model default'); render(); });
  const ra = $('#resetall'); ra && ra.addEventListener('click', () => { S.ov = {}; save(); S.bracket = null; haptic(); toast('All edits cleared'); render(); });
}
const ord = (n) => n + ((n % 100 >= 11 && n % 100 <= 13) ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const posGroup = (pos) => { const x = String(pos || '').toUpperCase(); return x.startsWith('S') ? 'S' : (x === 'L' || x === 'DS' || x === 'L/DS') ? 'L' : (x === 'MB' || x === 'M') ? 'MB' : (x === 'OPP' || x === 'RS' || x === 'O') ? 'OPP' : x === 'OH' ? 'OH' : ''; };
const POSNAME = { S: 'setters', L: 'liberos / DS', MB: 'middles', OPP: 'opposites', OH: 'outside hitters', '': 'all players' };
const RATING_POOL_TOP = 200;
function rankIn(P, v) { let lo = 0, hi = P.length; while (lo < hi) { const m = (lo + hi) >> 1; if (P[m] < v) lo = m + 1; else hi = m; } return Math.max(1, Math.min(99, Math.round(lo / P.length * 100))); }
// skill group: OH and OPP are split into six-rotation (share of team points when she plays >= 80%) and front-row / part-time
const sixRot = (p) => ((p.role > 0 ? p.role : p.sp) >= 0.8);
const skillGroup = (p) => { const g = posGroup(p.pos); return (g === 'OH' || g === 'OPP') ? g + (sixRot(p) ? '6' : 'F') : g; };
const GROUPNAME = { S: 'setters', L: 'liberos / DS', MB: 'middles', OH6: 'six-rotation outside hitters', OHF: 'front-row outside hitters', OPP6: 'six-rotation opposites', OPPF: 'front-row opposites', OH: 'outside hitters', OPP: 'opposites', '': 'all players' };
// per point on court (per 45 points), NOT shrunk, adjusted for strength of schedule: production drops against stronger opponents by a
// position-specific amount (within-player 2026 estimate, M.sos per rating unit); p.so = her opponents' average rating minus the league average.
// mismatch-aware (model/sos_fit.py): M.sos[group] = [b, h]; p.so = opponents' avg rating minus league avg; p.hz = avg one-sidedness of her matches
const sosBeta = (p) => { const s = M.sos || {}, g = skillGroup(p); if (s[g]) return s[g]; const v = Object.values(s).filter(Array.isArray); return v.length ? [v.reduce((x, y) => x + y[0], 0) / v.length, v.reduce((x, y) => x + y[1], 0) / v.length] : [0, 0]; };
const skillOf = (p) => { if (!p.rr) return null; const [b, h] = sosBeta(p); return M.c[0] * p.rr[0] + M.c[1] * p.rr[1] + M.c[2] * p.rr[2] - b * (p.so || 0) - h * (p.hz || 0); };
function buildPools() {
  if (M._tv) return;
  const tv = [], sk = {}; M._pv = new Map();
  for (const t of M.teams) lineup(M, t.id).rows.forEach((p) => {
    const g = skillGroup(p), s = skillOf(p), ok = s != null && p.np_ >= 6;
    M._pv.set(t.id + '|' + p.i, { wp: p.wp, g, s: ok ? s : null });
    if (p.box && p.box.sp >= 20) tv.push(p.wp);
    if (ok && rank().get(t.id) <= RATING_POOL_TOP) (sk[g] = sk[g] || []).push(s);   // Logan 2026-12-15: compare against players on top-200 teams
  });
  // groups are never combined (Logan 2026-12-15)
  for (const k in sk) sk[k].sort((x, y) => x - y);
  M._tv = tv.sort((x, y) => x - y); M._sk = sk;
}
// TEAM VALUE: importance to her team = value at her full role vs ALL D1 regulars (20+ sets), every position together
function teamValPct(tid, i) { buildPools(); return rankIn(M._tv, M._pv.get(tid + '|' + i).wp); }
// RATING: skill per point on court vs her own group; blank under 6 matches
function skillPct(tid, i) { buildPools(); const x = M._pv.get(tid + '|' + i); if (x.s == null) return null; let g = x.g; if (!M._sk[g]) g = g.replace(/[6F]$/, ''); const P = M._sk[g]; return P && P.length ? rankIn(P, x.s) : null; }
function skillGroupName(tid, p) { buildPools(); let g = skillGroup(p); if (!M._sk[g]) g = g.replace(/[6F]$/, ''); return GROUPNAME[g] || 'players at her position'; }
const warPct = teamValPct;
const pctCls = (q) => (q >= 90 ? 'q5' : q >= 75 ? 'q4' : q >= 50 ? 'q3' : q >= 25 ? 'q2' : 'q1');
const pill_ = (q, big) => (q == null ? '<span class="wpct qn' + (big ? ' big' : '') + '">–</span>' : '<span class="wpct ' + pctCls(q) + (big ? ' big' : '') + '">' + q + '</span>');
const pctPill = (tid, p, big) => pill_(teamValPct(tid, p.i), big);
const skPill = (tid, p, big) => pill_(skillPct(tid, p.i), big);
const isStar = (tid, p) => { const s = skillPct(tid, p.i); return s != null && s >= 94 && teamValPct(tid, p.i) >= 94; };
const avTxt = (p) => (p.no && /^\d{1,2}$/.test(p.no) ? p.no : initials(p.fn + ' ' + p.ln));
function shortStat(p) {
  const b = p.box; if (!b) return 'no stats';
  const pos = (p.pos || '').toUpperCase();
  if (pos.startsWith('S')) return b.aps.toFixed(1) + ' ast/set';
  if (pos === 'L' || pos === 'DS') return b.dps.toFixed(2) + ' digs/set';
  return b.kps.toFixed(2) + ' kills/set';
}
const SINGULAR = { S: 'setter', L: 'libero / DS', MB: 'middle', OH6: 'six-rotation outside hitter', OHF: 'front-row outside hitter', OPP6: 'six-rotation opposite', OPPF: 'front-row opposite', OH: 'outside hitter', OPP: 'opposite', '': 'player' };
const STATDEF = {
  kps: ['kills per set', (v) => v.toFixed(2)], eff: ['hitting percentage', (v) => v.toFixed(3).replace('0.', '.')], bps: ['blocks per set', (v) => v.toFixed(2)],
  dps: ['digs per set', (v) => v.toFixed(2)], aps: ['assists per set', (v) => v.toFixed(1)], acs: ['aces per set', (v) => v.toFixed(2)], rep: ['reception error rate', (v) => (v * 100).toFixed(1) + '%', true] };
const RELEVANT = { OH6: ['kps', 'eff', 'dps', 'rep', 'acs', 'bps'], OHF: ['kps', 'eff', 'bps', 'acs'], OH: ['kps', 'eff', 'dps', 'bps', 'acs'], OPP6: ['kps', 'eff', 'bps', 'acs'], OPPF: ['kps', 'eff', 'bps', 'acs'], OPP: ['kps', 'eff', 'bps', 'acs'], MB: ['eff', 'bps', 'kps', 'acs'], S: ['aps', 'dps', 'acs', 'bps', 'eff'], L: ['dps', 'rep', 'acs', 'aps'], '': ['kps', 'dps', 'acs'] };
const statsOf = (p) => { const b = p.box; if (!b || b.sp < 1) return null; return { kps: b.kps, eff: b.ta >= 50 && b.eff != null ? b.eff : null, bps: b.bps, dps: b.dps, aps: b.aps, acs: b.ac / b.sp, rep: b.ra >= 50 ? b.re / b.ra : null }; };
const dispGroup = (p) => { buildPools(); let g = skillGroup(p); if (!M._sk[g]) g = g.replace(/[6F]$/, ''); return g; };
function statPools() {
  if (M._bp) return M._bp; buildPools(); const P = {}, so = [];
  for (const t of M.teams) lineup(M, t.id).rows.forEach((p) => { if (p.so != null) so.push(p.so); const s = statsOf(p); if (!s || p.box.sp < 20) return; const g = dispGroup(p); P[g] = P[g] || {}; for (const k in s) if (s[k] != null) (P[g][k] = P[g][k] || []).push(s[k]); });
  for (const g in P) for (const k in P[g]) P[g][k].sort((x, y) => x - y);
  return (M._bp = { P, so: so.sort((x, y) => x - y) });
}
const pctAmong = (arr, v, low) => { if (!arr || arr.length < 20 || v == null) return null; let n = 0; for (const x of arr) if (low ? x > v : x < v) n++; return Math.round(n / arr.length * 100); };
function careerTxt(p) {   // D1 seasons played (our data, 2021+) and previous schools
  if (!p.cy || !p.cy[0]) return '';
  const grp = []; for (const [s, t] of p.cy[1]) { const L = grp[grp.length - 1]; if (L && L.t === t && L.b === s - 1) L.b = s; else grp.push({ t, a: s, b: s }); }
  const yr = (s) => String(s).slice(2), prev = grp.map((x) => { const T = M.teamIx.has(x.t) ? team(x.t).name : 'another school'; return esc(T) + ' ' + (x.a === x.b ? "'" + yr(x.a) : "'" + yr(x.a) + '\u2013' + yr(x.b)); });
  return '<div class="tiny" style="margin-top:2px">' + ord(p.cy[0]) + ' D1 season' + (prev.length ? ' \u00b7 previously ' + prev.join(', ') : '') + '</div>';
}
function statRow2(p) {   // position-relevant second row in the player card
  const b = p.box; if (!b || !b.sp) return '';
  const g = dispGroup(p).replace(/[6F]$/, ''), sp = b.sp, f2 = (v) => v.toFixed(2), pc = (n, d) => (d >= 20 ? (n / d * 100).toFixed(1) + '%' : '\u2014');
  const C = { ae: ['errors/set', b.ae != null ? f2(b.ae / sp) : '\u2014'], sw: ['swings/set', f2(b.ta / sp)], ac: ['aces/set', f2(b.ac / sp)], se: ['serve err/set', f2(b.se / sp)], rec: ['rec. error %', pc(b.re, b.ra)], rps: ['receptions/set', b.ra > 0 ? f2(b.ra / sp) : '\u2014'] };
  const pick = { OH: ['ae', 'ac', 'rec'], OPP: ['ae', 'sw', 'ac'], MB: ['ae', 'sw', 'ac'], S: ['ac', 'se', 'sw'], L: ['rec', 'rps', 'ac'] }[g] || ['ae', 'ac', 'se'];
  return '<div class="srow2">' + pick.map((k) => '<div><b>' + C[k][1] + '</b><div class="tiny">' + C[k][0] + '</div></div>').join('') + '</div>';
}
function playerBlurb(tid, p) {
  // 1-2 short sentences: her most notable stat(s) vs her group + at most one short context note. Wording varies by player (stable hash).
  const g = dispGroup(p), P_ = plural_(g), S_ = SINGULAR[g] || 'player', fn = esc(p.fn || 'She');
  const s = statsOf(p);
  if (!s || p.box.sp < 10) return 'Too few sets this season for a statistical profile.';
  const SHORT = { kps: 'kills/set', eff: 'hitting', bps: 'blocks/set', dps: 'digs/set', aps: 'assists/set', acs: 'aces/set', rep: 'reception error rate' };
  const LONG = { kps: (v) => v + ' kills per set', eff: (v) => v + ' hitting', bps: (v) => v + ' blocks per set', dps: (v) => v + ' digs per set', aps: (v) => v + ' assists per set', acs: (v) => v + ' aces per set', rep: (v) => v + ' reception error rate' };
  const { P, so } = statPools(), pools = P[g] || {};
  const sc = (RELEVANT[g] || RELEVANT['']).map((k) => ({ k, v: s[k], q: pctAmong(pools[k], s[k], STATDEF[k][2]) })).filter((x) => x.q != null);
  const val = (x) => STATDEF[x.k][1](x.v), sh = (x) => SHORT[x.k] + ' (' + val(x) + ')', lg = (x) => LONG[x.k](val(x)), tp = (x) => Math.max(1, 100 - x.q) + '%';
  let hsh = 0; for (const ch of (p.fn || '') + (p.ln || '') + tid) hsh = (hsh * 31 + ch.charCodeAt(0)) >>> 0;
  const pick = (arr, salt) => arr[(hsh + salt * 7919) % arr.length], cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  const top = sc.filter((x) => x.q >= 85).sort((x, y) => y.q - x.q).slice(0, 2);
  const weak = sc.filter((x) => x.q <= 15).sort((x, y) => x.q - y.q)[0];
  let s1 = '';
  if (top.length === 2) { const [a, b] = top; s1 = pick([
    'Top ' + tp(a) + ' of ' + P_ + ' in ' + sh(a) + ' and top ' + tp(b) + ' in ' + sh(b) + '.',
    cap(lg(a)) + ' puts her in the top ' + tp(a) + ' of ' + P_ + ', and her ' + lg(b) + ' ranks in the top ' + tp(b) + '.',
    fn + ' pairs ' + lg(a) + ' (top ' + tp(a) + ') with ' + lg(b) + ' (top ' + tp(b) + ') among ' + P_ + '.',
    'Few ' + P_ + ' match her ' + lg(a) + ' (top ' + tp(a) + '), and her ' + lg(b) + ' is top ' + tp(b) + ' too.',
    'A two-way standout: top ' + tp(a) + ' in ' + SHORT[a.k] + ' (' + val(a) + ') and top ' + tp(b) + ' in ' + SHORT[b.k] + ' (' + val(b) + ') among ' + P_ + '.'], 1); }
  else if (top.length === 1) { const a = top[0]; s1 = pick([
    'Top ' + tp(a) + ' of ' + P_ + ' in ' + sh(a) + '.',
    'Her ' + lg(a) + ' ranks in the top ' + tp(a) + ' of ' + P_ + '.',
    'Standout: ' + lg(a) + ', top ' + tp(a) + ' among ' + P_ + '.',
    fn + '\u2019s ' + lg(a) + ' sits in the top ' + tp(a) + ' of ' + P_ + '.'], 1); }
  else if (weak) s1 = pick([
    'Bottom ' + Math.max(1, weak.q) + '% of ' + P_ + ' in ' + sh(weak) + '.',
    'Her ' + lg(weak) + ' trails most ' + P_ + ' (bottom ' + Math.max(1, weak.q) + '%).',
    'Room to grow: ' + lg(weak) + ', bottom ' + Math.max(1, weak.q) + '% among ' + P_ + '.'], 1);
  else if (sc.length) { const b = sc.slice().sort((x, y) => y.q - x.q)[0];
    s1 = b.q >= 50 ? pick([
      'Best stat: ' + sh(b) + ', ' + ord(b.q) + ' percentile among ' + P_ + '.',
      'Her strongest area is ' + SHORT[b.k] + ' (' + val(b) + '), better than ' + b.q + '% of ' + P_ + '.',
      'Solid rather than spectacular; her ' + lg(b) + ' leads the way (' + ord(b.q) + ' percentile).'], 1)
    : pick(['Below-average numbers for a ' + S_ + '.', 'Her numbers trail the typical ' + S_ + ' across the board.', 'Modest production so far for a ' + S_ + '.'], 1); }
  const tv = teamValPct(tid, p.i), rt = skillPct(tid, p.i), soq = p.so != null ? pctAmong(so, p.so) : null;
  // second sentence: role contrast, else (sometimes) what holds her rating down, else (rarely) schedule context
  const usedWeak = !top.length && !!weak;
  const low = sc.filter((x) => x.q <= 40).sort((x, y) => x.q - y.q)[0];
  let s2 = '';
  if (rt != null && rt - tv >= 25) s2 = pick(['Big impact in a limited role.', 'Makes the most of her time on court.', 'Productive whenever she plays, in a smaller role.'], 2);
  else if (rt != null && tv - rt >= 25) s2 = pick(['Valuable mainly for the size of her role.', 'Her value comes from volume more than efficiency.', 'A heavy workload drives her value.'], 2);
  else if (rt != null && low && !usedWeak && hsh % 4 !== 3) s2 = pick([
    'Holding her back: ' + lg(low) + ' (' + ord(low.q) + ' percentile).',
    'The gap in her game is ' + SHORT[low.k] + ' (' + val(low) + '), ' + ord(low.q) + ' percentile among ' + P_ + '.',
    'What keeps her rating down: ' + lg(low) + '.',
    'Her ' + lg(low) + ' trails her other numbers (' + ord(low.q) + ' percentile).'], 3);
  else if (hsh % 5 === 0) s2 = soq != null && soq >= 90 ? pick(['Done against a top-10% schedule.', 'And she\u2019s done it against one of the toughest schedules in D1.', 'Numbers earned against elite competition.'], 2)
    : soq != null && soq <= 10 ? pick(['Soft schedule (bottom 10%).', 'Context: one of the softest schedules in D1.', 'Worth noting: her opponents rank in the bottom 10%.'], 2) : '';
  return (s1 + ' ' + s2).trim();
}
const plural_ = (g) => (GROUPNAME[g] || 'players at her position');
function leaderRows() {   // every D1 player with a 2026 box line (Rating may be blank under 6 matches)
  if (M._ldr) return M._ldr; buildPools(); const L = [];
  for (const t of M.teams) lineup(M, t.id).rows.forEach((p) => { if (!p.box || !p.box.sp) return; const r = skillPct(t.id, p.i); L.push({ tid: t.id, i: p.i, n: (p.fn || '') + ' ' + (p.ln || ''), ab: t.ab || t.name, tn: t.name, full: t.full || '', r, tv: teamValPct(t.id, p.i), s: M._pv.get(t.id + '|' + p.i).s, st: shortStat(p), pos: p.pos || '' }); });
  L.sort((x, y) => ((y.r ?? -1) - (x.r ?? -1)) || (y.tv - x.tv) || ((y.s ?? -9) - (x.s ?? -9)));
  return (M._ldr = L);
}
function fillLeaders(el) {
  if (!el) return;
  const q = (S.ldrQ || '').trim().toLowerCase(), all = leaderRows();
  const row = (x, k) => '<button class="li lr2" data-t="' + x.tid + '" data-j="' + x.i + '"><span class="rk2">' + k + '</span><div class="k"><div class="ln2">' + esc(x.n) + '</div><div class="tiny">' + esc(x.pos) + ' · ' + esc(x.st) + '</div></div><span class="sch">' + esc(x.ab) + '</span><span class="cpct">' + pill_(x.tv) + '</span><span class="cpct">' + pill_(x.r) + '</span></button>';
  const head = '<div class="li lr2 lhead"><span class="rk2">#</span><span class="grow">Player</span><span class="sch">School</span><span class="cpct">Team<br>Value</span><span class="cpct">Rating</span></div>';
  let h = '';
  if (q.length >= 2) {
    const hit = (x) => x.n.toLowerCase().includes(q) || x.tn.toLowerCase().includes(q) || x.full.toLowerCase().includes(q) || x.ab.toLowerCase() === q;
    const m = all.filter(hit).slice(0, 60);
    h = m.length ? '<div class="scount">' + (m.length === 60 ? '60+' : m.length) + ' player' + (m.length === 1 ? '' : 's') + '</div><div class="list">' + head + m.map((x, k) => row(x, k + 1)).join('') + '</div>' + (m.length === 60 ? '<div class="note">Showing the first 60 — type more to narrow it down.</div>' : '') : '<div class="note">No players or teams match that.</div>';
  }
  if (q.length < 2) h = '<div class="schips"><span class="tiny">Try</span>' + [S.a, S.b].map((id) => '<button class="schip" data-sq="' + esc(team(id).name) + '">' + logo(team(id), 'xs') + esc(team(id).name) + ' roster</button>').join('') + '</div>';
  $('#ldrl', el).innerHTML = h;
  el.querySelectorAll('[data-t]').forEach((b) => b.addEventListener('click', () => playerSheet(+b.dataset.t, +b.dataset.j)));
}
function teamInk(tid) {
  if (tid === S.a) return [CA, 'var(--a-ink)']; if (tid === S.b) return [CB, 'var(--b-ink)'];
  const c = readable(hex(team(tid).col?.[0])); return [toHex(c), lumi(c) > 0.45 ? '#000' : '#fff'];
}
function playerSheet(tid, i) {
  const [col, ink] = teamInk(tid);
  const p = lineup(M, tid, ovOf(tid)).rows[i], b = p.box, st = p.ov || 'auto';
  const autoTxt = p.auto === 0 ? 'out' : p.auto >= p.full - 1e-9 ? 'in' : Math.round(p.auto * 100) + '%';
  const why = p.ov ? 'Your edit.' : p.flag === 'out' ? 'Assumed out: she did not play her team\u2019s last match.' : p.flag === 'part' ? 'Counted part-time in this lineup.' : '';
  const cell = (k, v) => '<div style="background:var(--card2);border-radius:12px;padding:10px;text-align:center"><b style="font-size:20px;font-variant-numeric:tabular-nums">' + v + '</b><div class="tiny">' + k + '</div></div>';
  const grid = b ? '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:12px 0">' + cell('kills/set', b.kps.toFixed(2)) + cell('hitting', b.eff == null ? '—' : b.eff.toFixed(3).replace('0.', '.')) + cell('blocks/set', b.bps.toFixed(2)) + cell('digs/set', b.dps.toFixed(2)) + cell('assists/set', b.aps.toFixed(1)) + cell('sets', b.sp) + '</div>' + statRow2(p) : '<div class="note">No 2026 box score line.</div>';
  openSheet('<div class="row" style="margin:6px 0 4px"><div class="av' + (isStar(tid, p) ? ' star' : '') + '" style="width:52px;height:52px;font-size:18px;background:' + col + ';color:' + ink + '">' + avTxt(p) + '</div><div class="grow"><h3 style="margin:0">' + esc(p.fn + ' ' + p.ln) + '</h3><div class="sub">' + esc(p.pos || '—') + ' · ' + esc(team(tid).name) + '</div>' + careerTxt(p) + (portalOf(tid, i) ? '<div class="ptag ' + (portalOf(tid, i).status === "committed" ? "pc" : "pe") + '">' + (portalOf(tid, i).status === "committed" ? "Committed to " + esc(portalOf(tid, i).to) : "In the transfer portal") + '</div>' : '') + '</div></div>' + '<div class="pr2 top"><div>' + pctPill(tid, p, true) + '<div class="tiny">team value</div></div><div>' + skPill(tid, p, true) + '<div class="tiny">rating</div></div></div>' +
    '<div class="blurb">' + playerBlurb(tid, p) + '</div>' + (why ? '<div class="note">' + why + '</div>' : '') + grid +
    '<div class="share"><i style="width:' + Math.min(p.e, 1.05) * 100 / 1.05 + '%;background:' + col + '"></i><em style="left:' + Math.min(p.full, 1.05) * 100 / 1.05 + '%"></em></div><div class="tiny" style="margin-bottom:12px">Sees action on about ' + Math.min(100, Math.round(p.full * 100)) + '% of points' + (Math.abs(p.e - p.full) > 0.05 ? ' \u00b7 set at ' + Math.min(100, Math.round(p.e * 100)) + '% for this match' : '') + '</div>' +
    '<div class="ctl"><div class="seg" id="pst"><button data-st="auto" class="' + (st === 'auto' ? 'on' : '') + '">Auto · ' + autoTxt + '</button><button data-st="in" class="in ' + (st === 'in' ? 'on' : '') + '">In</button><button data-st="out" class="out ' + (st === 'out' ? 'on' : '') + '">Out</button></div></div>' +
    '<button class="btn" id="pswap">Swap with another player</button><div class="note"><b>Rating</b> ranks what she produces per point on court (kills, aces, blocks, digs, assists, minus all errors) against D1 ' + skillGroupName(tid, p) + ' on top-200 teams (6+ matches), adjusted for strength of schedule (' + (p.so == null ? 'unknown' : p.so > 0.02 ? 'tougher than average' : p.so < -0.02 ? 'softer than average' : 'about average') + ')' + (skillPct(tid, p.i) == null ? '; blank because she has fewer than 6 matches' : '') + '.</div>', (bd) => {
    bd.querySelectorAll('#pst button').forEach((x) => x.addEventListener('click', () => { setOv(tid, i, x.dataset.st); playerSheet(tid, i); }));
    $('#pswap', bd).addEventListener('click', () => swapSheet(tid, i));
  });
}
function setOv(tid, i, st) {
  const o = { ...ovOf(tid) }; if (st === 'auto') delete o[i]; else o[i] = st;
  if (Object.keys(o).length) S.ov[tid] = o; else delete S.ov[tid];
  save(); haptic(); const y = scrollY; render(); scrollTo(0, y);
}
function swapSheet(tid, i) {
  const L = lineup(M, tid, ovOf(tid)), me = L.rows[i], posg = (p) => ((p || '').toUpperCase().startsWith('S') ? 'S' : ['L', 'DS'].includes((p || '').toUpperCase()) ? 'L' : ['MB', 'M'].includes((p || '').toUpperCase()) ? 'MB' : 'H');
  const cands = L.rows.filter((p) => p.i !== i && (p.full >= 0.05 || (p.box && p.box.sp > 0))).sort((x, y) => (posg(y.pos) === posg(me.pos)) - (posg(x.pos) === posg(me.pos)) || (x.e - y.e) || (y.wp - x.wp));
  openSheet('<h3>Replace ' + esc(me.fn + ' ' + me.ln) + '</h3><div class="note">' + esc(me.fn + ' ' + me.ln) + ' is marked Out and the player you pick is marked In at her full role.</div><div class="list">' +
    cands.map((p) => '<button class="li" data-j="' + p.i + '"><div class="av" style="background:var(--card2);color:var(--tx)">' + avTxt(p) + '</div><div class="k" style="text-align:left"><div style="font-weight:600">' + esc(p.fn + ' ' + p.ln) + '</div><div class="tiny">' + esc(p.pos || '—') + ' · counted ' + Math.round(p.e * 100) + '% · ' + esc(statLine(p)) + '</div></div><div class="v">' + pctPill(tid, p) + '</div></button>').join('') + '</div>', (b) => {
    b.addEventListener('click', (e) => { const li = e.target.closest('[data-j]'); if (!li) return; const o = { ...ovOf(tid) }; o[i] = 'out'; o[+li.dataset.j] = 'in'; S.ov[tid] = o; save(); closeSheet(); haptic(); toast('Swapped'); const y = scrollY; render(); scrollTo(0, y); });
  });
}

// ---------- COMPARE ----------
function teamMatches(id) {
  return M.matches.filter((m) => m[1] === id || m[2] === id).map((m) => {
    const h = m[1] === id, sf = h ? m[3] : m[4], sa = h ? m[4] : m[3];
    let pf = 0, pa = 0; m[5].forEach((s) => { pf += h ? s[0] : s[1]; pa += h ? s[1] : s[0]; });
    return { date: m[0], opp: h ? m[2] : m[1], home: h, sf, sa, pf, pa, sets: m[5].map((s) => (h ? s : [s[1], s[0]])), ch: m[6] };
  });
}
function compareHtml() {
  const A = team(S.a), B = team(S.b);
  const stats = [['Share of points', 'share', 1, 1], ['Side-out %', 'so', 1, 1], ['Point-score %', 'ps', 1, 1], ['Hitting eff.', 'eff', 3, 1], ['Opp. hitting eff.', 'oeff', 3, -1], ['Kill %', 'kill', 1, 1], ['Kills / set', 'kps', 2, 1], ['Aces / set', 'aps', 2, 1], ['Serve err / set', 'seps', 2, -1], ['Aces allowed / set', 'oaps', 2, -1], ['Blocks / set', 'bps', 2, 1], ['Digs / set', 'dps', 2, 1]];
  const fmt = (x, d) => (x == null ? '—' : d === 1 ? (x * 100).toFixed(1) : d === 3 ? x.toFixed(3).replace('0.', '.') : x.toFixed(d));
  const fly = stats.map(([lab, k, d, dir]) => {
    const a = A[k], b = B[k]; if (a == null || b == null) return '';
    const lo = Math.min(a, b) * (k.includes('eff') ? 0.6 : 0.85), w = (x) => Math.max(8, ((x - lo) / (Math.max(a, b) - lo || 1)) * 100);
    const aw = (a - b) * dir > 0, bw = (b - a) * dir > 0;
    return '<div class="fly"><div class="n l ' + (aw ? 'win' : '') + '">' + fmt(a, d) + '</div><div><div class="c">' + lab + '</div><div class="bars"><div><i class="grow-x" style="width:' + w(a) + '%;background:' + CA + ';opacity:' + (aw ? 1 : .45) + ';transform-origin:right"></i></div><div><i class="grow-x" style="width:' + w(b) + '%;background:' + CB + ';opacity:' + (bw ? 1 : .45) + '"></i></div></div></div><div class="n r ' + (bw ? 'win' : '') + '">' + fmt(b, d) + '</div></div>';
  }).join('');
  const ma = teamMatches(A.id), mb = teamMatches(B.id);
  const d2x = (d) => (new Date(d) - new Date(ma[0]?.date || mb[0]?.date)) / 864e5;
  const series = (ms, col) => {
    const pts = ms.filter((m) => m.pf + m.pa > 0).map((m) => [d2x(m.date), m.pf / (m.pf + m.pa) * 100]); const roll = [];
    let ps = 0, pt = 0; const q = [];
    ms.filter((m) => m.pf + m.pa > 0).forEach((m) => { q.push(m); ps += m.pf; pt += m.pf + m.pa; if (q.length > 6) { const z = q.shift(); ps -= z.pf; pt -= z.pf + z.pa; } if (q.length >= 4) roll.push([d2x(m.date), ps / pt * 100]); });
    return [{ pts, col, dots: true }, { pts: roll, col, line: true, w: 3.2 }];
  };
  const months = []; const base = new Date(ma[0]?.date || mb[0]?.date); for (let mth = 8; mth <= 12; mth++) { const d = new Date(base.getFullYear(), mth - 1, 1); months.push({ x: (d - base) / 864e5, t: ['Aug', 'Sep', 'Oct', 'Nov', 'Dec'][mth - 8] }); }
  const form = lineChart([...series(ma, CA), ...series(mb, CB)], { y0: 30, y1: 75, h: 190, hlines: [{ y: 50, label: '50' }, { y: 60, label: '60', dash: 1 }, { y: 40, label: '40', dash: 1 }], xlabels: months.filter((m) => m.x >= -5) });
  const h2h = ma.filter((m) => m.opp === B.id);
  const h2hHtml = h2h.length ? h2h.map((m) => '<div class="li" style="display:block"><div class="row"><b>' + (m.sf > m.sa ? esc(A.name) : esc(B.name)) + ' ' + Math.max(m.sf, m.sa) + '-' + Math.min(m.sf, m.sa) + '</b><span class="grow"></span><span class="tiny">' + m.date + (m.ch ? ' · NCAA' : '') + '</span></div><div class="setchips">' + m.sets.map((s) => '<span style="background:' + (s[0] > s[1] ? CA : CB) + '">' + s[0] + '-' + s[1] + '</span>').join('') + '</div></div>').join('') : '<div class="li sub">Did not meet this season</div>';
  const agg = (ms) => { const o = new Map(); ms.forEach((m) => { const x = o.get(m.opp) || [0, 0]; x[0] += m.pf; x[1] += m.pa; o.set(m.opp, x); }); return o; };
  const ga = agg(ma), gb = agg(mb); const common = [...ga.keys()].filter((k) => gb.has(k) && k !== A.id && k !== B.id).map((k) => { const a = ga.get(k), b = gb.get(k); const sa = a[0] / (a[0] + a[1]), sb = b[0] / (b[0] + b[1]); return { k, d: (sa - sb) * 100, sa, sb }; }).sort((x, y) => y.d - x.d);
  const cmx = Math.max(5, ...common.map((c) => Math.abs(c.d)));
  const commonHtml = common.length ? '<div class="card">' + common.map((c) => '<div class="row" style="padding:5px 0"><div style="width:108px;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(team(c.k)?.name || '?') + '</div><div class="grow" style="display:flex;height:14px"><div style="flex:1;display:flex;justify-content:flex-end">' + (c.d < 0 ? '<i class="grow-x" style="display:block;height:100%;border-radius:4px;background:' + CB + ';width:' + (-c.d / cmx * 100) + '%;transform-origin:right"></i>' : '') + '</div><div style="width:2px;background:var(--tx3)"></div><div style="flex:1">' + (c.d > 0 ? '<i class="grow-x" style="display:block;height:100%;border-radius:4px;background:' + CA + ';width:' + (c.d / cmx * 100) + '%"></i>' : '') + '</div></div><div style="width:46px;text-align:right;font-size:13px;font-weight:700;font-variant-numeric:tabular-nums">' + sgn(c.d) + '</div></div>').join('') +
    '<div class="note">Share of points vs the same opponent: ' + esc(A.name) + ' minus ' + esc(B.name) + '. ' + esc(A.name) + ' better vs ' + common.filter((c) => c.d > 0).length + ', ' + esc(B.name) + ' better vs ' + common.filter((c) => c.d < 0).length + '.</div></div>' : '<div class="card sub">No common opponents</div>';
  const last = (ms) => ms.slice(-6).reverse().map((m) => '<span style="background:' + (m.sf > m.sa ? 'var(--green)' : 'var(--red)') + '">' + (m.sf > m.sa ? 'W' : 'L') + ' ' + m.sf + '-' + m.sa + ' ' + esc((team(m.opp)?.name || '?').slice(0, 10)) + '</span>').join('');
  return '<h2>How they compare</h2><div class="card">' + fly + '</div>' +
    '<h2>Form</h2><div class="card">' + form + '<div class="row tiny" style="justify-content:center;gap:16px;margin-top:4px"><span><span class="dot" style="background:' + CA + '"></span> ' + esc(A.name) + '</span><span><span class="dot" style="background:' + CB + '"></span> ' + esc(B.name) + '</span><span>line = last 6 matches</span></div></div>' +
    '<h2>Last six</h2><div class="card"><div class="tiny" style="color:' + CA + ';font-weight:700">' + esc(A.name) + '</div><div class="setchips">' + last(ma) + '</div><div class="tiny" style="color:' + CB + ';font-weight:700;margin-top:10px">' + esc(B.name) + '</div><div class="setchips">' + last(mb) + '</div></div>' +
    '<h2>Head to head</h2><div class="list">' + h2hHtml + '</div>' +
    '<h2>Common opponents</h2>' + commonHtml;
}

// ---------- SCHEDULE ----------
function renderSchedule(v) {
  const tid = S.schedTeam && M.teamIx.has(S.schedTeam) ? S.schedTeam : S.a, T = team(tid);
  const other = tid !== S.a && tid !== S.b;
  const ms = teamMatches(tid).slice().reverse(); let mon = '';
  const MN = ['', 'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const rows = ms.map((m, k) => {
    const o = team(m.opp), w = m.sf > m.sa, mm = MN[+m.date.slice(5, 7)], d = +m.date.slice(8, 10);
    const hd = mm !== mon ? '<div class="smon">' + mm + '</div>' : ''; mon = mm;
    const sets = m.sets.map((s) => '<b class="' + (s[0] > s[1] ? 'sw' : 'sl') + '">' + s[0] + '-' + s[1] + '</b>').join(' ');
    return hd + '<div class="sr" data-k="' + k + '"><span class="sd">' + d + '</span><span class="so">' + (m.home ? 'vs ' : '@ ') + esc(o?.name || '?') + (o && rank().get(o.id) <= 25 ? '<sup class="rk">' + rank().get(o.id) + '</sup>' : '') + (m.ch ? ' <i class="ncaa">NCAA</i>' : '') + '</span><span class="ss">' + sets + '</span>' +
      '<span class="srs ' + (w ? 'W' : 'L') + '">' + (w ? 'W' : 'L') + ' ' + m.sf + '-' + m.sa + '</span>' + (m.sets.length ? '<button class="sx" aria-label="set scores"><svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h10"/></svg></button>' : '<span class="sx"></span>') + '</div>';
  }).join('');
  v.innerHTML = '<h1>Schedule</h1><div class="seg" id="ssel"><button data-s="a" class="' + (tid === S.a ? 'on' : '') + '">' + esc(team(S.a).name) + '</button><button data-s="b" class="' + (tid === S.b && tid !== S.a ? 'on' : '') + '">' + esc(team(S.b).name) + '</button><button data-s="o" class="' + (other ? 'on' : '') + '">' + (other ? esc(T.name) : 'Other…') + '</button></div>' +
    '<div class="row tiny" style="justify-content:space-between;margin:0 4px 6px"><span>' + rec(T) + ' · conf ' + T.cw + '-' + T.cl + ' · sets ' + T.sw + '-' + T.sl + '</span><button id="sall" style="color:var(--acc);font-weight:600">' + (S.schedAll ? 'Hide sets' : 'Show all sets') + '</button></div>' +
    '<div class="card sched' + (S.schedAll ? ' all' : '') + '">' + (rows || '<div class="sub">No matches</div>') + '</div><div class="note">Results through ' + esc(M.last_match) + '.</div>';
  v.querySelectorAll('#ssel button').forEach((b) => b.addEventListener('click', () => { const s = b.dataset.s; if (s === 'o') { pickTeam('s'); return; } S.schedTeam = s === 'a' ? S.a : S.b; haptic(); render(); }));
  v.querySelectorAll('.sr .sx').forEach((b) => b.addEventListener('click', () => { b.closest('.sr').classList.toggle('open'); haptic(); }));
  $('#sall').addEventListener('click', () => { S.schedAll = !S.schedAll; haptic(); const y = scrollY; render(); scrollTo(0, y); });
}

// ---------- BRACKET (championship odds) ----------
function chol(A, n) { const L = new Float64Array(n * n); for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) { let s = A[i * n + j]; for (let k = 0; k < j; k++) s -= L[i * n + k] * L[j * n + k]; L[i * n + j] = i === j ? Math.sqrt(Math.max(s, 1e-12)) : s / L[j * n + j]; } return L; }
function gauss() { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
function simBracket(N = 20000) {
  const g = bracketGames(); if (!g.length) return null;
  const alive = bracketAlive(); const n = alive.length + 1, idx = [0, ...alive.map((id) => 1 + M.teamIx.get(id))];
  const Cm = new Float64Array(n * n); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const a = idx[i], b = idx[j]; Cm[i * n + j] = a >= b ? M.cov[a * (a + 1) / 2 + b] : M.cov[b * (b + 1) / 2 + a]; }
  const L = chol(Cm, n), mu = [M.hfa, ...alive.map((id) => team(id).r)], pos = new Map(alive.map((id, i) => [id, i + 1]));
  const lin = new Map(alive.map((id) => [id, lineup(M, id, ovOf(id)).adj]));
  const nudge = (a, b, base) => { const ta = team(a), tb = team(b); if (!ta.style || !tb.style) return 0; const q = expit(base); let d = 0; for (let k = 0; k < 4; k++) d += (ta.style[k] - tb.style[k]) * M.nudge[k]; return d / (q * (1 - q)); };
  const sc = M.cfg.scale, sd = M.cfg.sigma_m, gr = M.grid;
  const pwin = (e) => { let p = 0; for (let k = 0; k < M.gh.x.length; k++) { let ps = (e + sd * M.gh.x[k] - gr.e0) / gr.de; ps = Math.min(Math.max(ps, 0), gr.n - 1 - 1e-9); const i0 = Math.floor(ps), fr = ps - i0; let a = 0; for (let j = 0; j < 3; j++) a += (1 - fr) * M.score[i0 * 6 + j] + fr * M.score[(i0 + 1) * 6 + j]; let t = 0; for (let j = 0; j < 6; j++) t += (1 - fr) * M.score[i0 * 6 + j] + fr * M.score[(i0 + 1) * 6 + j]; p += M.gh.w[k] * a / t; } return p; };
  const byPos = new Map(g.map((x) => [x.pos, x])); const kids = new Map(); g.forEach((x) => { if (x.to) { if (!kids.has(x.to)) kids.set(x.to, {}); kids.get(x.to)[x.slot] = x.pos; } });
  const nudC = new Map();
  const counts = new Map(alive.map((id) => [id, [0, 0, 0, 0]]));   // reach F4, final, champion
  const cnt = (id) => { if (!counts.has(id)) counts.set(id, [0, 0, 0, 0]); return counts.get(id); };   // decided rounds may involve teams no longer alive
  const th = new Float64Array(n), z = new Float64Array(n);
  function play(a, b, host, th) {
    const x0 = host === a ? 1 : host === b ? -1 : 0, base = x0 * mu[0] + team(a).r - team(b).r;
    const key = a + '|' + b + '|' + x0; if (!nudC.has(key)) nudC.set(key, nudge(a, b, base));
    const e = sc * (x0 * th[0] + th[pos.get(a)] - th[pos.get(b)] + nudC.get(key) + lin.get(a) - lin.get(b));
    return Math.random() < pwin(e) ? a : b;
  }
  function winner(p, th) {
    const x = byPos.get(p);
    if (x.state === 'F') { const w = x.teams.find((t) => t.win); return idByName(w.name); }
    let a, b;
    if (p < 400 && x.teams.length === 2) { [a, b] = x.teams.map((t) => idByName(t.name)); }
    else { const k = kids.get(p); a = winner(k.Top, th); b = winner(k.Bottom, th); }
    const host = p < 500 ? hostFor(p) : null;
    return play(a, b, host, th);
  }
  for (let s = 0; s < N; s++) {
    for (let i = 0; i < n; i++) z[i] = gauss();
    for (let i = 0; i < n; i++) { let acc = mu[i]; for (let j = 0; j <= i; j++) acc += L[i * n + j] * z[j]; th[i] = acc; }
    const q = [401, 402, 403, 404].map((p) => winner(p, th)); q.forEach((w) => cnt(w)[0]++);
    const f1 = play(q[0], q[1], null, th), f2 = play(q[2], q[3], null, th); cnt(f1)[1]++; cnt(f2)[1]++;
    const ch = play(f1, f2, null, th); cnt(ch)[2]++;
  }
  return alive.map((id) => ({ id, f4: counts.get(id)[0] / N, fin: counts.get(id)[1] / N, ch: counts.get(id)[2] / N })).sort((x, y) => y.ch - x.ch);
}
function fillBracket(el) {   // championship odds section (shown at the bottom of Betting)
  if (!el) return;
  if (!bracketGames().length) { el.innerHTML = ''; return; }
  const res = S.bracket;
  const rows = res ? res.map((r, i) => '<div class="li" style="display:block"><div class="row">' + logo(team(r.id), 'xs') + '<b class="grow">' + esc(team(r.id).name) + '</b><b style="font-size:20px;font-variant-numeric:tabular-nums">' + pct(r.ch) + '</b></div>' +
    '<div class="share" style="margin:8px 0 6px"><i class="grow-x" style="width:' + (r.ch / res[0].ch * 100) + '%;background:' + (i === 0 ? 'var(--green)' : 'var(--acc)') + '"></i></div><div class="row tiny" style="justify-content:space-between"><span>Final Four ' + pct(r.f4, 0) + '</span><span>Title match ' + pct(r.fin, 0) + '</span><span>Fair ' + american(r.ch) + '</span></div></div>').join('') : '';
  const live = bracketGames().filter((x) => x.pos >= 300).sort((a, b) => a.pos - b.pos);
  const gm = live.map((x) => '<div class="li"><div class="k"><div class="tiny">' + roundName(x.pos) + ' · ' + dshort(x.date) + '</div>' + (x.teams.length ? x.teams.map((t) => '<div style="font-weight:' + (t.win ? 800 : 500) + ';opacity:' + (x.state === 'F' && !t.win ? .45 : 1) + '">' + (t.seed ? '<span class="tiny">' + t.seed + '</span> ' : '') + esc(t.name) + (t.win ? ' ✓' : '') + '</div>').join('') : '<div class="sub">TBD</div>') + '</div><div class="v"><small>' + (x.state === 'F' ? 'final' : 'upcoming') + '</small></div></div>').join('');
  el.innerHTML = '<h2>Championship odds</h2>' +
    (res ? '<div class="list">' + rows + '</div>' : '<div class="card row"><div class="spin" style="width:22px;height:22px"></div><span class="sub">Simulating…</span></div>') +
    '<button class="btn" id="rerun">Re-run simulation</button>' +
    '<details class="inp"><summary>Tournament games ›</summary><div class="list">' + gm + '</div><div class="note">Bracket fetched ' + esc(M.bracket.fetched || '') + '. Regionals at the #1 seed, Final Four neutral.</div></details>';
  $('#rerun', el).addEventListener('click', () => { S.bracket = null; fillBracket(el); setTimeout(() => { S.bracket = simBracket(); fillBracket(el); }, 30); });
  if (!res) setTimeout(() => { if (!document.body.contains(el)) return; S.bracket = simBracket(); fillBracket(el); }, 30);
}

// ---------- ABOUT ----------
function fillAbout(el) {   // app / data info, at the very bottom of Betting
  if (!el) return;
  const nE = Object.keys(S.ov).length;
  el.innerHTML = '<h2>About</h2><div class="list">' + kv('Results through', M.last_match) + kv('Data exported', M.exported.replace('T', ' ')) + kv('Model', 'state v' + M.state_version + ' · lineup-aware ratings') + kv('Teams', M.teams.length + ' D1') + kv('App version', '202612182122-mxtuqt9y') + '</div>' +
    '<div class="note" style="text-align:center;margin-top:20px">Fair prices, no margin. Not betting advice.</div>';
}

// ---------- shell ----------
function miniBar() {
  const A = team(S.a), B = team(S.b), r = cur(), d0 = dflt(), dl = r.pA - d0.pA, ed = nEdits(S.a) + nEdits(S.b);
  return '<button class="mbar" id="mbar"><div class="mrow">' + logo(A, 'xs') + '<span class="mn">' + esc(A.name) + '</span><b style="color:var(--a)">' + pct(r.pA, 0) + '</b><span class="mv">v</span><b style="color:var(--b)">' + pct(1 - r.pA, 0) + '</b><span class="mn r">' + esc(B.name) + '</span>' + logo(B, 'xs') + '</div>' +
    '<div class="msub">' + esc(siteLabel()) + (ed && Math.abs(dl) > 5e-4 ? ' · your lineups ' + sgn(dl * 100) + ' pts' : '') + ' · <span style="color:var(--acc)">Change</span></div></button>';
}
const TABS = ['match', 'lineups', 'schedule', 'portal', 'betting'];
function render() {
  const v = $('#view');
  try { teamColors(); ({ match: renderMatch, lineups: renderLineups, schedule: renderSchedule, portal: renderPortal, betting: renderBetting })[S.tab](v); if (S.tab !== 'match') { v.insertAdjacentHTML('afterbegin', miniBar()); $('#mbar').addEventListener('click', () => go('match')); } }
  catch (e) { console.error(e); v.innerHTML = '<h1>Oops</h1><div class="card sub">Something went wrong: ' + esc(e.message) + '</div><button class="btn" id="rst">Reset this screen</button>'; $('#rst').onclick = () => { S.ov = {}; save(); location.reload(); }; }
}
function go(tab) { const from = TABS.indexOf(S.tab), to = TABS.indexOf(tab); const vw = $('#view'); vw.classList.remove('fromL', 'fromR'); void vw.offsetWidth; if (from >= 0 && to >= 0 && from !== to) vw.classList.add(to > from ? 'fromR' : 'fromL'); S.tab = tab; document.querySelectorAll('.tabbar button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab)); scrollTo(0, 0); haptic(); if (tab === 'betting') S.bracket = null; render(); }
document.querySelectorAll('.tabbar button').forEach((b) => b.addEventListener('click', () => go(b.dataset.tab)));
(() => { // swipe left / right to move between tabs
  let x0 = null, y0 = 0, t0 = 0;
  document.addEventListener('touchstart', (e) => { const t = e.target; if ($('#sheet').classList.contains('open') || t.closest('input,.slider,.chips,svg.chart,.tabbar')) { x0 = null; return; } x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; t0 = Date.now(); }, { passive: true });
  document.addEventListener('touchend', (e) => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
    if (Math.abs(dx) < 80 || Math.abs(dy) > Math.abs(dx) * 0.5 || Date.now() - t0 > 700) return; const i = TABS.indexOf(S.tab), j = i + (dx < 0 ? 1 : -1); if (j >= 0 && j < TABS.length) go(TABS[j]); }, { passive: true });
})();

async function boot() {
  const [meta, buf] = await Promise.all([fetch('data/model.json', { cache: 'no-cache' }).then((r) => r.json()), fetch('data/grids.bin', { cache: 'no-cache' }).then((r) => r.arrayBuffer())]);
  M = loadModel(meta, buf);
  const sel = LS.get('sel', null), up = upcoming();
  const ok = (id) => id != null && M.teamIx.has(id);
  if (sel && ok(sel.a) && ok(sel.b)) { S.a = sel.a; S.b = sel.b; S.site = sel.site || 'neutral'; }
  else if (up.length) { S.a = up[0].a; S.b = up[0].b; S.site = up[0].site; }
  else { const t = [...M.teams].sort((x, y) => y.r - x.r); S.a = t[0].id; S.b = t[1].id; }
  render();
  loadPortal();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) loadPortal(); });
}
boot().catch((e) => { $('#view').innerHTML = '<div class="splash"><div>Could not load the model.</div><div class="tiny">' + esc(e.message) + '</div></div>'; });
