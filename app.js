{
const main = document.getElementById('main');
const VN = ['Good deal', 'Fair price', 'Overpriced'];
const TABS = [['factors', 'Factors'], ['similar', 'Similar listings'], ['location', 'Location'], ['blind', "What the AI can't see"]];
let L = [], byId = new Map(), META = null, notFound = null, tab = 'factors';
try { tab = localStorage.getItem('airbnsee-tab') || 'factors'; } catch (e) {}

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const eur = x => '€' + Math.round(x).toLocaleString('en');
const sEur = x => (x >= 0 ? '+' : '−') + '€' + Math.round(Math.abs(x));
const sPct = x => (x >= 0 ? '+' : '−') + Math.round(Math.abs(x)) + '%';
const plural = (n, w) => `${n % 1 ? n : Math.round(n)} ${w}${n === 1 ? '' : 's'}`;
const city = l => META.cities[l.c];
const room = l => ({ 'Entire home/apt': 'Entire home', 'Private room': 'Private room', 'Shared room': 'Shared room', 'Hotel room': 'Hotel room' }[META.rooms[l.rt]] || META.rooms[l.rt]);
const airbnb = l => 'https://www.airbnb.com/rooms/' + encodeURIComponent(l.id);
const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const night = l => l.wk ? 'weekend' : 'weekday';

/* ---------- verdict bar ---------- */
function markPos(l) {
  let x;
  if (l.p < l.lo) x = 18 * Math.max(0, 1 - (l.lo - l.p) / (l.lo * 0.35));
  else if (l.p <= l.hi) x = 18 + 64 * (l.p - l.lo) / (l.hi - l.lo);
  else x = 82 + 18 * Math.min(1, (l.p - l.hi) / (l.hi * 0.35));
  return Math.min(97, Math.max(3, x));
}
function bar(l, small) {
  const x = markPos(l);
  if (small) return `<div class="pbar sm" aria-hidden="true"><div class="track"><i></i><i></i><i></i></div><div class="mark" style="left:${x}%"><span></span></div></div>`;
  return `<div class="pbar" role="img" aria-label="Listed price ${eur(l.p)} on a scale from good deal to overpriced; fair range ${eur(l.lo)} to ${eur(l.hi)}">
    <div class="track"><i></i><i></i><i></i></div>
    <div class="mark" style="left:${x}%"><b>${eur(l.p)}</b><span></span></div>
    <div class="ends"><span>Good deal</span><span>Fair</span><span>Overpriced</span></div></div>`;
}
function sentence(l) {
  if (l.v === 1) return `${eur(l.p)} sits inside the range similar places usually cost.`;
  if (l.v === 0) return `${eur(l.p)} is ${eur(l.lo - l.p)} below the cheapest end of what similar places usually cost.`;
  return `${eur(l.p)} is ${eur(l.p - l.hi)} above the top of what similar places usually cost.`;
}
function vcard(l) {
  return `<div class="vcard">
    <span class="vlabel">Compared with similar places on a ${night(l)} night</span>
    <div class="vhead"><span class="verdict">${VN[l.v]}</span><span class="vrange">fair range ${eur(l.lo)} – ${eur(l.hi)}</span></div>
    ${bar(l)}
    <p class="vsum">${sentence(l)}</p>
    <div class="vmeta"><span>Listed <b>${eur(l.p)}</b></span><span>AI estimate <b>${eur(l.e)}</b></span><span>Usually within ±${eur(META.mae)}</span></div>
  </div>`;
}

/* ---------- listing facts ---------- */
function facts(l) {
  const bath = l.ba ? plural(l.ba, l.bs ? 'shared bath' : 'bath') : '';
  return [room(l), plural(l.g, 'guest'), l.br ? plural(l.br, 'bedroom') : 'Studio', l.bd ? plural(l.bd, 'bed') : '', bath].filter(Boolean);
}
function rating(l) { return `★ ${l.r.toFixed(2)} · ${plural(l.nr, 'review')}${l.sh ? ' · Superhost' : ''}`; }

/* ---------- factor bars ---------- */
function groupTop(l, g) {
  const f = l.fx.find(([k]) => META.factor_group[k] === g);
  return f ? `${esc(META.factor_labels[f[0]])} <span style="white-space:nowrap">${sEur(f[1])}</span>` : '';
}
const fhead = '<div class="fgrid fhead" aria-hidden="true"><span></span><span class="r">← cheaper</span><span></span><span>pricier →</span><span></span></div>';
function factorRows(l, max, detail, limit = 5) {
  const order = l.ge.map((v, g) => g).sort((a, b) => Math.abs(l.ge[b]) - Math.abs(l.ge[a])).slice(0, limit);
  return order.map(g => {
    const v = l.ge[g], w = Math.min(100, Math.abs(v) / max * 100);
    const items = l.fx.filter(([k]) => META.factor_group[k] === g);
    const sum = `<span class="fname"><b>${esc(META.groups[g])}</b><small>${groupTop(l, g)}</small></span>
      <span class="bneg">${v < 0 ? `<i style="width:${w}%"></i>` : ''}</span><span class="axis"></span>
      <span class="bpos">${v > 0 ? `<i style="width:${w}%"></i>` : ''}</span>
      <span class="fval ${v >= 0 ? 'up' : 'down'}">${sEur(v)}<small>makes it ${v >= 0 ? 'pricier' : 'cheaper'}</small></span>`;
    if (!detail) return `<div class="frow"><div class="fgrid">${sum}</div></div>`;
    const rest = Math.round(v) - items.reduce((a, [, e]) => a + Math.round(e), 0);
    const inner = (items.length ? items.map(([k, e]) => `<div><span>${esc(META.factor_labels[k])}</span><b class="${Math.round(e) >= 0 ? 'up' : 'down'}">${sEur(e)}</b></div>`).join('') : '<div><span>No single feature stands out here.</span></div>')
      + (rest !== 0 ? `<div><span>Other small effects</span><b class="${rest >= 0 ? 'up' : 'down'}">${sEur(rest)}</b></div>` : '');
    return `<details class="frow"><summary class="fgrid">${sum}</summary><div class="fdetail">${inner}</div></details>`;
  }).join('');
}

/* ---------- similar listings: why they match ---------- */
const KEY_AM = [0, 1, 9, 6, 3, 4, 7, 14];
function matchChips(a, b) {
  const same = [], diff = [];
  if (a.nb === b.nb) same.push('same area');
  if (a.br === b.br) same.push(a.br ? plural(a.br, 'bedroom') : 'studio');
  if (a.g === b.g) same.push('sleeps ' + a.g);
  if (Math.abs(a.d - b.d) < 0.4) same.push('same distance to centre');
  if (Math.abs(a.r - b.r) <= 0.1) same.push('similar rating');
  const shared = KEY_AM.find(k => a.am.includes(k) && b.am.includes(k));
  if (shared !== undefined) same.push(META.amenities[shared].toLowerCase());
  if (a.g !== b.g) diff.push('sleeps ' + b.g);
  if (a.br !== b.br) diff.push(b.br ? plural(b.br, 'bedroom') : 'studio');
  if (Math.abs(a.d - b.d) >= 0.4) diff.push(`${(Math.abs(a.d - b.d)).toFixed(1)} km ${b.d < a.d ? 'closer to' : 'further from'} centre`);
  const extra = [14, 4, 3, 7, 6].find(k => b.am.includes(k) && !a.am.includes(k));
  if (extra !== undefined) diff.push('has ' + META.amenities[extra].toLowerCase());
  const miss = [0, 1, 9].find(k => a.am.includes(k) && !b.am.includes(k));
  if (miss !== undefined) diff.push('no ' + META.amenities[miss].toLowerCase());
  if (Math.abs(a.r - b.r) > 0.15) diff.push('rated ' + b.r.toFixed(2));
  return same.slice(0, 3).map(t => `<span class="chip same">✓ ${esc(t)}</span>`).join('') +
    (diff.length ? `<span class="chip diff">≠ ${esc(diff[0])}</span>` : '<span class="chip same">✓ very close match</span>');
}
function priceStrip(l, nbs) {
  const ps = nbs.map(n => n.p).concat(l.p), lo = Math.min(...ps), hi = Math.max(...ps), pad = (hi - lo) * 0.08 || 10;
  const x = p => ((p - lo + pad) / (hi - lo + 2 * pad) * 100).toFixed(2);
  return `<div class="strip" role="img" aria-label="Prices of the five similar listings next to this one">
    <div class="line"></div>
    ${nbs.map(n => `<span class="dot" style="left:${x(n.p)}%" title="${esc(n.n)}: ${eur(n.p)}"></span>`).join('')}
    <span class="dot me" style="left:${x(l.p)}%"></span>
    <span class="lab me" style="left:${Math.min(85, Math.max(15, x(l.p)))}%">this listing ${eur(l.p)}</span>
    <span class="lab ax" style="left:${x(lo)}%">${eur(lo)}</span><span class="lab ax" style="left:${x(hi)}%">${eur(hi)}</span>
  </div>`;
}

/* ---------- panels ---------- */
function panelFactors(l) {
  const max = Math.max(...l.ge.map(Math.abs), 1);
  const rest = l.ge.reduce((a, b) => a + b, 0);
  return `<p class="intro">A typical listing costs <b>${eur(l.b)}</b> a night. Each part of this listing makes the AI's estimate pricier or cheaper than that, in euros per night. This isn't good or bad by itself: the verdict comes from comparing the estimate with the real price. Open a row to see the features behind it.</p>
    <div class="legend"><span><i style="background:var(--plus)"></i>makes the estimate pricier</span><span><i style="background:var(--minus)"></i>makes it cheaper</span></div>
    <div class="frows">${fhead}${factorRows(l, max, true)}</div>
    <div class="ftotal"><span>AI estimate</span><span>${eur(l.b)} ${sEur(rest).replace('€', ' €')} = ${eur(l.e)}</span></div>
    <p class="intro">All amounts are euros per night. The features inside a group add up to the group's amount, and the groups add up exactly to the estimate.</p>`;
}
function panelSimilar(l) {
  const nbs = l.nn.map(id => byId.get(id)).filter(Boolean);
  if (!nbs.length) return '<p class="intro">No comparable listings from other hosts were found for this one.</p>';
  const med = median(nbs.map(n => n.p)), gap = l.p - med;
  return `<p class="intro">The ${nbs.length} listings the AI treats as most alike: same city and room type, from other hosts, with price factors that look the same. Matched on what drives the price, not only on distance.</p>
    ${priceStrip(l, nbs)}
    <ul class="slist">${nbs.map(n => `<li class="sitem">
      <span class="sn">${esc(n.n)}</span><span class="sp">${eur(n.p)}</span>
      <span class="sm">${esc(n.nb)} · ${esc(facts(n).slice(1, 3).join(' · '))} · ★ ${n.r.toFixed(2)}</span>
      <div class="chips">${matchChips(l, n)}</div>
      <div class="links"><a href="#c-${esc(l.id)}-${esc(n.id)}">Compare side by side →</a><a href="${airbnb(n)}" target="_blank" rel="noopener">Open on Airbnb ↗</a></div>
    </li>`).join('')}</ul>
    <div class="median"><span>Median of these ${nbs.length}</span><span>${eur(med)}</span></div>
    <p class="intro">This listing costs ${Math.abs(gap) < 1 ? 'the same as' : `${eur(Math.abs(gap))} ${gap > 0 ? 'more than' : 'less than'}`} the median of its look-alikes.</p>`;
}
function panelLocation(l) {
  const pts = L.filter(x => x.c === l.c), near = pts.filter(x => x.d <= 1).map(x => x.gp[0]), far = pts.filter(x => x.d >= 3).map(x => x.gp[0]);
  return `<div class="mapwrap">
    <div class="fig" id="map" role="img" aria-label="Map of ${esc(city(l))}: average location effect per area, with this listing marked"></div>
    <div style="display:flex;flex-direction:column;gap:12px">
      <span class="bigfig">Location ${sEur(l.ge[0])}</span>
      <p>The location makes this listing <b>${sPct(l.gp[0])}</b> ${l.gp[0] >= 0 ? 'pricier' : 'cheaper'} than a typical listing.</p>
      <div class="vmeta" style="flex-direction:column;gap:4px"><span><b>${l.d.toFixed(1)} km</b> from the centre of ${esc(city(l))}</span><span>Area: <b>${esc(l.nb)}</b></span><span>Guests rate the location <b>${l.rl.toFixed(2)}</b> / 5</span></div>
      <p class="intro">In ${esc(city(l))}, listings within 1 km of the centre typically get ${near.length ? sPct(median(near)) : '–'} for location; 3 km or more out, ${far.length ? sPct(median(far)) : '–'}.</p>
      <div><div class="scale" id="scale"></div><div class="scale-l"><span>cheaper areas</span><span>pricier areas</span></div></div>
      <p class="intro" style="font-size:14px">Each square shows the average location effect of the listings inside it. Map data © OpenStreetMap contributors.</p>
    </div></div>`;
}
const ICONS = {
  photo: '<svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="14" rx="3"/><circle cx="12" cy="13" r="3.5"/><path d="M8 6l1.5-2h5L16 6"/></svg>',
  view: '<svg viewBox="0 0 24 24"><path d="M2 19l6-9 4 5 3-4 7 8z"/><circle cx="17" cy="6" r="2"/></svg>',
  noise: '<svg viewBox="0 0 24 24"><path d="M4 10v4h4l5 4V6L8 10z"/><path d="M16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12"/></svg>',
  date: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  time: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
};
function panelBlind(l) {
  const items = [
    ['photo', 'Photos and decor', 'The AI never sees the pictures. A beautiful or a tired interior changes the value a lot.'],
    ['view', 'The view', l.am.includes(14) ? 'It only knows the host mentions a view, not whether it is a stunning one.' : 'It only knows whether a view is mentioned, not how good it is.'],
    ['noise', 'Noise and the street', 'A busy road, a bar below or a quiet garden are invisible to it.'],
    ['date', 'Your dates', `It compares a typical ${night(l)} night. Around holidays and events prices are often higher, and it doesn't know your dates.`],
    ['time', 'Changes since the snapshot', 'Our data was collected on 25–26 September 2026. The price and the listing may have changed since.'],
  ];
  return `<p class="intro">The AI only knows what is listed on the left. These things can make the verdict wrong, so check them yourself before you book.</p>
    <div class="blind">${items.map(([i, t, d]) => `<div class="bitem"><span class="ic">${ICONS[i]}</span><div><b>${t}</b><span>${d}</span></div></div>`).join('')}</div>
    <div><a class="btn ghost" href="${airbnb(l)}" target="_blank" rel="noopener">Look at the photos on Airbnb ↗</a></div>`;
}

/* ---------- location map (SVG, drawn at real size) ---------- */
const isDark = () => { const t = document.documentElement.dataset.theme; return t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches; };
function ramp(t) {
  const STOPS = isDark() ? [[74, 58, 64], [255, 90, 117], [255, 196, 206]] : [[240, 236, 238], [255, 56, 92], [122, 10, 36]];
  t = Math.max(0, Math.min(1, t)); const i = t < 0.5 ? 0 : 1, u = t < 0.5 ? t * 2 : (t - 0.5) * 2;
  const c = STOPS[i].map((v, k) => Math.round(v + (STOPS[i + 1][k] - v) * u)); return `rgb(${c})`;
}
let mapObs = [];
const BASEMAP = {}, BASEMAP_LOADING = {};
function loadBasemap(name) {
  const key = name.toLowerCase();
  if (BASEMAP[key] || BASEMAP_LOADING[key]) return BASEMAP_LOADING[key] || Promise.resolve(BASEMAP[key]);
  BASEMAP_LOADING[key] = fetch('data/map-' + key + '.json').then(r => r.json()).then(d => { BASEMAP[key] = d; return d; }).catch(() => null);
  return BASEMAP_LOADING[key];
}
function basemapSvg(bm, px, py) {
  if (!bm) return '';
  const [ox, oy] = bm.origin, k = 1 / bm.scale;
  const path = (arrs, close) => arrs.map(a => { let d = ''; for (let i = 0; i < a.length; i += 2) d += (i ? 'L' : 'M') + px(ox + a[i] * k).toFixed(1) + ' ' + py(oy + a[i + 1] * k).toFixed(1); return close ? d + 'Z' : d; }).join('');
  return `<g class="base" aria-hidden="true">
    <path d="${path(bm.green, true)}" class="b-green"/>
    <path d="${path(bm.waterpoly, true)}" class="b-water"/>
    <path d="${path(bm.minor)}" class="b-minor"/>
    <path d="${path(bm.major)}" class="b-major"/>
    <path d="${path(bm.stream)}" class="b-stream"/>
    <path d="${path(bm.river)}" class="b-river"/>
  </g>`;
}
function drawMap(l, id = 'map', hmin = 340, hmax = 520) {
  const box = document.getElementById(id); if (!box) return;
  const pts = L.filter(x => x.c === l.c);
  const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(p * (s.length - 1))]; };
  const la = pts.map(p => p.lat), lo = pts.map(p => p.lon);
  let y0 = q(la, 0.02), y1 = q(la, 0.98), x0 = q(lo, 0.02), x1 = q(lo, 0.98);
  y0 = Math.min(y0, l.lat); y1 = Math.max(y1, l.lat); x0 = Math.min(x0, l.lon); x1 = Math.max(x1, l.lon);
  const k = Math.cos((y0 + y1) / 2 * Math.PI / 180);
  const centre = pts.reduce((a, b) => (b.d < a.d ? b : a));
  const sc = document.getElementById('scale');
  if (sc) sc.innerHTML = [0, .15, .3, .45, .6, .75, .9, 1].map(t => `<i style="background:${ramp(t)}"></i>`).join('');
  const draw = () => {
    const W = box.clientWidth, Hmax = Math.max(hmin, Math.min(hmax, W * 1.0));
    const spanX = (x1 - x0) * k, spanY = y1 - y0, m = 18;
    const s = Math.min((W - 2 * m) / spanX, (Hmax - 2 * m) / spanY), H = Math.round(spanY * s + 2 * m);
    box.style.height = H + 'px';
    const px = lon => m + (lon - x0) * k * s + ((W - 2 * m) - spanX * s) / 2, py = lat => H - m - (lat - y0) * s;
    const cols = W < 520 ? 18 : 26, cell = (W - 2 * m) / cols, grid = new Map();
    for (const p of pts) {
      const gx = Math.floor((px(p.lon) - m) / cell), gy = Math.floor((py(p.lat) - m) / cell);
      if (gx < 0 || gy < 0 || px(p.lon) > W || py(p.lat) > H) continue;
      const key = gx + ',' + gy, g = grid.get(key) || [0, 0]; g[0] += p.gp[0]; g[1]++; grid.set(key, g);
    }
    const vals = [...grid.values()].filter(g => g[1] >= 2).map(g => g[0] / g[1]);
    const vlo = q(vals, 0.05), vhi = q(vals, 0.95);
    let out = basemapSvg(BASEMAP[city(l).toLowerCase()], px, py);
    for (const [key, g] of grid) {
      if (g[1] < 2) continue;
      const [gx, gy] = key.split(',').map(Number), t = (g[0] / g[1] - vlo) / (vhi - vlo || 1);
      out += `<rect x="${(m + gx * cell).toFixed(1)}" y="${(m + gy * cell).toFixed(1)}" width="${(cell - 1.5).toFixed(1)}" height="${(cell - 1.5).toFixed(1)}" rx="3" fill="${ramp(t)}" class="cell"/>`;
    }
    const cx = px(centre.lon), cy = py(centre.lat), lx = px(l.lon), ly = py(l.lat);
    out += `<circle cx="${cx}" cy="${cy}" r="6" fill="var(--bg)" stroke="var(--ink)" stroke-width="2.5"/>`;
    const close = Math.hypot(cx - lx, cy - ly) < 90, right = close ? lx >= cx : lx < W - 110;
    out += `<text x="${close && right ? cx - 10 : cx + 10}" y="${close ? cy + 22 : cy + 4}" text-anchor="${close && right ? 'end' : 'start'}">centre</text>`;
    out += `<path d="M${lx} ${ly}c-7-8-11-12-11-18a11 11 0 0 1 22 0c0 6-4 10-11 18z" fill="var(--ink)"/><circle cx="${lx}" cy="${ly - 18}" r="4" fill="var(--bg)"/>`;
    out += `<text x="${right ? lx + 14 : lx - 14}" y="${ly - 14}" text-anchor="${right ? 'start' : 'end'}">this listing</text>`;
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true">${out}</svg>`;
  };
  const ob = new ResizeObserver(draw); ob.observe(box); mapObs.push(ob);
  if (!BASEMAP[city(l).toLowerCase()]) loadBasemap(city(l)).then(() => { if (document.body.contains(box)) draw(); });
}

