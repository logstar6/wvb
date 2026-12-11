// Pricing engine: a line-by-line port of model/price.py (model_eta, lineup_adj) + markets.MarketTable.price (grids exported by export_app.py).
export const expit = (x) => 1 / (1 + Math.exp(-x));

export function loadModel(meta, buf) {
  const L = meta.grid.layout, arr = (k) => {
    const s = L[k], n = s.shape.reduce((a, b) => a * b, 1);
    const T = s.dtype === '<f4' ? Float32Array : s.dtype === '<f8' ? Float64Array : Uint16Array;
    return new T(buf.slice(s.offset, s.offset + n * T.BYTES_PER_ELEMENT));
  };
  const g = meta.grid, n = g.n, nt = g.ntot, nm = 2 * g.moff + 1;
  const tq = arr('tot'), ts = arr('tot_scale'), mq = arr('mar'), msc = arr('mar_scale');
  const tot = new Float64Array(n * nt), mar = new Float64Array(n * nm);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < nt; j++) tot[i * nt + j] = tq[i * nt + j] / 65535 * ts[i];
    for (let j = 0; j < nm; j++) mar[i * nm + j] = mq[i * nm + j] / 65535 * msc[i];
  }
  const M = { ...meta, score: arr('score'), tot, mar, cov: arr('cov'), nt, nm };
  M.teamIx = new Map(meta.teams.map((t, i) => [t.id, i]));
  M.team = (id) => meta.teams[M.teamIx.get(id)];
  return M;
}

const C = (M, i, j) => (i >= j ? M.cov[(i * (i + 1)) / 2 + j] : M.cov[(j * (j + 1)) / 2 + i]);

// overrides: Map/obj playerIndex -> 'in' | 'out'
export function lineup(M, tid, ov = {}) {
  const P = M.players[tid] || [], cfg = M.cfg, S = cfg.scale;
  let sum = 0; const rows = [];
  P.forEach((p, i) => {
    const main = !p.lock && p.sp >= cfg.main_thr && p.np_ >= cfg.main_min, key = p.lock || main;
    const full = p.lock ? p.role : main ? p.sp : (p.role > 0 ? p.role : p.ubar);
    const auto = key ? (p.last ? full : 0) : p.ubar;
    const o = ov[i]; const e = o === 'out' ? 0 : o === 'in' ? full : auto;
    let flag = null;
    if (!o) {
      if (key && !p.last) flag = 'out';
      else if (!key && p.last && p.role - p.ubar >= 0.25 && Math.abs(p.val * (p.role - p.ubar) * S * 320) >= 1) flag = 'part';
    }
    sum += e * p.val;
    rows.push({ i, ...p, key, full, auto, e, ov: o || null, flag, wp: p.val * full * S * 320 });
  });
  const ref = M.refs[tid] ?? 0;
  return { adj: P.length ? sum - ref : 0, rows };
}

export function matchEta(M, a, b, site = 'neutral', ovA = {}, ovB = {}) {
  const ia = 1 + M.teamIx.get(a), ib = 1 + M.teamIx.get(b), x0 = site === 'a' ? 1 : site === 'b' ? -1 : 0;
  const ta = M.team(a), tb = M.team(b);
  const base = x0 * M.hfa + ta.r - tb.r;
  const idx = [0, ia, ib], x = [x0, 1, -1]; let v = 0;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) v += x[i] * x[j] * C(M, idx[i], idx[j]);
  let nud = 0;
  if (ta.style && tb.style) { const q = expit(base); let d = 0; for (let k = 0; k < 4; k++) d += (ta.style[k] - tb.style[k]) * M.nudge[k]; nud = d / (q * (1 - q)); }
  const la = lineup(M, a, ovA), lb = lineup(M, b, ovB);
  return { eta: base + nud + la.adj - lb.adj, var: v, base, nudge: nud, la, lb, hfa: x0 * M.hfa };
}

function mix(M, G, width, eta, sd) {
  const g = M.grid, out = new Float64Array(width);
  for (let k = 0; k < M.gh.x.length; k++) {
    let pos = (eta + sd * M.gh.x[k] - g.e0) / g.de; pos = Math.min(Math.max(pos, 0), g.n - 1 - 1e-9);
    const i0 = Math.floor(pos), fr = pos - i0, w = M.gh.w[k], r0 = i0 * width, r1 = (i0 + 1) * width;
    for (let j = 0; j < width; j++) out[j] += w * ((1 - fr) * G[r0 + j] + fr * G[r1 + j]);
  }
  let s = 0; for (let j = 0; j < width; j++) s += out[j];
  for (let j = 0; j < width; j++) out[j] /= s;
  return out;
}

// full price sheet for team a vs b
export function price(M, a, b, site = 'neutral', ovA = {}, ovB = {}) {
  const r = matchEta(M, a, b, site, ovA, ovB), S = M.cfg.scale;
  const eta = S * r.eta, sd = Math.sqrt(M.cfg.sigma_m ** 2 + M.cfg.kappa * S * S * r.var);
  const score = Array.from(mix(M, M.score, 6, eta, sd)), tot = mix(M, M.tot, M.nt, eta, sd), mar = mix(M, M.mar, M.nm, eta, sd);
  const t0 = M.grid.tot0, moff = M.grid.moff;
  const ct = new Float64Array(M.nt); let c = 0; for (let j = 0; j < M.nt; j++) { c += tot[j]; ct[j] = c; }
  const cm = new Float64Array(M.nm); c = 0; for (let j = 0; j < M.nm; j++) { c += mar[j]; cm[j] = c; }
  const cdfT = (x) => (x < t0 ? 0 : x >= t0 + M.nt ? 1 : ct[x - t0]);
  const cdfM = (x) => (x < -moff ? 0 : x > moff ? 1 : cm[x + moff]);
  let med = t0; for (let j = 0; j < M.nt; j++) if (ct[j] < 0.5) med = t0 + j + 1;
  let meanT = 0; for (let j = 0; j < M.nt; j++) meanT += (t0 + j) * tot[j];
  let meanM = 0; for (let j = 0; j < M.nm; j++) meanM += (j - moff) * mar[j];
  const pA = score[0] + score[1] + score[2];
  return { ...r, score, pA, tot, mar, t0, moff, med, meanT, meanM, share: expit(eta),
    overT: (line) => 1 - cdfT(Math.floor(line)),           // P(total > line), line = x.5
    coverA: (line) => 1 - cdfM(Math.floor(line)) };          // P(margin of A > line)
}

export const american = (p) => (!(p > 0 && p < 1) ? '—' : p >= 0.5 ? `${Math.round(-100 * p / (1 - p))}` : `+${Math.round(100 * (1 - p) / p)}`);

// overrides by last name for tests
export function ovByName(M, tid, outs = [], ins = []) {
  const P = M.players[tid] || [], o = {};
  const find = (nm) => P.findIndex((p) => (p.ln || '').toLowerCase().includes(nm.toLowerCase()) );
  outs.forEach((n) => { const i = find(n); if (i >= 0) o[i] = 'out'; });
  ins.forEach((n) => { const i = find(n); if (i >= 0) o[i] = 'in'; });
  return o;
}
