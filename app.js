import { Engine, LY, SKY_R, fromRaDec, toRaDec, teffFromColour, rgbFromTeff } from './engine.js';
import { parseTable } from './table.js';
import { AU, KM, R_SUN, R_EARTH } from './bodies.js';
import { T, N, lang, plural, word, russian, font, collect, apply, missing } from './i18n.js';

const $ = id => document.getElementById(id), num = (v, d = 0) => v.toLocaleString(lang, { maximumFractionDigits: d, minimumFractionDigits: 0 });
const sig = (v, n = 3) => Number(v.toPrecision(n)).toLocaleString(lang, { maximumSignificantDigits: 15 }), fix = (v, d) => v.toLocaleString(lang, { maximumFractionDigits: d, minimumFractionDigits: d });
const light = pc => { const l = pc * LY; return pc < .02 * AU ? `${num(Number((pc / KM).toPrecision(3)))} ${T('km')}` : l < .05 ? `${sig(pc / AU)} ${T('au')}` : `${sig(l)} ${plural(Number(l.toPrecision(3)), 'ly')}`; };
const len = p => Math.hypot(...p);
const skyTo = p => { const d = len(p); return { t: [...eng.earth.p], r: SKY_R, yaw: Math.atan2(-p[1], -p[0]), pitch: Math.asin(-p[2] / d) }; };
let eng, sel = null, stop = 0, tab = null, custom = null;

