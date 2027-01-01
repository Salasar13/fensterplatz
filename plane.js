import * as T from "./lib/three-2.min.js";
function loft(rings, uvs, cap) {
  const n = rings[0].length, p = [], u = [], ix = [];
  rings.forEach((r, i) => r.forEach((q, j) => {
    p.push(...q), u.push(...uvs(i, j));
  }));
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < n - 1; j++) {
    const a = i * n + j, b = a + n;
    ix.push(a, b, a + 1, b, b + 1, a + 1);
  }
  if (cap)
    for (const i of cap) {
      const o = i * n, c = p.length / 3, m = [0, 0, 0];
      rings[i].forEach((q) => q.forEach((v, k) => m[k] += v / n)), p.push(...m), u.push(...uvs(i, 0));
      for (let j = 0; j < n - 1; j++) i ? ix.push(o + j, c, o + j + 1) : ix.push(o + j, o + j + 1, c);
    }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(p, 3)), g.setAttribute("uv", new T.Float32BufferAttribute(u, 2)), g.setIndex(ix), g.computeVertexNormals();
  const N = g.attributes.normal;
  for (let i = 0; i < rings.length; i++) {
    const a = i * n, b = a + n - 1, v = new T.Vector3(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)).normalize();
    N.setXYZ(a, v.x, v.y, v.z), N.setXYZ(b, v.x, v.y, v.z);
  }
  return g;
}
// Drawn in full-size units, stored at half size: the aircraft is about 300 px wide on screen.
function canvas(w, h, f) {
  const c = document.createElement("canvas"), x = c.getContext("2d");
  c.width = w / 2, c.height = h / 2, x.scale(0.5, 0.5), f(x, w, h);
  const t = new T.CanvasTexture(c);
  return t.colorSpace = T.SRGBColorSpace, t.anisotropy = 8, t.flipY = false, t;
}
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), K = 22, foil = (th, cam = 0.018) => {
  const o = [];
  for (let j = 0; j <= 2 * K; j++) {
    const a = j / K * Math.PI, x = (1 + Math.cos(a)) / 2, t = 5 * th * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4), c = cam * 4 * x * (1 - x);
    o.push([x, c + (j <= K ? t : -t)]);
  }
  return o;
}, surf = (secs, vertical) => {
  const s = secs.map((q) => ({ ...q, f: foil(q.t, vertical ? 0 : 0.018) })), span = secs.at(-1).s;
  return loft(s.map((q) => q.f.map(([x, y]) => vertical ? [y * q.c, q.s + (q.y || 0), q.z + x * q.c] : [q.s, (q.y || 0) + y * q.c + (0.5 - x) * q.c * (q.w || 0), q.z + x * q.c])), (i, j) => {
    const x = s[i].f[j][0];
    return [j <= K ? (1 - x) / 2 : (1 + x) / 2, secs[i].s / span];
  }, [s.length - 1]);
};
export function buildPlane() {
  const G = new T.Group(), white = "#f3f4f1", grey = "#c3cac7", line = "rgba(70,84,80,.50)", glass = "#0d1420", mat = (o) => new T.MeshPhysicalMaterial({ roughness: 0.34, metalness: 0, clearcoat: 0.8, clearcoatRoughness: 0.22, ...o }), add = (g, m, p) => {
    const o = new T.Mesh(g, m);
    return o.castShadow = o.receiveShadow = true, (p || G).add(o), o;
  }, R = 0.47, rings = [], zs = [], NS = 90, NA = 64;
  for (let i = 0; i <= NS; i++) {
    const a = i / NS;
    zs.push(-5 + 10 * (a < 0.25 ? a * a * 2.2 + 0 * a : a < 0.25 ? 0 : 0.1375 + (a - 0.25) * 1.15));
  }
  const prof = (z) => {
    const s = z + 5;
    let r = R, y = 0;
    if (s < 1.7) {
      const k = 1 - s / 1.7;
      r = R * Math.pow(Math.max(0, 1 - k * k), 0.56), y = -0.13 * k * k;
    }
    const u = clamp((z - 1.5) / 3.5);
    return r *= 1 - 0.86 * Math.pow(u, 1.65), y += 0.27 * Math.pow(u, 1.5), { r, y };
  };
  zs.forEach((z, i) => {
    const { r, y } = prof(z), q = [];
    for (let j = 0; j <= NA; j++) {
      const a = j / NA * Math.PI * 2;
      q.push([Math.sin(a) * r, y + Math.cos(a) * r * 1.04, z]);
    }
    rings.push(q);
  });
  const body = canvas(4096, 1024, (x, w, h) => {
    x.fillStyle = white, x.fillRect(0, 0, w, h);
    const X = (z) => (z + 5) / 10 * w, V = (d) => d / 360 * h;
    let g = x.createLinearGradient(0, V(118), 0, V(150));
    g.addColorStop(0, "rgba(0,0,0,0)"), g.addColorStop(1, grey), x.fillStyle = g, x.fillRect(0, V(118), w, V(124)), g = x.createLinearGradient(0, V(242), 0, V(210)), g.addColorStop(0, "rgba(0,0,0,0)"), g.addColorStop(1, grey), x.fillStyle = g, x.fillRect(0, V(180), w, V(62));
    const tail = (s) => {
      const g2 = x.createLinearGradient(X(2.1), 0, X(4.8), 0);
      g2.addColorStop(0, "#ff2e86"), g2.addColorStop(1, "#ff8a1f"), x.fillStyle = g2, x.beginPath(), x.moveTo(X(2.9), s > 0 ? 0 : h), x.bezierCurveTo(X(2.6), s > 0 ? V(60) : V(300), X(1.9), s > 0 ? V(112) : V(248), X(0.2), s > 0 ? V(122) : V(238)), x.bezierCurveTo(X(2.1), s > 0 ? V(122) : V(238), X(3.2), s > 0 ? V(118) : V(242), X(3.9), s > 0 ? 0 : h), x.fill();
    };
    tail(1), tail(-1), x.strokeStyle = line, x.lineWidth = 1.6;
    for (let z = -4.1; z < 4.6; z += 0.62)
      x.beginPath(), x.moveTo(X(z), 0), x.lineTo(X(z), h), x.stroke();
    for (const d of [38, 66, 104, 140, 220, 256, 294, 322])
      x.globalAlpha = 0.5, x.beginPath(), x.moveTo(X(-3.9), V(d)), x.lineTo(X(3.8), V(d)), x.stroke();
    x.globalAlpha = 1;
    for (const m of [1, -1]) {
      const D = (d) => m > 0 ? V(d) : h - V(d);
      for (let z = -3.75; z < 3.2; z += 0.082)
        [-3.3, -1.55, 0.95, 2.75].some((q) => Math.abs(z - q) < 0.11) || (x.fillStyle = glass, x.beginPath(), x.roundRect(X(z) - 7, D(80) - 13, 14, 26, 6), x.fill());
      x.lineWidth = 3;
      for (const z of [-3.3, -1.55, 0.95, 2.75])
        x.beginPath(), x.roundRect(X(z) - 24, D(84) - 60, 48, 112, 12), x.stroke();
      x.fillStyle = glass;
      for (const [a, b, c, d] of [[-4.6, -4.36, 16, 46], [-4.52, -4.27, 49, 66], [-4.38, -4.14, 68, 82]])
        x.beginPath(), x.moveTo(X(a), D(c + 2)), x.lineTo(X(b), D(c)), x.lineTo(X(b + 0.03), D(d)), x.lineTo(X(a + 0.04), D(d)), x.fill();
    }
  }), cabin = canvas(4096, 1024, (x, w, h) => {
    x.fillStyle = "#000", x.fillRect(0, 0, w, h), x.fillStyle = "#ffc27a";
    for (const m of [1, -1]) for (let z = -3.75; z < 3.2; z += 0.082)
      [-3.3, -1.55, 0.95, 2.75].some((q) => Math.abs(z - q) < 0.11) || x.fillRect((z + 5) / 10 * w - 7, (m > 0 ? 80 / 360 : 280 / 360) * h - 13, 14, 26);
  }), fus = mat({ map: body, emissive: 0xffffff, emissiveMap: cabin, emissiveIntensity: 0 });
  add(loft(rings, (i, j) => [(zs[i] + 5) / 10, j / NA], [0, NS]), fus);
  const metal = mat({ color: 11186867, metalness: 0.85, roughness: 0.28, clearcoat: 0 }), darkm = mat({ color: 1382431, metalness: 0.5, roughness: 0.5, clearcoat: 0 });
  {
    const { r, y } = prof(5), c = add(new T.CylinderGeometry(r * 0.72, r * 0.72, 0.05, 20), darkm);
    c.rotation.x = Math.PI / 2, c.position.set(0, y, 5);
  }
  {
    const f = add(new T.SphereGeometry(1, 40, 24), mat({ color: new T.Color(grey) }));
    f.scale.set(0.5, 0.24, 1.75), f.position.set(0, -0.34, 0.05);
  }
  const wingTex = canvas(1024, 2048, (x, w, h) => {
    x.fillStyle = "#dfe3e1", x.fillRect(0, 0, w, h);
    const U = (c) => (1 - c) / 2 * w, L = (c) => (1 + c) / 2 * w;
    x.fillStyle = "#b4bcbb", x.fillRect(U(0.085), 0, L(0.085) - U(0.085), h), x.strokeStyle = line, x.lineWidth = 3;
    const box = (a, b, s0, s1, fill) => {
      const X0 = U(b), X1 = U(a);
      fill && (x.fillStyle = fill, x.fillRect(X0, s0 * h, X1 - X0, (s1 - s0) * h)), x.strokeRect(X0, s0 * h, X1 - X0, (s1 - s0) * h);
    }, fl = "#d2d7d5", sp = "#e7eae8";
    box(0.74, 1, 0.11, 0.33, fl), box(0.74, 1, 0.335, 0.4, sp), box(0.72, 1, 0.405, 0.68, fl), box(0.7, 1, 0.69, 0.87, sp);
    for (let i = 0; i < 7; i++) box(0.6, 0.735, 0.15 + i * 0.075, 0.22 + i * 0.075, sp);
    for (let i = 0; i < 8; i++) box(0.09, 0.17, 0.12 + i * 0.1, 0.215 + i * 0.1);
    x.globalAlpha = 0.55, x.lineWidth = 2;
    for (const c of [0.28, 0.42, 0.56])
      x.beginPath(), x.moveTo(U(c), 0), x.lineTo(U(c), h), x.stroke();
    for (let s = 0.1; s < 1; s += 0.065)
      x.beginPath(), x.moveTo(U(0.58), s * h), x.lineTo(U(0.18), s * h), x.stroke();
    x.globalAlpha = 1;
    const g = x.createLinearGradient(0, h * 0.93, 0, h);
    g.addColorStop(0, "rgba(255,46,134,0)"), g.addColorStop(0.5, "#ff2e86"), g.addColorStop(1, "#ff8a1f"), x.fillStyle = g, x.fillRect(0, h * 0.93, w, h * 0.07);
  }), wm = mat({ map: wingTex, roughness: 0.42, clearcoat: 0.35 }), secs = [];
  for (let i = 0; i <= 34; i++) {
    const s = 0.15 + i / 34 * 4.95, k = clamp((s - 0.3) / 1.5), o = clamp((s - 1.8) / 2.6), tip = clamp((s - 4.35) / 0.75);
    let c = s < 1.8 ? 2.55 - 1 * k : 1.55 - 0.9 * o;
    c *= 1 - 0.72 * tip ** 1.6;
    const z = -1.45 + 0.66 * (s - 0.3) + 0.55 * tip ** 1.8;
    secs.push({ s, c, z, y: -0.235 + 0.085 * (s - 0.3) + 0.016 * s * s + 0.34 * tip ** 2.1, t: 0.135 - 0.045 * clamp(s / 4), w: 0.045 - 0.05 * clamp(s / 4.5) });
  }
  const wg = surf(secs), stab = mat({ map: canvas(512, 512, (x, w, h) => {
    x.fillStyle = "#e3e7e4", x.fillRect(0, 0, w, h), x.strokeStyle = line, x.lineWidth = 3, x.strokeRect(w * 0, h * 0.12, w * 0.15, h * 0.8), x.fillStyle = "#b4bcbb", x.fillRect(w * 0.46, 0, w * 0.08, h);
  }), roughness: 0.4 }), hs = [];
  for (let i = 0; i <= 14; i++) {
    const s = i / 14 * 1.85, o = s / 1.85;
    hs.push({ s, c: 1.18 - 0.72 * o - 0.16 * clamp((o - 0.85) / 0.15) ** 2, z: 3.25 + 0.7 * s, y: 0.2 + 0.13 * s, t: 0.1 });
  }
  const hg = surf(hs), nac = (() => {
    const V = (x, y) => new T.Vector2(x, y);
    return { out: new T.LatheGeometry([V(0.27, -0.62), V(0.315, -0.74), V(0.345, -0.76), V(0.375, -0.7), V(0.4, -0.45), V(0.405, -0.1), V(0.375, 0.35), V(0.325, 0.66), V(0.315, 0.655), V(0.345, 0.3), V(0.35, 0)], 56), lip: new T.LatheGeometry([V(0.285, -0.66), V(0.315, -0.755), V(0.345, -0.775), V(0.378, -0.715), V(0.392, -0.6)], 56), core: new T.LatheGeometry([V(0.24, 0.2), V(0.235, 0.66), V(0.19, 0.93), V(0.18, 0.925), V(0.2, 0.6)], 40), plug: new T.LatheGeometry([V(0.13, 0.55), V(0.125, 0.9), V(0.06, 1.1), V(0, 1.17)], 28) };
  })(), nm = mat({ map: canvas(1024, 256, (x, w, h) => {
    x.fillStyle = "#eceeeb", x.fillRect(0, 0, w, h), x.strokeStyle = line, x.lineWidth = 2;
    for (const v of [0.55, 0.68, 0.82])
      x.beginPath(), x.moveTo(0, v * h), x.lineTo(w, v * h), x.stroke();
    for (const u of [0.1, 0.35, 0.6, 0.85])
      x.beginPath(), x.moveTo(u * w, 0.3 * h), x.lineTo(u * w, h * 0.8), x.stroke();
  }), side: T.DoubleSide }), glow = new T.MeshBasicMaterial({ color: 0xff8a3a }), hot = mat({ color: 0x4a4038, metalness: 0.9, roughness: 0.4, clearcoat: 0, side: T.DoubleSide, emissive: 0xff5a1a, emissiveIntensity: 0.12 });
  for (const m of [1, -1]) {
    const W = new T.Group();
    W.scale.x = m, G.add(W), add(wg, wm, W), add(hg, stab, W);
    const e = new T.Group();
    e.position.set(1.66, -0.6, -0.95), W.add(e);
    for (const [g, mm] of [[nac.out, nm], [nac.lip, metal], [nac.core, hot], [nac.plug, darkm]]) {
      const o = add(g, mm, e);
      o.rotation.x = Math.PI / 2;
    }
    {
      const d = add(new T.RingGeometry(0.02, 0.345, 48), darkm, e);
      d.position.z = -0.35, d.rotation.y = Math.PI;
      const b = add(new T.RingGeometry(0.18, 0.345, 48), darkm, e);
      b.position.z = 0.12;
      const q = new T.Mesh(new T.RingGeometry(0.128, 0.185, 40), glow);
      q.position.z = 0.72, e.add(q);
    }
    add(loft([[-0.55, 0.37, 0.05], [-0.1, 0.52, 0.07], [0.5, 0.55, 0.07], [1.15, 0.5, 0.03]].map(([z, y, w]) => [[0, y, z], [w, y - 0.06, z], [w, y - 0.3, z], [0, y - 0.34, z], [-w, y - 0.3, z], [-w, y - 0.06, z], [0, y, z]]), (i, j) => [i / 3, j / 6], [0, 3]), mat({ color: new T.Color("#dfe3e1") }), W).position.set(1.66, -0.6, -0.95);
    for (const [s, l] of [[1.15, 0.62], [2.35, 0.56], [3.25, 0.44]]) {
      const i = Math.round((s - 0.15) / 4.95 * 34), q = secs[i], f = add(new T.SphereGeometry(1, 18, 14), mat({ color: new T.Color("#d3d9d6") }), W);
      f.scale.set(0.05, 0.075, l * 0.62), f.position.set(s, q.y - 0.055, q.z + q.c * 0.93), f.rotation.x = -0.06;
    }
  }
  const fin = [];
  for (let i = 0; i <= 16; i++) {
    const o = i / 16, s = o * 1.95;
    fin.push({ s, c: 1.62 - 0.92 * o - 0.14 * clamp((o - 0.88) / 0.12) ** 2 + 0.5 * (1 - clamp(o / 0.14)) ** 2, z: 2.72 + 0.8 * s - 0.5 * (1 - clamp(o / 0.14)) ** 2, y: 0.4, t: 0.095 });
  }
  const ft = canvas(512, 1024, (x, w, h) => {
    const g = x.createLinearGradient(0, h, 0, 0);
    g.addColorStop(0, "#ff9a2a"), g.addColorStop(0.45, "#ff4a5e"), g.addColorStop(1, "#ff2386"), x.fillStyle = g, x.fillRect(0, 0, w, h), x.globalAlpha = 0.3, x.fillStyle = "#fff";
    for (const f of [(u) => u, (u) => w - u])
      x.beginPath(), x.moveTo(f(0), h * 0.52), x.lineTo(f(w * 0.5), h * 0.18), x.lineTo(f(w * 0.5), h * 0.34), x.lineTo(f(0), h * 0.7), x.fill();
    x.globalAlpha = 1, x.strokeStyle = "rgba(90,8,50,.55)", x.lineWidth = 3;
    for (const f of [0, w * 0.85])
      x.strokeRect(f, h * 0.1, w * 0.15, h * 0.42), x.strokeRect(f, h * 0.52, w * 0.15, h * 0.4);
  });
  const fin3 = mat({ map: ft, emissive: 0xffffff, emissiveMap: ft, emissiveIntensity: 0.1, roughness: 0.3 });
  add(surf(fin, true), fin3);
  const spr = canvas(64, 64, (x) => {
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "#fff"), g.addColorStop(0.25, "rgba(255,255,255,.55)"), g.addColorStop(1, "rgba(255,255,255,0)"), x.fillStyle = g, x.fillRect(0, 0, 64, 64);
  }), lamp = (color, x, y, z) => {
    const o = new T.Sprite(new T.SpriteMaterial({ map: spr, color, blending: T.AdditiveBlending, depthWrite: false, transparent: true }));
    return o.position.set(x, y, z), G.add(o), o;
  };
  const t = secs.at(-2), port = lamp(0xff3040, -t.s, t.y + 0.03, t.z + 0.1), star = lamp(0x25e08a, t.s, t.y + 0.03, t.z + 0.1), rear = lamp(0xffffff, 0, prof(5).y, 5.05), beacon = lamp(0xff4030, 0, 0.56, -0.4);
  const strobes = [lamp(0xffffff, -t.s, t.y + 0.05, t.z + 0.35), lamp(0xffffff, t.s, t.y + 0.05, t.z + 0.35)];
  let night = -1;
  return {
    g: G,
    /** k: 0 day to 1 night. */
    light(k, time) {
      if (Math.abs(k - night) > 0.01) {
        night = k; fus.emissiveIntensity = k * 1.5; fin3.emissiveIntensity = 0.10 + 0.55 * k; hot.emissiveIntensity = 0.12 + 0.43 * k;
        port.scale.setScalar(0.34 + 0.4 * k); star.scale.setScalar(0.34 + 0.4 * k); rear.scale.setScalar(0.22 + 0.25 * k);
      }
      const b = time % 1.3, on = b < 0.07 || (b > 0.16 && b < 0.22) ? 1 : 0;
      for (const s of strobes) { s.material.opacity = on; s.scale.setScalar(0.3 + 0.5 * k); }
      beacon.material.opacity = Math.max(0, Math.sin(time * 4.2)) ** 6; beacon.scale.setScalar(0.3 + 0.4 * k);
    },
  };
}
