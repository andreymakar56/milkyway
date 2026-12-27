// Milky Way Model: the 3D engine. Plain WebGL2, no libraries.
// Units are parsecs. The Sun is at the origin, +x points to the galactic centre,
// +z to the galactic north pole.

import { EQ2GAL, R_SUN, R_EARTH, AU, starRadius, sunSystem, otherSystem, BODY_VS, BODY_FS, LOOK } from './bodies.js';

export const LY = 3.26156;
const TAU = Math.PI * 2, DEG = Math.PI / 180;
const FLAT_R = 1000;               // sphere used when parallax is switched off
export const SKY_R = 1e-12;        // camera distance that counts as "standing on Earth"
const FAR = 90000;
const SCOPE = 20;                  // narrowest view from the ground, in degrees
const STEP = .05 * 1.022712e-6;     // one unit of stored velocity (0.05 km/s) in parsecs per year

// ---------- colour and temperature ----------
// BP-RP colour against temperature for ordinary (main sequence) stars.
const TEFF = [[-.4, 35000], [-.3, 24000], [-.2, 16000], [-.04, 9700], [.2, 8080], [.377, 7220], [.587, 6550], [.782, 5930],
  [.85, 5660], [.983, 5270], [1.41, 4440], [1.84, 3850], [2.2, 3560], [2.83, 3210], [3.35, 3030], [4, 2810], [4.8, 2570]];
const interp = (x, a, b) => {
  const t = TEFF, up = a === 0;
  for (let i = 1; i < t.length; i++) {
    const lo = t[i - 1], hi = t[i];
    if (up ? x <= hi[a] : x >= hi[a]) {
      const k = Math.min(1, Math.max(0, (x - lo[a]) / (hi[a] - lo[a])));
      return lo[b] + k * (hi[b] - lo[b]);
    }
  }
  return t[t.length - 1][b];
};
export const teffFromColour = c => interp(c, 0, 1);
export const colourFromTeff = t => interp(t, 1, 0);

export function rgbFromTeff(K) {   // black-body colour, a little more saturated than the eye sees
  const t = K / 100;
  let r = t <= 66 ? 255 : 329.7 * (t - 60) ** -.1332;
  let g = t <= 66 ? 99.47 * Math.log(t) - 161.1 : 288.1 * (t - 60) ** -.0755;
  let b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5 * Math.log(t - 10) - 305;
  const c = [r, g, b].map(v => Math.min(255, Math.max(0, v)) / 255), m = (c[0] + c[1] + c[2]) / 3;
  return c.map(v => Math.min(1, Math.max(0, m + (v - m) * 1.45)));
}

// ---------- coordinates ----------
const R = EQ2GAL;
export function fromRaDec(ra, dec, d = 1) {
  const c = Math.cos(dec * DEG), u = [c * Math.cos(ra * DEG), c * Math.sin(ra * DEG), Math.sin(dec * DEG)];
  return R.map(r => d * (r[0] * u[0] + r[1] * u[1] + r[2] * u[2]));
}
export function toRaDec([x, y, z]) {
  const d = Math.hypot(x, y, z), u = [0, 1, 2].map(i => (R[0][i] * x + R[1][i] * y + R[2][i] * z) / d);
  return { ra: (Math.atan2(u[1], u[0]) / DEG + 360) % 360, dec: Math.asin(Math.max(-1, Math.min(1, u[2]))) / DEG, d };
}
// Gaia source ids start with the star's HEALPix cell, so an id alone tells us where to look.
export function directionFromGaiaId(id) {
  const n = 4096, pix = Number(id >> 35n), face = Math.floor(pix / (n * n));
  if (face > 11) return null;
  let q = pix % (n * n), ix = 0, iy = 0;
  for (let b = 0; b < 12; b++) { ix |= (q >> 2 * b & 1) << b; iy |= (q >> 2 * b + 1 & 1) << b; }
  const jr = [2, 3, 4][face >> 2] * n - ix - iy - 1;
  let nr = n, z, s = 0;
  if (jr < n) { nr = jr; z = 1 - nr * nr / (3 * n * n); }
  else if (jr > 3 * n) { nr = 4 * n - jr; z = -1 + nr * nr / (3 * n * n); }
  else { z = (2 * n - jr) * 2 / (3 * n); s = (jr - n) & 1; }
  let jp = ([1, 3, 5, 7, 0, 2, 4, 6, 1, 3, 5, 7][face] * nr + ix - iy + 1 + s) / 2;
  const phi = (jp - (s + 1) / 2) * (Math.PI / 2 / nr);
  return fromRaDec(phi / DEG, Math.asin(z) / DEG);
}

// ---------- shaders ----------
const CAM = `uniform vec3 uEyeLo; uniform vec3 uEye,uRight,uUp,uFwd; uniform vec2 uProj; uniform float uShift;
vec4 view(vec3 p){vec3 v=(p-uEye)-uEyeLo;float w=dot(v,uFwd);return vec4(dot(v,uRight)*uProj.x,dot(v,uUp)*uProj.y+uShift*w,0.,w);}`;
const STAR_VS = `#version 300 es
precision highp float; layout(location=0) in vec3 aPos; layout(location=1) in vec2 aMag; layout(location=2) in vec3 aVel;
${CAM} uniform float uYears,uLim,uPx,uFlat,uFade,uMark; uniform vec3 uTgt; uniform vec4 uFoc,uSkip; uniform sampler2D uLut; out vec3 vCol; out float vA;
float lg(float x){return log(x)*0.4342944819;}
void main(){
  float d0=max(length(aPos),1e-6);
  vec3 q=aPos+aVel*uYears;
  if(uSkip.w>0.&&distance(q,uSkip.xyz)<uSkip.w){gl_Position=vec4(2.,2.,2.,1.);return;}
  vec3 p=mix(q,q/max(length(q),1e-6)*${FLAT_R}.,uFlat);
  float M=aMag.x*.001-5.*lg(d0)+5.; M=mix(M,aMag.x*.001-5.*lg(${FLAT_R}.)+5.,uFlat);
  float m=M+5.*lg(max(distance(p,uEye),1e-7))-5.;
  float I=pow(10.,.4*(uLim+mix(uFoc.x,uFoc.y,smoothstep(uFoc.z,uFoc.w,distance(p,uTgt)))-m));
  gl_Position=view(p);
  vCol=texture(uLut,vec2((aMag.y*.001+.5)/5.5,.5)).rgb;
  if(uMark>.5){gl_PointSize=uPx*11.;vA=uFade;return;}
  if(I<.02){gl_Position=vec4(2.,2.,2.,1.);return;}
  gl_PointSize=uPx*clamp(1.7+1.05*log2(1.+I),1.7,26.); vA=min(I,1.)*uFade;
}`;
const STAR_FS = `#version 300 es
precision mediump float; in vec3 vCol; in float vA; uniform highp float uMark; uniform vec3 uMarkCol; out vec4 o;
void main(){vec2 q=gl_PointCoord*2.-1.;float r=dot(q,q);if(r>1.)discard;
  if(uMark>.5){float k=sqrt(r);o=vec4(uMarkCol*smoothstep(.62,.72,k)*smoothstep(1.,.88,k)*vA*.9,1.);return;}
  float core=exp(-r*9.),halo=exp(-r*2.6)*(1.-r);
  o=vec4((vCol*halo*.62+mix(vCol,vec3(1.),.28)*core)*vA,1.);}`;
const DUST_VS = `#version 300 es
precision highp float; layout(location=0) in vec3 aPos; layout(location=1) in vec4 aCol; layout(location=2) in float aSize;
${CAM} uniform float uH,uPx,uFade; out vec3 vCol;
void main(){gl_Position=view(aPos);float s=aSize*uProj.y*uH*.5/max(gl_Position.w,1.);
  gl_PointSize=clamp(s,uPx*1.3,uPx*260.);float near=smoothstep(300.,2500.,gl_Position.w);
  vCol=aCol.rgb*aCol.a*uFade*near;}`;
const DUST_FS = `#version 300 es
precision mediump float; in vec3 vCol; out vec4 o;
void main(){vec2 q=gl_PointCoord*2.-1.;float r=dot(q,q);if(r>1.)discard;float a=1.-r;o=vec4(vCol*a*a,1.);}`;
const LINE_VS = `#version 300 es
precision highp float; layout(location=0) in vec3 aPos; ${CAM} uniform float uFlat; out vec3 vP;
void main(){vP=(aPos-uEye)-uEyeLo;gl_Position=view(mix(aPos,normalize(aPos+1e-9)*${FLAT_R}.,uFlat));}`;
const LINE_FS = `#version 300 es
precision highp float; in vec3 vP; uniform vec4 uCol,uHide; out vec4 o;
void main(){if(uHide.w>0.&&dot(vP,uHide.xyz)>0.&&length(vP)>length(uHide.xyz)&&length(cross(uHide.xyz,normalize(vP)))<uHide.w)discard;o=vec4(uCol.rgb*uCol.a,1.);}`;