// ---------- landing page pictures ----------
{
  let s = 11; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const ridge = (pts, rough) => { let p = pts; for (let k = 0; k < 6; k++, rough *= .54) p = p.flatMap((a, i) => i ? [[(p[i - 1][0] + a[0]) / 2, (p[i - 1][1] + a[1]) / 2 + (rnd() - .5) * rough], a] : [a]); return `M0 520 ${p.map(q => `L${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join('')}L1440 520Z`; };
  $('ridge').innerHTML = `<defs><linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset=".3" stop-color="#4a4350"/><stop offset="1" stop-color="#1b2029"/></linearGradient><linearGradient id="g2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#17242c"/><stop offset="1" stop-color="#070f14"/></linearGradient><linearGradient id="g3" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0a141a"/><stop offset=".75" stop-color="#04090d"/></linearGradient></defs>
  <path fill="url(#g1)" d="${ridge([[0, 330], [260, 300], [520, 345], [800, 318], [1100, 352], [1440, 322]], 46)}"/><path fill="url(#g2)" d="${ridge([[0, 210], [180, 190], [420, 262], [640, 300], [900, 356], [1180, 392], [1440, 378]], 78)}"/><path fill="url(#g3)" d="${ridge([[0, 20], [110, 42], [230, 150], [360, 236], [470, 222], [620, 318], [780, 338], [960, 412], [1200, 446], [1440, 470]], 88)}"/>`;
}
function parallax() {
  const v = +$('plx').value / 100, y = 178 - v * 118, k = (y - 26) / (262 - y), xs = [230 - 92 * k, 230 + 92 * k];
  document.querySelector('#parallax svg').innerHTML = `<rect width="460" height="300" fill="#04090d"/>${[...Array(26)].map((_, i) => `<circle cx="${14 + i * 17.3}" cy="${14 + (i * 37) % 19}" r="${1 + (i % 3) * .5}" fill="#9fc4cd"/>`).join('')}
  <path d="M138 262L${230 + (230 - 138) * k} 26M322 262L${230 - 92 * k} 26" stroke="#f0a39b" stroke-width="1.500" stroke-dasharray="5 5"/><path d="M${xs[0]} 40H${xs[1]}" stroke="#f0a39b" stroke-width="3"/>
  <ellipse cx="230" cy="262" rx="92" ry="17" fill="none" stroke="#5e8894" stroke-width="1.500"/><circle cx="230" cy="262" r="9" fill="#ffe2a8"/><circle cx="138" cy="262" r="6" fill="#7db7ff"/><circle cx="322" cy="262" r="6" fill="#7db7ff"/><circle cx="230" cy="${y}" r="7" fill="#fff"/>
  <g fill="#dfe9eb" font-size="14" font-family="${font()},sans-serif"><text x="244" y="${y + 5}">${T('Star')}</text><text x="118" y="292" text-anchor="middle">${T('January')}</text><text x="342" y="292" text-anchor="middle">${T('July')}</text><text x="230" y="296" text-anchor="middle">${T('Sun')}</text></g>`;
  $('plxout').textContent = T(v < .33 ? 'near: big shift' : v < .7 ? 'farther: smaller shift' : 'far: tiny shift');
}
$('plx').oninput = parallax;

// ---------- lessons ----------
const GC = [8178, 0, 0];
const LESSONS = [
  { t: 'The sky from Earth', s: 'Find the Milky Way’s brightest part.', x: 'You are standing on Earth, looking toward the centre of the galaxy. The pale band is the disc we live in, seen from inside. Drag to look around.', q: 'Follow the band all the way round. Why is one side richer in stars than the other?', go: () => ({ ...skyTo([1, .05, .04]), fov: 70 }) },
  { t: 'Orion, as you know it', s: 'Seven bright stars that look like neighbours.', x: 'From Earth, Orion’s stars seem to lie side by side. Orange Betelgeuse and blue Rigel are both in this figure. Colour is temperature: orange stars are cooler, blue ones hotter.', q: 'Tap Betelgeuse and Rigel. Which is hotter, and by how much?', go: () => ({ ...skyTo(fig('Orion').dir), fov: 38 }) },
  { t: 'Orion from the side', s: 'The same stars, from where nobody has stood.', x: 'We have left Earth and are looking at the same figure sideways on. The hunter falls apart: a constellation is a direction, not a place.', q: 'Tap the three belt stars. Which one is far beyond the other two?', go: () => { const u = fig('Orion').dir, a = skyTo(u); return { t: u.map(v => v * 260), r: 620, yaw: a.yaw + 1.45, pitch: .22 }; }, solo: 'Orion' },
  { t: 'Constellations do not last', s: 'The Big Dipper over 100,000 years.', x: 'Every star is moving. Here the seven stars of the Big Dipper travel 100,000 years into the future at their measured speeds. Drag the slider to go back to today, or further into the past.', q: 'Five of the seven stars move together, and two go their own way. Which two?', go: () => ({ ...skyTo(fig('Ursa Major').dir), fov: innerWidth <= 760 ? 64 : 42 }), solo: 'Ursa Major', years: 100000 },
  { t: 'Take parallax away', s: 'What a map looks like without distance.', x: 'Every star has been pushed onto one sphere, because direction is all we have left. The first version of this model looked like this, until its authors added parallax. Go to the next stop to bring depth back.', q: 'Which two measurements put a star on the sphere, and which third one lifts it off?', go: () => ({ t: [0, 0, 0], r: 3600, yaw: 2.2, pitch: .35 }), flat: true },
  { t: 'Our own planets', s: 'The Solar System as it is today.', x: 'Every planet is at its true place for today’s date. They look like dots because they are: at this scale even Jupiter is far smaller than a pixel. Pick one and choose Fly there, or zoom in on it.', q: 'Neptune is about 30 au from the Sun. The next star is about 270,000 au away. How many of these views would you need to reach it?', go: () => ({ t: [0, 0, 0], r: 78 * AU, yaw: 2.3, pitch: .1, hold: SUN }) },
  { t: 'The nearest stars', s: 'Most of our neighbours are invisible to the eye.', x: 'The ring is ten light years from the Sun. Most of the stars here are small red dwarfs, too dim to see from Earth without a telescope.', q: 'Tap a few red stars. How does their light output compare with the Sun’s?', go: () => ({ t: [0, 0, 0], r: 7, yaw: 2.6, pitch: .5 }) },
  { t: 'The Pleiades', s: 'Stars born together, measured together.', x: 'This cluster is loaded as a set, the way you can load your own. Its stars are the same age and nearly the same distance, so on the diagram they fall along one clean line.', q: 'Where on the line are the brightest stars, and what colour are they?', go: () => ({ t: place('Pleiades').p, r: 26, yaw: .7, pitch: .3 }), set: 'pleiades' },
  { t: 'The part we have measured', s: 'A bubble, and a small one.', x: 'Pulling back, the real stars form a cloud around the Sun. The stars do not end there: farther out, parallax is too small to measure well, and dust hides the rest. The streaks pointing at the Sun are clusters, stretched by small parallax errors.', q: 'The cloud is flatter than a ball. What does that tell you about the galaxy?', go: () => ({ t: [600, 0, 0], r: 7800, yaw: 2.5, pitch: .32 }) },
  { t: 'The whole galaxy', s: 'Where we are in all this.', x: 'The spiral is a drawing, based on where astronomers think the arms lie. The real stars are the bright patch around the Sun, about 27,000 light years from the centre.', q: 'What share of the galaxy’s disc does our measured patch cover?', go: () => ({ t: [6200, 0, 0], r: 40000, yaw: 2.75, pitch: .95 }) },
];
const fig = n => eng.figureLabels.find(f => f.name === n), place = n => eng.places.find(p => p.name === n);
function stops() { $('stops').textContent = ''; $('stopcount').textContent = word(LESSONS.length); LESSONS.forEach((l, i) => { const li = document.createElement('li'), a = document.createElement('a'), b = document.createElement('b'), s = document.createElement('span'); a.href = `#lesson-${i + 1}`; b.textContent = T(l.t); s.textContent = T(l.s); a.append(b, s); li.append(a); $('stops').append(li); }); }
function lessonText() {
  const l = LESSONS[stop]; $('lnum').textContent = T('Stop {0} of {1}', stop + 1, LESSONS.length); $('ltitle').textContent = T(l.t); $('ltext').textContent = T(l.x); $('lask').textContent = T(l.q);
  $('prev').disabled = !stop; $('next').textContent = T(stop === LESSONS.length - 1 ? 'Start again' : 'Next stop');
}
async function lesson(i, ms) {
  const l = LESSONS[stop = i]; open('lesson'); select(null, true);
  lessonText(); setTime(0); $(l.years ? 'ltime' : 'ttime').append($('timebox')); if (l.years) setTimeout(() => { if (stop === i && tab === 'lesson' && !eng.years) playTo(l.years, 7000); }, (ms ?? 2600) + 900);
  eng.setSolo(l.solo ? fig(l.solo) : null); setOpt('hosts', false); setOpt('flat', !!l.flat); if (l.flat) { setOpt('figures', true); }
  if (custom?.lesson && !l.set) dropSet();
  $('lhr').hidden = !l.set; eng.flyTo(l.go(), ms); if (l.set && custom && !custom.lesson) dropSet(); if (l.set && custom) hr($('lhr')); if (l.set && !custom) { await sample(l.set, false); if (custom) { custom.lesson = true; if (stop === i) hr($('lhr')); } }
}
$('prev').onclick = () => { location.hash = `lesson-${stop}`; };
$('next').onclick = () => { location.hash = `lesson-${(stop + 1) % LESSONS.length + 1}`; };

// ---------- panels ----------
function open(name) {
  tab = name; if (name && !$('help').hidden) help(false); if (name === 'time') $('ttime').append($('timebox')); if (name !== 'lesson' && name !== 'star' && eng?.solo) eng.setSolo(null); if (name !== 'star' && name !== 'goto' && sel) { sel = null; eng.dirty = true; } $('panel').hidden = !name; document.body.classList.toggle('panel', !!name); $('panel').scrollTop = 0;
  document.querySelectorAll('[data-panel]').forEach(s => s.classList.toggle('on', s.dataset.panel === name));
  document.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-expanded', b.dataset.tab === name));
  if (name === 'set' && custom) hr(); lift();
}
// On a phone the panel covers the lower half, so centre the view in what is left.
function lift() { if (!eng) return; const p = $('panel'); eng.goalShift = tab && innerWidth <= 760 ? 1 - (130 + p.getBoundingClientRect().top) / innerHeight : 0; eng.dirty = true; }
addEventListener('resize', lift); new ResizeObserver(lift).observe($('panel'));
document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { const t = b.dataset.tab; if (tab === t) return open(null); t === 'lesson' ? (location.hash === `#lesson-${stop + 1}` ? lesson(stop) : location.hash = `lesson-${stop + 1}`) : open(t); });
$('close').onclick = () => { if (tab === 'star') select(null); open(null); };
function setOpt(k, v) { eng.opt[k] = v; if ($(k)) $(k).checked = v; eng.dirty = true; }
for (const k of ['figures', 'rings', 'galaxy', 'flat', 'only', 'hosts', 'orbits']) $(k).onchange = e => { setOpt(k, e.target.checked); if (k === 'flat' && e.target.checked && eng.sky) eng.flyTo({ t: [0, 0, 0], r: 3600, pitch: .35 }); };
$('names').onchange = () => { eng.dirty = true; };
$('exposure').oninput = e => { eng.opt.exposure = +e.target.value; eng.stream(); };

// ---------- one star ----------
function fact(k, v) { const a = document.createElement('dt'), b = document.createElement('dd'); a.textContent = T(k); b.textContent = v; $('facts').append(a, b); }
function select(s, quiet) {
  sel = s; eng.dirty = true; $('kids').textContent = ''; $('bnote').hidden = true; if (s && !s.R && s.g != null) s.R = eng.sizeOf(s); eng.hold = s?.p ? { p: s.p, p0: s.p0, v: s.v, R: s.R || 0, hit: s.hit } : null; if (!s) { if (!quiet && tab === 'star') open(null); return; }
  const home = s.p0 || s.p, { ra, dec, d } = toRaDec(home), M = s.g - 5 * Math.log10(d) + 5; $('facts').textContent = '';
  $('sname').textContent = nameOf(s); $('skind').textContent = [s.kind || []].flat().map(k => T(k)).join('. '); $('skind').hidden = !s.kind;
  $('swatch').hidden = s.col == null; const K = s.teff || (s.col != null ? teffFromColour(s.col) : 0);
  if (K) $('swatch').style.background = `rgb(${rgbFromTeff(K).map(v => Math.round(v * 255))})`;
  if (!s.sun) {
    fact('Distance', `${light(d)} (${sig(d)} ${T('pc')})`); const y = Math.round(+(d * LY).toPrecision(3)), yr = new Date().getFullYear() - y;
    if (y > 0) fact('Its light left', y < 1900 ? T('about {0} years ago, near {1}', num(y), yr, plural(y, 'ago')) : T('about {0} years ago', num(y), '', plural(y, 'ago')));
  }
  if (s.g != null) { fact('Light output (G band)', s.sun ? T('1 Sun') : T('{0} × the Sun', sig(10 ** (.4 * (4.67 - M)), 2))); }
  if (s.R && s.g != null) { const q = s.R / R_SUN; const m = !s.sun && hostAt(home)?.rad; fact('Radius', s.sun ? `${num(695700)} ${T('km')}` : m ? T('{0} × the Sun', sig(m, 2)) : q < .05 ? T('about {0} × Earth', sig(q * R_SUN / R_EARTH, 2)) : T('about {0} × the Sun', sig(q, 2))); }
  if (s.v?.some(Boolean)) fact('Speed past the Sun', `${sig(Math.hypot(...s.v) * .05, 2)} ${T('km/s')}`);
  if (K) fact('Temperature', `${num(Math.round(K / 10) * 10)} ${T('K')}${s.teff || s.sun ? '' : ' ' + T('(from colour)')}`);
  const fam = s.sun ? eng.sun : hostAt(home); if (fam) kids(s.sun ? 'Planets' : 'Known planets', s.sun ? eng.sun.bodies : fam.planets, s); else if (s.planets) fact('Known planets', s.planets);
  if (s.g != null && !s.sun) fact('Brightness from Earth', T('{0} mag', fix(s.g, 2)));
  if (s.col != null) fact('Colour index BP−RP', fix(s.col, 2));
  if (!s.sun) { fact('RA (ICRS)', `${fix(ra, 5)}°`); fact('Dec (ICRS)', `${fix(dec, 5)}°`); fact('Parallax', T('{0} mas', sig(1000 / d, 4))); if (s.poe) fact('Parallax precision', `±${sig(100 / s.poe, 2)}%`); }
  if (s.id) fact(s.id.startsWith('HIP') ? 'Hipparcos ID' : 'Gaia DR3 ID', s.id.replace(/^(Gaia DR3|HIP) /, ''));
  $('simbad').hidden = !s.id; if (s.id) $('simbad').href = 'https://simbad.cds.unistra.fr/simbad/sim-id?Ident=' + encodeURIComponent(s.id);
  open('star');
}
const idName = id => { const n = BigInt(id); return !n ? '' : n < 200000n ? `HIP ${n}` : `Gaia DR3 ${n}`; };
const SUN = { name: 'The Sun', kind: 'Our star, one of hundreds of billions', p: [0, 0, 0], g: -26.9, col: .82, teff: 5772, sun: true, R: R_SUN };
const nameOf = s => s.own ? s.name : N(s.name);
const hostAt = p => eng.hosts.get(p.map(Math.fround).join());
function kids(title, list, star) {
  const h = document.createElement('p'); h.textContent = `${T(title)} (${list.filter(q => !q.moon).length})`; $('kids').append(h);
  for (const q of list) { const b = document.createElement('button'); b.textContent = N(q.name); b.onclick = () => { const o = eng.systemOf(star.sun ? 'sun' : (star.p0 || star.p).map(Math.fround).join(), star.p)?.bodies.find(x => x.name === q.name); if (o) goBody(o); else { b.disabled = true; b.textContent += ' ' + T('(orbit size unknown)'); } }; $('kids').append(b); }
}
const CLOUDS = 'Position is for today. Storms and clouds keep changing, so the map shows them as they were when a spacecraft or telescope took the pictures.';
const NOTE = { Earth: 'The sunlight is live: where it is day on Earth right now, it is day here too. The map was made from satellite images; the clouds are drawn.', Venus: 'Position and rotation are for today. Thick clouds hide the ground from cameras, so this map was made by radar, and its orange colour is artificial.', Uranus: 'Position is for today. The surface is a simple drawing: to the eye, Uranus is an almost blank blue-green ball.', Jupiter: CLOUDS, Saturn: CLOUDS, Neptune: CLOUDS };
const bodyHold = b => { const v = b.host?.v; return { p: b.p, R: b.R, ...(v ? { v, p0: b.p.map((x, i) => x - (eng.moved([0, 0, 0], v)[i])) } : {}) }; };     // a planet drifts with its star
function selectBody(b) {
  sel = { name: b.name, p: b.p, body: b }; eng.hold = bodyHold(b); eng.dirty = true; $('facts').textContent = $('kids').textContent = ''; $('sname').textContent = N(b.name); $('skind').textContent = b.real ? T(b.kind) : T('Planet of {0}', N(b.host.name)); $('skind').hidden = false;
  $('swatch').hidden = false; $('swatch').style.background = `rgb(${b.A.map(v => Math.round(v * 255))})`; $('simbad').hidden = true;
  fact('Radius', b.real ? `${num(Math.round(b.R / KM))} ${T('km')}` : T('about {0} × Earth', sig(b.R / R_EARTH, 2)));
  if (b.moon) fact('Distance from Earth', `${num(Math.round(Math.hypot(...b.p.map((v, i) => v - eng.earth.p[i])) / KM / 1000) * 1000)} ${T('km')}`); else fact('Orbit', T('{0} au wide (Earth is 1)', sig(b.a)));
  if (b.days) fact(b.moon ? 'Goes round in' : 'Its year', b.days > 800 ? T('{0} Earth years', sig(b.days / 365.25), plural(Number((b.days / 365.25).toPrecision(3)), 'year')) : T('{0} days', sig(b.days), plural(Number(b.days.toPrecision(3)), 'day')));
  if (b.temp) fact('Temperature', T('about {0} K ({1} °C)', num(Math.round(b.temp)), num(Math.round(b.temp - 273)))); if (b.year) fact('Found in', String(b.year));
  const n = $('bnote'); n.hidden = false; n.textContent = T(b.real ? NOTE[b.name] || 'Position and rotation are for today. The map was made from spacecraft images.' : 'Its size and orbit come from measurements or estimates. Nobody has seen its surface, so the look, the tilt of the orbit and its place on it are invented.'); open('star');
}
const byBody = b => { const star = b.host ? b.host.p : [0, 0, 0], l = star.map((v, i) => v - b.p[i]), k = len(l) || 1; return { t: b.p, r: b.R * (b.ring ? 9 : 5.5), yaw: Math.atan2(l[1], l[0]) + .75, pitch: Math.asin(Math.max(-1, Math.min(1, l[2] / k))) * .6 + .12, hold: bodyHold(b) }; };
function goBody(b) { eng.setSolo(null); setOpt('flat', false); selectBody(b); eng.flyTo(byBody(b)); }
const namedStar = s => ({ name: s.name || idName(s.id), p: s.p, p0: s.p0, v: s.v, g: s.g, col: s.col, id: idName(s.id) });
async function selectNode([n, i]) {
  if (n === eng.solo?.node) return select(namedStar(eng.solo.stars[i]));
  if (n === eng.user) { const m = custom.meta[i], s = eng.star(n, i), id = /^(Gaia DR3|HIP) \d+$/.test(m.name) ? m.name : null; return select({ ...s, hit: [n, i], own: true, name: m.name, kind: 'From your set', g: m.hasG ? s.g : null, col: m.hasCol ? s.col : null, teff: m.teff, planets: m.planets, id }); }
  const s = { ...eng.star(n, i), hit: [n, i] }, host = hostAt(s.p0), known0 = eng.named.find(k => k.name && Math.hypot(...k.p0.map((v, j) => v - s.p0[j])) < len(s.p0) * 1e-5 + 1e-6), known = known0 || (host ? { name: host.name } : null);
  const mine = { ...s, name: known?.name || 'Reading its catalogue entry…' }; select(mine);
  try { const m = await eng.meta(n, i); if (sel === mine) select({ ...s, name: known?.name || idName(m.id) || 'Unnamed star', id: idName(m.id) || null, teff: m.teff, poe: m.poe }); }
  catch { if (sel === mine) select({ ...s, name: known?.name || 'Unnamed star', kind: 'Its identifier could not be loaded. Check the connection and tap it again.' }); }
}
// Land close enough to see the star itself. Things without a surface keep a wider view.
const near = (p, R, s) => ({ t: p, r: R ? R * 6.5 : Math.max(.6, Math.min(40, len(p) * .05)), yaw: Math.atan2(-p[1], -p[0]), pitch: .25, ...(R ? { hold: { p, R, p0: s?.p0, v: s?.v } } : {}) });
$('flystar').onclick = () => { if (!sel) return; eng.setSolo(null); setOpt('flat', false); if (sel.body) return goBody(sel.body); eng.flyTo({ ...near(sel.p, sel.R, sel), ...(sel.r ? { r: sel.r } : {}) }); eng.hold = { ...eng.hold, hit: sel.hit }; };

// ---------- search and go to ----------
// The planet archive files some famous systems under other names.
const ALIAS = { 'KOI-351': 'Kepler-90', '51 Peg': '51 Pegasi', '55 Cnc': '55 Cancri', 'bet Pic': 'Beta Pictoris', 'eps Ind A': 'Epsilon Indi A', 'tau Boo': 'Tau Boötis', 'ups And': 'Upsilon Andromedae', '47 UMa': '47 Ursae Majoris', '16 Cyg B': '16 Cygni B', 'GJ 15 A': 'Groombridge 34 A', 'Gl 725 A': 'Struve 2398 A', 'GJ 887': 'Lacaille 9352', 'Kapteyn': 'Kapteyn’s Star' };
function matches(q) {
  const low = s => s.toLowerCase().replace(/ё/g, 'е'), k = low(q), out = [], add = (name, note, run) => out.push({ name: N(name), note: T(note), run, s: low(name).startsWith(k) || low(russian(name)).startsWith(k) ? 0 : 1 }), has = n => low(n).includes(k) || low(russian(n)).includes(k);
  if (has('The Sun')) add('The Sun', 'star', () => goStar(SUN));
  for (const b of eng.sun.bodies) if (has(b.name)) add(b.name, b.moon ? 'moon' : 'planet', () => goBody(b));
  for (const s of eng.named) if (s.name && has(s.name) || k === `hip ${s.hip}`) add(s.name || `HIP ${s.hip}`, 'star', () => goStar(namedStar(s)));
  for (const p of eng.places) if (has(p.name)) out.push({ name: N(p.name), note: T(p.kind).toLowerCase(), run: () => goStar(asPlace(p)), s: low(p.name).startsWith(k) || low(russian(p.name)).startsWith(k) ? 0 : 1 });
  for (const f of eng.figureLabels) if (has(f.name)) add(f.name, 'constellation', () => { select(null); eng.setSolo(null); setOpt('flat', false); eng.flyTo({ ...skyTo(f.dir), fov: 45 }); });
  if (k.length > 1) {     // best match first: "Kepler-90" before "Kepler-906"
    const found = [], score = n => { const s = n.toLowerCase(); return s === k ? 0 : s.startsWith(k) ? 1 + s.length / 100 : 3; };
    for (const h of eng.hosts.values()) { const nick = ALIAS[h.name]; if (has(h.name) || nick && has(nick)) found.push([nick && has(nick) ? Math.min(score(nick), score(h.name)) : score(h.name), nick ? `${nick} (${h.name})` : h.name, h.planets.length === 1 ? T('star, 1 planet') : T('star, {0} planets', h.planets.length), () => goHost(h)]); else if (k.length > 4) for (const q of h.planets) if (q.a && has(q.name)) found.push([score(q.name), q.name, 'planet', () => goBody(eng.systemOf(h.p0.join(), h.p).bodies.find(x => x.name === q.name))]); }
    found.sort((a, b) => a[0] - b[0]).slice(0, 7).forEach(([, name, note, run]) => out.push({ name, note: note === 'planet' ? T(note) : note, run, s: low(name).startsWith(k) ? 0 : 1 }));
  }
  if (custom) for (let i = 0, c = 0; i < custom.meta.length && c < 5; i++) if (has(custom.meta[i].name)) { c++; out.push({ name: custom.meta[i].name, note: T('your set'), s: 1, run: () => { const s = eng.star(eng.user, i); selectNode([eng.user, i]); eng.flyTo(near(s.p, eng.sizeOf(s))); } }); }
  return out.sort((a, b) => a.s - b.s).slice(0, 7);
}
const asPlace = p => ({ name: p.name, kind: [p.kind, p.note], p: p.p, r: p.kind === 'Black hole' ? 3000 : p.kind === 'Open cluster' ? 25 : 80 });
const goHost = h => goStar({ name: h.name, kind: 'A star with planets', p: h.p, p0: h.p0, v: h.v, g: h.g, col: h.col, id: idName(h.id) || null });
const goStar = s => { eng.setSolo(null); setOpt('flat', false); select(s); eng.flyTo({ ...near(s.p, s.R, s), ...(s.r ? { r: s.r } : {}) }); };
function hits(list, note) {
  $('hits').textContent = ''; $('hits').hidden = !list.length && !note;
  for (const h of list) { const b = document.createElement('button'), t = document.createElement('span'), n = document.createElement('small'); b.type = 'button'; t.textContent = h.name; n.textContent = h.note; b.append(t, n); b.onclick = () => { hits([]); $('q').value = ''; $('q').blur(); h.run(); }; $('hits').append(b); }
  if (note) { const p = document.createElement('p'); p.textContent = note; $('hits').append(p); }
}
const gaiaId = q => /^(?:gaia\s*(?:dr3)?\s*)?(\d{8,19})$/i.exec(q.trim())?.[1];
$('q').oninput = () => { const q = $('q').value.trim(); if (!q) return hits([]); const m = matches(q); hits(m, m.length ? '' : gaiaId(q) ? T('Press Enter to look for this Gaia ID.') : T('Nothing by that name. Try Vega, Jupiter or TRAPPIST-1.')); };
$('find').onsubmit = async e => {
  e.preventDefault(); const q = $('q').value.trim(), id = gaiaId(q); if (!id) return $('hits').querySelector('button')?.click();
  hits([], T('Looking along that line of sight…'));
  try { const f = await eng.findGaia(BigInt(id)); if ($('q').value.trim() !== q) return; if (!f) return hits([], T('That star is not among the {0} in this model. If you know its coordinates, use Go to.', num(eng.index.total))); hits([]); $('q').value = ''; $('q').blur(); eng.setSolo(null); selectNode(f); setOpt('flat', false); const st = eng.star(...f); eng.flyTo(near(st.p, eng.sizeOf(st), st)); }
  catch { hits([], T('The catalogue could not be reached. Check the connection and try again.')); }
};
$('q').onkeydown = e => { if (e.key === 'ArrowDown') { e.preventDefault(); $('hits').querySelector('button')?.focus(); } };
$('coords').onsubmit = e => {
  e.preventDefault(); const [ra, dec, plx] = ['gra', 'gdec', 'gplx'].map(i => { const s = $(i).value.trim().replace(',', '.').replace('−', '-'); return s ? Number(s) : NaN; });
  const bad = !(ra >= 0 && ra <= 360) ? 'RA must be a number from 0 to 360.' : !(dec >= -90 && dec <= 90) ? 'Dec must be a number from −90 to 90.' : !(plx > 0) ? 'Parallax must be above zero: a parallax of zero would be infinitely far away.' : '';
  $('gomsg').textContent = bad && T(bad); if (bad) return; const p = fromRaDec(ra, dec, 1000 / plx); $('gomsg').textContent = T('{0} from the Sun.', light(1000 / plx)); sel = { name: 'Your point', p }; setOpt('flat', false); eng.flyTo(near(p));
};

// ---------- time ----------
let playing = 0;
const whenText = (y = eng?.years || 0) => y ? T(y > 0 ? '{0} years from now' : '{0} years ago', num(Math.abs(y))) : T('Today');
function setTime(y, keep) {
  if (!keep) { cancelAnimationFrame(playing); playing = 0; } y = Math.round(y / 100) * 100;
  if (y && !eng.moving) { $('timemsg').textContent = T('Loading star motions…'); eng.motion().then(() => { $('timemsg').textContent = ''; }, () => { eng.moving = false; setTime(0); $('timemsg').textContent = T('The star motions could not be loaded. Check the connection and try again.'); }); }
  if (y !== eng.years) {
    eng.setYears(y); const h = sel?.body?.host; if (sel?.v) sel.p = eng.moved(sel.p0, sel.v);
    if (h) { const b = eng.systemOf(h.p0.join(), h.p)?.bodies.find(q => q.name === sel.name); if (b) sel = { ...sel, body: b, p: b.p }; }
  }
  timeText();
}
function timeText() {
  const y = eng?.years || 0; if (document.activeElement !== $('years') || playing || !y) $('years').value = y; $('when').textContent = whenText(y); $('years').setAttribute('aria-valuetext', whenText(y));
  $('play').textContent = T(playing ? 'Pause' : 'Play'); $('today').disabled = !y && !playing; document.querySelector('[data-tab=time]').classList.toggle('away', !!y);
}
function playTo(goal, ms) {
  const from = eng.years; let t0 = 0; if (eng.reduced) return setTime(goal);
  const step = now => { t0 ||= now; const k = Math.min(1, (now - t0) / ms); setTime(from + (goal - from) * k, true); if (k < 1) playing = requestAnimationFrame(step); else { playing = 0; timeText(); } };
  cancelAnimationFrame(playing); playing = requestAnimationFrame(step); timeText();
}
$('years').oninput = e => setTime(+e.target.value);
$('today').onclick = () => setTime(0);
$('play').onclick = () => { if (playing) return setTime(eng.years); if (eng.years >= 99900) setTime(-100000); playTo(100000, Math.max(1500, (100000 - eng.years) * .07)); };

// ---------- student sets ----------
function setSum() { const t = custom, title = custom.title; $('setsum').textContent = T(t.rows.length === 1 ? '{0}: {1} object loaded.' : '{0}: {1} objects loaded.', T(title), num(t.rows.length)) + (t.bad.length ? ' ' + T('{0} skipped. Line {1}: {2}.', num(t.bad.length), ...t.bad[0]) : ''); }
function useTable(text, title, fly = true) {
  try {
    const t = parseTable(text); setTime(0); custom = { ...t, title }; eng.setUser({ rows: t.rows }); $('setin').hidden = true; $('setout').hidden = false; $('setmsg').textContent = '';
    setSum();
    setOpt('flat', false); if (fly) { open('set'); flySet(); } return true;
  } catch (e) { open('set'); $('setmsg').textContent = e.message; return false; }
}
function dropSet() { if (sel && eng.user) sel = null; custom = null; eng.setUser(null); setOpt('only', false); $('setin').hidden = false; $('setout').hidden = true; $('setmsg').textContent = ''; }
function flySet() {
  const mid = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; }, t = [0, 1, 2].map(i => mid(custom.rows.map(r => r[i])));
  const ds = custom.rows.map(r => Math.hypot(...t.map((v, i) => r[i] - v))).sort((a, b) => a - b); eng.flyTo({ t, r: Math.max(1, ds[Math.floor((ds.length - 1) * .85)] * 2.4), yaw: 2.4, pitch: .4 });
}
async function sample(name, fly = true) {
  $('setmsg').textContent = T('Loading…'); try { const r = await fetch(`data/sets/${name}.csv`); if (!r.ok) throw 0; useTable(await r.text(), name === 'pleiades' ? 'Pleiades cluster (Gaia DR3)' : 'Stars with known planets (NASA)', fly); } catch { $('setmsg').textContent = T('That table could not be loaded. Check the connection and try again.'); }
}
const readFile = async f => { if (!f) return; if (f.size > 40e6) { open('set'); $('setmsg').textContent = T('That file is over 40 MB. Split it, or keep only the columns listed on the home page.'); return; } if (custom) dropSet(); useTable(await f.text(), f.name); };
$('file').onchange = e => { readFile(e.target.files[0]); e.target.value = ''; };
$('usepaste').onclick = () => useTable($('paste').value, 'Pasted table');
document.querySelectorAll('[data-sample]').forEach(b => b.onclick = () => sample(b.dataset.sample));
$('dropset').onclick = dropSet; $('flyset').onclick = flySet;
addEventListener('dragover', e => { e.preventDefault(); if (!$('app').hidden) document.body.classList.add('drop'); });
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('drop'); });
addEventListener('drop', e => { e.preventDefault(); document.body.classList.remove('drop'); if (!$('app').hidden) readFile(e.dataTransfer.files[0]); });
function hr(c = $('hr')) {
  const w = c.clientWidth, h = c.clientHeight; if (!w) return; const k = Math.min(2, devicePixelRatio || 1), x = c.getContext('2d'); c.width = w * k; c.height = h * k; x.scale(k, k);
  const X = v => 34 + (v + .5) / 5 * (w - 42), Y = m => 10 + (m + 7) / 24 * (h - 46), dot = (r, a) => { const M = r[3] - 5 * Math.log10(len(r)) + 5; return [X(Math.max(-.5, Math.min(4.5, r[4]))), Y(Math.max(-7, Math.min(17, M)))]; };
  x.font = `12px ${font()},sans-serif`; x.fillStyle = '#b3c5ca'; x.strokeStyle = '#20353e'; x.lineWidth = 1;
  for (const m of [-5, 0, 5, 10, 15]) { x.beginPath(); x.moveTo(34, Y(m)); x.lineTo(w - 4, Y(m)); x.stroke(); x.textAlign = 'right'; x.fillText(m, 28, Y(m) + 4); }
  x.textAlign = 'center'; for (const [v, t] of [[0, 10000], [.98, 5300], [2.2, 3600], [3.7, 2900]]) x.fillText(num(t), X(v) + (v ? 0 : 6), h - 20); x.fillText(T('Temperature, K'), w / 2 + 10, h - 4);
  x.fillStyle = '#8fa4ab66'; const bg = (eng.want || []).filter(n => n.data), step = Math.max(1, Math.floor(bg.reduce((a, n) => a + n.n, 0) / 7000));
  for (const n of bg) for (let i = 0; i < n.n; i += step) { const s = eng.star(n, i), [a, b] = dot([...s.p0, s.g, s.col]); x.fillRect(a, b, 1.2, 1.2); }
  const st = Math.max(1, Math.floor(custom.rows.length / 6000)); let shown = 0;
  custom.rows.forEach((r, i) => { const m = custom.meta[i]; if (!m.hasG || !m.hasCol) return; shown++; if (i % st) return; const [a, b] = dot(r); x.fillStyle = `rgb(${rgbFromTeff(teffFromColour(r[4])).map(v => Math.round(v * 255))})`; x.beginPath(); x.arc(a, b, custom.rows.length > 1500 ? 1.4 : 2.4, 0, 7); x.fill(); });
  if (c.id === 'hr') $('hrnote').textContent = T(shown ? 'Hot stars left, bright stars at the top (absolute magnitude). Coloured dots are your set; grey dots are other loaded stars.' : 'To see your set on this diagram, add gmag and bp_rp (or teff) columns.');
}

