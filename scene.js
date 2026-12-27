// The view out of the window: earth, sky and aircraft, lit by the real position of the sun.
import * as T from './lib/three.min.js';
import { vec, latLon, dot, cross, add, mul, norm, angle, along, toward, sunVec } from './logic.js';

const FOV = 55, TAN = Math.tan(FOV * Math.PI / 360);

// Horizon light by sine of the sun's elevation. The page takes its ambient colours from the same table.
const LIGHT = [
  //  sin(el)  zenith     blue       glow       line       strength
  [-0.30, 0x050a20, 0x14307c, 0xd98f9c, 0xffd9cc, 0.85],
  [-0.08, 0x0a1540, 0x2a55b8, 0xf2946e, 0xffdcc4, 1.0],
  [0.05, 0x10265f, 0x3f78cc, 0xffb98a, 0xfff0dd, 1.05],
  [0.25, 0x143a80, 0x4a86d8, 0xbcd8ff, 0xffffff, 0.95],
];
function lightAt(e) {
  let i = LIGHT.findIndex(r => e < r[0]);
  if (i === 0) i = 1; if (i < 0) i = LIGHT.length - 1;
  const a = LIGHT[i - 1], b = LIGHT[i], k = Math.min(1, Math.max(0, (e - a[0]) / (b[0] - a[0])));
  const mix = n => new T.Color(a[n]).lerp(new T.Color(b[n]), k);
  return { zenith: mix(1), blue: mix(2), glow: mix(3), line: mix(4), power: a[5] + (b[5] - a[5]) * k };
}

