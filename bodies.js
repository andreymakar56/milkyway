// Things that have a size: star globes, the planets, and planets around other stars.
// Distances are parsecs unless a name says otherwise. Positions are ordinary (double precision)
// numbers: a star's surface is a hundred-millionth of a parsec away from its centre, far finer
// than the graphics card's own numbers can follow, so everything here is measured from the camera first.

export const AU = 1 / 206264.806, KM = 1 / 3.0856776e13, R_SUN = 695700 * KM, R_EARTH = 6371 * KM;
export const EQ2GAL = [[-.0548755604, -.8734370902, -.4838350155], [.4941094279, -.4448296300, .7469822445], [-.8676661490, -.1980763734, .4559837762]];
const D = Math.PI / 180, TAU = Math.PI * 2, EPS = 23.4393 * D;
const eqToGal = v => EQ2GAL.map(r => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
const eclToGal = ([x, y, z]) => eqToGal([x, y * Math.cos(EPS) - z * Math.sin(EPS), y * Math.sin(EPS) + z * Math.cos(EPS)]);

// ---------- how big is a star? ----------
// Bolometric correction for Gaia's G band against temperature (rounded, main sequence).
const BC = [[2500, -2.6], [3000, -1.9], [3300, -1.4], [3600, -1.05], [4000, -.65], [4500, -.38], [5000, -.15], [5772, .06], [6500, .05], [8000, 0], [10000, -.3], [15000, -1.1], [20000, -1.8], [30000, -2.9], [40000, -3.6]];
export function starRadius(M, T) {   // in Suns, from light output and temperature
  let bc = T <= BC[0][0] ? BC[0][1] : BC[BC.length - 1][1];
  for (let i = 1; i < BC.length; i++) if (T > BC[i - 1][0] && T <= BC[i][0]) bc = BC[i - 1][1] + (BC[i][1] - BC[i - 1][1]) * (T - BC[i - 1][0]) / (BC[i][0] - BC[i - 1][0]);
  return Math.sqrt(10 ** (.4 * (4.74 - M - bc))) * (5772 / T) ** 2;
}

// ---------- the Sun's planets, where they are today ----------
// JPL's approximate elements for J2000 (valid 1800-2050): a, e, i, L, long. of perihelion, node, and L's change per century.
const PLANETS = [
  ['Mercury', .38709927, .20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593, 149472.67411175, 2440, 88, 'rock', [.55, .5, .46], [.36, .33, .31], 440, 2.1],
  ['Venus', .72333566, .00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255, 58517.81538729, 6052, 224.7, 'cloud', [.95, .86, .66], [.82, .68, .44], 737, 3.6],
  ['Earth', 1.00000261, .01671123, 0, 100.46457166, 102.93768193, 0, 35999.37244981, 6371, 365.26, 'earth', [.05, .14, .3], [.74, .78, .82], 288, 2.2],
  ['Mars', 1.52371034, .0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891, 19140.30268499, 3390, 687, 'rock', [.78, .4, .22], [.45, .23, .15], 210, 2.5],
  ['Jupiter', 5.202887, .04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909, 3034.74612775, 69911, 4333, 'gas', [.87, .79, .68], [.64, .44, .3], 165, 3.1],
  ['Saturn', 9.53667594, .05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448, 1222.49362201, 58232, 10759, 'gas', [.91, .82, .6], [.76, .64, .43], 134, 2.5],
  ['Uranus', 19.18916464, .04725744, .77263783, 313.23810451, 170.9542763, 74.01692503, 428.48202785, 25362, 30687, 'gas', [.66, .86, .89], [.58, .8, .85], 76, 1.1],
  ['Neptune', 30.06992276, .00859048, 1.77004347, -55.12002969, 44.96476227, 131.78422574, 218.45945325, 24622, 60190, 'gas', [.34, .49, .86], [.24, .36, .74], 72, .9]];
// How each planet stands and turns: north pole (RA, Dec), prime meridian at J2000, degrees per day (IAU working group).
const SPIN = { Mercury: [281.01, 61.41, 329.6, 6.1385108], Venus: [272.76, 67.16, 160.2, -1.4813688], Earth: [0, 90, 190.147, 360.9856235], Mars: [317.681, 52.887, 176.63, 350.89198226],
  Jupiter: [268.057, 64.495, 284.95, 870.536], Saturn: [40.589, 83.537, 38.9, 810.7939024], Uranus: [257.311, -15.175, 203.81, -501.1600928], Neptune: [299.36, 43.46, 249.978, 541.1397757] };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function stance(name, d) {   // unit vectors to the north pole, to longitude 0 and to longitude 90 east on the equator
  const [ra, dec, w0, w1] = SPIN[name], a = ra * D, b = dec * D, w = ((w0 + w1 * d) % 360) * D, P = [Math.cos(b) * Math.cos(a), Math.cos(b) * Math.sin(a), Math.sin(b)], N = [-Math.sin(a), Math.cos(a), 0], Q = cross(P, N);
  const x = N.map((v, i) => v * Math.cos(w) + Q[i] * Math.sin(w)); return { pole: eqToGal(P), ax: eqToGal(x), ay: eqToGal(cross(P, x)) };
}
// Maps made from spacecraft pictures, with a colour correction where the original was tinted: [saturation, red, green, blue].
const MAPS = { Mercury: [1, 1.75, 1.65, 1.55], Venus: [.8, 1, 1.03, 1.05], Earth: [1, 1.3, 1.3, 1.28], Moon: [1, .98, .97, .95], Mars: [1.2, 1.35, .98, .72], Jupiter: [1.1, 1.04, 1, .93], Saturn: [.5, 1.04, 1.04, 1.02], Neptune: [1.25, .8, 1.05, 1.35] };
// Wider versions of a map, fetched only when the planet is large enough on screen to show them.
const WIDE = { Mercury: 8192, Venus: 8192, Earth: 8192, Moon: 8192, Mars: 8192, Jupiter: 3600 };
const mapOf = n => MAPS[n] ? { map: n.toLowerCase(), grade: MAPS[n], wide: WIDE[n] || 0 } : {};

function onOrbit(a, e, inc, peri, node, E) {   // ecliptic coordinates, in au
  const w = (peri - node) * D, O = node * D, I = inc * D, x = a * (Math.cos(E) - e), y = a * Math.sqrt(1 - e * e) * Math.sin(E);
  return [(Math.cos(w) * Math.cos(O) - Math.sin(w) * Math.sin(O) * Math.cos(I)) * x + (-Math.sin(w) * Math.cos(O) - Math.cos(w) * Math.sin(O) * Math.cos(I)) * y,
    (Math.cos(w) * Math.sin(O) + Math.sin(w) * Math.cos(O) * Math.cos(I)) * x + (-Math.sin(w) * Math.sin(O) + Math.cos(w) * Math.cos(O) * Math.cos(I)) * y, Math.sin(w) * Math.sin(I) * x + Math.cos(w) * Math.sin(I) * y];
}
const kepler = (M, e) => { let E = M + e * Math.sin(M); for (let i = 0; i < 12; i++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E)); return E; };
export function sunSystem(when = Date.now()) {
  const d = when / 86400000 + 2440587.5 - 2451545, T = d / 36525, bodies = PLANETS.map(([name, a, e, i, L, peri, node, dL, km, days, look, A, B, temp, dot]) => {
    const M = ((L + dL * T - peri) % 360) * D, p = eclToGal(onOrbit(a, e, i, peri, node, kepler(M, e))).map(v => v * AU), orbit = [];
    for (let k = 0; k <= 360; k++) orbit.push(...eclToGal(onOrbit(a, e, i, peri, node, k * D)));
    return { name, p, R: km * KM, look, A, B, dot, ...stance(name, d), ...mapOf(name), ring: name === 'Saturn', a, days, temp, orbit, kind: 'Planet of the Sun', real: true };
  });
  // The Moon, to about a degree.
  const m = (134.963 + 13.064993 * d) * D, F = (93.272 + 13.22935 * d) * D, l = (218.316 + 13.176396 * d + 6.289 * Math.sin(m)) * D, b = 5.128 * Math.sin(F) * D, r = (385001 - 20905 * Math.cos(m)) * KM;
  const E = bodies[2], q = eclToGal([Math.cos(b) * Math.cos(l), Math.cos(b) * Math.sin(l), Math.sin(b)]);
  // It always shows Earth the same face, so longitude 0 points here.
  const mx = q.map(v => -v), up = eclToGal([0, 0, 1]), my = cross(up, mx), mk = Math.hypot(...my), my1 = my.map(v => v / mk);
  bodies.push({ name: 'Moon', p: E.p.map((v, k) => v + q[k] * r), R: 1737 * KM, look: 'rock', A: [.62, .61, .59], B: [.38, .38, .37], dot: 2.4, pole: cross(mx, my1), ax: mx, ay: my1, ...mapOf('Moon'), days: 27.3, temp: 250, kind: 'Moon of Earth', real: true, moon: true });
  return { name: 'The Sun', star: [0, 0, 0], bodies, reach: 30, real: true };
}