// ---------- labels ----------
const pool = [], idText = new Map(); let ids = [], idTimer = 0;
function labels() {
  const box = $('labels'), out = [], W = eng.w, H = eng.h, r = eng.cam.r, sky = eng.sky, box2 = tab && W > 760 ? $('panel').getBoundingClientRect() : null, taken = box2 ? [[box2.left, box2.top, box2.width, box2.height]] : [], lim = eng.lim, flat = eng.flat > .5;
  const ball = !sky && eng.globe?.px > 20 ? eng.globe : null, at0 = ball && eng.project(ball.p), eye = eng.b.eye;
  const put = (p, text, cls, must, off = 0) => {
    if (out.length > 60) return; const q = eng.project(eng.place(p)); if (q && at0 && Math.hypot(q[0] - at0[0], q[1] - at0[1]) < ball.px * 1.12 && Math.hypot(...p.map((v, i) => v - eye[i])) > ball.d * 1.0001) return;     // hidden behind the globe
    if (!q || q[0] < -20 || q[0] > W - 10 || q[1] < 56 || q[1] > H - 100) return;
    const w = text.length * (lang === 'ru' ? 8.6 : 7.7) + 8, spots = must ? [[q[0] + 18 + off, q[1] - 9]] : [[q[0] + 11 + off, q[1] - 9], [q[0] - w - 3 - off, q[1] - 9], [q[0] - w / 2, q[1] + 8], [q[0] - w / 2, q[1] - 26]];
    const at = spots.find(([x, y]) => must || x > 3 && x + w < W + 4 && !taken.some(b => x < b[0] + b[2] && x + w > b[0] && y < b[1] + (b[3] || 19) && y + 19 > b[1])); if (!at) return; taken.push([...at, w]); out.push([...at, text, cls]);
  };
  const big = p => (eng.shown || []).find(b => b.p.every((v, i) => v === p[i]))?.px || 0;
  if (sel) { const px = big(sel.p); if (px < 200) put(sel.p, nameOf(sel), px > 9 ? 'plain' : 'sel', true, px > 9 ? px : 0); }
  if (hover) put(hover.p, '', 'hov', true);
  if ($('names').checked && !(eng.opt.only && custom)) {
    for (const b of [...(eng.shown || [])].reverse()) if (b.look !== 'star' && b.alpha > .4 && b.px < 200 && b.name !== sel?.name && (sky ? b.dot > 2 : true)) put(b.p, N(b.name), 'planet', false, b.px);
    if (!sky && !sel?.sun) put([0, 0, 0], T('Sun'), '', false, big([0, 0, 0]));
    if (!flat && !eng.solo) for (const p of eng.places) { const d = len(p.p); if (sky || (d < r * 4 && d > r * .035) || Math.hypot(...p.p.map((v, i) => v - eng.cam.t[i])) < r * 1.2) put(p.p, N(p.name), 'place'); }
    if (eng.galaxyFade > .55 && r > 14000) for (const a of eng.armLabels) put(a.p, N(a.name), 'arm');
    if (eng.opt.figures && r < 900) for (const f of eng.figureLabels) { if (sky) put(f.dir.map(v => v * 100), N(f.name), 'fig'); }
    const seen = (eng.solo ? eng.solo.stars : eng.named).filter(s => s.name && s.name !== sel?.name).map(s => { const d = Math.hypot(...s.p.map((v, i) => v - eng.b.eye[i])); const f = Math.hypot(...s.p.map((v, i) => v - eng.cam.t[i])); return [eng.solo || r < 15 && f < r ? -9 : s.g - 5 * Math.log10(len(s.p)) + 5 * Math.log10(d) - (sky ? 0 : eng.bonus(f)), s]; }).filter(a => flat ? a[1].g < 1.2 : a[0] < (sky ? 2.2 + (70 - eng.cam.fov) * .05 : r < .05 ? 1.6 : lim - 4.5)).sort((a, b) => a[0] - b[0]);
    for (const [, s] of seen.slice(0, 40)) if (sky || flat || r < 1500) put(s.p, N(s.name), '', false, r < .05 ? big(s.p) : 0);
    for (const i of ids) if (!eng.named.some(s => s.name && String(s.id) === String(i.raw))) put(i.p, i.text, 'id');
  }
  if (eng.opt.rings && !sky) for (const g of eng.rings) { const k = Math.log10(g.r / r); if (k < -1 || k > .35) continue; const a = eng.cam.yaw + .5; put([g.r * Math.cos(a), g.r * Math.sin(a), 0], `${num(g.ly)} ${plural(g.ly, 'ly')}`, 'ring'); }
  out.forEach(([x, y, t, c], i) => { const e = pool[i] || (pool[i] = box.appendChild(document.createElement('span'))); if (e.textContent !== t) e.textContent = t; if (e.className !== c) e.className = c; e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; e.hidden = false; });
  for (let i = out.length; i < pool.length; i++) pool[i].hidden = true;
}
// Up close, the nearest stars show their catalogue identifiers.
async function idLabels() {
  if (eng.cam.r > 25 || eng.cam.r < .05 || eng.sky || eng.fly || $('app').hidden) { if (ids.length) { ids = []; eng.dirty = true; } return; }
  const t = eng.cam.t, R = eng.cam.r * .9, best = [];
  for (const n of eng.want || []) { if (!n.data || n.c.some((c, i) => Math.abs(c - t[i]) > n.h + R)) continue; for (let i = 0, p = n.pos; i < n.n; i++) { const x = p[i * 4] - t[0], y = p[i * 4 + 1] - t[1], z = p[i * 4 + 2] - t[2]; if (x > R || x < -R || y > R || y < -R || z > R || z < -R) continue; const d = x * x + y * y + z * z; if (d < R * R) best.push([d, n, i]); } }
  best.sort((a, b) => a[0] - b[0]);
  try { const got = await Promise.all(best.slice(0, 12).map(async ([, n, i]) => { const m = await eng.meta(n, i); return { p: eng.star(n, i).p, raw: m.id, text: hostAt(eng.star(n, i).p0)?.name || idName(m.id) }; })); if (got.map(g => g.raw).join() !== ids.map(g => g.raw).join()) { ids = got; eng.dirty = true; } } catch { /* labels are optional; the next pass tries again */ }
}