const FRAG = `
precision highp float; precision highp int;
uniform sampler2D night, day; uniform vec3 C, R, U, F, sun, disc, zenith, blue, glow, line;
uniform vec2 tanv; uniform float time, px, power, reveal, shift; varying vec2 v;
const float PI = 3.14159265;
float hash(vec3 p){ uvec3 q = uvec3(ivec3(floor(p)) + 65536) * uvec3(1597334673u, 3812015801u, 2798796415u);
  uint n = (q.x ^ q.y ^ q.z) * 1597334673u; n ^= n >> 15; n *= 2246822519u; n ^= n >> 13; return float(n >> 8) / 16777216.; }
float noise(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); vec2 e = vec2(0,1);
  return mix(mix(mix(hash(i),hash(i+e.yxx),f.x),mix(hash(i+e.xyx),hash(i+e.yyx),f.x),f.y),
             mix(mix(hash(i+e.xxy),hash(i+e.yxy),f.x),mix(hash(i+e.xyy),hash(i+e.yyy),f.x),f.y),f.z); }
float fbm(vec3 p){ float s=0., a=.5; for(int i=0;i<4;i++){ s+=a*noise(p); p*=2.13; a*=.5; } return s; }
// City lights the texture is too coarse for: random points, as dense as the satellite brightness says.
float sparks(float lat, float lon, float scale, float dens, float foot){
  float row = floor(lat*scale); vec2 g = vec2(lon*cos(row/scale)*scale, lat*scale), id = floor(g);
  float r = hash(vec3(id, scale)), r2 = hash(vec3(id, scale+7.));
  vec2 d = fract(g) - vec2(.3+.4*r2, .3+.4*fract(r2*17.));
  float size = max(.10+.16*r2*r2, foot*scale*.7), lit = step(1.-dens, r);
  return lit * exp(-dot(d,d)/(size*size)) * (.55+.9*fract(r2*31.)) * (.85+.15*sin(time*(1.+3.*r2)+r2*60.)) * smoothstep(1.4,.3,foot*scale);
}
void main(){
  vec3 dir = normalize(F + R*(v.x-shift)*tanv.x + U*v.y*tanv.y);
  float b = dot(C,dir), c = dot(C,C)-1., q = b*b-c;
  vec3 up = normalize(C), flat_ = normalize(dir - up*dot(dir,up)), sunFlat = normalize(disc - up*dot(disc,up) + 1e-4);
  float side = .62 + .38*dot(flat_, sunFlat);
  // Low sun: the light gathers around it instead of ringing the whole horizon.
  float low = smoothstep(-.32,-.06,dot(up,sun))*smoothstep(.35,.05,dot(up,sun)), toSun = max(dot(flat_,sunFlat),0.), burn = low*pow(toSun,24.);
  vec3 col;
  if (q > 0. && b < 0.) {
    float t = -b - sqrt(q); vec3 P = C + dir*t;
    float lat = asin(clamp(P.z,-1.,1.)), lon = atan(P.y,P.x), graze = max(dot(-dir,P), .02);
    vec2 uv = vec2(lon/(2.*PI)+.5, lat/PI+.5);
    float foot = px*t/sqrt(graze), lod = log2(max(foot*4096./(2.*PI),1.));
    float mu = dot(P,sun), dayl = smoothstep(-.12,.13,mu);
    vec3 nt = textureLod(night,uv,lod).rgb, dt = textureLod(day,uv,lod).rgb;
    float L = smoothstep(.10,.62,nt.r), land = smoothstep(.45,.85,(dt.r+dt.g)/(2.*dt.b+.02)), ice = land*smoothstep(.5,.8,dt.b);
    float relief = mix(fbm(P*260.), fbm(P*1500.), .45*smoothstep(.0016,.0004,foot));
    vec3 dark = mix(vec3(.012,.036,.115), vec3(.062,.050,.074)+ice*.09, land)*mix(1., .55+.9*relief, land);
    float s = sparks(lat,lon,420.,min(.92,L*2.2+.012*land),foot) + sparks(lat,lon,1000.,min(.85,L*1.7+.010*land),foot)*.8 + sparks(lat,lon,2100.,min(.8,L*1.4+.006*land),foot)*.55;
    vec3 warm = mix(vec3(1.,.56,.22), vec3(1.,.86,.64), hash(vec3(floor(vec2(lon,lat)*900.),3.)));
    vec3 nightCol = dark + warm*(s*1.7 + L*L*.34);
    vec3 sea = mix(vec3(.022,.115,.30), dt*vec3(.8,1.05,1.1), .55), ground = pow(dt, vec3(.80))*vec3(1.05,1.02,.98)*(.42+1.16*relief);
    vec3 dayCol = mix(sea, ground, land)*(.45+.75*max(mu,0.));
    dayCol += (1.-land)*vec3(1.,.86,.66)*pow(max(dot(reflect(dir,P),sun),0.),90.)*.8;
    col = mix(nightCol, dayCol, dayl);
    float cl = smoothstep(.54,.82, fbm(P*34.+vec3(time*.004,0.,0.)))*(.55+.45*relief);
    col = mix(col, mix(vec3(.05,.055,.10), vec3(.85,.90,1.), dayl), cl*mix(.30,.60,dayl));
    float haze = exp(-dot(-dir,P)*6.5);
    col = mix(col, mix(blue*.35, glow, haze*haze)*power*side + vec3(1.,.50,.20)*burn*haze*.9, haze*.80);
    col += vec3(1.,.55,.26)*(1.-land)*low*pow(toSun,260.)*(.25+1.1*relief)*smoothstep(.75,.15,graze)*.55; // sun path on the water
  } else {
    // Height of the closest approach above the surface, in atmosphere thicknesses.
    float h = (length(C - dir*b) - 1.) / .010; if (b > 0.) h = 40.;
    col = line*exp(-h*1.7)*1.05 + glow*exp(-h*.62)*.62;
    col = col*power*side + blue*exp(-h*.115)*1.0*power*(.6+.4*side) + zenith*(.35+.65*exp(-h*.05));
    float ember = low*(.30+.70*pow(toSun,10.));
    col = mix(col, col*vec3(1.10,.62,.42), ember*exp(-h*.06)) + (vec3(1.,.40,.12)*exp(-h*.13)*.80 + vec3(1.,.72,.40)*exp(-h*.6)*.5)*burn + vec3(.85,.22,.24)*exp(-h*.045)*.16*ember;
    float sd = distance(dir, disc), edge = smoothstep(0.,.9,h);
    col += edge*(mix(line, vec3(1.,.80,.50), low)*smoothstep(.030,.024,sd)*2.6 + mix(mix(glow,line,.4), vec3(1.,.55,.24), low)*(exp(-sd*20.)*.75 + exp(-sd*6.)*.28));
    vec3 g = dir*170.; float r = hash(g); vec3 d = fract(g)-.5;
    float day0 = smoothstep(-.12,.1,dot(up,sun));
    col += step(.9965,r)*exp(-dot(d,d)*26.)*(.6+.4*sin(time*1.7+r*9e3))*smoothstep(1.,9.,h)*(1.-day0);
  }
  col = 1.-exp(-col*1.25);
  col += (hash(vec3(gl_FragCoord.xy,time*60.))-.5)/255.;
  gl_FragColor = vec4(col*reveal, 1.);
}`;