const SPACE_IC = {
  guests: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.5"/><path d="M5 20c0-4 3-6 7-6s7 2 7 6"/></svg>',
  rooms: '<svg viewBox="0 0 24 24"><path d="M4 20V5h10v15M14 9h6v11M3 20h18"/><circle cx="11" cy="13" r=".8"/></svg>',
  beds: '<svg viewBox="0 0 24 24"><path d="M3 18V7M3 13h18v5M21 18v-5M7 13v-2.5a1.5 1.5 0 0 1 1.5-1.5H12a1.5 1.5 0 0 1 1.5 1.5V13"/></svg>',
  bath: '<svg viewBox="0 0 24 24"><path d="M4 12h16v2a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM6 12V6a2 2 0 0 1 4 0M7 19l-1 2M17 19l1 2"/></svg>',
};
function space(l) {
  const items = [['guests', plural(l.g, 'guest')], ['rooms', l.br ? plural(l.br, 'bedroom') : 'Studio'], ['beds', l.bd ? plural(l.bd, 'bed') : 'No bed listed'], ['bath', l.ba ? plural(l.ba, (l.bs ? 'shared ' : '') + 'bathroom') : 'No bathroom listed']];
  return items.map(([k, t]) => `<span class="sp-item">${SPACE_IC[k]}${esc(t)}</span>`).join('');
}

