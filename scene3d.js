const SECTIONS = ['home', 'about', 'skills', 'missions', 'quests', 'achievements', 'contact'];
const MOODS = ['#07060f', '#4a1c10', '#0f1923', '#3a1048', '#3d4c50', '#17489c', '#3f7ccc'];
const HORIZON = ['#3a1470', '#ff8436', '#8c2a38', '#ff6f91', '#d8cfa4', '#8adcff', '#cfe8ff'];
const STARS = [1, .2, .25, .5, 0, .25, 0];
const NEON = [['#00f0ff', '#ff2bd6'], ['#ff7a2e', '#e2321e'], ['#ff4d5a', '#3fe0c5'], ['#ff5fa8', '#ff9a4a'], ['#f0b23a', '#4aa8ff'], ['#38b6ff', '#b04dff'], ['#8fe35a', '#ffd24a']];
const GROUND = ['#000000', '#8a3d16', '#1b2530', '#5a1a5c', '#4f5a26', '#2f8a3c', '#2c5c1e'];
const GRID = [1, .02, .4, .45, .04, .08, 0];
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = v => { v = clamp(v); return v * v * (3 - 2 * v); };
const GAP = 40, DEPTH = 10, FOV = 50;

export async function createScene({ canvas, lite, calm, alive, skills, hots, onExplode, onSkill, onDevice }) {
  const bloomOn = !lite && matchMedia('(hover: hover) and (pointer: fine)').matches;
  const [T, { OrbitControls }, { RoomEnvironment }, { mergeGeometries }] = await Promise.all([
    import('three'),
    import('three/addons/controls/OrbitControls.js'),
    import('three/addons/environments/RoomEnvironment.js'),
    import('three/addons/utils/BufferGeometryUtils.js')
  ]);
  // On phones the scene is built in short slices, so taps, scrolling and sound keep working while it loads.
  let slice = performance.now();
  const breathe = async () => {
    if (lite && performance.now() - slice > 8) {
      await new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
      slice = performance.now();
    }
  };
  const post = bloomOn ? await Promise.all([
    import('three/addons/postprocessing/EffectComposer.js'),
    import('three/addons/postprocessing/RenderPass.js'),
    import('three/addons/postprocessing/UnrealBloomPass.js'),
    import('three/addons/postprocessing/OutputPass.js')
  ]) : null;
  await document.fonts.load('700 28px Rajdhani').catch(() => {});
  if (!alive()) throw new Error('cancelled');

  const root = document.documentElement, $ = s => document.querySelector(s);
  const renderer = new T.WebGLRenderer({ canvas, antialias: !post, powerPreference: 'high-performance' });
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.localClippingEnabled = true;
  renderer.debug.checkShaderErrors = !lite;
  const scene = new T.Scene();
  scene.background = new T.Color(MOODS[0]);
  scene.fog = new T.FogExp2(MOODS[0], .018);
  const cam = new T.PerspectiveCamera(FOV, 1, .1, 300);
  scene.add(cam);

  const pmrem = new T.PMREMGenerator(renderer), room = new RoomEnvironment(renderer);
  const envRT = pmrem.fromScene(room, .04);
  scene.environment = envRT.texture;
  pmrem.dispose();
  const key = new T.DirectionalLight(0xffffff, 1.6);
  key.position.set(3, 6, 4);
  const cy = new T.PointLight(0x00f0ff, 60, 40), mg = new T.PointLight(0xff2bd6, 60, 40);
  cy.position.set(-6, 2, -5);
  mg.position.set(8, -2, -6);
  cam.add(key, key.target, cy, mg);
  key.target.position.set(0, 0, -DEPTH);

  /* ---------- Headset ---------- */
  const cut = new T.Plane(new T.Vector3(0, -1, 0), 1e4), cutInv = new T.Plane(new T.Vector3(0, 1, 0), -1e4);
  const wire = new T.LineBasicMaterial({ color: 0x00f0ff, transparent: true, opacity: .75, clippingPlanes: [cutInv], fog: false });
  const wires = [];
  // Clearcoat and iridescence are costly per pixel, so phones get the standard material.
  const phys = o => {
    if (!lite) return new T.MeshPhysicalMaterial({ clippingPlanes: [cut], fog: false, ...o });
    const { clearcoat, clearcoatRoughness, iridescence, ...base } = o;
    return new T.MeshStandardMaterial({ clippingPlanes: [cut], fog: false, ...base });
  };
  const glow = (r, g, b) => new T.MeshBasicMaterial({ color: new T.Color(r, g, b), clippingPlanes: [cut], fog: false });
  const M = {
    body: phys({ color: 0x15151f, roughness: .5, metalness: .15, clearcoat: 1, clearcoatRoughness: .22 }),
    gloss: phys({ color: 0x05060c, roughness: .06, metalness: .5, clearcoat: 1 }),
    glass: phys({ color: 0x1b2c66, roughness: .04, metalness: .7, clearcoat: 1, iridescence: 1 }),
    foam: phys({ color: 0x8d8d9a, roughness: 1 }),
    strap: phys({ color: 0x2b2b38, roughness: .85 }),
    grey: phys({ color: 0x4a4a5c, roughness: .4, metalness: .6 }),
    visor: phys({ color: 0x04050a, roughness: .08, metalness: .6, clearcoat: 1, iridescence: .6 }),
    strip: glow(0, 1.9, 2.1),
    ring: glow(0, 1.6, 1.8)
  };
  M.visor.onBeforeCompile = s => {
    s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      float fr = pow(1. - abs(dot(normalize(vViewPosition), normal)), 2.2);
      vec3 grad = mix(vec3(0., .8, 1.), vec3(1., .08, .65), .5 + .5 * sin(vViewPosition.x * 1.1 + vViewPosition.y));
      totalEmissiveRadiance += grad * (fr * 1.3 + .035);`);
  };

  const outline = (P, w, h, r) => {
    const x = w / 2, y = h / 2, p = new P();
    p.moveTo(-x + r, -y); p.lineTo(x - r, -y); p.quadraticCurveTo(x, -y, x, -y + r);
    p.lineTo(x, y - r); p.quadraticCurveTo(x, y, x - r, y); p.lineTo(-x + r, y);
    p.quadraticCurveTo(-x, y, -x, y - r); p.lineTo(-x, -y + r); p.quadraticCurveTo(-x, -y, -x + r, -y);
    return p;
  };
  const block = (w, h, r, depth, bevel, hole) => {
    const s = outline(T.Shape, w, h, r);
    if (hole) s.holes.push(outline(T.Path, ...hole));
    const g = new T.ExtrudeGeometry(s, {
      depth, curveSegments: lite ? 8 : 18, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel * 1.1, bevelSegments: lite ? 3 : 6
    });
    return g.center();
  };
  const mesh = (geo, mat, parent, x = 0, y = 0, z = 0, rx = 0) => {
    const m = new T.Mesh(geo, mat), w = new T.LineSegments(new T.EdgesGeometry(geo, 28), wire);
    m.position.set(x, y, z);
    m.rotation.x = rx;
    m.add(w);
    wires.push(w);
    parent.add(m);
    return m;
  };

  const headset = new T.Group(), parts = [];
  headset.position.set(0, 0, -DEPTH);
  cam.add(headset);
  const devices = [0, 1, 2].map(i => { const d = new T.Group(); d.visible = !i; headset.add(d); return d; });
  let dev = devices[0];
  const part = (dx, dy, dz, x = 0, y = 0, z = 0) => {
    const g = new T.Group();
    g.userData = { home: new T.Vector3(x, y, z), out: new T.Vector3(dx, dy, dz) };
    g.position.copy(g.userData.home);
    dev.add(g);
    parts.push(g);
    return g;
  };
  const Q = Math.PI / 2;
  mesh(block(2.9, 1.35, .55, .7, .14), M.body, part(0, 0, 0));
  mesh(block(3.24, 1.69, .72, .05, 0, [3.1, 1.55, .66]), M.strip, part(0, 0, .35), 0, 0, .2);
  await breathe();
  const visor = part(0, 0, .9);
  mesh(block(2.45, .95, .4, .05, .05), M.visor, visor, 0, 0, .54);
  const cams = part(0, 0, 1.6);
  const barrel = new T.CylinderGeometry(.14, .15, .09, 24), bulb = new T.SphereGeometry(.095, 20, 12), rim = new T.TorusGeometry(.14, .014, 8, 28), dot = new T.SphereGeometry(.026, 8, 8);
  [[-1, .3], [1, .3], [-1, -.3], [1, -.3]].forEach(([x, y]) => {
    mesh(barrel, M.gloss, cams, x, y, .63, Q);
    mesh(bulb, M.glass, cams, x, y, .65);
    mesh(rim, M.grey, cams, x, y, .68);
  });
  [[-.28, .36], [.28, .36], [0, -.36]].forEach(([x, y]) => mesh(dot, M.grey, cams, x, y, .61));
  await breathe();
  const eyes = part(0, 0, -1.1);
  [-.58, .58].forEach(x => {
    mesh(new T.CylinderGeometry(.42, .46, .2, 32), M.gloss, eyes, x, 0, -.58, Q);
    mesh(new T.CylinderGeometry(.36, .36, .04, 32), M.glass, eyes, x, 0, -.69, Q);
  });
  mesh(block(2.55, 1.1, .5, .3, .13, [2.15, .74, .34]), M.foam, part(0, 0, -2), 0, 0, -.78);
  await breathe();
  const strap = part(0, .1, -2.8);
  const tube = (pts, r) => new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p => new T.Vector3(...p))), lite ? 32 : 64, r, 8);
  mesh(tube([[-1.55, 0, -.2], [-1.72, .03, -1.1], [-1.2, .1, -2.4], [0, .14, -3], [1.2, .1, -2.4], [1.72, .03, -1.1], [1.55, 0, -.2]], .1), M.strap, strap);
  mesh(tube([[0, .78, -.2], [0, 1.25, -1.1], [0, 1.05, -2.3], [0, .16, -3]], .075), M.strap, strap);
  await breathe();
  const pads = [-1, 1].map(s => {
    const g = part(s * .9, -.35, .3, s * 2.5, -.7, .5);
    g.rotation.set(.15, -s * .25, s * -.12);
    mesh(new T.TorusGeometry(.4, .045, 12, lite ? 28 : 48), M.ring, g, 0, .32, 0, -.9);
    mesh(new T.CapsuleGeometry(.15, .55, 6, 16), M.body, g, 0, -.38, -.1, .35);
    mesh(new T.CylinderGeometry(.27, .24, .16, 28), M.gloss, g, 0, .05, .02, .25);
    mesh(new T.CylinderGeometry(.05, .06, .1, 14), M.grey, g, -.07 * s, .17, .02, .25);
    mesh(new T.CylinderGeometry(.09, .08, .035, 18), M.strap, g, -.07 * s, .23, .035, .25);
    [[.1, .1], [.13, -.06]].forEach(([x, z]) => mesh(new T.CylinderGeometry(.035, .035, .04, 12), M.grey, g, x * s, .14, z, .25));
    return g;
  });

  /* ---------- PC and phone ---------- */
  const screenArt = (w, h, phone) => {
    const c = document.createElement('canvas'), g = c.getContext('2d'), hz = h * .58;
    c.width = w; c.height = h;
    const sky = g.createLinearGradient(0, 0, 0, hz);
    sky.addColorStop(0, '#0a0726'); sky.addColorStop(1, '#7a1f8f');
    g.fillStyle = sky; g.fillRect(0, 0, w, hz);
    const r = Math.min(w, h) * .24, sun = g.createLinearGradient(0, hz - r * 1.5, 0, hz);
    sun.addColorStop(0, '#ffb800'); sun.addColorStop(1, '#ff2bd6');
    g.fillStyle = sun; g.beginPath(); g.arc(w / 2, hz - r * .45, r, 0, 7); g.fill();
    g.fillStyle = '#120a33';
    for (let x = 0; x < w; x += w / 14) { const b = h * (.06 + .13 * Math.abs(Math.sin(x * 12.9))); if (Math.abs(x - w / 2) > r * .8) g.fillRect(x, hz - b, w / 14 - 3, b); }
    g.fillStyle = '#0a0620'; g.fillRect(0, hz, w, h - hz);
    g.strokeStyle = '#00d5ff'; g.lineWidth = 2; g.beginPath();
    for (let i = -14; i <= 14; i++) { g.moveTo(w / 2 + i * w * .04, hz); g.lineTo(w / 2 + i * w * .22, h); }
    for (let i = 0; i < 9; i++) { const y = hz + (h - hz) * (i / 9) ** 2; g.moveTo(0, y); g.lineTo(w, y); }
    g.stroke();
    const u = Math.min(w, h) / 100;
    g.lineWidth = u;
    g.fillStyle = '#b6ff3b'; g.fillRect(6 * u, 7 * u, 30 * u, 3 * u);
    g.fillStyle = '#ff2bd6'; g.fillRect(6 * u, 12 * u, 20 * u, 3 * u);
    g.strokeStyle = '#e8e6ff';
    g.beginPath(); g.arc(w - 14 * u, 15 * u, 8 * u, 0, 7); g.stroke();
    if (phone) {
      g.beginPath(); g.arc(24 * u, h - 30 * u, 14 * u, 0, 7); g.stroke();
      g.fillStyle = 'rgba(232,230,255,.75)'; g.beginPath(); g.arc(27 * u, h - 33 * u, 6 * u, 0, 7); g.fill();
      [[78, 24, '#00f0ff'], [62, 40, '#ffb800'], [84, 46, '#ff2bd6']].forEach(([x, y, f]) => { g.fillStyle = f; g.beginPath(); g.arc(x * u, h - y * u, 6.5 * u, 0, 7); g.fill(); });
    } else {
      g.beginPath();
      [[-1, 0], [1, 0], [0, -1], [0, 1]].forEach(([x, y]) => { g.moveTo(w / 2 + x * 2 * u, h / 2 + y * 2 * u); g.lineTo(w / 2 + x * 6 * u, h / 2 + y * 6 * u); });
      g.stroke();
    }
    const map = new T.CanvasTexture(c);
    map.colorSpace = T.SRGBColorSpace;
    return new T.MeshBasicMaterial({ map, clippingPlanes: [cut], fog: false, toneMapped: false });
  };
  await breathe();
  dev = devices[1];
  mesh(block(2.95, 1.75, .1, .1, .04), M.body, part(0, 0, 0, -.55, .45, 0));
  mesh(new T.PlaneGeometry(2.86, 1.61), screenArt(1024, 576, false), part(0, 0, .9, -.55, .47, .1));
  const stand = part(0, 0, -1, -.55, 0, 0);
  mesh(new T.CylinderGeometry(.09, .11, 1.1, 18), M.grey, stand, 0, -.75, -.14);
  mesh(new T.CylinderGeometry(.62, .66, .06, 36), M.body, stand, 0, -1.29, -.05);
  const board = part(0, -.25, 1.1, -.65, -1.27, 1.05);
  mesh(block(2, .66, .07, .06, .02), M.body, board, 0, 0, 0, -Q);
  const cap = new T.BoxGeometry(.115, .05, .1);
  const caps = new T.InstancedMesh(cap, M.grey, 60), at = new T.Matrix4();
  for (let i = 0; i < 60; i++) caps.setMatrixAt(i, at.makeTranslation(-.9 + i % 15 * .1286, .07, -.21 + Math.floor(i / 15) * .14));
  board.add(caps);
  mesh(new T.BoxGeometry(2.02, .015, .7), M.ring, board, 0, -.045, 0);
  const rat = mesh(new T.SphereGeometry(.17, 20, 14), M.body, part(.4, -.25, 1.1, .75, -1.27, 1.05));
  rat.scale.set(.75, .5, 1.2);
  await breathe();
  const tower = part(1.1, 0, 0, 1.75, -.12, -.1);
  mesh(new T.BoxGeometry(.86, 2.35, 1.5), M.body, tower);
  const fans = part(1.1, 0, .9, 1.75, -.12, -.1);
  [-.72, 0, .72].forEach(y => {
    mesh(new T.TorusGeometry(.27, .03, 10, 36), M.ring, fans, 0, y, .77);
    mesh(new T.CylinderGeometry(.07, .07, .04, 18), M.grey, fans, 0, y, .77, Q);
    for (let k = 0; k < 3; k++) mesh(new T.BoxGeometry(.44, .05, .015), M.grey, fans, 0, y, .765).rotation.z = k * Math.PI / 3;
  });

  await breathe();
  dev = devices[2];
  const bodyBack = part(0, 0, -1.3);
  mesh(block(1.38, 2.82, .24, .04, .03), M.body, bodyBack, 0, 0, -.06);
  mesh(block(.46, .5, .12, .04, .02), M.gloss, bodyBack, -.38, 1.02, -.13);
  [[-.48, 1.13], [-.28, 1.13], [-.48, .91]].forEach(([x, y]) => mesh(new T.CylinderGeometry(.075, .075, .05, 20), M.glass, bodyBack, x, y, -.17, Q));
  mesh(block(1.5, 2.94, .3, .1, 0, [1.36, 2.8, .24]), M.grey, part(0, 0, 0));
  mesh(new T.BoxGeometry(.72, 1.5, .05), M.strap, part(0, 0, -.7), .2, -.4, 0);
  await breathe();
  const pcb = part(0, 0, -.3);
  mesh(new T.BoxGeometry(1.1, .7, .03), M.grey, pcb, 0, .85, 0);
  mesh(new T.BoxGeometry(.3, .3, .04), M.ring, pcb, 0, .85, .02);
  const glassTop = part(0, 0, .8);
  mesh(block(1.4, 2.84, .26, .02, .01), M.gloss, glassTop, 0, 0, .06);
  mesh(new T.PlaneGeometry(1.27, 2.68), screenArt(512, 1080, true), glassTop, 0, 0, .085);
  const holo = part(0, 0, 1.5, 0, .35, .75);
  mesh(new T.OctahedronGeometry(.27, 0), M.glass, holo);
  mesh(new T.TorusGeometry(.42, .014, 8, 48), M.ring, holo, 0, -.02, 0, Q);

  const anchor = (parent, x, y, z) => { const o = new T.Object3D(); o.position.set(x, y, z); parent.add(o); return o; };
  const marks = {
    cams: anchor(cams, 1, .3, .75), display: anchor(visor, .1, 0, .65), lenses: anchor(eyes, -.6, -.3, -.6),
    controllers: anchor(pads[1], 0, -.1, .2), strap: anchor(strap, 0, 1.15, -1.8)
  };
  const hotList = hots ? [...hots.querySelectorAll('[data-hot]')].map(el => ({ el, obj: marks[el.dataset.hot] })) : [];

  await breathe();
  /* ---------- World ---------- */
  const time = { value: 0 }, camZ = { value: 0 }, px = { value: 1 }, neonA = { value: new T.Color(NEON[0][0]) }, neonB = { value: new T.Color(NEON[0][1]) }, ground = { value: new T.Color(0) }, gridU = { value: 1 }, starU = { value: 1 }, glowU = { value: new T.Color(HORIZON[0]) }, warpU = { value: 0 }, portalA = { value: 0 };
  const shader = (uniforms, vertexShader, fragmentShader, extra) => new T.ShaderMaterial({
    uniforms, vertexShader, fragmentShader: fragmentShader.replace('//out', '#include <colorspace_fragment>'),
    transparent: true, depthWrite: false, blending: T.AdditiveBlending, ...extra
  });

  const N = lite ? 1400 : 6000, pos = new Float32Array(N * 3), tint = new Float32Array(N * 3), size = new Float32Array(N);
  const pal = ['#00f0ff', '#ff2bd6', '#8a5cff', '#e8e6ff', '#e8e6ff'].map(c => new T.Color(c));
  for (let i = 0; i < N; i++) {
    const cloud = i % 50 === 0;
    const a = Math.random() * 6.283, r = cloud ? 18 + Math.random() * 30 : 5 + Math.random() * 60;
    pos.set([Math.cos(a) * r, Math.sin(a) * r * .7 + 5, -Math.random() * 130], i * 3);
    pal[cloud ? i / 50 % 3 : Math.random() * 5 | 0].toArray(tint, i * 3);
    size[i] = cloud ? -16 : .07 + Math.random() * .16;
  }
  const starGeo = new T.BufferGeometry();
  starGeo.setAttribute('position', new T.BufferAttribute(pos, 3));
  starGeo.setAttribute('tint', new T.BufferAttribute(tint, 3));
  starGeo.setAttribute('size', new T.BufferAttribute(size, 1));
  const stars = new T.Points(starGeo, shader({ uT: time, uZ: camZ, uPx: px, uA: neonA, uB: neonB, uF: starU }, `
    attribute float size; attribute vec3 tint; uniform float uT, uZ, uPx, uF; uniform vec3 uA, uB; varying vec3 vC; varying float vA;
    void main() {
      vec3 q = position;
      q.z = uZ + 6. - mod(uZ + 6. - q.z, 130.);
      vec4 m = viewMatrix * vec4(q, 1.);
      float d = -m.z, cloud = step(size, 0.);
      gl_Position = projectionMatrix * m;
      gl_PointSize = clamp(abs(size) * uPx / max(d, 1.), 1., 420.);
      vC = mix(tint, position.x > 0. ? uA : uB, .35 + .5 * cloud);
      vA = uF * (1. - smoothstep(80., 124., d)) * smoothstep(1., 10., d) * mix(.6 + .4 * sin(uT * 1.5 + position.x * 9.), .055, cloud);
    }`, `
    varying vec3 vC; varying float vA;
    void main() {
      float d = length(gl_PointCoord - .5) * 2.;
      gl_FragColor = vec4(vC, vA * pow(max(0., 1. - d), 1.6));
      //out
    }`));
  stars.frustumCulled = false;
  scene.add(stars);

  const floor = new T.Mesh(new T.PlaneGeometry(260, 260), shader({ uA: neonA, uB: neonB, uG: ground, uL: gridU }, `
    varying vec3 vW;
    void main() { vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`, `
    varying vec3 vW; uniform vec3 uA, uB, uG; uniform float uL;
    void main() {
      vec2 u = vW.xz / 2.2, g = abs(fract(u - .5) - .5) / fwidth(u);
      float line = 1. - min(min(g.x, g.y), 1.), d = distance(vW, cameraPosition);
      vec3 c = mix(uA, uB, smoothstep(4., 30., abs(vW.x)));
      gl_FragColor = vec4(c * (line * .6 + .03) * uL + uG * .55, exp(-d * .036));
      //out
    }`));
  floor.rotation.x = -Q;
  floor.position.y = -4.2;
  scene.add(floor);

  const dummy = new T.Object3D();
  /* ---------- Section worlds ---------- */
  const mats = {}, flat = c => mats[c] ||= new T.MeshStandardMaterial({ color: c, flatShading: true, roughness: .9 });
  const lit = c => mats['l' + c] ||= new T.MeshBasicMaterial({ color: c });
  const rnd = (a, b) => a + Math.random() * (b - a), movers = [], worlds = [];
  const put = (parent, geo, mat, x = 0, y = 0, z = 0) => { const o = new T.Mesh(geo, mat); o.position.set(x, y, z); parent.add(o); return o; };
  const world = i => { const g = new T.Group(); g.position.set(0, -4.2, -GAP * i); g.userData.i = i; g.visible = false; scene.add(g); worlds.push(g); return g; };
  const some = n => lite ? Math.ceil(n * .55) : n;

  const city = world(0);
  for (let i = 0; i < some(30); i++) {
    const s = i % 2 ? 1 : -1, w = rnd(3, 7), h = rnd(9, 30), x = s * rnd(13, 58), z = rnd(-92, -46);
    put(city, new T.BoxGeometry(w, h, w), flat('#0d0b22'), x, h / 2, z);
    put(city, new T.BoxGeometry(.16, h * .9, .1), lit(['#00c8e0', '#e0228f', '#e8d020'][i % 3]), x + rnd(-.4, .4) * w, h * .5, z + w / 2 + .06);
    if (i % 3 === 0) put(city, new T.BoxGeometry(w * .7, rnd(1, 3), .1), lit(['#b01e78', '#c9b31a', '#0a8fa6'][i / 3 % 3]), x, h * .72, z + w / 2 + .1);
  }
  for (let i = 0; i < some(12); i++) {
    const o = new T.Group();
    put(o, new T.BoxGeometry(1.5, .3, .6), flat('#1c1a38'));
    put(o, new T.BoxGeometry(.12, .16, .5), lit(i % 2 ? '#ff3b5c' : '#d8f6ff'), i % 2 ? -.8 : .8, 0, 0);
    o.position.set(0, rnd(8, 18), rnd(-60, -38));
    city.add(o);
    movers.push({ o, fly: (i % 2 ? 1 : -1) * rnd(5, 10), k: i });
  }

  await breathe();
  const west = world(1);
  const wood = flat('#5a3218');
  for (let i = 0; i < some(18); i++) [-1, 1].forEach(s => {
    put(west, new T.BoxGeometry(.2, 1.6, .2), wood, s * 6.4, .8, -2 - i * 3.4);
    [.65, 1.2].forEach(y => put(west, new T.BoxGeometry(.08, .13, 3.4), wood, s * 6.4, y, -3.7 - i * 3.4));
  });
  [[-12.5, -20], [15, -34]].forEach(([x, z]) => {
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => put(west, new T.CylinderGeometry(.13, .16, 6, 5), wood, x + a * 1.1, 3, z + b * 1.1));
    put(west, new T.CylinderGeometry(1.9, 1.9, 2.8, 10), flat('#7a4522'), x, 7.2, z);
    put(west, new T.ConeGeometry(2.3, 1.3, 10), flat('#3d2010'), x, 9.2, z);
  });
  [[12, -16, .3], [-15, -40, -.4]].forEach(([x, z, r]) => {
    put(west, new T.BoxGeometry(5, 4, 4), flat('#7d4a28'), x, 2, z).rotation.y = r;
    put(west, new T.BoxGeometry(5.4, 5.6, .3), flat('#94592f'), x + Math.sin(r) * 2.1, 2.8, z + Math.cos(r) * 2.1).rotation.y = r;
    put(west, new T.BoxGeometry(1, 2, .1), lit('#ffb347'), x + Math.sin(r) * 2.3, 1.1, z + Math.cos(r) * 2.3).rotation.y = r;
  });
  for (let i = 0; i < some(12); i++) {
    const s = i % 2 ? 1 : -1, x = s * rnd(15, 48), z = rnd(-85, -28), h = rnd(6, 15), r = rnd(4, 8);
    put(west, new T.CylinderGeometry(r * .8, r * 1.25, h, 7), flat('#8a3a1e'), x, h / 2, z);
    put(west, new T.CylinderGeometry(r * .84, r * .84, h * .14, 7), flat('#c4622f'), x, h * .8, z);
  }
  for (let i = 0; i < some(14); i++) {
    const c = new T.Group(), h = rnd(2.4, 4.6), m = flat('#3c4a22');
    put(c, new T.CapsuleGeometry(.28, h, 3, 7), m, 0, h / 2, 0);
    [-1, 1].forEach(s => {
      put(c, new T.CapsuleGeometry(.17, .7, 3, 6), m, s * .55, h * .5, 0).rotation.z = Q;
      put(c, new T.CapsuleGeometry(.17, h * .25, 3, 6), m, s * .95, h * .5 + h * .16, 0);
    });
    c.position.set((i % 2 ? 1 : -1) * rnd(6.5, 20), 0, rnd(-60, -6));
    west.add(c);
  }

  await breathe();
  const arena = world(2);
  for (let i = 0; i < some(34); i++) {
    const o = put(arena, i % 3 ? new T.TetrahedronGeometry(1) : new T.OctahedronGeometry(1), [flat('#d93646'), flat('#23303f'), flat('#e9e4d8')][i % 3], (i % 2 ? 1 : -1) * rnd(7, 26), rnd(1, 15), rnd(-65, 0));
    o.scale.set(rnd(.3, 1), rnd(.8, 2.6), rnd(.3, 1));
    movers.push({ o, spin: rnd(-.5, .5), bob: .5, y: o.position.y, k: i });
  }
  for (let i = 0; i < some(10); i++) {
    const s = i % 2 ? 1 : -1, z = -8 - i * 7;
    put(arena, new T.BoxGeometry(1.6, 17, 1.6), flat('#1a222d'), s * 14, 7, z).rotation.z = s * .32;
    put(arena, new T.BoxGeometry(.12, 17, .12), lit(i % 4 < 2 ? '#ff4d5a' : '#3fe0c5'), s * 13.1, 7, z + .9).rotation.z = s * .32;
  }

  for (let i = 0; i < some(9); i++) {
    const s = i % 2 ? 1 : -1, x = s * rnd(12, 17), z = -9 - i * 6;
    put(arena, new T.BoxGeometry(3, 2.2, 2.2), flat(i % 3 ? '#4b5663' : '#7d1a26'), x, 1.1, z).rotation.y = s * .3;
    put(arena, new T.BoxGeometry(3.05, .22, 2.25), lit(i % 3 ? '#a82432' : '#8f8b84'), x, 1.5, z).rotation.y = s * .3;
    if (i % 2) put(arena, new T.BoxGeometry(1.8, 1.6, 1.8), flat('#23303f'), x, 3, z).rotation.y = .5;
  }
  const relic = new T.Group();
  put(relic, new T.OctahedronGeometry(1.5, 0), lit('#3fe0c5'), 0, 0, 0).scale.set(.7, 1.9, .7);
  [0, 1, 2, 3].forEach(k => { const a = k * Q; put(relic, new T.BoxGeometry(.35, 5, .9), flat('#c22a38'), Math.cos(a) * 1.7, 0, Math.sin(a) * 1.7).rotation.set(0, -a, .22); });
  relic.position.set(0, 0, -50);
  arena.add(relic);
  movers.push({ o: relic, spin: .4, bob: .5, y: 5, k: 0 });

  await breathe();
  const vice = world(3), frond = new T.ConeGeometry(.42, 3.4, 4);
  frond.translate(0, 1.7, 0);
  frond.scale(1, 1, .18);
  for (let i = 0; i < some(16); i++) {
    const s = i % 2 ? 1 : -1, p = new T.Group(), h = rnd(7, 10), lean = -s * rnd(.5, 1.4);
    put(p, new T.TubeGeometry(new T.CatmullRomCurve3([new T.Vector3(), new T.Vector3(lean * .3, h * .5, 0), new T.Vector3(lean, h, 0)]), 8, .2, 6), flat('#3a1a3d'));
    for (let k = 0; k < 8; k++) {
      const f = put(p, frond, flat(k % 2 ? '#0f5a5c' : '#17777a'), lean, h, 0);
      f.rotation.set(0, k * .785, 0);
      f.rotateX(1.75 + k % 2 * .35);
    }
    p.position.set(s * rnd(8.5, 11), 0, -4 - Math.floor(i / 2) * 8.5);
    vice.add(p);
  }
  for (let i = 0; i < some(26); i++) {
    const s = i % 2 ? 1 : -1, w = rnd(3, 7), h = rnd(6, 21), x = s * rnd(17, 52), z = rnd(-88, -40);
    put(vice, new T.BoxGeometry(w, h, w), flat('#2a1148'), x, h / 2, z);
    for (let y = 1.6; y < h - 1; y += 2.2) put(vice, new T.BoxGeometry(w * .8, .16, .1), lit(i % 3 ? '#ff5fa8' : '#3fe3e0'), x, y, z + w / 2 + .06);
  }

  put(vice, new T.BoxGeometry(9, .05, 100), flat('#1d1030'), 0, .06, -46);
  for (let i = 0; i < 14; i++) put(vice, new T.BoxGeometry(.22, .05, 2.6), lit('#ffd08a'), 0, .12, -i * 7);
  for (let i = 0; i < some(6); i++) {
    const o = new T.Group(), paint = flat(['#ff4f9f', '#28c7c4', '#ffb03a'][i % 3]), s = i % 2 ? 1 : -1;
    put(o, new T.BoxGeometry(1.9, .5, 4.2), paint, 0, .55, 0);
    put(o, new T.BoxGeometry(1.6, .45, 1.8), flat('#160a26'), 0, 1, -.1 * s);
    [-1, 1].forEach(a => {
      put(o, new T.BoxGeometry(.45, .16, .08), lit(s > 0 ? '#ff2440' : '#fff1c4'), a * .62, .62, 2.13);
      [-1.3, 1.3].forEach(z => put(o, new T.CylinderGeometry(.36, .36, .25, 10), flat('#0c0714'), a * .9, .36, z).rotation.z = Q);
    });
    o.position.set(s * 2.3, .08, 0);
    vice.add(o);
    movers.push({ o, drive: -s * rnd(9, 14), k: i });
  }

  await breathe();
  const field = world(4);
  for (let i = 0; i < some(9); i++) {
    const s = i % 2 ? 1 : -1, x = s * rnd(12, 26), z = -14 - i * 6, w = rnd(3.4, 5), h = rnd(2.6, 4.6);
    put(field, new T.BoxGeometry(w, h, w), flat(['#cbbd98', '#b4a58a', '#9a5f45'][i % 3]), x, h / 2, z);
    put(field, new T.ConeGeometry(w * .82, 1.7, 4), flat('#7a3524'), x, h + .85, z).rotation.y = Math.PI / 4;
    [-.25, .25].forEach(a => put(field, new T.BoxGeometry(.7, .8, .08), flat('#2c3438'), x + a * w, h * .6, z + w / 2 + .03));
  }
  const plane = new T.Group(), hull = flat('#7d8674');
  put(plane, new T.CapsuleGeometry(1.1, 8, 4, 8), hull).rotation.z = Q;
  put(plane, new T.BoxGeometry(1.8, .18, 13), hull, .6, .8, 0);
  put(plane, new T.BoxGeometry(1.2, .14, 4.6), hull, -4.7, .7, 0);
  put(plane, new T.BoxGeometry(1.4, 2.2, .16), hull, -4.8, 1.6, 0);
  [-4.4, -2.4, 2.4, 4.4].forEach(z => put(plane, new T.CylinderGeometry(.3, .24, 1.6, 7), flat('#4b5246'), 1.5, .7, z).rotation.z = Q);
  plane.position.set(0, 21, -46);
  field.add(plane);
  movers.push({ o: plane, fly: 9, k: 1 });
  [[-8.6, -12, .5], [9.4, -26, -.6]].forEach(([x, z, r]) => {
    const j = new T.Group(), m = flat('#5d6638');
    put(j, new T.BoxGeometry(1.9, .7, 3.9), m, 0, .85, 0);
    put(j, new T.BoxGeometry(1.8, .75, 1.9), flat('#444b2a'), 0, 1.55, -.5);
    put(j, new T.BoxGeometry(1.5, .45, .06), flat('#a9c4cc'), 0, 1.6, .48);
    [-1, 1].forEach(a => [-1.25, 1.25].forEach(q => { put(j, new T.CylinderGeometry(.45, .45, .32, 10), flat('#15160f'), a * .95, .45, q).rotation.z = Q; }));
    j.position.set(x, 0, z);
    j.rotation.y = r;
    field.add(j);
  });
  for (let i = 0; i < some(12); i++) put(field, new T.ConeGeometry(rnd(10, 18), rnd(4, 11), 7), flat(i % 2 ? '#7c8440' : '#9a9150'), (i % 2 ? 1 : -1) * rnd(20, 50), 2.5, rnd(-90, -35));
  for (let i = 0; i < some(22); i++) {
    const x = (i % 2 ? 1 : -1) * rnd(8, 24), z = rnd(-60, -4), h = rnd(3, 6);
    put(field, new T.CylinderGeometry(.14, .18, 1.2, 5), flat('#4a3420'), x, .6, z);
    put(field, new T.ConeGeometry(h * .3, h, 6), flat('#4a5e2a'), x, h / 2 + 1, z);
  }
  for (let i = 0; i < some(5); i++) {
    const d = new T.Group(), x = (i % 2 ? 1 : -1) * rnd(13, 20);
    put(d, new T.BoxGeometry(1.7, 1.2, 1.2), flat('#8c2f22'));
    put(d, new T.BoxGeometry(1.76, .3, 1.26), flat('#2f5f8c'), 0, .5, 0);
    put(d, new T.SphereGeometry(2, 10, 5, 0, 6.283, 0, Q), flat('#c9b98a'), 0, 3.2, 0);
    [-1, 1].forEach(a => [-1, 1].forEach(b => { const r = put(d, new T.CylinderGeometry(.02, .02, 2.9, 3), flat('#c9b98a'), a * 1.15, 1.9, b * .8); r.rotation.set(b * .25, 0, -a * .33); }));
    for (let k = 0; k < 6; k++) put(d, new T.IcosahedronGeometry(.3 + k * .13, 0), flat(k % 2 ? '#d8442f' : '#b8321f'), Math.sin(k * 1.7) * .3 + 1, .7 + k * .55, -.7 - k * .12);
    d.position.set(x, 0, -10 - i * 11);
    field.add(d);
    movers.push({ o: d, fall: 15, k: i * 3.1, spin: .15 });
  }
  put(field, new T.CylinderGeometry(58, 58, 60, 40, 1, true), new T.MeshBasicMaterial({ color: '#3f9cff', transparent: true, opacity: .06, side: T.BackSide, depthWrite: false, fog: false }), 0, 28, -36);

  await breathe();
  const isles = world(5);
  for (let i = 0; i < some(12); i++) {
    const g = new T.Group(), r = rnd(1.8, 4), s = i % 2 ? 1 : -1;
    put(g, new T.ConeGeometry(r, r * 1.5, 7), flat('#7b5bb8'), 0, -r * .8, 0).rotation.x = Math.PI;
    put(g, new T.CylinderGeometry(r * 1.05, r, .5, 7), flat('#52c94f'), 0, .1, 0);
    if (i % 3) {
      put(g, new T.CylinderGeometry(.16, .2, 1.4, 6), flat('#8a5a34'), -r * .35, 1, 0);
      put(g, new T.IcosahedronGeometry(r * .36, 0), flat('#2fae6b'), -r * .35, 2.1, 0);
    }
    if (i % 2 || i % 3 === 0) {
      put(g, new T.BoxGeometry(1.1, .55, .7), flat('#c98a1d'), r * .3, .65, .4);
      put(g, new T.CylinderGeometry(.35, .35, 1.1, 8, 1, false, 0, Math.PI), flat('#ffce45'), r * .3, .93, .4).rotation.set(0, 0, Q);
      put(g, new T.BoxGeometry(1.14, .08, .74), lit('#fff1a6'), r * .3, .93, .4);
    }
    g.position.set(s * rnd(8.5, 24), 0, rnd(-66, -8));
    isles.add(g);
    movers.push({ o: g, spin: rnd(-.12, .12), bob: .6, y: rnd(2, 13), k: i });
  }

  for (let i = 0; i < some(16); i++) {
    const o = new T.Group(), x = (i % 2 ? 1 : -1) * rnd(8, 40), cloud = flat('#eaf5ff');
    [[0, 0, 1.5], [1.6, -.2, 1.1], [-1.6, -.25, 1.2], [.6, .7, 1]].forEach(([a, b, r]) => put(o, new T.IcosahedronGeometry(r, 1), cloud, a, b, 0));
    o.position.set(x, 0, rnd(-85, -22));
    isles.add(o);
    movers.push({ o, bob: .4, y: rnd(9, 24), k: i });
  }
  const balloon = new T.Group();
  put(balloon, new T.SphereGeometry(3, 14, 10), flat('#2f6fff')).scale.y = 1.12;
  put(balloon, new T.CylinderGeometry(3.04, 3.04, 1, 14), flat('#ffce45'));
  put(balloon, new T.BoxGeometry(1.8, 1.1, 1.3), flat('#8a4a22'), 0, -5, 0);
  [-.8, .8].forEach(a => put(balloon, new T.CylinderGeometry(.04, .04, 2.6, 4), flat('#33251c'), a, -3.4, 0));
  balloon.position.set(12.5, 0, -30);
  isles.add(balloon);
  movers.push({ o: balloon, spin: .2, bob: 1, y: 13, k: 3 });

  // Block world: instanced cubes with a tiny pixel texture tinted per block.
  await breathe();
  const blocks = world(6);
  blocks.position.z -= 24;
  const pix = document.createElement('canvas'), pg = pix.getContext('2d'), B = 2;
  pix.width = pix.height = 16;
  for (let x = 0; x < 16; x++) for (let y = 0; y < 16; y++) { const v = 176 + Math.floor(Math.random() * 5) * 19; pg.fillStyle = `rgb(${v},${v},${v})`; pg.fillRect(x, y, 1, 1); }
  const pixMap = new T.CanvasTexture(pix);
  pixMap.magFilter = pixMap.minFilter = T.NearestFilter;
  pixMap.generateMipmaps = false;
  pixMap.colorSpace = T.SRGBColorSpace;
  const cubes = [], cube = (c, x, y, z, w = B, h = B, d = B) => cubes.push([c, x, y, z, w, h, d]);
  const pickOf = a => a[Math.random() * a.length | 0];
  const heightAt = (x, z) => Math.max(0, Math.floor((Math.abs(x) - 8) / 4.2 + Math.sin(x * .32 + z * .21) * 1.1 + Math.sin(z * .37) * .9));
  const far = lite ? -52 : -76, wide6 = lite ? 26 : 38;
  for (let x = -wide6; x <= wide6; x += B) for (let z = 30; z >= far; z -= B) {
    const h = heightAt(x, z), y = h * B, pond = h === 0 && x > 5 && x < 13 && z < -16 && z > -34;
    if (pond) { cube(pickOf(['#3f86d8', '#3a7ccc']), x, -.6, z, B, .8, B); continue; }
    const rock = h > 5;
    cube(rock ? (h > 6 ? '#f2f6fa' : '#8b8f94') : pickOf(['#6cb33e', '#63a838', '#74bd45']), x, y - .25, z, B * 1.002, .5, B * 1.002);
    for (let k = 0; k < Math.min(3, h + 1); k++) {
      const ore = rock && Math.random() < .12;
      cube(ore ? pickOf(['#4fe3e0', '#ffcf3f', '#e2483a']) : rock || k > 1 ? pickOf(['#85898e', '#7b7f84']) : pickOf(['#8a5a34', '#7d5130']), x, y - .5 - B / 2 - k * B, z);
    }
    if (h < 5 && Math.random() < .05) cube(pickOf(['#ff4a4a', '#ffd83d', '#ffffff', '#c86bff']), x + rnd(-.5, .5), y + .3, z, .35, .6, .35);
  }
  for (let i = 0; i < some(20); i++) {
    const x = (i % 2 ? 1 : -1) * B * Math.round(rnd(4.5, 14)), z = -B * Math.round(rnd(1, 32)), y = heightAt(x, z) * B, t = 2 + (i % 3), birch = i % 5 === 0;
    if (x > 3 && x < 15 && z < -14 && z > -36) continue;
    for (let k = 0; k < t; k++) cube(birch ? '#e3dfd2' : '#6b4826', x, y + B * (k + .5), z, B * .7, B, B * .7);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let k = 0; k < 2; k++) cube(pickOf(['#3f8a2e', '#478f34', '#387d29']), x + a * B, y + B * (t + k + .5), z + b * B);
    [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([a, b]) => cube('#4b9a38', x + a * B, y + B * (t + 2.5), z + b * B));
  }
  for (let a = 0; a < 5; a++) for (let b = 0; b < 4; b++) for (let k = 0; k < 3; k++) {
    if (a > 0 && a < 4 && b > 0 && b < 3) continue;
    const door = b === 3 && a === 2 && k < 2, win = b === 3 && (a === 1 || a === 3) && k === 1;
    if (!door) cube(win ? '#ffe9a0' : (a === 0 || a === 4) && (b === 0 || b === 3) ? '#6b4826' : '#b98f56', -16 + a * B, 2 + B * (k + .5), -26 + b * B);
  }
  for (let k = 0; k < 4; k++) for (let a = k - 1; a < 6 - k; a++) for (let b = -1; b < 5; b++) cube('#7a3b2a', -16 + a * B, 2 + B * (3.25 + k * .5), -26 + b * B, B, B * .5, B);
  const terrain = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), new T.MeshStandardMaterial({ map: pixMap, color: '#a9a9a9', roughness: 1, envMapIntensity: .6 }), cubes.length), cm = new T.Matrix4(), cc = new T.Color();
  cubes.forEach(([c, x, y, z, w, h, d], i) => { terrain.setMatrixAt(i, cm.makeScale(w, h, d).setPosition(x, y, z)); terrain.setColorAt(i, cc.set(c)); });
  terrain.frustumCulled = false;
  blocks.add(terrain);
  for (let i = 0; i < some(12); i++) {
    const o = new T.Group(), white = flat('#ffffff');
    put(o, new T.BoxGeometry(rnd(8, 15), 1.4, rnd(5, 9)), white);
    put(o, new T.BoxGeometry(rnd(4, 8), 1.4, rnd(3, 5)), white, rnd(-3, 3), 1, 0);
    o.position.set(0, rnd(21, 30), rnd(-78, -26));
    blocks.add(o);
    movers.push({ o, fly: .9, k: i * 1.7 });
  }
  for (let i = 0; i < some(6); i++) {
    const o = new T.Group(), wool = flat(['#b5b1a7', '#b5b1a7', '#5b5550'][i % 3]), skin = flat('#d9b596'), x = (i % 2 ? -1 : 1) * rnd(4.5, 7.5), z = [-9, -13, -21, -27, -36, -44][i];
    put(o, new T.BoxGeometry(1.3, 1.1, 2), wool, 0, 1.25, 0);
    put(o, new T.BoxGeometry(.8, .8, .7), skin, 0, 1.75, 1.2);
    put(o, new T.BoxGeometry(.9, .35, .75), wool, 0, 2.2, 1.15);
    [-.2, .2].forEach(a => put(o, new T.BoxGeometry(.14, .14, .05), flat('#17130f'), a, 1.85, 1.57));
    [-1, 1].forEach(a => [-.65, .65].forEach(b => put(o, new T.BoxGeometry(.32, .8, .32), skin, a * .42, .4, b)));
    o.position.set(x, 0, z);
    o.rotation.y = rnd(-.9, .9);
    blocks.add(o);
  }

  // Merge static props that share a material, so each world costs a handful of draw calls.
  const bake = (group, skip = []) => {
    const sets = new Map(), used = new Set();
    group.updateMatrixWorld(true);
    const inv = group.matrixWorld.clone().invert();
    const visit = o => {
      if (skip.includes(o)) return;
      if (o.isMesh && !o.isInstancedMesh && !o.material.transparent) {
        const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
        used.add(o);
        sets.set(o.material, [...sets.get(o.material) || [], g.applyMatrix4(inv.clone().multiply(o.matrixWorld))]);
      }
      o.children.forEach(visit);
    };
    group.children.forEach(visit);
    used.forEach(o => { o.removeFromParent(); o.geometry.dispose(); });
    sets.forEach((list, mat) => { group.add(new T.Mesh(mergeGeometries(list), mat)); list.forEach(g => g.dispose()); });
  };
  for (const m of movers) if (m.o.isGroup) { bake(m.o); await breathe(); }
  for (const g of worlds) { bake(g, movers.map(m => m.o)); await breathe(); }

  const SUN = [[0, 0, 15, '#ffe0a0', '#ff5a24', 24], [1, 0, 15, '#ffe0a0', '#ff5a24', 24], [0, 1, 20, '#ffd65a', '#ff3f9a', 9], [1, 1, 20, '#ffd65a', '#ff3f9a', 9], [.75, 0, 7, '#fff6d8', '#ffe2a0', 30], [.9, 0, 8, '#fff6d8', '#ffe98a', 30], [1, 0, 8, '#fffbe0', '#fff0a8', 30, 1]]
    .map(([o, s, r, a, b, y, q = 0]) => ({ o, s, r, y, q, a: new T.Color(a), b: new T.Color(b) }));
  const sky = new T.Mesh(new T.PlaneGeometry(620, 260), shader({ uH: glowU }, `
    varying float vY; void main() { vY = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`, `
    varying float vY; uniform vec3 uH;
    void main() {
      gl_FragColor = vec4(uH * .8, .8 * (vY > 0. ? exp(-vY / 26.) : exp(vY / 9.)));
      //out
    }`, { blending: T.NormalBlending }));
  sky.renderOrder = -6;
  sky.position.z = -150;
  cam.add(sky);
  const sunU = { uQ: { value: 0 }, uO: { value: 0 }, uS: { value: 0 }, uT1: { value: new T.Color() }, uT2: { value: new T.Color() } };
  const sun = new T.Mesh(new T.PlaneGeometry(2, 2), shader(sunU, `
    varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`, `
    varying vec2 vP; uniform float uO, uS, uQ; uniform vec3 uT1, uT2;
    void main() {
      float y = vP.y * .5 + .5, band = step(fract(y * 11.), .22 + (1. - y) * .35) * step(y, .55) * uS;
      gl_FragColor = vec4(mix(uT2, uT1, y) * .72, uO * (1. - band) * (1. - smoothstep(.97, .99, mix(length(vP), max(abs(vP.x), abs(vP.y)), uQ))));
      //out
    }`, { blending: T.NormalBlending }));
  sun.renderOrder = -5;
  sun.position.set(16, 5, -110);
  cam.add(sun);

  const portal = new T.Group();
  portal.position.set(0, 4.6, -GAP * 6.6 - 40);
  portal.add(new T.Mesh(new T.PlaneGeometry(11.2, 14.4), shader({ uT: time, uA: portalA }, `
    varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`, `
    varying vec2 vP; uniform float uT, uA;
    void main() {
      vec2 p = floor(vP * 2.5) / 2.5;
      float s = .5 + .5 * sin(p.x * 1.1 + sin(p.y * .8 + uT) * 2. + uT * .8);
      gl_FragColor = vec4(mix(vec3(.16, .02, .42), vec3(.62, .2, 1.), s), uA * .86);
      //out
    }`, { blending: T.NormalBlending })));
  const rimMat = new T.MeshStandardMaterial({ color: '#2a1c44', map: pixMap, roughness: .5, transparent: true });
  for (let x = -4; x <= 4; x++) for (let y = -5; y <= 5; y++) if (Math.abs(x) === 4 || Math.abs(y) === 5) put(portal, new T.BoxGeometry(1.58, 1.58, 1.58), rimMat, x * 1.6, y * 1.6, 0);
  scene.add(portal);

  const SN = lite ? 160 : 500, sp = new Float32Array(SN * 6), se = new Float32Array(SN * 2);
  for (let i = 0; i < SN; i++) {
    const a = Math.random() * 6.283, r = 1.2 + Math.random() * 14, v = [Math.cos(a) * r, Math.sin(a) * r, Math.random() * 100];
    sp.set([...v, ...v], i * 6);
    se[i * 2 + 1] = 1;
  }
  const streakGeo = new T.BufferGeometry();
  streakGeo.setAttribute('position', new T.BufferAttribute(sp, 3));
  streakGeo.setAttribute('tail', new T.BufferAttribute(se, 1));
  const streaks = new T.LineSegments(streakGeo, shader({ uT: time, uW: warpU }, `
    attribute float tail; uniform float uT, uW; varying float vA; varying float vH;
    void main() {
      vec3 q = position;
      q.z = -100. + mod(position.z + uT * 130., 100.) - tail * uW * 22.;
      vA = uW * (1. - tail); vH = fract(position.x * 7.);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(q, 1.);
    }`, `
    varying float vA; varying float vH;
    void main() {
      gl_FragColor = vec4(mix(vec3(.3, .95, 1.), vec3(1., .35, .9), step(.6, vH)), vA);
      //out
    }`, { depthTest: false }));
  streaks.frustumCulled = false;
  streaks.visible = false;
  cam.add(streaks);

  /* ---------- 3D skill webs ---------- */
  // Each hub-and-spoke web is laid out in a fixed 372 x 396 logical cell and scaled as a whole, so labels never collide.
  const stage = $('#orbs'), orbs = new T.Group(), pop = $('#skill-pop'), CELL_W = 372, CELL_H = 396;
  orbs.position.z = -DEPTH;
  cam.add(orbs);
  const groups = [...new Set(skills.map(s => s.group))], nodes = [];
  const label = (text, color, h, max, style) => {
    const c = document.createElement('canvas'), g = c.getContext('2d'), font = '700 40px Rajdhani, sans-serif', pad = style ? 26 : 12;
    g.font = font;
    const w = c.width = Math.ceil(g.measureText(text).width) + pad * 2;
    c.height = 64;
    g.font = font;
    g.textBaseline = 'middle';
    if (style) {
      g.beginPath();
      [[14, 4], [w - 3, 4], [w - 3, 46], [w - 14, 60], [3, 60], [3, 18]].forEach(p => g.lineTo(...p));
      g.closePath();
      g.fillStyle = style === 'hot' ? color : '#0b1420';
      g.fill();
      g.lineWidth = 3;
      g.strokeStyle = color;
      g.stroke();
      g.fillStyle = style === 'hot' ? '#0b1420' : '#dfe5ec';
    } else {
      g.lineWidth = 9;
      g.lineJoin = 'round';
      g.strokeStyle = 'rgba(8,13,19,.95)';
      g.strokeText(text, pad, 33);
      g.fillStyle = color;
    }
    g.fillText(text, pad, 34);
    const map = new T.CanvasTexture(c), k = Math.min(1, max / (h * w / c.height));
    map.colorSpace = T.SRGBColorSpace;
    const s = new T.Sprite(new T.SpriteMaterial({ map, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
    s.userData.size = [h * k * w / c.height, h * k];
    s.scale.set(...s.userData.size, 1);
    s.renderOrder = 6;
    return s;
  };
  const trees = [];
  const plant = (name, g) => {
    const list = skills.map((s, i) => ({ s, i })).filter(o => o.s.group === name).sort((a, b) => a.s.name.length - b.s.name.length);
    const hex = list[0].s.color, color = new T.Color(hex), n = list.length;
    // The longest names take the top and bottom, where a label has the full width; the shortest sit beside the title.
    const poles = n % 2 ? 1 : 2, rows = (n - poles) / 2, full = rows > 3 && poles === 2, step = full ? 62 : rows > 3 ? 70 : rows > 2 ? 84 : 134, slots = [];
    for (let r = 0; r < rows; r++) [-1, 1].forEach(side => {
      const y = ((rows - 1) / 2 - r) * step + (full ? 14 : rows > 3 ? 4 : 0);
      slots.push({ x: side * (82 + 24 * Math.sqrt(Math.max(0, 1 - (y / 150) ** 2)) + (Math.abs(y) < 20 ? 24 : 0)), y, z: side * (r % 2 ? -46 : 46) });
    });
    slots.sort((a, b) => Math.abs(a.y + 12) - Math.abs(b.y + 12));
    if (poles === 2) slots.push({ x: 0, y: full ? -142 : -132, z: -30 });
    slots.push({ x: 0, y: 152, z: 30, top: true });

    const mat = (c, e, o = {}) => new T.MeshStandardMaterial({ color: c, emissive: color, emissiveIntensity: e, roughness: .25, metalness: .3, fog: false, ...o });
    const beam = mat('#6b7c90', .22), ball = mat(color, .5), core = mat(color, .6, { flatShading: true }), rimM = new T.MeshBasicMaterial({ color, fog: false });
    const cell = new T.Group(), tree = new T.Group(), curves = [];
    const glowC = new T.Mesh(new T.CircleGeometry(186, 40), shader({ uC: { value: color } }, `
      varying vec2 vP; void main() { vP = position.xy / 186.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`, `
      varying vec2 vP; uniform vec3 uC;
      void main() { float d = length(vP); gl_FragColor = vec4(mix(vec3(.004, .008, .014), uC * .1, .5 - d * .5), .9 * (1. - smoothstep(.55, 1., d)));
      //out
      }`, { blending: T.NormalBlending }));
    glowC.position.z = -70;
    glowC.renderOrder = 2;
    const title = label(name.toUpperCase(), hex, 34, 146);
    title.position.set(0, -36, 30);
    tree.add(title);
    cell.add(glowC, tree);
    orbs.add(cell);

    const hub = new T.Group();
    hub.add(new T.Mesh(new T.IcosahedronGeometry(15, 0), core));
    const gyro = [27, 33].map((r, k) => { const o = new T.Mesh(new T.TorusGeometry(r, 1.3, 8, 48), rimM); o.rotation.x = k ? .5 : 1.9; tree.add(o); return o; });
    tree.add(hub);
    const cloud = new T.Group(), bit = new T.OctahedronGeometry(2.4, 0);
    for (let k = 0; k < (lite ? 12 : 26); k++) {
      const a = k * 2.4, r = rnd(44, 74);
      put(cloud, bit, ball, Math.cos(a) * r, rnd(-26, 26), Math.sin(a) * r);
    }
    bake(cloud);
    tree.add(cloud);

    const mine = list.map(({ s, i }, k) => {
      const { x, y, z, top } = slots[k];
      const curve = new T.QuadraticBezierCurve3(new T.Vector3(0, 0, 0), new T.Vector3(x * .5, y * .5, z * 1.5), new T.Vector3(x, y, z));
      curves.push(curve);
      put(tree, new T.TubeGeometry(curve, 16, 2, 7), beam);
      put(tree, new T.SphereGeometry(3.6, 10, 8), rimM, ...curve.getPoint(.55).toArray());
      const o = new T.Mesh(new T.SphereGeometry(10.5, 24, 16), ball), ring = new T.Mesh(new T.TorusGeometry(16.5, 1, 6, 32), rimM), holder = new T.Group();
      ring.rotation.set(1.2, .3, 0);
      holder.position.set(x, y, z);
      holder.add(o, ring);
      const tag = label(s.name, hex, 27, x ? 168 : 330, 'on'), hot = label(s.name, hex, 27, x ? 168 : 330, 'hot');
      [tag, hot].forEach(t => { t.position.set(x, y + (top ? 28 : -28), z); });
      hot.renderOrder = 8;
      hot.visible = false;
      nodes[i] = { g, ring, holder, tag, hot, grow: 1 };
      return [holder, tag, hot];
    }).flat();
    bake(tree, [hub, cloud, ...gyro]);
    tree.add(...mine);
    const spark = new T.Mesh(new T.SphereGeometry(4, 10, 8), new T.MeshBasicMaterial({ color: '#ffffff', fog: false }));
    tree.add(spark);
    return { cell, tree, title, hub, gyro, cloud, curves, spark, mats: [beam, ball, core, rimM], lit: 1, grown: 0 };
  };
  for (const [g, name] of groups.entries()) { trees.push(plant(name, g)); await breathe(); }
  let hover = -1, pinned = -1, spin = 0, squad = -1;
  const tell = () => onSkill(hover >= 0 ? hover : pinned, pinned >= 0 && (hover < 0 || hover === pinned));
  const v = new T.Vector3();
  const toScreen = o => { v.project(cam); o.x = (v.x * .5 + .5) * W; o.y = (.5 - v.y * .5) * H; return o; };
  const pick = e => {
    let best = -1, dist = 44;
    const s = {};
    nodes.forEach((n, i) => {
      if (!trees[n.g].cell.visible) return;
      n.holder.getWorldPosition(v);
      toScreen(s);
      const d = Math.hypot(s.x - e.clientX, s.y + 9 - e.clientY);
      if (d < dist) { dist = d; best = i; }
    });
    return best;
  };
  const ac = new AbortController(), on = (t, n, f, o) => t.addEventListener(n, f, { signal: ac.signal, ...o });
  if (stage) {
    on(stage, 'pointermove', e => { const h = e.pointerType === 'mouse' ? pick(e) : -1; if (h !== hover) { hover = h; tell(); } });
    on(stage, 'pointerleave', () => { hover = -1; tell(); });
    on(stage, 'click', e => { const h = pick(e); pinned = h === pinned ? -1 : h; tell(); });
  }

  /* ---------- Input ---------- */
  const drag = $('#scene'), proxy = new T.PerspectiveCamera();
  proxy.position.set(0, 0, 5);
  const controls = new OrbitControls(proxy, drag);
  Object.assign(controls, {
    enableZoom: false, enablePan: false, enableDamping: true, dampingFactor: .05, rotateSpeed: .8,
    minAzimuthAngle: -1.5, maxAzimuthAngle: 1.5, minPolarAngle: Q - .6, maxPolarAngle: Q + .6
  });
  drag.style.touchAction = 'pan-y';
  let active = 0, queued = 0, morph = 1, hold = 0, auto = !calm;
  const showDevice = i => { active = i; devices.forEach((d, k) => { d.visible = k === i; }); };
  const setDevice = i => {
    if (i === queued) return;
    queued = i;
    if (calm) showDevice(i); else morph = morph < .5 ? morph : 0;
    onDevice(i);
  };
  controls.addEventListener('start', () => { hold = 0; });
  const look = { x: 0, y: 0 }, eased = { x: 0, y: 0 };
  if (!calm) on(window, 'pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    look.x = e.clientX / innerWidth * 2 - 1;
    look.y = e.clientY / innerHeight * 2 - 1;
  }, { passive: true });

  /* ---------- Layout ---------- */
  let composer, W = 1, H = 1, tops = [], sizes = [], aboutY = 0;
  if (post) {
    const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }] = post;
    composer = new EffectComposer(renderer, new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, samples: 2 }));
    composer.addPass(new RenderPass(scene, cam));
    composer.addPass(new UnrealBloomPass(new T.Vector2(innerWidth, innerHeight), .38, .5, .8));
    composer.addPass(new OutputPass());
  }
  const treeGrid = w => { const cols = w >= 1080 ? 3 : w >= 700 ? 2 : 1; return { cols, rows: cols === 1 ? 1 : Math.ceil(groups.length / cols), k: w / cols / CELL_W }; };
  const measure = () => {
    if (stage) {
      const { rows, k } = treeGrid(stage.clientWidth), h = Math.round(rows * CELL_H * k) + 'px';
      if (stage.style.height !== h) stage.style.height = h;
    }
    const at = e => e.getBoundingClientRect().top + scrollY;
    const els = SECTIONS.map(id => document.getElementById(id));
    tops = els.map(at);
    sizes = els.map(e => e.offsetHeight || 1);
    aboutY = at($('#about .sec-h') || els[1]);
  };
  let sharp = lite ? 1.25 : 1.5;
  const resize = () => {
    // The canvas is as tall as the largest viewport, so a phone's sliding address bar does not reallocate it mid-scroll.
    const w = innerWidth, h = canvas.clientHeight || innerHeight, pr = Math.min(devicePixelRatio || 1, sharp);
    if (w === W && h === H && pr === renderer.getPixelRatio()) return measure();
    W = w; H = h;
    renderer.setPixelRatio(pr);
    renderer.setSize(W, H, false);
    if (composer) { composer.setPixelRatio(pr); composer.setSize(W, H); }
    cam.aspect = W / H;
    px.value = H * pr;
    measure();
  };
  resize();
  on(window, 'resize', resize);
  const ro = new ResizeObserver(measure);
  ro.observe(document.body);

  /* ---------- Frame ---------- */
  const halfH = Math.tan(FOV * Math.PI / 360) * DEPTH;
  const colors = MOODS.map(c => new T.Color(c)), haze = HORIZON.map(c => new T.Color(c)), soil = GROUND.map(c => new T.Color(c)), neon = NEON.map(p => p.map(c => new T.Color(c))), target = new T.Vector3(), path = new T.CatmullRomCurve3(
    [[0, 0], [1.6, .3], [-1.6, .7], [0, .5], [1.8, .9], [-1.2, .6], [0, .5], [0, .5]].map(([x, y], i) => new T.Vector3(x, y, -GAP * i)));
  let P = 0, now = 0, last = 0, raf = 0, dead = false, visible = true, exploded = false, warp = null, punch = 0, nextGlitch = 4, snap = true, scl = 1;

  const layoutOrbs = dt => {
    const r = stage && stage.getBoundingClientRect();
    orbs.visible = !!r && r.height > 0 && r.bottom > 0 && r.top < H;
    if (!orbs.visible) { pop?.classList.remove('show'); return; }
    if (!calm) spin += dt;
    const u = 2 * halfH / H, { cols, k } = treeGrid(r.width), active = hover >= 0 ? hover : pinned;
    const single = Math.max(0, active >= 0 ? nodes[active].g : squad), ease = calm ? 1 : 1 - Math.exp(-9 * dt);
    trees.forEach((t, g) => {
      t.cell.visible = cols > 1 || g === single;
      if (!t.cell.visible) { t.grown = 0; return; }
      const cx = r.left + r.width / cols * ((cols > 1 ? g % cols : 0) + .5), cyy = r.top + CELL_H * k * ((cols > 1 ? Math.floor(g / cols) : 0) + .5);
      t.cell.position.set((cx - W / 2) * u, (H / 2 - cyy) * u, 0);
      t.cell.scale.setScalar(k * u);
      if (cyy < H * .95) t.grown += (1 - t.grown) * (calm ? 1 : 1 - Math.exp(-3.5 * dt));
      t.tree.scale.setScalar(Math.max(.001, t.grown * .95));
      t.tree.rotation.set(Math.sin(spin * .4 + g * 2) * .06 + eased.y * .07, Math.sin(spin * .55 + g) * .2 + eased.x * .12, 0);
      t.hub.rotation.set(spin * .5, spin * .8, 0);
      t.gyro.forEach((o, q) => { o.rotation.y = spin * (q ? -.9 : .7); });
      t.cloud.rotation.y = spin * .35;
      t.lit += ((cols === 1 || squad < 0 || squad === g ? 1 : .45) - t.lit) * ease;
      const dim = t.lit < .98;
      t.mats.forEach(m => { m.transparent = dim; m.opacity = t.lit; });
      t.title.material.opacity = t.lit;
      const run = spin * .7 + g * .37;
      t.spark.visible = !calm && !dim;
      t.curves[Math.floor(run) % t.curves.length].getPoint(run % 1, t.spark.position);
    });
    nodes.forEach((n, i) => {
      const me = i === active, [a, b] = n.tag.userData.size;
      n.grow += ((me ? 1.45 : 1) - n.grow) * ease;
      n.holder.scale.setScalar(n.grow);
      n.ring.rotation.z = spin * (me ? 4 : 1) + i;
      n.hot.visible = me;
      n.tag.visible = !me;
      n.hot.scale.set(a * n.grow, b * n.grow, 1);
      n.tag.material.opacity = Math.max(.75, trees[n.g].lit);
    });
    if (pop) {
      const at = {};
      if (active >= 0 && trees[nodes[active].g].cell.visible) {
        nodes[active].holder.getWorldPosition(v);
        toScreen(at);
        const up = at.y > 230;
        pop.style.transform = `translate(${clamp(at.x, 140, W - 140).toFixed(1)}px,${(at.y + (up ? -62 : 62) * k).toFixed(1)}px) translate(-50%,${up ? '-100%' : '0'})`;
      }
      pop.classList.toggle('show', at.x !== undefined && at.y > 70 && at.y < H);
    }
  };

  // Phones draw the scene at 30 FPS. If one still cannot keep up, the resolution drops in steps.
  let slow = 0, frames = 0;
  const pace = gap => {
    if (gap > 250) return;
    slow += gap;
    if (++frames < 45) return;
    if (slow / frames > 42 && sharp > .75) { sharp -= .25; resize(); }
    slow = frames = 0;
  };
  const frame = ms => {
    raf = requestAnimationFrame(frame);
    if (lite) {
      if (ms - last < 28) return;
      pace(ms - last);
    }
    const dt = Math.min(.05, Math.max(0, (ms - last) / 1000));
    last = ms;
    if (!calm) now += dt;
    time.value = now;
    const sy = scrollY, wide = W >= 900;
    const damp = k => snap || calm ? 1 : 1 - Math.exp(-k * dt);

    let i = 0;
    while (i < 6 && tops[i + 1] <= sy + H / 2) i++;
    const goal = clamp(i + (sy + H / 2 - tops[i]) / sizes[i], 0, 6.7);
    P += (goal - P) * damp(3.5);
    path.getPoint(clamp(P / 7), cam.position);
    eased.x += (look.x - eased.x) * damp(5);
    eased.y += (look.y - eased.y) * damp(5);
    cam.rotation.set(-eased.y * .03, -eased.x * .05, Math.sin(P * 1.8) * .035);
    camZ.value = cam.position.z;
    floor.position.z = cam.position.z - 60;
    const mood = Math.min(5, Math.floor(P));
const tone = smooth((P - mood - .55) / .45), mix = (x, y) => x + (y - x) * tone;
    scene.background.lerpColors(colors[mood], colors[mood + 1], tone);
    neonA.value.lerpColors(neon[mood][0], neon[mood + 1][0], tone);
    neonB.value.lerpColors(neon[mood][1], neon[mood + 1][1], tone);
    ground.value.lerpColors(soil[mood], soil[mood + 1], tone);
    gridU.value = mix(GRID[mood], GRID[mood + 1]);
    cy.color.copy(neonA.value);
    mg.color.copy(neonB.value);
    wire.color.copy(neonA.value);
    const s0 = SUN[mood], s1 = SUN[mood + 1];
    sunU.uO.value = mix(s0.o, s1.o);
    sunU.uQ.value = mix(s0.q, s1.q);
    sunU.uS.value = mix(s0.s, s1.s);
    sunU.uT1.value.lerpColors(s0.a, s1.a, tone);
    sunU.uT2.value.lerpColors(s0.b, s1.b, tone);
    sun.scale.setScalar(mix(s0.r, s1.r));
    sun.position.y = mix(s0.y, s1.y);
    starU.value = mix(STARS[mood], STARS[mood + 1]);
    glowU.value.lerpColors(haze[mood], haze[mood + 1], tone);
    scene.fog.color.lerpColors(scene.background, glowU.value, .35);
    sun.visible = sunU.uO.value > .01;
    worlds.forEach(g => {
      const k = g.userData.i, up = smooth((P - k + .5) / .45) * (k === 6 ? 1 : 1 - smooth((P - k - .8) / .4));
      g.visible = up > .01;
      g.scale.y = Math.max(.001, up);
    });
    movers.forEach(m => {
      if (!m.o.parent.visible) return;
      if (m.spin) m.o.rotation.y = now * m.spin + m.k;
      if (m.fly) m.o.position.x = (((now * m.fly + m.k * 27) % 130) + 130) % 130 - 65;
      if (m.drive) m.o.position.z = (((now * m.drive + m.k * 16) % 96) + 96) % 96 - 92;
      if (m.fall) m.o.position.y = m.fall - (now * .9 + m.k * 3) % (m.fall - .6);
      else if (m.bob) m.o.position.y = m.y + Math.sin(now * .8 + m.k) * m.bob;
    });
    portalA.value = rimMat.opacity = smooth((P - 5.2) / .8);
    portal.visible = portalA.value > 0;

    const e = Math.sin(Math.PI * smooth(sy / Math.max(1, sizes[0] - H * .35)));
    const m = clamp((H * 1.05 - (aboutY - sy)) / (H * .75)), b = smooth(m);
    if (e > .9 && active === 0 && !exploded) { exploded = true; onExplode(); }
    const halfW = halfH * W / H, base = wide ? clamp(halfW / 8.4, .5, 1.05) : clamp(halfW * 2 / 7, .4, .9);
    const hx = wide ? .48 : 0, hy = wide ? .1 : .52 + sy / H * 2;
    const ay = 1 - 2 * (aboutY - sy + 50) / H;
    target.set((hx + (.55 - hx) * b) * halfW, (hy + (ay - hy) * b) * halfH, -DEPTH);
    let s = base * (1 - .24 * e) * (1 - .5 * b), w = 0;
    if (warp) {
      w = clamp((ms - warp) / 1500);
      const q = w * w * w;
      target.x *= 1 - smooth(w * 1.6);
      target.y *= 1 - smooth(w * 1.6);
      target.z = -DEPTH + q * (DEPTH + 1.5);
      punch = q;
    } else punch *= Math.exp(-5 * dt);
    headset.position.lerp(target, warp ? Math.max(.25, w) : damp(8));
    scl += (s - scl) * damp(8);
    headset.scale.setScalar(scl);
    headset.visible = Math.abs(headset.position.y) < halfH * 1.7;
    controls.update();
    const calmDown = 1 - smooth(w * 1.6);
    headset.rotation.set(
      (Q - controls.getPolarAngle() + eased.y * .2 + .1 + e * .22) * calmDown,
      (-controls.getAzimuthalAngle() + eased.x * .35 - .38 + e * (active === 1 ? .75 : 1.3) + b * .9) * calmDown,
      Math.sin(now * .7) * .025);
    if (!warp) headset.position.y += Math.sin(now * 1.2) * .012;
    parts.forEach(g => g.position.copy(g.userData.home).addScaledVector(g.userData.out, e));
    const pulse = 1 + .35 * Math.sin(now * 2.6);
    M.ring.color.copy(neonA.value).multiplyScalar(1.8 * pulse);
    let flick = 1;
    if (!lite && !calm && now > nextGlitch) {
      flick = Math.random();
      headset.position.x += (Math.random() - .5) * .07;
      if (now > nextGlitch + .13) nextGlitch = now + 4 + Math.random() * 4;
    }
    M.strip.color.copy(neonA.value).multiplyScalar(2.1 * flick);

    hold += dt;
    if (e > .05 || warp || hots?.querySelector('[aria-expanded=true]')) hold = 0;
    if (auto && hold > 5.5) { hold = 0; setDevice((queued + 1) % 3); }
    if (morph < 1) {
      morph = Math.min(1, morph + dt / 1.1);
      if (morph >= .5 && active !== queued) showDevice(queued);
    }
    holo.rotation.y = now * .9;
    const solid = Math.min(Math.abs(2 * m - 1), Math.abs(2 * morph - 1));
    const line = solid > .995 ? 1e4 : cam.position.y + headset.position.y + (-1.6 + 3.2 * solid) * scl;
    cut.constant = line;
    cutInv.constant = -line;
    wires.forEach(x => { x.visible = solid <= .995; });

    warpU.value = punch;
    streaks.visible = punch > .01;
    const fov = FOV + 62 * punch;
    if (Math.abs(cam.fov - fov) > .01 || snap || cam.userData.a !== cam.aspect) { cam.fov = fov; cam.userData.a = cam.aspect; cam.updateProjectionMatrix(); }
    layoutOrbs(dt);
    snap = false;
    composer ? composer.render(dt) : renderer.render(scene, cam);

    if (hots) {
      const show = !warp && active === 0 && morph >= 1 && b < .04 && headset.visible;
      hots.classList.toggle('show', show);
      if (show) hotList.forEach(h => {
        const o = {};
        v.setFromMatrixPosition(h.obj.matrixWorld);
        toScreen(o);
        h.el.style.transform = `translate(${o.x.toFixed(1)}px,${o.y.toFixed(1)}px)`;
        h.el.classList.toggle('flip', o.x > W - 270);
      });
    }
    if (warp && w >= 1) { warp = null; snap = true; warpDone(); }
  };
  let warpDone = () => {};
  const run = () => {
    cancelAnimationFrame(raf);
    if (!dead && visible && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); }
  };
  const io = new IntersectionObserver(es => { visible = es[es.length - 1].isIntersecting; run(); });
  if (lite) {
    // Compile shaders in the background before the first frame; the time limit covers drivers that never report back.
    await breathe();
    await Promise.race([renderer.compileAsync(scene, cam).catch(() => {}), new Promise(r => setTimeout(r, 4000))]);
    // Then draw each part once while the canvas is still hidden, so its upload cost is not paid in one frame or mid-scroll.
    const pieces = [stars, floor, ...parts, ...worlds, portal, ...trees.map(t => t.cell)], lids = [...devices, orbs];
    const shown = [...pieces, ...lids].map(o => [o, o.visible]);
    pieces.forEach(o => { o.visible = false; });
    lids.forEach(o => { o.visible = true; });
    for (const o of pieces) {
      if (!alive()) break;
      o.visible = true;
      // Parts outside the camera's view must be drawn as well.
      const culled = [];
      o.traverse(x => { if (x.frustumCulled) { x.frustumCulled = false; culled.push(x); } });
      renderer.render(scene, cam);
      culled.forEach(x => { x.frustumCulled = true; });
      o.visible = false;
      await breathe();
    }
    shown.forEach(([o, on]) => { o.visible = on; });
  }
  io.observe(canvas);
  on(document, 'visibilitychange', run);
  run();

  return {
    look(x, y) { look.x = clamp(x, -1, 1); look.y = clamp(y, -1, 1); },
    focusGroup(i) { squad = i; },
    focusSkill(i) { hover = i; tell(); },
    setDevice(i) { auto = false; setDevice(i); },
    warp() { return new Promise(done => { queued = 0; morph = 1; showDevice(0); onDevice(0); warpDone = done; warp = performance.now(); }); },
    dispose() {
      dead = true;
      cancelAnimationFrame(raf);
      warpDone();
      ac.abort();
      io.disconnect();
      ro.disconnect();
      controls.dispose();
      drag.style.touchAction = '';
      hots?.classList.remove('show');
      pop?.classList.remove('show');
      [scene, room].forEach(r => r.traverse(o => {
        o.geometry?.dispose();
        [o.material].flat().forEach(x => { x?.map?.dispose(); x?.dispose(); });
        if (o.isInstancedMesh) o.dispose();
      }));
      envRT.dispose();
      composer?.passes.forEach(p => p.dispose?.());
      composer?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    }
  };
}