function buildPlane() {
  const g = new T.Group();
  const skin = new T.MeshStandardMaterial({ color: 0xe9ebf4, roughness: 0.42, metalness: 0.15 });
  const accent = new T.MeshStandardMaterial({ color: 0xff7a35, roughness: 0.5, emissive: 0x5a1c06 });
  const metal = new T.MeshStandardMaterial({ color: 0xaab0c4, roughness: 0.35, metalness: 0.5 });
  const mesh = (geo, mat, x = 0, y = 0, z = 0) => { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m; };
  // Nose points to -z.
  const prof = [[0, -3.1], [.09, -3.06], [.19, -2.92], [.27, -2.68], [.315, -2.3], [.32, -1.6], [.32, 1.1], [.29, 1.7], [.22, 2.3], [.12, 2.85], [.05, 3.1], [0, 3.14]];
  mesh(new T.LatheGeometry(prof.map(p => new T.Vector2(p[0], p[1])), 40).rotateX(Math.PI / 2), skin);
  const slab = (pts, depth) => new T.ExtrudeGeometry(new T.Shape(pts.map(p => new T.Vector2(...p))), { depth, bevelEnabled: true, bevelSize: .02, bevelThickness: .02, bevelSegments: 2 });
  for (const s of [-1, 1]) {
    const wing = mesh(slab([[0, -.95], [.32, -.8], [3.1, .72], [3.15, .98], [1.15, .42], [.3, .5], [0, .55]], .035).rotateX(Math.PI / 2), skin, .12 * s, -.1, 0);
    wing.scale.x = s; wing.rotation.z = .10 * s;
    const tail = mesh(slab([[0, 0], [1.15, .55], [1.18, .78], [0, .55]], .02).rotateX(Math.PI / 2), skin, .06 * s, .1, 2.3);
    tail.scale.x = s; tail.rotation.z = .08 * s;
    const eng = mesh(new T.CylinderGeometry(.155, .115, .72, 24).rotateX(-Math.PI / 2), metal, 1.08 * s, -.2, -.52);
    eng.scale.y = 1;
  }
  skin.side = T.DoubleSide; // the mirrored wing has flipped faces
  mesh(slab([[0, 0], [.72, 1.0], [1.0, 1.0], [.86, 0]], .025).rotateY(-Math.PI / 2), accent, .012, .16, 2.1);

  const windows = new T.InstancedMesh(new T.SphereGeometry(.018, 6, 6), new T.MeshBasicMaterial({ color: 0xffd9a0 }), 64);
  for (let i = 0; i < 64; i++) windows.setMatrixAt(i, new T.Matrix4().makeTranslation((i % 2 ? 1 : -1) * .305, .10, -2.05 + (i >> 1) * .115));
  g.add(windows);

  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), rg = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  rg.addColorStop(0, '#fff'); rg.addColorStop(.18, 'rgba(255,255,255,.75)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = rg; x.fillRect(0, 0, 64, 64);
  const dotTex = new T.CanvasTexture(c);
  const lamp = (color, size, px, py, pz) => {
    const s = new T.Sprite(new T.SpriteMaterial({ map: dotTex, color, blending: T.AdditiveBlending, depthWrite: false, transparent: true }));
    s.scale.setScalar(size); s.position.set(px, py, pz); g.add(s); return s;
  };
  lamp(0xff2d3f, .34, -3.24, .24, .85); lamp(0x2dff8f, .34, 3.24, .24, .85);
  const strobe = [lamp(0xffffff, .42, -3.2, .24, .95), lamp(0xffffff, .42, 3.2, .24, .95)], beacon = lamp(0xff4030, .4, 0, .36, .2);

  const trail = new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, uniforms: { k: { value: 1 } },
    vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec2 u; uniform float k; void main(){ float e=1.-abs(u.x*2.-1.); float a=smoothstep(0.,.9,e)*smoothstep(1.,.93,u.y)*pow(u.y,1.6); gl_FragColor=vec4(vec3(1.,.92,.88)*a*.5*k,1.); }',
  });
  for (const s of [-1, 1]) mesh(new T.PlaneGeometry(.26, 11).rotateX(-Math.PI / 2), trail, 1.08 * s, -.2, 5.4);
  return { g, strobe, beacon, trail };
}