/* ---------- views ---------- */
function viewListing(l) {
  const panels = { factors: panelFactors, similar: panelSimilar, location: panelLocation, blind: panelBlind };
  if (!panels[tab]) tab = 'factors';
  const am = l.am.map(k => `<span class="chip">${esc(META.amenities[k])}</span>`).join('');
  main.innerHTML = `<a class="back" href="#home">← Check another listing</a>
  <div class="lgrid">
    <section class="lcard" aria-label="Listing">
      <h1 class="lname">${esc(l.n)}</h1>
      <div class="facts"><span><b>${esc(city(l))}</b> · ${esc(l.nb)}</span></div>
      <div class="space" aria-label="The space">${space(l)}</div>
      <div class="facts"><span>${esc(room(l))}</span><span>${esc(l.pt)}</span></div>
      <div class="facts"><span>${rating(l)}</span><span>Min. ${plural(l.mn, 'night')}</span></div>
      ${am ? `<div class="chips">${am}</div>` : ''}
      <div class="price"><b>${eur(l.p)}</b><span>per ${night(l)} night</span></div>
      <p class="photonote">${ICONS.photo}<a href="${airbnb(l)}" target="_blank" rel="noopener">See the photos on Airbnb ↗</a></p>
    </section>
    <section class="right">
      ${vcard(l)}
      <div>
        <h2>Why this verdict?</h2>
        <div class="tabs" role="tablist" aria-label="Explanation" style="margin-top:12px">
          ${TABS.map(([k, t]) => `<button class="tab" role="tab" id="tab-${k}" aria-controls="panel" aria-selected="${k === tab}" tabindex="${k === tab ? 0 : -1}" data-tab="${k}">${t}</button>`).join('')}
        </div>
        <div class="panel" id="panel" role="tabpanel" aria-labelledby="tab-${tab}">${panels[tab](l)}</div>
      </div>
    </section>
  </div>`;
  if (tab === 'location') drawMap(l);
  const btns = [...main.querySelectorAll('.tab')];
  btns.forEach((b, i) => {
    b.addEventListener('click', () => { setTab(b.dataset.tab); viewListing(l); document.getElementById('tab-' + tab).focus(); });
    b.addEventListener('keydown', e => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!d) return;
      e.preventDefault(); setTab(btns[(i + d + btns.length) % btns.length].dataset.tab); viewListing(l); document.getElementById('tab-' + tab).focus();
    });
  });
}
function setTab(t) { tab = t; try { localStorage.setItem('airbnsee-tab', t); } catch (e) {} }