// ---------- scale bar ----------
const STEPS = [[3, -8.9], [20, -3.45], [42, .85], [60, 2.1], [78, 3.5], [97, 4.58], [100, 4.85]];
const walk = (v, a, b) => { for (let i = 1; i < STEPS.length; i++) if (v <= STEPS[i][a] || i === STEPS.length - 1) { const p = STEPS[i - 1], q = STEPS[i]; return p[b] + (q[b] - p[b]) * (v - p[a]) / (q[a] - p[a]); } };
const toR = v => v < 2.5 ? 0 : 10 ** walk(Math.max(3, v), 0, 1), toV = r => Math.max(3, Math.min(100, walk(Math.log10(r), 1, 0)));
let sliding = false;
function goFar(v) {
  const r = toR(v), c = eng.cam; eng.setSolo(null);
  if (!r) return eng.flyTo({ ...skyTo(eng.sky ? eng.dir().map(x => -x) : [1, .05, .04]), fov: 70 }, sliding ? 900 : undefined);
  const e = eng.earth, view = { yaw: eng.sky ? 2.5 : c.yaw, pitch: eng.sky || Math.abs(c.pitch) < .12 ? .42 : c.pitch };
  const t = r < 2e-7 ? e.p : r > 15000 ? [6200, 0, 0] : r < .3 || len(c.t) > r * 3 || len(c.t) > 5000 ? [0, 0, 0] : c.t; eng.flyTo({ t, r, ...view, hold: t === e.p ? e : r < .3 ? SUN : null }, sliding ? 380 : undefined);
}
$('far').oninput = e => { sliding = true; goFar(+e.target.value); sliding = false; }; $('ticks').querySelectorAll('button').forEach(b => { b.style.left = `${Math.max(3, Math.min(96, +b.dataset.v))}%`; b.onclick = () => goFar(+b.dataset.v); });
const nameAt = s => { const at = s.p0 || s.p, k = eng.named.find(q => q.name && q.p0.every((v, i) => v === at[i])); return N(k?.name || hostAt(at)?.name || '') || (sel && (sel.p0 || sel.p).every((v, i) => v === at[i]) ? nameOf(sel) : T('this star')); };
function compass() {     // the ring is the plane of the galaxy, the dot is the way to its centre
  const b = eng.b, x = b.r[0] * 17, y = -b.u[0] * 17; $('plane').setAttribute('ry', Math.max(.6, Math.abs(b.f[2]) * 17).toFixed(1));
  $('core').setAttribute('cx', x.toFixed(1)); $('core').setAttribute('cy', y.toFixed(1)); $('core').setAttribute('opacity', b.f[0] > 0 ? 1 : .45);
}
function hud() {
  if ($('app').hidden) return; labels(); const c = eng.cam;
  const o = eng.globe && !eng.globe.sun ? eng.globe : eng.near && !eng.near.sun && eng.near.d < .3 ? eng.near : null, on = o && (o.look !== 'star' ? N(o.name) : nameAt(o));
  const w = eng.uncharted ? T('No measured stars this way. Turn around or zoom out.') : eng.sky ? eng.years ? T('Standing on Earth, {0}', whenText()) : T('Standing on Earth, looking out') : (on ? T('You are {0} from {1}', light(Math.max(0, o.d - o.R)), on) : T('You are {0} from the Sun', light(len(eng.b.eye)))) + (eng.years ? `, ${whenText()}` : ''); if ($('where').textContent !== w) $('where').textContent = w;
  if (document.activeElement !== $('far') || !eng.fly) $('far').value = eng.sky ? 0 : toV(eng.near && !eng.near.sun ? Math.max(.3, c.r) : c.r); compass(); $('far').setAttribute('aria-valuetext', w); status();
}
function status() { const t = eng.failed > 3 ? T('Some stars could not be loaded. Retrying…') : T(eng.pending ? '{0} stars drawn, loading more…' : '{0} stars drawn', num(eng.drawn)); if ($('load').textContent !== t) $('load').textContent = t; }