// ---------- planets of other stars ----------
// The size of an orbit is measured. Its tilt on the sky and where the planet is right now mostly are not,
// so all orbits of a system share one invented plane and each planet gets an invented place on its orbit.
export function otherSystem(host, star) {
  const h = s => { let x = 2166136261; for (const c of s) x = Math.imul(x ^ c.charCodeAt(0), 16777619); return (x >>> 0) / 4294967296; };
  const t = h(host.name) * TAU, up = [Math.sin(.5) * Math.cos(t), Math.sin(.5) * Math.sin(t), Math.cos(.5)], k = Math.hypot(up[0], up[2]), e1 = [up[2] / k, 0, -up[0] / k];
  const e2 = [up[1] * e1[2] - up[2] * e1[1], up[2] * e1[0] - up[0] * e1[2], up[0] * e1[1] - up[1] * e1[0]];
  const bodies = host.planets.filter(p => p.a > 0).map(q => {
    const e = Math.min(.95, q.ecc || 0), w = h(q.name + 'w') * TAU, at = E => { const x = q.a * (Math.cos(E) - e), y = q.a * Math.sqrt(1 - e * e) * Math.sin(E), X = x * Math.cos(w) - y * Math.sin(w), Y = x * Math.sin(w) + y * Math.cos(w); return e1.map((v, i) => v * X + e2[i] * Y); };
    const orbit = []; for (let i = 0; i <= 360; i++) orbit.push(...at(i * D)); const big = q.r > 6, mid = q.r > 2, hot = q.temp > 1000, s = h(q.name);
    const [A, B] = big ? hot ? [[.62, .36, .3], [.3, .16, .2]] : [[.85, .74, .6], [.6, .45, .36]] : mid ? [[.5, .68, .85], [.38, .55, .76]] : hot ? [[.5, .26, .18], [.2, .12, .11]] : [[.62, .55, .48], [.4, .35, .32]];
    return { name: q.name, p: at(s * TAU).map((v, i) => star[i] + v * AU), R: (q.r || 1) * R_EARTH, look: mid || big ? 'gas' : 'rock', A, B, seed: s * 40, dot: 2.2, pole: up, a: q.a, days: q.days, temp: q.temp, year: q.year, orbit, kind: `Planet of ${host.name}`, host };
  });
  return { name: host.name, star, bodies, reach: Math.max(...bodies.map(b => b.a), .001) };
}