function viewCompare(a, b) {
  const nbs = a.nn, i = nbs.indexOf(b.id), prev = nbs[(i - 1 + nbs.length) % nbs.length], next = nbs[(i + 1) % nbs.length];
  const yes = (x, y, tol = 0) => typeof x === 'number' ? Math.abs(x - y) <= tol : x === y;
  const amList = l => l.am.map(k => META.amenities[k]).join(', ') || 'none listed';
  const sharedAm = a.am.filter(k => b.am.includes(k)).length, unionAm = new Set(a.am.concat(b.am)).size;
  const rows = [
    ['Price per night', eur(a.p), eur(b.p), null],
    ['AI estimate', eur(a.e), eur(b.e), null],
    ['AI verdict', VN[a.v], VN[b.v], a.v === b.v],
    ['Area', a.nb, b.nb, a.nb === b.nb],
    ['Distance to centre', a.d.toFixed(1) + ' km', b.d.toFixed(1) + ' km', yes(a.d, b.d, 0.4)],
    ['Room type', room(a), room(b), true],
    ['Property type', a.pt, b.pt, a.pt === b.pt],
    ['Guests', a.g, b.g, a.g === b.g],
    ['Bedrooms', a.br, b.br, a.br === b.br],
    ['Beds', a.bd, b.bd, a.bd === b.bd],
    ['Bathrooms', a.ba + (a.bs ? ' shared' : ''), b.ba + (b.bs ? ' shared' : ''), a.ba === b.ba && a.bs === b.bs],
    ['Rating', `★ ${a.r.toFixed(2)} (${a.nr})`, `★ ${b.r.toFixed(2)} (${b.nr})`, yes(a.r, b.r, 0.1)],
    ['Superhost', a.sh ? 'Yes' : 'No', b.sh ? 'Yes' : 'No', a.sh === b.sh],
    ['Minimum stay', plural(a.mn, 'night'), plural(b.mn, 'night'), a.mn === b.mn],
    ['Amenities', amList(a), amList(b), unionAm === 0 || sharedAm / unionAm >= 0.6],
  ];
  const max = Math.max(...a.ge.map(Math.abs), ...b.ge.map(Math.abs), 1);
  main.innerHTML = `<a class="back" href="#l-${esc(a.id)}">← Back to the listing</a>
  <div class="ctitle"><h1 style="font-size:clamp(28px,3.4vw,40px)">This listing vs. a similar one</h1>
    <div class="cnav"><a class="btn ghost" href="#c-${esc(a.id)}-${esc(prev)}">← Previous</a><span>${i + 1} of ${nbs.length}</span><a class="btn ghost" href="#c-${esc(a.id)}-${esc(next)}">Next →</a></div></div>
  <div class="scroll"><table class="ctable">
    <thead><tr><th scope="col"><span class="sr">Attribute</span></th><th scope="col">${esc(a.n)}<br><small style="font:400 13px Inter;color:var(--muted)">the listing you're checking</small></th><th scope="col" class="m"><span class="sr">Match</span></th><th scope="col">${esc(b.n)}<br><a style="font:400 13px Inter" href="${airbnb(b)}" target="_blank" rel="noopener">open on Airbnb ↗</a></th></tr></thead>
    <tbody>${rows.map(([k, x, y, s]) => `<tr class="${s === false ? 'd' : ''}"><th scope="row">${k}</th><td>${esc(x)}</td><td class="m">${s === null ? '' : s ? '<span aria-label="same">✓</span>' : '<span aria-label="different">≠</span>'}</td><td>${esc(y)}</td></tr>`).join('')}</tbody>
  </table></div>
  <p class="legend" style="margin-top:10px"><span>✓ same or very close</span><span>≠ different (shaded)</span></p>
  <section class="band-sec">
    <h2>Why the AI counts them as similar</h2>
    <p class="intro" style="color:var(--muted)">The AI compares listings by how their price is built up. Bars that look alike mean the AI sees them as the same kind of place.</p>
    <div class="cbars">
      <div class="cbox"><h3>This listing · estimate ${eur(a.e)}</h3><div class="frows">${fhead}${factorRows(a, max, false)}</div></div>
      <div class="cbox"><h3>${esc(b.n)} · estimate ${eur(b.e)}</h3><div class="frows">${fhead}${factorRows(b, max, false)}</div></div>
    </div>
  </section>`;
}