export function createScene(canvas, { onLight }) {
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.autoClear = false;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const tex = (url, unit) => { const t = new T.TextureLoader().load(url, () => { ready |= unit; }); t.wrapS = T.RepeatWrapping; t.minFilter = T.LinearMipmapLinearFilter; return t; };
  let ready = 0;
  const col = () => ({ value: new T.Color() }), v3 = () => ({ value: new T.Vector3() });
  const u = {
    night: { value: tex('lib/earth-night.jpg', 1) }, day: { value: tex('lib/earth-day.jpg', 2) },
    C: v3(), R: v3(), U: v3(), F: v3(), sun: v3(), disc: v3(), zenith: col(), blue: col(), glow: col(), line: col(),
    tanv: { value: new T.Vector2() }, time: { value: 0 }, px: { value: 0 }, power: { value: 1 }, reveal: { value: 0 }, shift: { value: 0 },
  };
  const bg = new T.Scene(), flatCam = new T.Camera();
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ uniforms: u, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 v; void main(){ v=position.xy; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: FRAG }));
  quad.frustumCulled = false; bg.add(quad);

  const fg = new T.Scene(), cam = new T.PerspectiveCamera(FOV, 1, .1, 100), plane = buildPlane();
  const hemi = new T.HemisphereLight(0xffffff, 0x20243c, 1), key = new T.DirectionalLight(0xffffff, 1), rim = new T.DirectionalLight(0xffffff, 1);
  key.position.set(-3, 4, -5); rim.position.set(4, 2, 1); fg.add(hemi, key, rim, plane.g);

  // want = where the camera should go, cur = where it is; every frame closes part of the gap.
  const want = { p: vec(48, 9), f: toward(vec(48, 9), vec(60, 20)), h: .2, yh: .5, back: .1, show: 0, side: 0, py: .62, sun: sunVec(Date.now()) };
  let cur = structuredClone(want), yaw = -.115, yawV = 0, drag = null, dest = null, w = 1, h = 1, last = 0, bare = false, slow = 0, ratio = Math.min(devicePixelRatio || 1, 1.75), basis = null, lightKey = '';

  function resize() {
    w = canvas.clientWidth || innerWidth; h = canvas.clientHeight || innerHeight;
    renderer.setPixelRatio(ratio); renderer.setSize(w, h, false);
    cam.aspect = w / h; cam.updateProjectionMatrix();
    u.tanv.value.set(TAN * w / h, TAN); u.px.value = 2 * TAN / (h * renderer.getPixelRatio());
  }
  addEventListener('resize', resize); resize();

  function camera(time) {
    const yawNow = yaw + (calm.matches ? 0 : Math.sin(time * .13) * .025);
    const C1 = norm(add(cur.p, cur.f, -cur.back)), Cv = mul(C1, 1 + cur.h);
    const f0 = norm(add(cur.f, C1, -dot(cur.f, C1))), r0 = cross(f0, C1);
    const f = norm(add(mul(f0, Math.cos(yawNow)), r0, Math.sin(yawNow)));
    const dip = Math.acos(1 / (1 + cur.h)), pitch = dip + Math.atan((1 - 2 * cur.yh) * TAN);
    const F = add(mul(f, Math.cos(pitch)), C1, -Math.sin(pitch)), R = cross(f, C1), U = cross(R, F);
    return { C: Cv, C1, F, R, U, f, dip, pitch, yaw: yawNow };
  }
  const project = (b, P) => { const d = add(P, b.C, -1), z = dot(d, b.F); return { x: (dot(d, b.R) / z / (TAN * w / h) * .5 + .5 + cur.side * .5) * w, y: (.5 - dot(d, b.U) / z / TAN * .5) * h, z }; };

  /** Screen points for the dashed route: aircraft nose, and destination or the last visible point towards it. */
  function route() {
    if (!dest || cur.show < .5 || !basis) return null;
    const lim = 1 / (1 + cur.h), left = angle(cur.p, dest);
    let a = Math.max(left, .05);
    while (a > .05 && dot(along(cur.p, dest, a), basis.C1) < lim + .02) { a -= .004; }
    const e = project(basis, along(cur.p, dest, a));
    const n = new T.Vector3(0, .05, -3.3).applyMatrix4(plane.g.matrixWorld).project(cam);
    return { from: [(n.x * .5 + .5) * w, (.5 - n.y * .5) * h], to: [e.x, e.y], k: Math.min(1, (cur.show - .5) * 2) };
  }

  /** Where the sun is drawn. Its height over the horizon is real; its direction is drawn towards the view, so that rise and set are seen on any course. */
  function disc(b, sun) {
    const az = Math.atan2(dot(sun, b.R), dot(sun, b.f)), el = Math.asin(dot(cur.p, sun)) - b.dip, a = Math.sin(az) * .13;
    return add(mul(add(mul(b.f, Math.cos(a)), b.R, Math.sin(a)), Math.cos(el)), b.C1, Math.sin(el));
  }

  let onRoute = () => {};
  function frame(ms) {
    requestAnimationFrame(frame);
    if (document.hidden || ms - last < (calm.matches ? 900 : 30)) return;
    // Slow GPU: render fewer pixels until frames are quick enough.
    if (last && !calm.matches && ms - last < 1000) { slow = ms - last > 55 ? slow + 1 : Math.max(0, slow - 1); if (slow > 8 && ratio > .5) { ratio *= .75; slow = 0; resize(); } }
    const dt = Math.min(.2, (ms - last) / 1000), k = calm.matches ? 1 : 1 - Math.exp(-dt * 2.4), time = calm.matches ? 0 : ms / 1000; last = ms;
    cur.p = norm(add(mul(cur.p, 1 - k), want.p, k)); cur.f = norm(add(mul(cur.f, 1 - k), want.f, k)); cur.sun = norm(add(mul(cur.sun, 1 - k), want.sun, k));
    for (const n of ['h', 'yh', 'back', 'show', 'side', 'py']) cur[n] += (want[n] - cur[n]) * k;
    if (!drag) { yawV += ((-.115 - yaw) * 14 - yawV * 5) * dt; yaw += yawV * dt; }
    if (ready === 3) u.reveal.value += (1 - u.reveal.value) * (calm.matches ? 1 : k);

    const b = basis = camera(time), sun = cur.sun, e = dot(cur.p, sun), L = lightAt(e);
    for (const n of ['C', 'R', 'U', 'F']) u[n].value.set(...b[n]);
    u.sun.value.set(...sun); u.disc.value.set(...disc(b, sun)); u.shift.value = cur.side; u.time.value = time % 600; u.power.value = L.power;
    for (const n of ['zenith', 'blue', 'glow', 'line']) u[n].value.copy(L[n]).convertLinearToSRGB();
    const lk = e.toFixed(2); if (lk !== lightKey) { lightKey = lk; onLight(L, e); }

    renderer.clear();
    if (!bare) renderer.render(bg, flatCam);
    if (cur.show > .02) {
      const s = 1 - cur.show, D = 11 + s * s * 14, bob = Math.sin(time * .7) * .03;
      const scale = Math.min(.62, .3 + .28 * w / h);
      plane.g.position.set((cur.side * w / h) * TAN * D - s * 3, (1 - 2 * cur.py) * TAN * D + bob - s * 6, -D);
      plane.g.scale.setScalar(scale * 1.2);
      plane.g.rotation.order = 'XYZ';
      plane.g.rotation.set(b.pitch + .24, b.yaw * 1.6 - .28, Math.sin(time * .43) * .035 + yawV * .35);
      hemi.color.copy(L.blue).lerp(new T.Color(0xffffff), .35 + .4 * Math.max(0, e)); hemi.intensity = 2.1 + 1.6 * Math.max(0, e + .1);
      key.color.copy(L.line); key.intensity = 2.6 * L.power + 1.2 * Math.max(0, e); rim.color.copy(L.glow); rim.intensity = 1.6;
      const blink = time % 1.3; plane.strobe.forEach(o => { o.material.opacity = blink < .07 || (blink > .16 && blink < .22) ? 1 : 0; });
      plane.beacon.material.opacity = Math.max(0, Math.sin(time * 4.2)) ** 6 * .9;
      plane.trail.uniforms.k.value = cur.show * (.75 + .25 * Math.max(0, e + .3));
      renderer.clearDepth(); renderer.render(fg, cam);
    }
    onRoute(route());
  }
  requestAnimationFrame(frame);

  return {
    /** pos/to are unit vectors. ms sets the sun. mode 'cruise' = behind the aircraft, 'ground' = high above a place. */
    look({ p, to, mode, wide, ms = Date.now() }) {
      const cruise = mode === 'cruise';
      const f = to && angle(p, to) > .002 ? toward(p, to) : toward(p, norm(add(p, [0, 0, .5])));
      Object.assign(want, { p, f, sun: sunVec(ms), show: cruise ? 1 : 0, h: cruise ? .085 : .17, back: cruise ? .13 : .22, side: wide ? .3 : 0, py: cruise ? (wide ? .56 : .47) : .7 });
      dest = cruise ? to : null;
    },
    /** Horizon height as a share of the screen; the page moves it while scrolling. */
    horizon(y) { want.yh = y; },
    drag(dx) { if (dx === null) { drag = null; return; } drag = true; const y = Math.max(-.75, Math.min(.45, yaw - dx * .004)); yawV = (y - yaw) * 12; yaw = y; },
    bare(on) { bare = on; }, onRoute(fn) { onRoute = fn; },
    here: () => latLon(cur.p),
  };
}