// ---------- drawing ----------
export const BODY_VS = `#version 300 es
void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(p,0.,1.);}`;
export const BODY_FS = `#version 300 es
precision highp float; out vec4 o;
uniform vec3 uC,uSun,uPole,uA,uB; uniform mat3 uCam; uniform vec2 uInv,uRes; uniform float uShift,uPix,uDot,uGlare,uAlpha,uSeed,uTime,uSpots,uGlow,uWhite,uGrain; uniform int uLook; uniform bool uRing,uMapped; uniform vec3 uAx,uAy; uniform vec4 uGrade; uniform sampler2D uMap;
float h(vec3 p){p=fract(p*.3183099+vec3(.11,.17,.13));p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
  return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n3(p);p=p*2.03+7.1;a*=.5;}return s;}
vec3 h3(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
// Convection cells: how far a point is from the lane between its two nearest cell centres.
vec2 cells(vec3 x,float t){vec3 w=x*1.4;x+=.55*vec3(n3(w),n3(w+9.),n3(w+21.));vec3 i=floor(x-.5);float a=9.,b=9.,id=0.;for(int k=0;k<8;k++){vec3 g=i+vec3(k&1,(k>>1)&1,k>>2),d=g+.5+.3*sin(t+6.2832*h3(g))-x;float e=dot(d,d);if(e<a){b=a;a=e;id=h(g);}else if(e<b)b=e;}return vec2(sqrt(b)-sqrt(a),id);}
float grain(vec3 x,float t){vec2 c=cells(x,t);return smoothstep(-.04,.42,c.x)*(.72+.5*c.y);}
// Sunspots: a dark core and a streaky half-dark rim. Gives how much light is left.
float spots(vec3 s,vec3 up,float px){vec3 q=s*7.,i=floor(q-.5);float l=1.;for(int k=0;k<8;k++){vec3 g=i+vec3(k&1,(k>>1)&1,k>>2),r=h3(g+31.);if(r.x>.2)continue;vec3 d=q-(g+.5+.3*sin(6.2832*h3(g)));float off=dot(d,up);if(abs(off)>.35)continue;d-=up*off;
    float R=.06+.2*r.y*r.y,e=length(d)/R;if(e>1.5)continue;vec3 v=normalize(d+1e-6);vec3 z=mat3(.36,.48,-.8,-.8,.6,0.,.48,.64,.6)*d/R;e*=1.+.5*(n3(z*1.3+g)-.5)+.35*(n3(z.yzx*2.9+g)-.5)+.25*(n3(z.zxy*7.+g)-.5);float streak=.12*(n3(v*26.+g)-.5)*smoothstep(60.,300.,px);
    l=min(l,mix(mix(.04,.5+streak,smoothstep(.4,.56,e)),1.,smoothstep(.88,1.06,e)));}return l;}
// Undo the tone curve, so a surface keeps the shading it is given here.
vec3 paint(vec3 c){float L=max(c.r,max(c.g,c.b));return L>0.?c/L*sinh(min(L,1.)*asinh(4.*uWhite))*.25:c;}
void main(){
  vec2 q=gl_FragCoord.xy/uRes*2.-1.;q.y-=uShift;vec3 rd=normalize(vec3(q*uInv,1.));
  float tc=dot(uC,rd);vec3 cr=cross(uC,rd);float b=tc>0.?length(cr):1e9,w=length(uC)*uInv.y*2./uRes.y,mu=sqrt(max(0.,1.-b*b));
  vec3 n=-cross(rd,cross(uC,rd))-rd*mu,nw=uCam*n;float hit=smoothstep(1.+w*.7,1.-w*.7,b);vec3 c=vec3(0.);float a=0.;
  if(uLook==0){                                    // a star
    float px=b/w;vec3 deep=pow(uA,vec3(mix(5.5,2.2,clamp((1.-min(uA.r,uA.b))*1.6,0.,1.))));
    if(uPix>.8){
      vec3 s=nw*(1.+uSeed*.01)+uSeed;float t=uTime*.03;
      // Cells keep splitting into smaller ones as you come closer, down to their estimated true size.
      float k=min(1.,uSpots*1.25),lod=max(0.,log2(uGrain*5./uPix)),l0=floor(lod),f=uGrain*exp2(-l0);
      float g=mix(grain(s*f,t*6.),grain(s*f*.5+17.,t*6.),lod-l0);float near=smoothstep(8.,30.,uPix/uGrain);if(near>0.)g+=(fbm(s*uGrain*3.5+vec3(t,-t,t))-.47)*.9*near;
      float big=fbm(s*9.+fbm(s*4.)*2.-t*.2)-.47,left=mix(1.,spots(s,nw,uPix),k),edge=pow(1.-mu,2.);
      float lit=(.45+.55*pow(mu,.7))*(1.+k*(mix(.42,.2,smoothstep(0.,3.,lod))*(g-.5)*(.35+.65*mu)*smoothstep(.3,1.,left)+.16*big+.3*edge*smoothstep(0.,.2,big)))*left;
      lit=max(lit,0.);vec3 face=min(mix(deep,mix(uA,vec3(1.),.25*mu),smoothstep(.3,1.05,lit))*pow(lit,.6),vec3(1.));
      c=paint(face)*hit;a=hit;
    }
    float e=max(0.,b-1.),fade=smoothstep(uGlow,uGlow*.35,b)*smoothstep(1.,7.,uPix);
    float ray=.75+.5*n3(vec3(normalize(n.xy+1e-6)*5.,uTime*.05+uSeed));
    c+=paint(mix(deep,uA,.45)*(.42*exp(-e*3.6*ray)+.12/(1.+e*e*1.2))*fade)*(1.-hit);
    float r=px*px/(uGlare*uGlare),g2=1.-smoothstep(5.,60.,uPix);      // the glow of a star too far to have a disc
    if(r<1.)c+=(uA*exp(-r*2.6)*(1.-r)*.62+mix(uA,vec3(1.),.28)*exp(-r*9.))*uAlpha*g2;
    o=vec4(c,a);return;
  }
  if(uPix<uDot){float px=b/w,k=smoothstep(uDot+.8,uDot-.8,px);o=vec4(uA/max(uA.r,max(uA.g,uA.b))*.9*k*uAlpha,k*uAlpha);return;}
  float lat=dot(n,uPole),day=smoothstep(-.06,.25,dot(n,uSun))*max(.22,dot(n,uSun)*.9+.12);
  // On Earth it is light from sunrise to sunset, and dusk lasts until the Sun is 6 degrees down. Moonlight keeps the night side just visible.
  if(uLook==4){float up=dot(n,uSun);day=.035+smoothstep(-.105,.1,up)*(.4+.565*sqrt(max(up,0.)));}
  vec3 s=nw*2.+uSeed;vec3 k;
  if(uLook==1){float f=fbm(s*2.2)*.5+fbm(s*9.)*.5;if(uPix>150.)f+=(fbm(s*70.)-.47)*.22*smoothstep(150.,500.,uPix);k=mix(uB,uA,smoothstep(.32,.62,f));}
  else if(uLook==2){float tb=fbm(vec3(lat*9.+uSeed,s.xy*1.6));k=mix(uA,uB,smoothstep(.25,.75,.5+.5*sin(lat*21.+tb*5.)*(.45+.55*n3(vec3(lat*6.,uSeed,3.)))));}
  else if(uLook==3){k=mix(uB,uA,fbm(vec3(lat*5.,s.xy*1.3)+fbm(s*2.)));}
  else{float cl=smoothstep(.46,.68,fbm(s*2.1+fbm(s*3.)*.8));k=mix(uA,uB,max(cl*.85,smoothstep(.84,.99,abs(lat)+.12*n3(s*4.)-.06)*.95));}
  if(uMapped){
    vec2 t=vec2(atan(dot(n,uAy),dot(n,uAx))/6.2831853+.5,.5-asin(clamp(lat,-1.,1.))/3.14159265),dx=dFdx(t),dy=dFdy(t);dx.x-=floor(dx.x+.5);dy.x-=floor(dy.x+.5);
    k=textureGrad(uMap,t,dx,dy).rgb;k=mix(vec3(dot(k,vec3(.3,.59,.11))),k,uGrade.x)*uGrade.yzw;
    if(uLook==4){vec3 q3=vec3(dot(n,uAx),dot(n,uAy),lat)*2.;float wisp=uPix>120.?(fbm(q3*22.+fbm(q3*9.)*2.)-.47)*.3*smoothstep(120.,400.,uPix):0.,cl=smoothstep(.52,.8,fbm(q3*vec3(1.,1.,1.9)+fbm(q3*2.6)*.9)+wisp)*.85;
      float sea=smoothstep(.02,.12,k.b-k.r);vec3 hv=normalize(uSun-rd);float gl=max(dot(n,hv),0.);c+=vec3(1.,.93,.8)*(pow(gl,220.)*.09+pow(gl,40.)*.05)*sea*(1.-cl)*hit;k=mix(k,vec3(.95),cl);}
    c+=paint(k*day)*hit;a=hit;
  }else{c=k*day*hit;a=hit;}
  if(uLook==4||(uLook==3&&!uMapped))c+=(uLook==4?vec3(.3,.55,1.):uA)*exp(-max(0.,b-1.)*60.)*pow(1.-mu,2.)*max(0.,dot(normalize(n),uSun)+.25)*.7*smoothstep(3.,20.,uPix);
  if(uRing){float dn=dot(rd,uPole),t=dot(uC,uPole)/(abs(dn)<1e-5?1e-5:dn);vec3 v=rd*t-uC;float rr=length(v);
    if(t>0.&&rr>1.235&&rr<2.271&&(b>1.||t<tc-mu)){
      // C ring, B ring, Cassini Division, A ring with the Encke Gap: true distances from Saturn. The fine ringlets are drawn.
      float px=max(fwidth(rr),1e-5),fine=0.,am=.5;for(int i=0;i<5;i++){float fr=28.*exp2(float(i)*1.6);fine+=am*(n3(vec3(rr*fr,float(i)*7.,3.))-.5)*smoothstep(.6,.15,fr*px);am*=.8;}
      float e=max(px,.004),band=.16*smoothstep(1.235,1.25,rr);band=mix(band,.86,smoothstep(1.527-e,1.527+e,rr));band=mix(band,.13,smoothstep(1.951-e,1.951+e,rr));band=mix(band,.6,smoothstep(2.027-e,2.027+e,rr));
      band*=1.+fine*(rr>1.527&&rr<1.951?.75:.9);band*=1.-.9*smoothstep(.0035+px,.002,abs(rr-2.214))*min(1.,.004/px);band*=smoothstep(2.27+px*.5,2.268-px*.5,rr);
      float along=dot(v,uSun),off=length(v-uSun*along),sh=along<0.?mix(.05,1.,smoothstep(.985,1.015,off)):1.;band=clamp(band,0.,.96);
      c=mix(c,mix(vec3(.62,.56,.47),vec3(.9,.82,.67),smoothstep(.1,.8,band))*(.72+.5*fine)*sh,band);a=max(a,band);}}
  o=vec4(c,a);
}`;
export const LOOK = { star: 0, rock: 1, gas: 2, cloud: 3, earth: 4 };