function viewHome() {
  const ex = byId.get(META.examples[0]);
  main.innerHTML = `<section class="hero">
    <div class="hero-text">
      <h1>Found a place on Airbnb? Check if the price is fair.</h1>
      <p class="lead">Paste the link. Our AI compares it with similar places in Brussels, Antwerp and Ghent and shows you why it thinks so.</p>
      <form class="check" id="home-form">
        <label class="field" for="home-link"><span>Airbnb link</span><input id="home-link" type="text" inputmode="url" autocomplete="off" placeholder="https://www.airbnb.com/rooms/…"></label>
        <button class="btn" type="submit">Check price</button>
      </form>
      <p class="hint">No link at hand? <a href="#examples">Try an example listing</a></p>
    </div>
    ${ex ? `<a class="hero-pic" href="#l-${esc(ex.id)}" style="text-decoration:none;color:inherit" aria-label="Example verdict: ${esc(ex.n)}">
      <span class="cap">Example · ${esc(ex.n)}, ${esc(city(ex))}</span>${vcard(ex)}
      <div class="vcard" style="gap:4px"><span class="vlabel">Why: the biggest factors</span><div class="frows">${fhead}${factorRows(ex, Math.max(...ex.ge.map(Math.abs)), false, 3)}</div></div>
    </a>` : ''}
  </section>
  <section class="band-sec">
    <h2>How it works</h2>
    <div class="steps">
      <div class="step"><b>Find a place on Airbnb</b><span>Any listing in Brussels, Antwerp or Ghent from our data.</span></div>
      <div class="step"><b>Paste the link here</b><span>We look it up among ${META.n.toLocaleString('en')} listings.</span></div>
      <div class="step"><b>Get a verdict and the reasons</b><span>Good deal, fair or overpriced, with the factors, similar listings and what the AI can't see.</span></div>
    </div>
    <p class="note">AirbnSee doesn't search or book. It works next to Airbnb: you choose the place there, we tell you whether the price makes sense. <a href="#how">How the AI works →</a></p>
  </section>`;
  document.getElementById('home-form').addEventListener('submit', e => { e.preventDefault(); lookup(document.getElementById('home-link').value); });
}