// ---------- pointer, wheel, keys ----------
const cv = $('space'), pts = new Map(); let moved = 0, pinch = 0, mid = null, mid0 = null, turning = false, trail = [], tap = null, chose = false, hover = null, hoverTimer = 0;
const PAN = 'pan', TURN = 'turn';
cv.onpointerdown = e => {
  if ($('app').hidden) return; cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 1) moved = 0; pinch = 0; mid = null; $('q').blur(); hits([]); eng.stop(); trail = []; setHover(null);
  const g = eng.globe, q = g && g.px > 40 && eng.project(g.p), on = q && Math.hypot(q[0] - e.clientX, q[1] - e.clientY) < g.px * 1.05; if (on) eng.hold = { p: g.p, R: g.R, hit: g.hit };   // a globe is turned by dragging it, as in Google Earth
  turning = e.button === 2 || e.shiftKey || e.ctrlKey || e.altKey || !!on; cv.classList.add('grab');
};
cv.onpointermove = e => {
  const o = pts.get(e.pointerId); if (!o) { if (e.pointerType === 'mouse' && !$('app').hidden) { clearTimeout(hoverTimer); hoverTimer = setTimeout(() => look(e.clientX, e.clientY), 70); } return; }
  const dx = e.clientX - o[0], dy = e.clientY - o[1]; pts.set(e.pointerId, [e.clientX, e.clientY]); moved += Math.abs(dx) + Math.abs(dy);
  if (pts.size === 1) { if (moved > 5) { eng[turning ? TURN : PAN](dx, dy); trail.push([performance.now(), dx, dy]); if (trail.length > 12) trail.shift(); } return; }
  const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; moved += 9; trail = [];
  if (pinch) { eng.zoom(pinch / d, ...mid0); eng.turn(m[0] - mid[0], m[1] - mid[1]); } else mid0 = m; pinch = d; mid = m;
};
cv.onpointerup = cv.onpointercancel = e => {
  if (!pts.delete(e.pointerId)) return; pinch = 0; mid = null; if (!pts.size) cv.classList.remove('grab'); if (e.type !== 'pointerup' || pts.size) return;
  if (moved > 6) {     // let go while moving and the view glides to a stop
    const now = performance.now(), last = trail.filter(q => now - q[0] < 90); if (last.length > 1 && !eng.reduced) { const s = Math.max(.016, (now - last[0][0]) / 1000), v = i => Math.max(-2600, Math.min(2600, last.reduce((n, q) => n + q[i], 0) / s)); eng.slide = { how: turning ? TURN : PAN, x: v(1) * .75, y: v(2) * .75 }; eng.dirty = true; } return;
  }
  if (e.button === 2) return; const x = e.clientX, y = e.clientY, now = performance.now(), twice = tap && now - tap[0] < 330 && Math.hypot(tap[1] - x, tap[2] - y) < 14; tap = twice ? null : [now, x, y];
  if (twice) { if (sel && chose) $('flystar').click(); else eng.zoom(.25, x, y); return; }     // the first tap may have moved the picture, so go by what it chose
  chose = false;
  if (!eng.flat) for (const p of eng.places) { const q = eng.project(p.p); if (q && pool.some(s => !s.hidden && s.textContent === N(p.name)) && Math.hypot(q[0] - x, q[1] - y) < 12 && eng.cam.r > 40) return select(asPlace(p)); }
  const u = eng.under(x, y, e.pointerType !== 'mouse' ? 24 : 14);
  chose = !!(u.body || u.R);
  if (u.body) return u.body.look !== 'star' ? selectBody(u.body) : u.body.sun ? select(SUN) : selectNode(u.body.hit);
  if (!eng.sky) { const q = eng.project([0, 0, 0]); if (q && Math.hypot(q[0] - x, q[1] - y) < 10) return select(SUN); }
  const hit = u.hit || (eng.flat ? eng.pick(x, y, 14) : null); hit ? selectNode(hit) : select(null);
};
function setHover(h) { if (hover === h || hover && h && hover.p === h.p) return; hover = h; cv.classList.toggle('point', !!h); if (eng) eng.dirty = true; }
function look(x, y) { if (pts.size || eng.fly || eng.zoomLeft || $('app').hidden) return; const u = eng.under(x, y, 12); setHover(u.R && !(u.body?.px > 9) ? { p: u.p } : null); if (u.body) cv.classList.add('point'); }
cv.onpointerleave = () => { clearTimeout(hoverTimer); setHover(null); };
cv.oncontextmenu = e => { if (!$('app').hidden) e.preventDefault(); };
cv.addEventListener('wheel', e => { if ($('app').hidden) return; e.preventDefault(); setHover(null); eng.zoom(Math.exp(Math.max(-80, Math.min(80, e.deltaY * (e.deltaMode ? 16 : 1))) * (e.ctrlKey ? .013 : .0042)), e.clientX, e.clientY); }, { passive: false });