const TONE_VS = `#version 300 es
void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(p,0.,1.);}`;
// Overlapping stars can add up to hundreds of times white. Compress that range, keeping the hue.
const TONE_FS = `#version 300 es
precision highp float; uniform highp sampler2D uImg; uniform float uWhite; uniform vec3 uBg; out vec4 o;
void main(){vec3 c=texelFetch(uImg,ivec2(gl_FragCoord.xy),0).rgb;float L=max(c.r,max(c.g,c.b));
  float t=min(1.,asinh(4.*L)/asinh(4.*uWhite));o=vec4(uBg+(L>0.?c/L*t:vec3(0.)),1.);}`;

const lerp = (a, b, k) => a + (b - a) * k;
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export class Engine {
  constructor(canvas, base = 'data/') {
    this.canvas = canvas; this.base = base;
    const gl = this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('webgl2');
    this.cam = { t: [0, 0, 0], r: SKY_R, yaw: Math.PI, pitch: 0, roll: 0, fov: 70 };
    this.goalFov = 70; this.sr = SKY_R; this.ft = [0, 0, 0]; this.zoomLeft = 0; this.anchor = null; this.hold = null; this.keys = {}; this.v = [0, 0, 0]; this.run = 0; this.slide = null;
    this.sun = sunSystem(); this.clock = Date.now(); this.earth = this.sun.bodies[2]; this.cam.t = [...this.earth.p]; this.hosts = new Map(); this.systems = new Map([['sun', this.sun]]); this.slow = 0; this.years = 0;
    this.opt = { exposure: 0, figures: true, rings: true, galaxy: true, flat: false, only: false, hosts: false, orbits: true };
    this.shift = 0; this.goalShift = 0; this.flat = 0; this.nodes = new Map(); this.user = null; this.loading = 0; this.drawn = 0; this.failed = 0;
    const phone = Math.min(screen.width, screen.height) < 700;
    this.budget = phone ? 700000 : 3400000; this.maxDpr = phone ? 1.75 : 2;
    const big = gl.getParameter(gl.MAX_TEXTURE_SIZE); this.maxMap = navigator.connection?.saveData || big < 4096 ? 0 : phone || big < 8192 || matchMedia('(pointer: coarse)').matches || navigator.deviceMemory < 6 ? 1 : 2;
    this.bg = [.02, .03, .045]; this.dirty = true; this.onframe = () => {}; this.onload = () => {};
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.setup();
    new ResizeObserver(() => { this.resize(); }).observe(canvas);
    this.resize();
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.setup(); for (const n of this.nodes.values()) if (n.data) this.upload(n); this.buildDust(); this.buildLines(); if (this.user) this.setUser(this.user); this.recover(); this.dirty = true; });
  }
  program(vs, fs) {
    const gl = this.gl, p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h);
      if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h));
      gl.attachShader(p, h);
    }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i--;) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
    return { p, u };
  }
  setup() {
    const gl = this.gl;
    this.pStar = this.program(STAR_VS, STAR_FS); this.pDust = this.program(DUST_VS, DUST_FS); this.pLine = this.program(LINE_VS, LINE_FS); this.pTone = this.program(TONE_VS, TONE_FS); this.pBody = this.program(BODY_VS, BODY_FS);
    this.hdr = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')); this.fbo = null; this.empty = gl.createVertexArray();
    const lut = new Uint8Array(256 * 4);
    for (let i = 0; i < 256; i++) lut.set([...rgbFromTeff(teffFromColour(i / 255 * 5.5 - .5)).map(v => v * 255), 255], i * 4);
    this.lut = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.lut);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, lut);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.disable(gl.DEPTH_TEST);
    this.sunDot = { n: 1, data: this.pack([[0, 0, 0, -30.33, .82]]) }; this.upload(this.sunDot); for (const s of this.systems.values()) for (const b of s.bodies) b.line = null;
  }
  pack(rows) {
    const b = new ArrayBuffer(rows.length * 16), v = new DataView(b), c = x => Math.max(-32768, Math.min(32767, Math.round(x * 1000)));
    rows.forEach((r, i) => { for (let k = 0; k < 3; k++) v.setFloat32(i * 16 + k * 4, r[k], true); v.setInt16(i * 16 + 12, c(r[3]), true); v.setInt16(i * 16 + 14, c(r[4]), true); });
    return b;
  }
  upload(n) {
    const gl = this.gl; n.vao = gl.createVertexArray(); gl.bindVertexArray(n.vao);
    n.buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, n.buf); gl.bufferData(gl.ARRAY_BUFFER, n.data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.SHORT, false, 16, 12); gl.bindVertexArray(null); if (n.vel) this.uploadMotion(n);
    n.pos = new Float32Array(n.data); n.mag = new Int16Array(n.data); n.born = performance.now();
  }
  uploadMotion(n) {
    const gl = this.gl; gl.bindVertexArray(n.vao); n.vbuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, n.vbuf); gl.bufferData(gl.ARRAY_BUFFER, n.vel, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.SHORT, false, 6, 0); gl.bindVertexArray(null); this.dirty = true;
  }
  // ---------- the sky in other ages ----------
  // Motions are fetched only once somebody asks for another year.
  motion() {
    this.moving = true; return this.job ||= (async () => {
      for (;;) {
        const todo = (this.want || []).filter(n => n.data && !n.vel); if (!todo.length) return;
        await Promise.all(todo.slice(0, 8).map(async n => {
          const r = await fetch(`${this.base}stars/${n.key}.mov`); if (!r.ok) throw new Error('motion ' + r.status);
          const v = new Int16Array(await r.arrayBuffer()); if (v.length !== n.n * 3) throw new Error('motion size'); n.vel = v; this.uploadMotion(n);
        }));
      }
    })().finally(() => { this.job = null; });
  }
  moved(p0, v) { const T = this.years * STEP; return this.years && v ? p0.map((x, i) => x + v[i] * T) : p0; }
  setYears(y) {
    if (y === this.years) return; this.years = y;
    for (const s of this.named) s.p = this.moved(s.p0, s.v); for (const h of this.hosts.values()) h.p = this.moved(h.p0, h.v);
    for (const k of this.systems.keys()) if (k !== 'sun') this.systems.delete(k);
    const h = this.hold; if (h?.v) { const p = this.moved(h.p0, h.v), d = p.map((x, i) => x - h.p[i]), c = this.cam.t; if (Math.hypot(...c.map((x, i) => x - h.p[i])) < Math.max(h.R, this.cam.r) * .5) this.cam.t = c.map((x, i) => x + d[i]); this.hold = { ...h, p }; this.anchor = null; }
    this.figureShape(); this.dirty = true; if (this.moving) this.motion().catch(() => {});
  }
  recover() { this.maps = null; for (const s of [this.sun, ...this.systems.values()]) for (const b of s.bodies) b.line = null; if (this.hostDots) this.upload(this.hostDots); }
  async init() {
    const r = await fetch(this.base + 'index.json'); if (!r.ok) throw new Error('index ' + r.status);
    const ix = this.index = await r.json();
    for (const [key, [n, best]] of Object.entries(ix.nodes)) {
      let h = ix.half, c = [0, 0, 0];
      for (const ch of key.slice(1)) { h /= 2; for (let k = 0; k < 3; k++) c[k] += (+ch >> k & 1) ? h : -h; }
      this.nodes.set(key, { key, n, best, c, h, data: null });
    }
    this.named = ix.named.map(([name, hip, x, y, z, g, col, id, v]) => ({ name, hip, p: [x, y, z].map(Math.fround), g, col, id, v }));
    for (const s of this.named) s.p0 = s.p;
    this.byHip = new Map(this.named.map(s => [s.hip, s]));
    this.places = ix.places.map(([name, x, y, z, kind, note]) => ({ name, p: [x, y, z], kind, note }));
    this.buildDust(); this.buildLines(); this.basis(); this.stream(); requestAnimationFrame(t => this.frame(t));
    setInterval(() => this.stream(), 250);
    return ix;
  }
  // ---------- the schematic galaxy (an illustration, not data) ----------
  buildDust() {
    let s = 7; const rnd = () => (s = Math.imul(s ^ s >>> 15, 2246822507) + 1831565813 | 0, ((s ^ s >>> 13) >>> 0) / 4294967296);
    const gs = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(TAU * rnd());
    const out = [], R0 = 8178;
    const add = (R, b, z, c, a, size) => out.push(R0 - R * Math.cos(b), R * Math.sin(b), z, ...c, a, size);
    // name, reference angle, radius there (pc), pitch angle, angle range. Angles run from the Sun's side, with galactic rotation.
    this.arms = [['Norma Arm', 18, 4460, 13, -200, 150], ['Scutum–Centaurus Arm', 23, 4910, 12.5, -330, 90], ['Sagittarius–Carina Arm', 24, 6040, 11.5, -290, 100],
      ['Local Arm', 9, 8260, 11.4, -35, 65], ['Perseus Arm', 40, 8870, 9.5, -230, 160], ['Outer Arm', 18, 12240, 6, -60, 160]];
    const arm = (a, b) => a[2] * Math.exp(-(b - a[1]) * DEG * Math.tan(a[3] * DEG));
    this.armLabels = this.arms.map((a, i) => { const b = [-95, -60, -38, 45, 78, 40][i], r = arm(a, b); return { name: a[0], p: [R0 - r * Math.cos(b * DEG), r * Math.sin(b * DEG), 0] }; });
    const blue = [.62, .74, 1], pink = [1, .55, .62], warm = [1, .8, .58], pale = [.95, .9, .88];
    for (const a of this.arms) for (let i = 0, n = 130 * (a[5] - a[4]) * (a[0] === 'Local Arm' ? .6 : 1); i < n; i++) {
      const b = lerp(a[4], a[5], rnd()), r0 = arm(a, b); if (r0 < 3200 || r0 > 16000) continue;
      const w = 200 + r0 * .028, r = r0 + gs() * w, big = rnd() < .035, f = Math.exp(-(r0 - 4000) / 9000);
      add(r, b * DEG + gs() * .02, gs() * 90, rnd() < .06 ? pink : rnd() < .7 ? blue : pale, big ? .028 * f : .3 * f * rnd(), big ? 900 + 700 * rnd() : 34);
    }
    for (let i = 0; i < 60000; i++) {          // smooth disc
      const r = -2700 * Math.log(rnd() * rnd() + 1e-9); if (r > 16500) continue; const big = rnd() < .03;
      add(r, TAU * rnd(), gs() * 230, r < 5000 ? warm : pale, big ? .022 : .15 * rnd() + .03, big ? 1500 : 30);
    }
    for (let i = 0; i < 26000; i++) {          // bar and bulge
      const big = rnd() < .05, bar = rnd() < .6, x = gs() * (bar ? 1900 : 900), y = gs() * (bar ? 480 : 850), t = 28 * DEG, z = gs() * (bar ? 260 : 520);
      const X = R0 - (x * Math.cos(t) - y * Math.sin(t)), Y = x * Math.sin(t) + y * Math.cos(t);
      out.push(X, Y, z, ...warm, big ? .03 : .2 * rnd() + .04, big ? 1100 : 30);
    }
    const gl = this.gl, d = this.dust = { n: out.length / 8, vao: gl.createVertexArray() };
    gl.bindVertexArray(d.vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(out), gl.STATIC_DRAW);
    [[0, 3, 0], [1, 4, 12], [2, 1, 28]].forEach(([l, n, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 32, o); });
    gl.bindVertexArray(null);
  }
  line(pts) {
    const gl = this.gl, l = { n: pts.length / 3, vao: gl.createVertexArray() }; gl.bindVertexArray(l.vao);
    l.buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, l.buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0); gl.bindVertexArray(null); return l;
  }
  buildLines() {
    this.figureLabels = []; this.solo = null; let first = 0;
    for (const [name, edges] of Object.entries(this.index.figures)) { const stars = [...new Set(edges.flat().map(h => this.byHip.get(h)))]; this.figureLabels.push({ name, stars, first, count: edges.length * 2 }); first += edges.length * 2; }
    this.figureLine = null; this.figureShape();
    this.rings = [1, 10, 100, 1000, 10000, 50000].map(ly => { const r = ly / LY, c = []; for (let i = 0; i < 193; i++) c.push(r * Math.cos(i / 192 * TAU), r * Math.sin(i / 192 * TAU), 0); return { ly, r, line: this.line(c) }; });
  }
  figureShape() {     // the lines follow their stars
    const pts = []; for (const edges of Object.values(this.index.figures)) for (const h of edges.flat()) pts.push(...this.byHip.get(h).p);
    if (this.figureLine) { const gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, this.figureLine.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array(pts)); } else this.figureLine = this.line(pts);
    for (const f of this.figureLabels) { const dir = [0, 0, 0]; for (const s of f.stars) { const d = Math.hypot(...s.p); s.p.forEach((v, i) => dir[i] += v / d); } const k = Math.hypot(...dir); f.dir = dir.map(v => v / k); }
  }
  setSolo(f) {   // show one constellation clearly and fade everything else
    if (f && !f.node) { f.node = { n: f.stars.length, data: this.pack(f.stars.map(s => [...s.p0, s.g, s.col])), vel: new Int16Array(f.stars.flatMap(s => s.v)) }; this.upload(f.node); }
    this.solo = f; this.dirty = true;
  }
  setUser(u) {   // u: {rows:[[x,y,z,g,col]], ...}
    this.user = u; if (!u) { this.dirty = true; return; }
    u.n = u.rows.length; u.data = this.pack(u.rows); this.upload(u); this.dirty = true;
  }
  // ---------- streaming ----------
  get lim() { return 7.3 + 1.95 * Math.log10(1 + this.sr / 8) - 2.6 * this.flat + this.opt.exposure - 2.6 * (this.glow || 0) - 1.7 * (this.calm || 0); }
  // Magnitudes added near the target and beyond it, and the distances where one turns into the other.
  // Without this, dim neighbours would be lost among bright stars far behind them.
  get focus() {
    const r = this.sr, k = Math.max(0, Math.min(1, (2.6 - Math.log10(r)) / 1.4, (Math.log10(r) + 1.6) / 1.6)) * (1 - this.flat);
    return [4.6 * k, -1.6 * k, r * 1.1, r * 3.2];
  }
  bonus(d) { const [a, b, n, f] = this.focus, t = Math.max(0, Math.min(1, (d - n) / (f - n))); return a + (b - a) * t * t * (3 - 2 * t); }
  stream() {
    if (!this.index || this.lost) return;
    const e = this.eye(), lim = this.lim + 4, want = [];
    for (const n of this.nodes.values()) {
      const d = Math.hypot(...n.c.map((c, i) => Math.max(0, Math.abs(e[i] - c) - n.h)));
      const m = n.best + 5 * Math.log10(Math.max(d, .5)) - 5;   // how bright its best star can look from here
      const near = Math.hypot(...n.c.map((c, i) => Math.max(0, Math.abs(this.ft[i] - c) - n.h)));
      const gain = Math.max(0, this.bonus(near)); if (n.key === 'r' || m < lim + gain) { n.pri = n.key === 'r' ? -99 : m - gain; want.push(n); }
    }
    want.sort((a, b) => a.pri - b.pri);
    let sum = 0; const list = [];
    for (const n of want) { if (sum + n.n > this.budget && sum) break; sum += n.n; list.push(n); if (!n.data && !n.busy && this.loading < 6 && (n.wait || 0) < performance.now()) this.load(n); }
    this.want = list; this.pending = list.filter(n => !n.data).length; this.dirty = true;
  }
  async load(n) {
    n.busy = true; this.loading++;
    try {
      const r = await fetch(`${this.base}stars/${n.key}.bin`); if (!r.ok) throw new Error(r.status);
      n.data = await r.arrayBuffer(); if (n.data.byteLength !== n.n * 16) { n.data = null; throw new Error('size'); }
      this.upload(n); this.failed = 0; if (this.moving) this.motion().catch(() => {});
    } catch { n.tries = (n.tries || 0) + 1; n.wait = performance.now() + 1500 * 2 ** n.tries; this.failed++; }
    n.busy = false; this.loading--; this.stream(); this.onload();
  }
  ids(n) {      // identifiers are only fetched for cubes somebody asks about
    return n.ids ||= fetch(`${this.base}stars/${n.key}.ids`).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(b => new DataView(b)).catch(e => { n.ids = null; throw e; });
  }
  async meta(n, i) { const v = await this.ids(n); return { id: v.getBigUint64(i * 12, true), teff: v.getUint16(i * 12 + 8, true), poe: v.getUint16(i * 12 + 10, true) }; }
  async findGaia(id) {
    const u = directionFromGaiaId(id); if (!u) return null;
    const hit = [...this.nodes.values()].filter(n => {   // cubes crossed by the line of sight
      let lo = 0, hi = 1e9; const h = n.h * 1.001 + 6;
      for (let k = 0; k < 3; k++) { const a = (n.c[k] - h) / u[k], b = (n.c[k] + h) / u[k]; lo = Math.max(lo, Math.min(a, b)); hi = Math.min(hi, Math.max(a, b)); }
      return lo <= hi;
    }).sort((a, b) => a.key.length - b.key.length);
    for (let s = 0; s < hit.length; s += 6) {
      const got = await Promise.all(hit.slice(s, s + 6).map(async n => { const v = await this.ids(n); for (let i = 0; i < n.n; i++) if (v.getBigUint64(i * 12, true) === id) return [n, i]; }));
      const f = got.find(Boolean); if (f) { if (!f[0].data) await this.load(f[0]); return f; }
    }
    return null;
  }
  // ---------- camera ----------
  // The camera looks at a pivot t from distance r. Standing on Earth is the same thing with r almost zero.
  get sky() { return this.cam.r < this.earth.R && Math.hypot(...this.cam.t.map((v, i) => v - this.earth.p[i])) < this.earth.R; }
  dir() { const c = this.cam, k = Math.cos(c.pitch); return [k * Math.cos(c.yaw), k * Math.sin(c.yaw), Math.sin(c.pitch)]; }
  eye() { const d = this.dir(), c = this.cam; return c.t.map((v, i) => v + d[i] * c.r); }
  basis() {
    const d = this.dir(), f = d.map(v => -v); let r = cross(f, [0, 0, 1]); const k = Math.hypot(...r) || 1; r = r.map(v => v / k);
    let u = cross(r, f); const s = Math.sin(this.cam.roll), c = Math.cos(this.cam.roll);
    const h = Math.tan(this.cam.fov * DEG / 2), a = this.w / this.h, tall = a < 1 ? 1 + (1 / a - 1) * .35 : 1;
    this.b = { eye: this.eye(), f, r: r.map((v, i) => v * c + u[i] * s), u: u.map((v, i) => v * c - r[i] * s), py: 1 / (h * tall), px: 1 / (h * tall * a) }; return this.b;
  }
  place(p) {   // apply the "no parallax" squash
    if (!this.flat) return p; const d = Math.hypot(...p) || 1e-9, k = lerp(1, FLAT_R / d, this.flat); return p.map(v => v * k);
  }
  project(p) {
    const b = this.b, v = [p[0] - b.eye[0], p[1] - b.eye[1], p[2] - b.eye[2]], w = dot(v, b.f); if (w <= 0) return null;
    return [(dot(v, b.r) * b.px / w * .5 + .5) * this.w, (.5 - (dot(v, b.u) * b.py / w + this.shift) * .5) * this.h, Math.hypot(...v)];
  }
  ray(x, y) { const b = this.b, X = (x / this.w * 2 - 1) / b.px, Y = (1 - y / this.h * 2 - this.shift) / b.py; return b.f.map((v, i) => v + b.r[i] * X + b.u[i] * Y); }
  depth(p) { return dot(p.map((v, i) => v - this.b.eye[i]), this.b.f); }
  setDepth(d) { const e = this.eye(), f = this.dir(); if (!(d > 0)) return; this.cam.r = Math.min(FAR, d); this.cam.t = e.map((v, i) => v - f[i] * this.cam.r); }
  seen(p) { const q = this.project(p); return q && q[0] > 0 && q[0] < this.w && q[1] > 0 && q[1] < this.h; }
  stop() { this.fly = null; this.slide = null; this.zoomLeft = 0; this.look = null; this.uncharted = false; }

  // Everything that turns the view goes through here: the camera swings around point q and q stays put on screen.
  swing(q, dyaw, dpitch) {
    const c = this.cam; this.basis(); const b = this.b, w = b.eye.map((v, i) => v - q[i]), k = [dot(w, b.r), dot(w, b.u), dot(w, b.f)];
    c.yaw += dyaw; c.pitch = Math.max(-1.553, Math.min(1.553, c.pitch + dpitch)); this.basis(); const n = this.b;
    c.t = q.map((v, i) => v + n.r[i] * k[0] + n.u[i] * k[1] + n.f[i] * (k[2] + c.r)); this.dirty = true;
  }
  pivot() {
    this.basis(); const h = this.hold, r = this.cam.r;
    if (h) { const d = Math.hypot(...h.p.map((v, i) => v - this.b.eye[i])); if (d < r * 4 && d > r * .2 && this.seen(h.p)) return h.p; }
    return this.cam.t;
  }
  turn(dx, dy, inPlace) {     // right-drag, two fingers, arrow keys, the compass
    const c = this.cam, s = Math.sin(c.roll), k = Math.cos(c.roll), x = dx * k + dy * s, y = dy * k - dx * s; this.fly = null; this.look = null; this.uncharted = false;
    if (this.sky || inPlace) { const q = c.fov * DEG / this.h; return this.swing(this.eye(), x * q / Math.max(.25, Math.cos(c.pitch)), -y * q); }
    const g = this.globe, slow = g && g.d < g.R * 8 ? Math.max(.12, Math.min(1, (g.d - g.R) / g.R / 3)) : 1; this.swing(this.pivot(), -x * .005 * slow, y * .005 * slow);
  }
  pan(dx, dy) {               // left-drag: the map follows the hand
    this.uncharted = false;
    if (this.sky) return this.turn(dx, dy); this.fly = null; this.basis(); const b = this.b, k = 2 * this.cam.r / b.py / this.h;
    this.cam.t = this.cam.t.map((v, i) => v + (-b.r[i] * dx + b.u[i] * dy) * k); this.dirty = true;
  }
  // What is under the pointer? A planet, a star, the plane of the galaxy, or a point in empty space as deep as the pivot.
  // While zooming, a star counts only if it is about as deep as the view, or already chosen: otherwise a chance
  // background star would fling the camera hundreds of light years.
  under(x, y, rad = 18, zooming = false) {
    this.basis(); let best = null, near = 1e9; const close = p => { const q = this.project(p); return q && Math.hypot(q[0] - x, q[1] - y) < rad; };
    for (const b of this.shown || []) { const q = this.project(b.p); if (!q) continue; const d = Math.hypot(q[0] - x, q[1] - y) - Math.min(b.px, 400); if (d < rad * .8 && d < near) { near = d; best = b; } }
    if (best) return { p: best.p, R: best.R, body: best };
    if (zooming && this.hold && close(this.hold.p)) return this.hold;
    if (!this.flat && !this.sky && close([0, 0, 0]) && (!zooming || this.depth([0, 0, 0]) < this.cam.r * 3.2)) return { p: [0, 0, 0], R: R_SUN };
    const hit = this.flat ? null : zooming ? this.pick(x, y, rad, this.cam.r * .04, this.cam.r * 3.2) : this.pick(x, y, rad); if (hit) { const s = this.star(...hit); return { p: s.p, p0: s.p0, v: s.v, R: this.sizeOf(s), hit }; }
    const e = this.b.eye, d = this.ray(x, y), r = this.cam.r;
    if (r > 1500 && Math.abs(d[2]) > .02) { const s = -e[2] / d[2]; if (s > 0 && s < r * 5) return { p: e.map((v, i) => v + d[i] * s) }; }
    return { p: e.map((v, i) => v + d[i] * r) };
  }
  // Zoom like a map: the thing under the pointer stays under the pointer. f > 1 moves away.
  zoom(f, x, y) {      // no x and y: a button or key, so zoom on the middle or on the chosen star
    const middle = x === undefined; if (middle) { x = this.w / 2; y = this.h / 2 * (1 - this.shift); }
    if (this.fly?.land) return; if (this.fly) this.stop(); this.slide = null; this.uncharted = false; const now = performance.now(), c = this.cam, out = f > 1;
    if (this.sky) {    // on the ground, zooming works like a telescope first and then lifts off
      this.basis(); if (out ? this.goalFov < 74 : this.goalFov > SCOPE) {
        if (!this.look || Math.hypot(this.look.x - x, this.look.y - y) > 3) this.look = { x, y, dir: this.ray(x, y) };
        this.goalFov = Math.max(SCOPE, Math.min(75, this.goalFov * f)); this.push = 0; this.anchor = null; this.dirty = true; return;
      }
      if (out) { c.r = this.earth.R * 1.5; this.goalFov = 55; this.hold = this.earth; this.anchor = { p: this.earth.p, R: this.earth.R, x, y, out, at: now }; }
      else {
        this.push = (this.push || 0) - Math.log(f); if (this.push < .9) return;      // a small pause at the limit, so nobody lifts off by accident
        this.push = 0; const R = this.earth.R; c.fov = this.goalFov; c.r = R * 3; c.t = this.earth.p.map((v, i) => v + this.b.f[i] * R * 6); this.hold = this.anchor = null; this.basis();
        const hit = this.pick(x, y, 14); if (hit) this.hold = this.goalOf(hit); this.aimed = hit && { x, y };
      }
      this.look = null;
    }
    const a = this.anchor;
    if (!a || now - a.at > 450 || a.out !== out || Math.hypot(a.x - x, a.y - y) > 26) {
      let t = null; this.basis();
      if (out) for (const q of [this.hold, this.globe]) if (!t && q && Math.hypot(...q.p.map((v, i) => v - this.b.eye[i])) < c.r * 4) t = q;
      t ||= out ? middle ? { p: [...c.t] } : this.under(x, y, 18, true) : this.aim(x, y, middle);
      if (!t) return this.halt(); this.setAnchor(t, x, y, out); if (a && a.out !== out) this.zoomLeft = 0;
    }
    this.anchor.at = now; this.zoomLeft += Math.log(f) * this.gap(); this.dirty = true;
  }
  halt() { this.anchor = null; this.zoomLeft = 0; this.uncharted = this.dirty = true; }
  setAnchor(t, x, y, out) { this.anchor = { p: t.p, R: t.R || 0, x, y, out, at: performance.now() }; this.hold = t.R ? t : out ? this.hold : null; if (!out || t.R) this.setDepth(this.depth(t.p)); }
  goalOf(hit) { const s = this.star(...hit); return { p: s.p, p0: s.p0, v: s.v, R: this.sizeOf(s), hit }; }
  // What zooming in should lead to. It must always lead somewhere: a point in empty space is only good while there is still something around it.
  aim(x, y, middle) {
    const h = this.hold, r = this.cam.r; if (h?.R && this.seen(h.p) && (middle || this.aimed && Math.hypot(this.aimed.x - x, this.aimed.y - y) < 26)) return h;
    this.aimed = null; const t = middle ? this.globe || { p: [...this.cam.t] } : this.under(x, y, 18, true); if (t.R) return t;
    if (this.flat > .5) return this.dome(x, y);
    if (this.system && !middle) { const b = this.closest(x, y, 200); if (b) { this.aimed = { x, y }; return b; } }     // among planets, near one is near enough
    const hit = middle ? null : this.pick(x, y, 11, r * .04, Infinity, 'bright'); if (hit) { this.aimed = { x, y }; return this.goalOf(hit); }
    return this.bare(r) ? this.wide(x, y) : t;
  }
  bare(d) { return d < .3 * (this.near?.d ?? 2); }     // nothing to see at this scale: everything is several times farther away
  dome(x, y) {      // with parallax off, every star is on one sphere
    const e = this.b.eye, q = this.ray(x, y), k = Math.hypot(...q), d = q.map(v => v / k), b = dot(e, d), D = b * b - dot(e, e) + FLAT_R * FLAT_R; const star = () => { const h = this.pick(x, y, 260, FLAT_R * .06, Infinity, 'wide') || this.pick(x, y, 1600, FLAT_R * .06, Infinity, 'wide'); return h && { p: this.place(this.star(...h).p) }; }; if (D < 0) return star();
    const s = [-b - Math.sqrt(D), -b + Math.sqrt(D)].find(s => s > FLAT_R * .06); return s ? { p: e.map((v, i) => v + d[i] * s) } : star();
  }
  off(p, x, y) { const q = this.project(p); return q && this.seen(p) ? Math.hypot(q[0] - x, q[1] - y) : 1e9; }
  closest(x, y, near) { let best = null; for (const b of this.shown || []) { const d = this.off(b.p, x, y) - b.px; if (d < near) { near = d; best = b; } } return best && { p: best.p, p0: best.p0, v: best.v, R: best.R, hit: best.hit }; }
  wide(x, y) {      // the best thing near the pointer, even if the pointer is not on it
    this.aimed = { x, y }; const h = this.hold;
    if (h?.R && this.off(h.p, x, y) < 260 && this.depth(h.p) < 1) return h;
    const b = this.closest(x, y, this.system ? 1e8 : 260); if (b) return b;
    const hit = this.pick(x, y, 260, 0, Infinity, 'wide') || this.pick(x, y, 1600, 0, Infinity, 'wide') || this.pick(x, y, 1600, 0, Infinity, 'any'); if (hit) return this.goalOf(hit);
    this.aimed = null; return null;      // nothing measured in this direction
  }
  // Turn the head until the direction d is at x, y on screen.
  face(d, x, y) {
    const wrap = a => a - Math.PI * 2 * Math.round(a / (Math.PI * 2)), up = v => Math.asin(Math.max(-1, Math.min(1, v[2] / Math.hypot(...v))));
    for (let i = 0; i < 4; i++) { this.basis(); const g = this.ray(x, y); this.swing(this.b.eye, wrap(Math.atan2(d[1], d[0]) - Math.atan2(g[1], g[0])), up(g) - up(d)); }
    this.basis();
  }
  gap() {     // between a star's surface and the next star there is nothing to see, so cover that ground faster
    const a = this.anchor || this.hold; if (!a || !a.R) return 1; const d = Math.hypot(...a.p.map((v, i) => v - this.eye()[i])), u = v => Math.max(0, Math.min(1, v));
    return 1 + 2.4 * u(Math.log10(d / a.R / 30)) * u(Math.log10(.6 / d));
  }
  applyZoom(s) {
    let a = this.anchor; const c = this.cam; if (!a) { this.zoomLeft = 0; return; } let f = Math.exp(s); this.basis(); const from = p => Math.hypot(...p.map((v, i) => v - this.b.eye[i]));
    if (f < 1 && !a.R) {      // about to run out of things to look at: carry on towards the next thing
      const flat = this.flat > .5, d = from(a.p) * f; if (flat ? d < FLAT_R * .06 : this.bare(d)) { const t = flat ? this.dome(a.x, a.y) : this.wide(a.x, a.y); if (!t) return this.halt(); this.setAnchor(t, a.x, a.y, false); a = this.anchor; }
    }
    const h = Math.tan(c.fov * DEG / 2), full = Math.tan(55 * DEG / 2), widen = f < 1 && h < full * .999; if (widen) f **= 1.6;      // coming out of the telescope, widen the view while closing in
    const d = from(a.p), min = a.R ? a.R * 1.35 : 0;
    if (f < 1 && d * f < min) { f = Math.min(1, min / d); this.zoomLeft = 0; if (a.p === this.earth.p && d < min * 1.02) { this.anchor = null; this.flyTo({ t: this.earth.p, r: SKY_R, fov: 70 }, 700); if (this.fly) this.fly.land = true; return; } }
    if (c.r * f > FAR) { f = FAR / c.r; this.zoomLeft = 0; }
    const q = widen && this.project(a.p), dir = a.p.map((v, i) => v - this.b.eye[i]);
    c.t = c.t.map((v, i) => a.p[i] + (v - a.p[i]) * f); c.r *= f;
    if (q) { c.fov = this.goalFov = 2 * Math.atan(Math.min(full, h * Math.exp(-s * .6))) / DEG; this.face(dir, q[0], q[1]); }
    if (f > 1 && c.r > 6000) { const k = (1 - 1 / f) * .8; c.t = c.t.map((v, i) => lerp(v, [6200, 0, 0][i], k)); }   // far out, settle on the whole galaxy
    this.dirty = true;
  }
  // W A S D. Speed follows the scale of what is in view, and drops as a chosen star gets close.
  walk(dt) {
    const k = this.keys, c = this.cam, want = [(k.right ? 1 : 0) - (k.left ? 1 : 0), (k.up ? 1 : 0) - (k.down ? 1 : 0), (k.ahead ? 1 : 0) - (k.back ? 1 : 0)], on = want.some(Boolean);
    if (k.tl || k.tr || k.tu || k.td) this.turn(((k.tl ? 1 : 0) - (k.tr ? 1 : 0)) * dt * 620, ((k.tu ? 1 : 0) - (k.td ? 1 : 0)) * dt * 620, on);
    if (on && this.fly) this.stop(); if (on) { this.slide = null; this.zoomLeft = 0; }
    this.run = on ? Math.min(3, this.run + dt * .7) : 0;
    const len = Math.hypot(...want) || 1, ease = 1 - Math.exp(-dt * 7); this.v = this.v.map((v, i) => lerp(v, want[i] / len, ease));
    if (Math.hypot(...this.v) < .004) { this.v = [0, 0, 0]; return; }
    if (this.sky) { c.r = this.earth.R * 2; this.goalFov = 55; }
    this.basis(); const b = this.b; let e = b.eye, hug = null;
    for (const q of [...(this.shown || []), ...(this.hold ? [this.hold] : [])]) { if (!q.R) continue; const d = Math.hypot(...q.p.map((v, i) => v - e[i])); if (!hug || d < hug.d) hug = { p: q.p, R: q.R, d }; }
    const h = this.hold; let aim = 0;
    if (h?.R) { const w = h.p.map((v, i) => v - e[i]), d = Math.hypot(...w); aim = dot(w, b.f) / d; if (aim > .985 && d < c.r) hug = { p: h.p, R: h.R, d }; }
    const small = c.r < 1 && hug && hug.d < .6, scale = small || aim > .985 && hug ? Math.min(small ? 1e9 : c.r, hug.d) : c.r;
    const gap = small ? 1 + 2.2 * Math.max(0, Math.min(1, Math.log10(hug.d / hug.R / 30))) : 1, go = scale * .5 * (1 + this.run * .5) * (k.fast ? 6 : 1) * gap * dt;
    let step = Math.min(go, scale * .3); const way = b.f.map((v, i) => b.r[i] * this.v[0] + b.u[i] * this.v[1] + v * this.v[2]);
    if (hug && dot(way, hug.p.map((v, i) => v - e[i])) > 0) step = Math.min(step, aim > .985 || small ? Math.max(0, hug.d - hug.R * 1.4) * .3 : step);   // settle in front of it, never fly through
    e = e.map((v, i) => v + way[i] * step);
    if (hug) { const w = e.map((v, i) => v - hug.p[i]), d = Math.hypot(...w); if (d < hug.R * 1.35) e = hug.p.map((v, i) => v + w[i] / d * hug.R * 1.35); if (small || aim > .985) { const q = Math.hypot(...e.map((v, i) => v - hug.p[i])); c.r = small && q >= .6 ? 1.2 : small ? q : Math.min(c.r, q); } }
    if (Math.hypot(...e) > 1.2e5) return; c.t = e.map((v, i) => v + b.f[i] * c.r); this.dirty = true;
  }
  // A flight that pulls back just far enough to keep both ends in sight (van Wijk & Nuij, 2003).
  flyTo(to, ms) {
    const a = structuredClone(this.cam), { hold, ...rest } = to, b = { ...a, roll: 0, fov: 55, ...rest }; b.t = [...b.t]; this.stop(); this.anchor = null; this.v = [0, 0, 0]; this.hold = hold || null;
    b.yaw = a.yaw + ((b.yaw - a.yaw + Math.PI) % TAU + TAU) % TAU - Math.PI; this.goalFov = b.fov;
    if (this.reduced || ms <= 0) { this.cam = b; this.sr = b.r; this.ft = [...b.t]; this.stream(); this.dirty = true; return; }
    const P = 1.35, u = Math.hypot(...a.t.map((v, i) => v - b.t[i])), w0 = a.r, w1 = b.r; let S, at;
    if (u < 1e-6 * Math.min(w0, w1) || u === 0) { S = Math.abs(Math.log(w1 / w0)) / P; at = s => [s / (S || 1), w0 * Math.exp(Math.sign(w1 - w0) * P * s)]; }
    else {
      const g = (w, q) => (w1 * w1 - w0 * w0 + q * P ** 4 * u * u) / (2 * w * P * P * u), as = x => -Math.asinh(x), r0 = as(g(w0, 1)), r1 = as(g(w1, -1)); S = (r1 - r0) / P;
      // Measure from whichever end is nearer, so a landing on something tiny is exact.
      const go = (s, w, q) => { const v = P * s + q; return [w / (P * P) * Math.sinh(P * s) / Math.cosh(v) / u, w * Math.cosh(q) / Math.cosh(v)]; };
      at = s => { if (s < S / 2) return go(s, w0, r0); const [k, w] = go(S - s, w1, -r1); return [1 - k, w, k]; };
    }
    this.fly = { a, b, S, at, t0: performance.now(), ms: ms || Math.max(900, Math.min(5200, 500 + S * 230)) }; this.dirty = true;
  }
  // ---------- stars and planets with a size ----------
  sizeOf(s) { const p = s.p0 || s.p, h = this.hosts.get(p.join()); if (h?.rad) return h.rad * R_SUN; const d = Math.hypot(...p); return d < 1e-9 ? R_SUN : Math.min(2200, starRadius(s.g - 5 * Math.log10(d) + 5, teffFromColour(s.col))) * R_SUN; }
  findNear() {   // the star close enough to the camera to need drawing as an object
    if (this.flat > 0 || !this.index) return this.near = null; const e = this.b.eye; let best = Math.hypot(...e) < 2 ? { d: Math.hypot(...e), p: [0, 0, 0], sun: true } : { d: 2 };
    for (const n of [...(this.want || []), ...(this.user ? [this.user] : [])]) {
      if (!n.data || n.c && n.c.some((c, i) => Math.abs(c - e[i]) > n.h + best.d + Math.abs(this.years) * 1e-4)) continue; const p = n.pos, T = this.years * STEP, V = T ? n.vel : null;
      for (let i = 0, j = 0; i < n.n; i++, j += 4) { const x = p[j] - e[0] + (V ? V[i * 3] * T : 0); if (x > best.d || x < -best.d) continue; const y = p[j + 1] - e[1] + (V ? V[i * 3 + 1] * T : 0), z = p[j + 2] - e[2] + (V ? V[i * 3 + 2] * T : 0), d = Math.sqrt(x * x + y * y + z * z); if (d < best.d) best = { d, n, i }; }
    }
    const h = this.hold; if (h?.hit) { const d = Math.hypot(...h.p.map((v, i) => v - e[i])); if (d < best.d + 2e-3) best = { d, n: h.hit[0], i: h.hit[1] }; }
    if (!best.sun && !best.n) return this.near = null;
    const s = best.sun ? { p: best.p, col: .82, g: 0 } : this.star(best.n, best.i), T = best.sun ? 5772 : teffFromColour(s.col), dist = Math.hypot(...(s.p0 || s.p));
    return this.near = { ...s, key: best.sun ? 'sun' : s.p0.join(), hit: best.sun ? null : [best.n, best.i], sun: best.sun, d: best.d, M: best.sun ? 4.67 : s.g - 5 * Math.log10(dist) + 5, T, R: best.sun ? R_SUN : this.sizeOf(s), look: 'star' };
  }
  systemOf(key, p) {
    if (this.systems.has(key)) return this.systems.get(key); const h = this.hosts.get(key); if (!h || !h.planets.some(q => q.a > 0)) return null;
    const s = otherSystem(h, p); this.systems.set(key, s); return s;
  }
  setHosts(list) { for (const h of list) h.p0 = h.p = h.p.map(Math.fround); this.hosts = new Map(list.map(h => [h.p.join(), h])); this.hostDots = { n: list.length, data: this.pack(list.map(h => [...h.p, 9, .8])), vel: new Int16Array(list.flatMap(h => h.v)) }; this.upload(this.hostDots); this.dirty = true; }
  // Keep the Sun's planets at this very moment, so day and night on Earth fall where they really are.
  tick(when = Date.now()) {
    this.clock = when; const e = this.eye(), old = this.sun.bodies, far = b => Math.hypot(...b.p.map((v, i) => v - e[i])) / b.R;
    const near = old.reduce((a, b) => far(b) < far(a) ? b : a), ride = this.sky ? this.earth : old.find(b => b.p === this.hold?.p) || (far(near) < 300 ? near : null), was = ride && [...ride.p];
    sunSystem(when).bodies.forEach((b, i) => { const o = old[i]; b.p.forEach((v, k) => { o.p[k] = v; }); o.pole = b.pole; o.ax = b.ax; o.ay = b.ay; });
    if (ride) for (const t of [this.cam.t, this.ft]) ride.p.forEach((v, i) => { t[i] += v - was[i]; });     // the camera travels with its planet
    if (this.system === this.sun) this.dirty = true;
  }
  layout() {     // which bodies are on screen now, and how large
    const n = this.findNear(), e = this.b.eye, H = this.canvas.height, py = this.b.py, out = []; this.globe = null; this.system = null; this.glow = this.calm = 0;
    const size = b => { b.d = Math.hypot(...b.p.map((v, i) => v - e[i])); b.px = b.d > b.R * 1.0001 ? b.R / Math.sqrt(b.d * b.d - b.R * b.R) * py * this.h / 2 : 1e5; return b; };
    if (n && !(n.sun && this.sky)) { out.push(size(n)); this.glow = Math.min(1, n.px / this.h * 2.4); }
    if (n) { const s = this.systemOf(n.key, n.p); if (s && n.d < Math.max(.004, s.reach * AU * 400)) { this.system = s; if (!this.sky) this.calm = Math.max(0, Math.min(1, 1.6 - Math.log10(n.d / (s.reach * AU)))); for (const b of s.bodies) { if (this.sky && (b === this.earth || this.years)) continue; size(b); b.host3 = n.p; const gap = Math.hypot(...b.p.map((v, i) => v - n.p[i])) / n.d * py * this.h / 2, moon = b.moon ? Math.hypot(...b.p.map((v, i) => v - this.earth.p[i])) / this.earth.d * py * this.h / 2 : 99; b.alpha = this.sky ? 1 : Math.min(1, Math.max(0, (gap - 5) / 8), Math.max(0, (moon - 6) / 8)); if (b.alpha > 0) out.push(b); } } }
    for (const b of out) if (b.px > 3 && (!this.globe || b.d - b.R < this.globe.d - this.globe.R)) this.globe = b;
    return this.shown = out.sort((a, b) => b.d - a.d);
  }
  // A planet's map is fetched the first time it is more than a dot, and wider versions as it fills the screen. Only one planet keeps wide maps at a time.
  mapFor(o) {
    const px = o.px * this.dpr; if (!o.map || px < 6) return null; const all = this.maps ||= new Map(); if (!all.has(o.map)) all.set(o.map, { tex: [], busy: false }); const m = all.get(o.map);
    const want = Math.min(this.maxMap, o.wide > 4096 ? 2 : o.wide ? 1 : 0, px > 700 ? 2 : px > 260 ? 1 : 0), have = m.tex.length - 1;
    if (!m.busy && have < want) { const l = have < 0 ? 0 : want; m.busy = true; this.fetchMap(o.map, l).then(t => {
      if (this.maps !== all) return; m.busy = false; const gl = this.gl;
      if (l) for (const [n, q] of all) for (let i = q.tex.length - 1; i > 0; i--) { if (q.tex[i]) gl.deleteTexture(q.tex[i]); q.tex.length = i; }
      m.tex[l] = t; this.dirty = true;
    }, () => setTimeout(() => { m.busy = false; }, 5000)); }
    return m.tex[have] || null;
  }
  async fetchMap(name, level) {
    const r = await fetch(`${this.base}maps/${name}${['', '-4k', '-8k'][level]}.jpg`); if (!r.ok) throw new Error(r.status);
    const img = await createImageBitmap(await r.blob()), gl = this.gl, t = gl.createTexture(); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img); img.close(); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); const x = gl.getExtension('EXT_texture_filter_anisotropic'); if (x) gl.texParameterf(gl.TEXTURE_2D, x.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    gl.activeTexture(gl.TEXTURE0); return t;
  }
  drawBodies(now) {
    const gl = this.gl, b = this.b, u = this.pBody.u, W = this.canvas.width, H = this.canvas.height, D = this.dpr, cam = v => [dot(v, b.r), dot(v, b.u), dot(v, b.f)];
    gl.useProgram(this.pBody.p); gl.uniform1i(u.uMap, 1); gl.uniform1f(u.uWhite, 1); gl.bindVertexArray(this.empty); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.enable(gl.SCISSOR_TEST);
    gl.uniformMatrix3fv(u.uCam, false, [...b.r, ...b.u, ...b.f]); gl.uniform2f(u.uInv, 1 / b.px, 1 / b.py); gl.uniform2f(u.uRes, W, H); gl.uniform1f(u.uShift, this.shift); gl.uniform1f(u.uTime, this.reduced ? 0 : now / 1000 % 5000);
    for (const o of this.shown) {
      const c = cam(o.p.map((v, i) => v - b.eye[i])), px = o.px * D, star = o.look === 'star'; if (o.d < o.R) continue; let half, glare = 1, a = 1;
      if (star) {
        const I = 10 ** (.4 * (this.lim + this.bonus(Math.hypot(...o.p.map((v, i) => v - this.ft[i]))) - (o.M + 5 * Math.log10(o.d) - 5))); if (I < .02) continue;
        glare = D * Math.max(1.7, Math.min(26, 1.7 + 1.05 * Math.log2(1 + I))) / 2; a = Math.min(1, I); half = Math.max(glare, px > .8 ? px * 7 : 0);
      } else { glare = 1; a = o.alpha; half = Math.max(o.dot * D + 2, px * (o.ring ? 2.4 : 1.15) + 2); }
      if (c[2] > o.R * 2) { const x = (c[0] * b.px / c[2] * .5 + .5) * W, y = ((c[1] * b.py / c[2] + this.shift) * .5 + .5) * H; half = Math.min(half * 1.15, 4 * H); if (x + half < 0 || y + half < 0 || x - half > W || y - half > H) continue; gl.scissor(Math.max(0, x - half), Math.max(0, y - half), Math.min(W, half * 2 + 1), Math.min(H, half * 2 + 1)); }
      else if (o.d > o.R * 7) continue; else gl.scissor(0, 0, W, H);
      gl.uniform3fv(u.uC, c.map(v => v / o.R)); gl.uniform1f(u.uPix, px); gl.uniform1f(u.uGlare, glare); gl.uniform1f(u.uAlpha, a); gl.uniform1f(u.uGlow, 7); gl.uniform1i(u.uLook, LOOK[o.look]); gl.uniform1i(u.uRing, o.ring ? 1 : 0); gl.uniform1f(u.uDot, (o.dot || 1) * D);
      gl.uniform1f(u.uSeed, star ? Math.abs(o.p[0] * 7.3 + o.p[1]) % 30 : o.seed || o.name.length * 3.7);
      if (star) { gl.uniform3fv(u.uA, rgbFromTeff(o.T)); gl.uniform1f(u.uSpots, Math.max(0, Math.min(.8, (7200 - o.T) / 1000)));
        gl.uniform1f(u.uGrain, Math.max(9, Math.min(900, 700 * (o.T / 5772) / Math.max(.2, o.R / R_SUN) ** .75))); if (px > 12) this.alive = true; }
      else { const l = o.host3.map((v, i) => v - o.p[i]), k = Math.hypot(...l); gl.uniform3fv(u.uSun, cam(l.map(v => v / k))); gl.uniform3fv(u.uPole, cam(o.pole)); gl.uniform3fv(u.uA, o.A); gl.uniform3fv(u.uB, o.B); }
      const map = this.mapFor(o); gl.uniform1i(u.uMapped, map ? 1 : 0); if (map) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, map); gl.activeTexture(gl.TEXTURE0); gl.uniform3fv(u.uAx, cam(o.ax)); gl.uniform3fv(u.uAy, cam(o.ay)); gl.uniform4fv(u.uGrade, o.grade); }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.disable(gl.SCISSOR_TEST); gl.blendFunc(gl.ONE, gl.ONE);
  }
  drawOrbits() {
    const s = this.system, gl = this.gl, b = this.b; if (!s || this.sky || !this.opt.orbits) return; const l = this.use(this.pLine), e = b.eye.map((v, i) => (v - s.star[i]) / AU), hi = e.map(Math.fround);
    gl.uniform3fv(l.uEye, hi); gl.uniform3fv(l.uEyeLo, e.map((v, i) => v - hi[i])); gl.uniform1f(l.uFlat, 0); const g = this.globe; if (g) gl.uniform4f(l.uHide, ...g.p.map((v, i) => (v - b.eye[i]) / AU), g.R / AU);
    const d = Math.hypot(...e); let close = 1; for (const q of s.bodies) close = Math.min(close, Math.max(0, Math.min(1, Math.log10(q.d / AU / (q.a || 1) / .0015) / 1.2)));
    for (const q of s.bodies) { if (!q.orbit) continue; q.line ||= this.line(q.orbit); const a = Math.max(0, Math.min(1, (q.a / d * 60 - .8) / 2)) * Math.max(0, Math.min(1, Math.log10(d / q.a / .02) / .8)) * close; if (a <= 0) continue; gl.uniform4f(l.uCol, .52, .72, .8, .8 * a); gl.bindVertexArray(q.line.vao); gl.drawArrays(gl.LINE_STRIP, 0, q.line.n); }
    gl.uniform4f(l.uHide, 0, 0, 0, 0);
  }
  resize() {
    const d = Math.min(devicePixelRatio || 1, this.maxDpr); this.dpr = d; this.w = this.canvas.clientWidth || 1; this.h = this.canvas.clientHeight || 1;
    this.canvas.width = Math.round(this.w * d); this.canvas.height = Math.round(this.h * d); this.dirty = true;
  }
  // ---------- drawing ----------
  frame(now) {
    requestAnimationFrame(t => this.frame(t)); if (this.lost) return; if (!this.fly && Math.abs(Date.now() - this.clock) > 5000) this.tick();
    const c = this.cam, dt = Math.min(.1, (now - (this.last || now)) / 1000); this.last = now;
    if (this.fly) {
      const f = this.fly, s = Math.min(1, Math.max(0, (now - f.t0) / f.ms)), k = s < .5 ? 4 * s * s * s : 1 - (2 - 2 * s) ** 3 / 2, [m, r, left] = f.at(f.S * k);
      for (const q of ['yaw', 'pitch', 'roll', 'fov']) c[q] = lerp(f.a[q], f.b[q], k);
      c.t = f.a.t.map((v, i) => left === undefined ? lerp(v, f.b.t[i], Math.min(1, m)) : f.b.t[i] - (f.b.t[i] - v) * left); c.r = r;
      if (s === 1) { this.cam = structuredClone(f.b); this.fly = null; } this.dirty = true;
    } else {
      if (this.zoomLeft) { const q = Math.abs(this.zoomLeft) < .002 ? this.zoomLeft : this.zoomLeft * (this.reduced ? 1 : 1 - Math.exp(-dt * 13)); this.zoomLeft -= q; this.applyZoom(q); }
      if (this.slide) { const q = this.slide, k = Math.exp(-dt * 5); this[q.how](q.x * dt, q.y * dt); this.slide = Math.hypot(q.x, q.y) < 12 ? null : { how: q.how, x: q.x * k, y: q.y * k }; }
      this.walk(dt);
      if (Math.abs(this.goalFov - c.fov) > .01) { c.fov = lerp(c.fov, this.goalFov, this.reduced ? 1 : 1 - Math.exp(-dt * 9)); this.dirty = true; if (this.sky && this.look) this.face(this.look.dir, this.look.x, this.look.y); }
    }
    { const C = this.cam, k = this.fly || this.reduced ? 1 : 1 - Math.exp(-dt * 5), g = Math.log(C.r / this.sr); if (Math.abs(g) > .004) { this.sr *= Math.exp(g * k); this.dirty = true; } else this.sr = C.r; this.ft = this.ft.map((v, i) => lerp(v, C.t[i], k)); }
    // On a slow machine, draw fewer faint stars rather than stutter.
    if (this.dirty && dt > 0 && dt < .2) { this.slow = lerp(this.slow, dt, .05);
      if (this.slow > .045 && this.globe?.px > this.h * .2 && this.maxDpr > 1 && now - (this.cutAt || 0) > 2500) { this.maxDpr = Math.max(1, Math.min(this.maxDpr, this.dpr) - .5); this.cutAt = now; this.resize(); }     // a surface filling the screen: draw it a little coarser
      else if (this.slow > .027 && now - (this.cutAt || 0) > 2500 && this.budget > 300000) { this.budget = Math.max(300000, Math.min(this.budget, this.drawn) * .7); this.cutAt = now; this.stream(); } }
    if (this.alive && !this.reduced) this.dirty = true;
    if (this.drift && !this.reduced) { this.cam.yaw += dt * .006; this.dirty = true; }
    const ft = this.opt.flat ? 1 : 0; if (this.flat !== ft) { const st = this.reduced ? 1 : dt / 1.6; this.flat = ft > this.flat ? Math.min(1, this.flat + st) : Math.max(0, this.flat - st); this.dirty = true; }
    if (this.shift !== this.goalShift) { const g = this.goalShift - this.shift; this.shift = Math.abs(g) < .002 || this.reduced ? this.goalShift : this.shift + g * (1 - Math.exp(-dt * 6)); this.dirty = true; }
    if (this.fading > now) this.dirty = true;
    if (!this.dirty) return; this.dirty = false; this.draw(now); this.onframe();
  }
  target() {   // the high-range buffer, remade when the window changes size
    const gl = this.gl, w = this.canvas.width, h = this.canvas.height; if (!this.hdr) return null; if (this.fbo && this.fbo.w === w && this.fbo.h === h) return this.fbo;
    if (this.fbo) { gl.deleteTexture(this.fbo.tex); gl.deleteFramebuffer(this.fbo.f); }
    const tex = gl.createTexture(), f = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { this.hdr = false; gl.bindFramebuffer(gl.FRAMEBUFFER, null); return null; }
    return this.fbo = { tex, f, w, h };
  }
  use(p) { const gl = this.gl, b = this.b, u = p.u; gl.useProgram(p.p); const hi = b.eye.map(Math.fround); gl.uniform3fv(u.uEye, hi); if (u.uEyeLo) gl.uniform3fv(u.uEyeLo, b.eye.map((v, i) => v - hi[i])); gl.uniform3fv(u.uRight, b.r); gl.uniform3fv(u.uUp, b.u); gl.uniform3fv(u.uFwd, b.f); gl.uniform2f(u.uProj, b.px, b.py); gl.uniform1f(u.uShift, this.shift); return u; }
  draw(now) {
    const gl = this.gl, c = this.cam; this.basis(); this.alive = false; this.layout(); const near = this.near; gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    const hdr = this.target(); gl.bindFramebuffer(gl.FRAMEBUFFER, hdr ? hdr.f : null); gl.bindTexture(gl.TEXTURE_2D, this.lut);
    gl.clearColor(...(hdr ? [0, 0, 0] : this.bg), 1); gl.clear(gl.COLOR_BUFFER_BIT);
    const ease = this.flat * this.flat * (3 - 2 * this.flat); this.fading = 0;
    this.galaxyFade = this.opt.galaxy ? Math.max(0, Math.min(1, (Math.log10(c.r) - 3.05) / .75)) * (1 - this.flat) : 0;
    if (this.galaxyFade > 0) {
      const u = this.use(this.pDust); gl.uniform1f(u.uH, this.canvas.height); gl.uniform1f(u.uPx, this.dpr); gl.uniform1f(u.uFade, this.galaxyFade * .85);
      gl.bindVertexArray(this.dust.vao); gl.drawArrays(gl.POINTS, 0, this.dust.n);
    }
    const u = this.use(this.pStar); gl.uniform1f(u.uLim, this.lim - (this.solo ? 3.4 : 0)); gl.uniform1f(u.uPx, this.dpr); gl.uniform1f(u.uFlat, ease); gl.uniform1f(u.uMark, 0); gl.uniform3fv(u.uTgt, this.ft); gl.uniform4fv(u.uFoc, this.focus); gl.uniform1f(u.uYears, this.years * STEP); gl.uniform4f(u.uSkip, ...(near ? near.p : [0, 0, 0]), near && !near.sun ? 2e-3 : 0);
    let drawn = 0; const put = n => { const a = Math.min(1, (now - n.born) / 700); if (a < 1) this.fading = now + 50; gl.uniform1f(u.uFade, Math.max(.01, a)); gl.bindVertexArray(n.vao); gl.drawArrays(gl.POINTS, 0, n.n); drawn += n.n; };
    if (!(this.opt.only && this.user)) for (const n of this.want || []) if (n.data) put(n);
    this.drawn = drawn;
    if (this.solo) { gl.uniform1f(u.uLim, this.lim + 1); put(this.solo.node); }
    if (!this.sky && !near?.sun) put(this.sunDot);
    if (this.solo) gl.uniform1f(u.uLim, this.lim);
    gl.uniform4f(u.uSkip, 0, 0, 0, 0);
    if (this.opt.hosts && this.hostDots) { gl.uniform1f(u.uMark, 1); gl.uniform3f(u.uMarkCol, .42, .78, .82); gl.uniform1f(u.uFade, .4); gl.bindVertexArray(this.hostDots.vao); gl.drawArrays(gl.POINTS, 0, this.hostDots.n); gl.uniform1f(u.uMark, 0); }
    if (this.user) { put(this.user); gl.uniform1f(u.uMark, 1); gl.uniform3f(u.uMarkCol, 1, .62, .56); gl.uniform1f(u.uFade, this.user.n > 1500 ? .3 : .75); gl.drawArrays(gl.POINTS, 0, this.user.n); }
    this.drawBodies(now);
    if (hdr) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, hdr.tex); gl.useProgram(this.pTone.p); gl.disable(gl.BLEND);
      const k = Math.max(0, Math.min(1, (Math.log10(c.r) - 1.2) / 2.4)); gl.uniform1f(this.pTone.u.uWhite, 1 + 34 * k * k); gl.uniform3fv(this.pTone.u.uBg, this.bg);
      gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.enable(gl.BLEND);
    }
    const l = this.use(this.pLine); gl.uniform1f(l.uFlat, ease);
    const thin = this.sky ? 1 : Math.max(0, Math.min(1, (Math.log10(c.r) + 1.7) / 1.2));
    if ((this.opt.figures || this.solo) && c.r < 2500 && thin > 0) { gl.uniform4f(l.uCol, .52, .72, .78, thin * (this.solo ? .95 : .5) * Math.min(1, 2500 / c.r / 4)); gl.bindVertexArray(this.figureLine.vao); this.solo ? gl.drawArrays(gl.LINES, this.solo.first, this.solo.count) : gl.drawArrays(gl.LINES, 0, this.figureLine.n); }
    if (this.opt.rings && !this.sky) { gl.uniform1f(l.uFlat, 0); for (const r of this.rings) { const a = Math.max(0, 1 - Math.abs(Math.log10(r.r / c.r) + .25) / .95); if (a <= 0) continue; gl.uniform4f(l.uCol, .85, .62, .66, a * .5); gl.bindVertexArray(r.line.vao); gl.drawArrays(gl.LINE_STRIP, 0, r.line.n); } }
    this.drawOrbits();
    gl.bindVertexArray(null);
  }
  // ---------- picking ----------
  pick(x, y, rad = 14, min = 0, max = Infinity, how = '') {     // how: 'bright' skips faint stars, 'wide' prefers near ones and forgives a distant pointer
    this.basis(); const b = this.b, lim = this.lim; let best = null, score = 1e9;
    const list = [...(this.solo ? [this.solo.node] : []), ...(this.user ? [this.user] : []), ...(this.opt.only && this.user ? [] : (this.want || []).filter(n => n.data))];
    const kx = b.px * this.w / 2, ky = b.py * this.h / 2, X = x - this.w / 2, Y = this.h / 2 * (1 - this.shift) - y, [ex, ey, ez] = b.eye;
    const T = this.years * STEP;
    for (const n of list) for (let i = 0, j = 0, p = n.pos, m = n.mag, V = T ? n.vel : null; i < n.n; i++, j += 4) {
      let px = p[j], py = p[j + 1], pz = p[j + 2]; const d0 = Math.sqrt(px * px + py * py + pz * pz) || 1e-9; if (V) { px += V[i * 3] * T; py += V[i * 3 + 1] * T; pz += V[i * 3 + 2] * T; }
      if (this.flat) { const k = lerp(1, FLAT_R / (V ? Math.hypot(px, py, pz) : d0), this.flat); px *= k; py *= k; pz *= k; }
      const vx = px - ex, vy = py - ey, vz = pz - ez, w = vx * b.f[0] + vy * b.f[1] + vz * b.f[2]; if (w <= min || w > max) continue;
      const sx = (vx * b.r[0] + vy * b.r[1] + vz * b.r[2]) * kx / w - X; if (sx > rad || sx < -rad) continue;
      const sy = (vx * b.u[0] + vy * b.u[1] + vz * b.u[2]) * ky / w - Y, q = sx * sx + sy * sy; if (q > rad * rad) continue;
      const mag = m[j * 2 + 6] / 1000 - 5 * Math.log10(this.flat ? FLAT_R : d0) + 5 * Math.log10(Math.sqrt(vx * vx + vy * vy + vz * vz));
      const seen = (this.solo ? 3.4 : 0) + mag - this.bonus(Math.hypot(px - this.ft[0], py - this.ft[1], pz - this.ft[2])); if (how !== 'any' && n !== this.user && n !== this.solo?.node && seen > lim + 3.5) continue;      // ignore stars too faint to be drawn
      if (how === 'bright' && seen > lim - 3) continue;
      const s = how === 'wide' || how === 'any' ? Math.sqrt(q) / rad * 10 + Math.log2(w) + Math.max(-6, seen - lim) * .4 : Math.sqrt(q) + (n === this.user || n === this.solo?.node ? -6 : 0) + Math.max(-6, seen - lim) * 1.6; if (s < score) { score = s; best = [n, i]; }
    }
    return best;
  }
  star(n, i) {     // p is where it is in the chosen year, p0 where it is today
    const p = [n.pos[i * 4], n.pos[i * 4 + 1], n.pos[i * 4 + 2]]; const v = n.vel && [n.vel[i * 3], n.vel[i * 3 + 1], n.vel[i * 3 + 2]]; return { p: this.moved(p, v), p0: p, v, g: n.mag[i * 8 + 6] / 1000, col: n.mag[i * 8 + 7] / 1000 }; }
}