function viewExamples() {
  const ex = META.examples.map(id => byId.get(id)).filter(Boolean);
  main.innerHTML = `<div class="exhead"><h1>Try an example</h1><p class="lead">Pick a listing to see how AirbnSee works. Is the price a good deal, fair or overpriced? Make a guess first, then check.</p></div>
  <div class="exgrid">${ex.map(l => `<a class="excard" href="#l-${esc(l.id)}">
    <span class="city">${esc(city(l))} · ${esc(l.nb)}</span><span class="nm">${esc(l.n)}</span>
    <span class="mt">${esc(facts(l).slice(0, 3).join(' · '))}</span><span class="mt">${rating(l)}</span>
    <span class="pr"><b>${eur(l.p)} <small style="font:400 14px Inter;color:var(--muted)">/ night</small></b><span class="go">Check →</span></span>
  </a>`).join('')}</div>
  <p class="note" style="margin-top:24px">A few hand-picked, well-reviewed listings, two per city. The verdict only appears together with its reasons.</p>`;
}

function viewHow() {
  const [m0, m1] = META.band, share = META.verdict_share.map(s => Math.round(s * 100));
  main.innerHTML = `<div class="how">
  <section><h1>How the AI judges a price</h1>
    <p class="lead">It learned from ${META.n.toLocaleString('en')} listings in Brussels, Antwerp and Ghent what similar places usually cost on a typical night. Then it compares a listing's real price with that estimate.</p></section>
  <section><h2>What it looks at</h2>
    <div class="ggrid">${META.groups.map(g => `<div class="gbox"><b>${esc(g)}</b><span>${esc(META.group_features[g].join(', '))}</span></div>`).join('')}</div>
    <p class="intro" style="color:var(--muted)">Only what a guest can see on the listing page. The model is an Explainable Boosting Machine: its estimate is exactly the sum of one effect per feature, so the explanations show how it really computed the price, not an approximation.</p></section>
  <section><h2>How the verdict works</h2>
    <p>The fair range runs from ${m0.toFixed(2)}× to ${m1.toFixed(2)}× the AI estimate, which is how far real prices usually land from it. Below the range is a good deal, above it is overpriced. Across all listings, ${share[0]}% come out as good deals, ${share[1]}% as fair and ${share[2]}% as overpriced.</p></section>
  <section><h2>How accurate is it?</h2>
    <div class="stats">
      <div class="stat"><b>±${eur(META.mae)}</b><span>average error per night</span></div>
      <div class="stat"><b>${eur(META.medae)}</b><span>typical (median) error</span></div>
      <div class="stat"><b>${META.mdape}%</b><span>typical error relative to the price</span></div>
    </div>
    <p class="intro" style="color:var(--muted)">Every number on this site comes from a model that never saw that listing, or any other listing of the same host, during training.</p></section>
  <section><h2>What it can't see</h2>
    <p>Photos, decor, the quality of a view, noise, and your dates: prices around holidays and events are often higher than a typical night. The data is one snapshot from 25–26 September 2026, so prices may have changed since. Always check those things yourself.</p></section>
  </div>`;
}