// Key positions, not letters, so W A S D also works on a Russian or French keyboard.
const FLY = { KeyW: 'ahead', KeyS: 'back', KeyA: 'left', KeyD: 'right', KeyE: 'up', KeyQ: 'down', ArrowLeft: 'tl', ArrowRight: 'tr', ArrowUp: 'tu', ArrowDown: 'td' };
const typing = e => /TEXTAREA|SELECT/.test(e.target.tagName) || e.target.tagName === 'INPUT' && !/checkbox/.test(e.target.type) && !(e.target.type === 'range' && e.code.startsWith('Key'));
addEventListener('keydown', e => {
  if (!eng || $('app').hidden || e.metaKey || e.ctrlKey || e.altKey || typing(e)) return; eng.keys.fast = e.shiftKey;
  const k = FLY[e.code]; if (k) { e.preventDefault(); eng.keys[k] = true; eng.dirty = true; setHover(null); return; }
  if (e.key === '+' || e.key === '=') eng.zoom(.7); else if (e.key === '-') eng.zoom(1.43); else if (e.key === '/') { e.preventDefault(); $('q').focus(); } else if (e.key === 'Escape') { if (!$('help').hidden) help(false); else if (tab) $('close').click(); }
});
addEventListener('keyup', e => { if (!eng) return; if (FLY[e.code]) eng.keys[FLY[e.code]] = false; if (e.key === 'Shift') eng.keys.fast = false; });
for (const t of ['blur', 'hashchange']) addEventListener(t, () => { if (eng) eng.keys = {}; });