function viewNotFound() {
  const msg = notFound || { t: "We can't check this listing", d: 'Paste a link that looks like airbnb.com/rooms/12345.' };
  main.innerHTML = `<div style="max-width:640px;display:flex;flex-direction:column;gap:16px;padding:20px 0">
    <h1>${esc(msg.t)}</h1><p class="lead">${esc(msg.d)}</p>
    <form class="check" id="nf-form"><label class="field" for="nf-link"><span>Try another link</span><input id="nf-link" type="text" inputmode="url" autocomplete="off" placeholder="https://www.airbnb.com/rooms/…"></label><button class="btn" type="submit">Check price</button></form>
    <p class="hint">Or <a href="#examples">try an example listing</a>.</p></div>`;
  document.getElementById('nf-form').addEventListener('submit', e => { e.preventDefault(); lookup(document.getElementById('nf-link').value); });
}

/* ---------- link lookup and routing ---------- */
function lookup(raw) {
  const s = String(raw || '').trim();
  const m = s.match(/rooms\/(?:plus\/)?(\d+)/) || s.match(/^(\d{4,})$/);
  if (!s) notFound = { t: 'Paste an Airbnb link first', d: 'Copy the address of a listing page on Airbnb and paste it in the box.' };
  else if (!m) notFound = { t: "That doesn't look like an Airbnb listing link", d: 'A listing link looks like airbnb.com/rooms/12345. Links to searches or wish lists will not work.' };
  else if (byId.has(m[1])) { location.hash = 'l-' + m[1]; return; }
  else notFound = { t: "We can't check this listing yet", d: `It isn't in our data. AirbnSee knows ${META.n.toLocaleString('en')} listings in Brussels, Antwerp and Ghent from one snapshot, so listings in other cities or newer ones are missing.` };
  if (location.hash === '#not-found') render(); else location.hash = 'not-found';
}
function render() {
  const h = decodeURIComponent(location.hash.slice(1));
  let view = 'home', m;
  mapObs.forEach(o => o.disconnect()); mapObs = [];
  if ((m = h.match(/^l-(\d+)$/)) && byId.has(m[1])) { viewListing(byId.get(m[1])); view = 'listing'; document.title = byId.get(m[1]).n.slice(0, 40) + ' · AirbnSee'; }
  else if ((m = h.match(/^c-(\d+)-(\d+)$/)) && byId.has(m[1]) && byId.has(m[2])) { viewCompare(byId.get(m[1]), byId.get(m[2])); view = 'compare'; document.title = 'Compare · AirbnSee'; }
  else if (h === 'examples') { viewExamples(); view = 'examples'; document.title = 'Examples · AirbnSee'; }
  else if (h === 'how') { viewHow(); view = 'how'; document.title = 'How it works · AirbnSee'; }
  else if (h === 'not-found') { viewNotFound(); document.title = 'Not found · AirbnSee'; }
  else if (/^[lc]-/.test(h)) { notFound = { t: 'Listing not found', d: 'This link points to a listing that is not in our data.' }; viewNotFound(); }
  else { viewHome(); document.title = 'AirbnSee'; }
  document.querySelectorAll('[data-nav]').forEach(a => a.toggleAttribute('aria-current', a.dataset.nav === view) || a.dataset.nav === view && a.setAttribute('aria-current', 'page'));
  window.scrollTo(0, 0);
}
document.getElementById('quick-form').addEventListener('submit', e => { e.preventDefault(); const i = document.getElementById('quick-link'); lookup(i.value); i.value = ''; });
window.addEventListener('hashchange', render);

Promise.all([fetch('data/meta.json').then(r => r.json()), fetch('data/listings.json').then(r => r.json())])
  .then(([meta, listings]) => { META = meta; L = listings; byId = new Map(L.map(l => [l.id, l])); render(); })
  .catch(() => { main.innerHTML = '<div style="padding:60px 0"><h1>The data could not be loaded</h1><p class="lead">Reload the page to try again.</p></div>'; });
}