// ---------- buttons in the corner ----------
$('zin').onclick = () => eng.zoom(.4); $('zout').onclick = () => eng.zoom(2.5);
function help(on) { $('help').hidden = !on; $('ask').setAttribute('aria-expanded', on); if (!on) try { localStorage.mwmHelp = '1'; } catch { /* private window */ } }
$('ask').onclick = () => help($('help').hidden); $('gotit').onclick = () => help(false);
{ const c = $('compass'); let at = null, far = 0;
  c.onpointerdown = e => { c.setPointerCapture(e.pointerId); at = [e.clientX, e.clientY]; far = 0; };
  c.onpointermove = e => { if (!at) return; const dx = e.clientX - at[0], dy = e.clientY - at[1]; far += Math.abs(dx) + Math.abs(dy); at = [e.clientX, e.clientY]; if (far > 3) eng.turn(dx * 1.6, dy * 1.6); };
  c.onpointerup = c.onpointercancel = () => { at = null; }; c.onclick = () => { if (far > 3) { far = 0; return; } const k = eng.cam; eng.flyTo({ ...k, pitch: eng.sky ? 0 : .42, fov: k.fov, hold: eng.hold }, 700); }; }

// ---------- pages ----------
const HERO = () => ({ ...skyTo([1, .12, .16]), roll: .62, fov: 74 });
function route(first) {
  const h = location.hash.slice(1), n = /^lesson-([1-9]|10)$/.exec(h), app = h === 'model' || h === 'my-set' || !!n, was = !$('app').hidden;
  $('home').hidden = app; $('app').hidden = !app; document.body.classList.toggle('app', app); eng.drift = !app; eng.bg = app ? [.012, .02, .03] : [.035, .12, .155];
  if (app) { if (!was) scrollTo(0, 0); if (n) lesson(n[1] - 1, first ? 0 : undefined); else if (h === 'my-set') { eng.flyTo({ t: [0, 0, 0], r: 60, yaw: 2.5, pitch: .4 }, first ? 0 : 2600); open('set'); } else { open(null); let seen = 0; try { seen = localStorage.mwmHelp; } catch { /* private window */ } if (!seen) help(true); if (!was) eng.flyTo({ ...skyTo([1, .05, .04]), fov: 70 }, first ? 0 : 1400); } }
  else { open(null); sel = null; setTime(0); if (was || first) { setOpt('flat', false); eng.flyTo(HERO(), 0); } if (was && h) $(h)?.scrollIntoView(); if (was && (!h || h === 'top')) scrollTo(0, 0); }
  eng.dirty = true; eng.stream();
}
// ---------- language ----------
const counts = () => { if (eng?.index) $('count').textContent = T('{0} million', fix(eng.index.total / 1e6, 1)); };
function speak(l) {
  apply(l); for (const b of document.querySelectorAll('.lang')) { const ru = lang === 'ru'; b.textContent = b.classList.contains('short') ? (ru ? 'EN' : 'RU') : ru ? 'English' : 'Русский'; b.lang = ru ? 'en' : 'ru'; b.setAttribute('aria-label', ru ? 'English' : 'Русский'); }
  parallax(); stops(); counts(); timeText(); if (!l || !eng) return;
  hits([]); if (tab === 'lesson') { lessonText(); if (!$('lhr').hidden && custom) hr($('lhr')); } if (custom) { setSum(); if (tab === 'set') hr(); }
  if (tab === 'star' && sel) { const h = eng.hold; sel.body ? selectBody(sel.body) : select(sel); eng.hold = h; } eng.dirty = true;
}
collect(); speak(); document.querySelectorAll('.lang').forEach(b => { b.onclick = () => speak(lang === 'ru' ? 'en' : 'ru'); });
document.fonts?.ready.then(() => { if (custom) hr(); });
function fail(t) { $('fail').textContent = T(t); $('fail').hidden = false; $('skynote').hidden = true; }
try {
  eng = new Engine(cv); eng.onframe = hud; eng.onload = status; const ix = await eng.init();
  counts(); route(true); addEventListener('hashchange', () => route(false)); setInterval(idLabels, 500);
  fetch('data/planets.json').then(r => r.json()).then(list => eng.setHosts(list.map(([name, x, y, z, g, col, id, rad, ps, v]) => ({ name, p: [x, y, z], g, col, id, rad, v, planets: ps.map(([name, a, days, r, temp, ecc, year]) => ({ name, a, days, r, temp, ecc, year })) })))).catch(() => { /* the stars still work without the planet list */ });
  document.querySelectorAll('a[href="#top"]').forEach(a => a.addEventListener('click', () => { if ($('app').hidden) scrollTo({ top: 0, behavior: 'smooth' }); }));
} catch (e) {
  console.error(e); fail(e.message === 'webgl2' ? 'This browser or device cannot draw 3D graphics (WebGL 2). A recent version of Chrome, Firefox, Safari or Edge will work.' : eng ? 'The star catalogue could not be loaded. Check the connection and reload the page.' : 'The 3D view could not start on this device. Reloading the page or updating the browser may help.');
}
window.mwm = { get eng() { return eng; }, missing };   // handy in the browser console during lessons
