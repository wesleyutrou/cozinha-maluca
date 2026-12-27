import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const $ = id => document.getElementById(id);
const rnd = (a, b) => a + Math.random() * (b - a);
const { clamp, lerp } = THREE.MathUtils;
const local = ['localhost', '127.0.0.1'].includes(location.hostname);
if (local && new URLSearchParams(location.search).has('simular')) {
  const { XRDevice, metaQuest3 } = await import('https://cdn.jsdelivr.net/npm/iwer@2.0.1/+esm');
  window.oculos = new XRDevice(metaQuest3); window.oculos.installRuntime();
}

// ───────── Ajustes do jogo ─────────
const DURACAO = 150, RUSH = 35;
const BANCADA = 1.0;          // altura da bancada no mundo
const OLHOS = 0.55;           // altura dos olhos acima da bancada (a posição do jogador se ajusta a isto)
const T_CARNE = 5, T_QUEIMA = 14, CORTES = 3, PORCOES = 3;
const ALCANCE = 0.15;         // distância para a mão "puxar" um item
const PEDIDOS = [
  [['carne'], ['carne', 'queijo']],
  [['carne', 'queijo'], ['carne', 'tomateF'], ['carne', 'alfaceF']],
  [['carne', 'queijo', 'tomateF'], ['carne', 'alfaceF', 'tomateF'], ['queijo', 'tomateF', 'alfaceF'], ['carne', 'carne', 'queijo']],
  [['carne', 'queijo', 'alfaceF', 'tomateF'], ['carne', 'carne', 'queijo', 'tomateF'], ['carne', 'queijo', 'tomateF']],
];
const NOMES = { pao: 'Pão', carne: 'Carne', queijo: 'Queijo', tomateF: 'Tomate', alfaceF: 'Alface' };

// ───────── Base ─────────
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xffd9a8, 14, 48);
const rig = new THREE.Group(); scene.add(rig);
const camera = new THREE.PerspectiveCamera(60, 1, 0.03, 120); rig.add(camera);
const sol = new THREE.DirectionalLight(0xfff0d0, 2.3);
sol.position.set(-1.6, 4.2, 2.2); sol.target.position.set(0, 1, -0.9); sol.castShadow = true;
sol.shadow.mapSize.set(2048, 2048);
Object.assign(sol.shadow.camera, { left: -1.8, right: 1.8, top: 1.8, bottom: -1.6, near: 0.5, far: 9 });
sol.shadow.bias = -0.0008; sol.shadow.normalBias = 0.01;
scene.add(sol, sol.target, new THREE.HemisphereLight(0xfffaf0, 0xc08a90, 1.9));

// ───────── Geometria ─────────
function peca(geo, cor, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  g.clearGroups(); g.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z);
  const c = new THREE.Color(cor), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
const caixa = (w, h, d, r = 0.012) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1));
const cil = (a, b, h, s = 20) => new THREE.CylinderGeometry(a, b, h, s);
const bola = (r, w = 20, h = 14) => new THREE.SphereGeometry(r, w, h);
const cone = (r, h, s = 14) => new THREE.ConeGeometry(r, h, s);
// Disco de cantos arredondados, com a base em y=0
function disco(r, h, b = h * 0.45, s = 28) {
  const p = [new THREE.Vector2(0.0001, 0), new THREE.Vector2(r - b, 0)];
  for (let i = 1; i < 6; i++) { const a = -Math.PI / 2 + i / 6 * Math.PI; p.push(new THREE.Vector2(r - b + Math.cos(a) * b, h / 2 + Math.sin(a) * h / 2)); }
  p.push(new THREE.Vector2(r - b, h), new THREE.Vector2(0.0001, h));
  return new THREE.LatheGeometry(p, s);
}
const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62 });
const matBrilho = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0.15 });
function malha(pecas, m = mat, sombra = true) {
  const o = new THREE.Mesh(Array.isArray(pecas) ? mergeGeometries(pecas) : pecas, m);
  o.castShadow = o.receiveShadow = sombra; return o;
}

// ───────── Lá fora: um planeta esquisito ─────────
scene.add(new THREE.Mesh(new THREE.SphereGeometry(60, 24, 16), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `varying vec3 d;void main(){float y=normalize(d).y;
  vec3 c=mix(vec3(1.,.70,.40),vec3(.32,.72,.66),smoothstep(-.02,.34,y));c=mix(c,vec3(.07,.36,.45),smoothstep(.3,1.,y));
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
  }`,
})));
{
  const p = [peca(cil(46, 46, 0.2, 40), 0xd98fae, 0, -0.1, 0)];
  for (let i = 0; i < 17; i++) { const a = rnd(-2.7, -0.44), r = rnd(17, 34), s = rnd(2, 5); p.push(peca(bola(s, 14, 8).scale(1.5, 0.55, 1), [0xc4749c, 0xb9668f, 0xd287a0][i % 3], Math.cos(a) * r, 0, Math.sin(a) * r)); }
  for (let i = 0; i < 26; i++) {
    const x = rnd(-13, 13), z = rnd(-20, -5.5), h = rnd(0.8, 2.6), c = [0xe8432e, 0xf5b52e, 0x7a4fa3][i % 3];
    if (Math.abs(x) < 1.2 && z > -9) continue;
    p.push(peca(cil(0.05, 0.1, h, 8), 0xffe9c4, x, h / 2, z), peca(bola(rnd(0.3, 0.6), 14, 10).scale(1, 0.75, 1), c, x, h, z));
  }
  p.push(peca(bola(5.5, 28, 20), 0xffe3b0, -17, 17, -40), peca(new THREE.TorusGeometry(8, 0.45, 8, 48), 0xf08a5d, -17, 17, -40, 1.25, 0.2, 0.3));
  const fora = malha(p, new THREE.MeshLambertMaterial({ vertexColors: true, fog: true }), false); fora.position.y = -0.4; scene.add(fora);
}

// ───────── O food truck ─────────
const AZUL = 0x2a9d8f, AZUL2 = 0x1f7f78, CREME = 0xfff1d6, TOMATE = 0xe8432e, MOSTARDA = 0xf5b52e, ROXO = 0x3a1f3d;
{
  const p = [];
  for (let i = -4; i < 4; i++) for (let j = -2; j < 3; j++) p.push(peca(new THREE.BoxGeometry(0.5, 0.04, 0.5), (i + j) & 1 ? CREME : AZUL, i * 0.5 + 0.25, -0.02, j * 0.5 + 0.1));
  // bancada
  p.push(peca(caixa(1.9, 0.05, 0.92, 0.02), 0xffe2b0, 0, BANCADA - 0.025, -0.72));
  p.push(peca(new THREE.BoxGeometry(1.84, 0.92, 0.78), AZUL2, 0, 0.47, -0.74));
  for (let i = 0; i < 4; i++) p.push(peca(caixa(0.42, 0.5, 0.03), AZUL, -0.68 + i * 0.453, 0.56, -0.345), peca(caixa(0.14, 0.02, 0.03), MOSTARDA, -0.68 + i * 0.453, 0.74, -0.32));
  // paredes com janela
  const z = -1.2;
  for (const s of [-1, 1]) {
    p.push(peca(new THREE.BoxGeometry(0.5, 2.7, 0.08), CREME, s * 1.75, 1.35, z), peca(caixa(0.07, 1.42, 0.12), TOMATE, s * 1.5, 1.66, z));
    p.push(peca(new THREE.BoxGeometry(0.06, 2.7, 2.4), CREME, s * 2, 1.35, 0), peca(new THREE.BoxGeometry(0.07, 0.9, 2.4), AZUL, s * 1.99, 0.45, 0));
    p.push(peca(caixa(0.26, 0.03, 1.1), 0xb87a4b, s * 1.85, 1.5, -0.4));
    for (let i = 0; i < 4; i++) p.push(peca(cil(0.07, 0.07, 0.17), [TOMATE, MOSTARDA, 0x7a4fa3, AZUL][(i + (s > 0)) % 4], s * 1.85, 1.6, -0.8 + i * 0.25), peca(cil(0.073, 0.073, 0.025), CREME, s * 1.85, 1.69, -0.8 + i * 0.25));
  }
  p.push(peca(new THREE.BoxGeometry(4, 0.4, 0.08), CREME, 0, 2.55, z), peca(caixa(3.1, 0.07, 0.12), TOMATE, 0, 2.36, z));
  p.push(peca(new THREE.BoxGeometry(4, 0.95, 0.08), CREME, 0, 0.47, z), peca(caixa(3.1, 0.05, 0.26, 0.02), 0xb87a4b, 0, 0.975, z - 0.05));
  p.push(peca(new THREE.BoxGeometry(4, 2.7, 0.06), CREME, 0, 1.35, 1.2), peca(new THREE.BoxGeometry(4, 0.05, 2.4), CREME, 0, 2.72, 0));
  // toldo listrado
  for (let i = 0; i < 12; i++) { const c = i & 1 ? CREME : TOMATE, x = -1.51 + i * 0.275; p.push(peca(new THREE.BoxGeometry(0.275, 0.025, 0.8).translate(0, 0, -0.4), c, x, 2.52, z, -0.32), peca(cil(0.137, 0.137, 0.025, 16), c, x, 2.27, z - 0.76, Math.PI / 2)); }
  const caminhao = malha(p); caminhao.castShadow = false; scene.add(caminhao);
}

// ───────── Som (sintetizado) ─────────
let ac, mestre, ruido, chiadoG;
function ligarSom() {
  if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
  ac = new AudioContext(); mestre = ac.createGain(); mestre.gain.value = 0.55; mestre.connect(ac.destination);
  ruido = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = ruido.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(); chiadoG = ac.createGain(); chiadoG.gain.value = 0;
  s.buffer = ruido; s.loop = true; f.type = 'highpass'; f.frequency.value = 3800; s.connect(f).connect(chiadoG).connect(mestre); s.start();
}
function nota(f1, f2, dur, vol, tipo = 'sine', em = 0) {
  if (!ac) return; const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + em;
  o.type = tipo; o.frequency.setValueAtTime(f1, t); o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g).connect(mestre); o.start(t); o.stop(t + dur);
}
function sopro(freq, dur, vol, tipo = 'bandpass') {
  if (!ac) return; const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime;
  s.buffer = ruido; f.type = tipo; f.frequency.value = freq; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(f).connect(g).connect(mestre); s.start(t, Math.random()); s.stop(t + dur);
}
const som = {
  pegar: () => nota(420, 700, 0.08, 0.2), por: () => { nota(260, 150, 0.1, 0.35); sopro(700, 0.06, 0.2); },
  cortar: () => { nota(900, 300, 0.05, 0.15, 'square'); sopro(2200, 0.07, 0.45); nota(140, 90, 0.08, 0.4); },
  sino: () => { nota(1760, 1755, 0.9, 0.3); nota(2640, 2630, 0.6, 0.15); nota(4400, 4390, 0.25, 0.08); },
  pronto: () => { nota(880, 880, 0.1, 0.16, 'triangle'); nota(1175, 1175, 0.16, 0.16, 'triangle', 0.1); },
  errado: () => { nota(200, 120, 0.25, 0.2, 'square'); }, sumir: () => sopro(900, 0.15, 0.15),
  mastigar: t => { [0, 0.16, 0.32].forEach(a => nota(180 * t, 90 * t, 0.1, 0.35, 'sawtooth', a)); nota(260 * t, 520 * t, 0.3, 0.18, 'triangle', 0.55); },
  ola: t => { nota(200 * t, 320 * t, 0.16, 0.16, 'sawtooth'); nota(320 * t, 240 * t, 0.2, 0.16, 'sawtooth', 0.16); },
  bravo: t => nota(170 * t, 70 * t, 0.6, 0.25, 'sawtooth'), moeda: () => { nota(988, 988, 0.08, 0.14, 'square'); nota(1319, 1319, 0.25, 0.14, 'square', 0.08); },
  fim: () => [523, 659, 784, 1047].forEach((f, i) => nota(f, f, 0.35, 0.22, 'triangle', i * 0.13)),
};
const BAIXO = [131, 0, 196, 0, 131, 165, 196, 0, 175, 0, 262, 0, 196, 0, 247, 196], MEL = [0, 659, 0, 784, 0, 659, 523, 0, 0, 698, 0, 880, 0, 784, 0, 587];
let mT = 0, mI = 0;
function musica(dt) { mT -= dt; if (mT > 0) return; mT += J.tempo < RUSH ? 0.155 : 0.2; if (mT < 0) mT = 0; const i = mI++ % 16; if (BAIXO[i]) nota(BAIXO[i], BAIXO[i], 0.2, 0.13, 'triangle'); if (MEL[i]) nota(MEL[i], MEL[i], 0.12, 0.035, 'square'); if (i % 4 === 2) sopro(7000, 0.03, 0.05, 'highpass'); }

// ───────── Ingredientes ─────────
const R = 0.066;
function alfaceGeo() { const g = disco(R * 1.16, 0.009, 0.004, 48), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z) / R; p.setY(i, p.getY(i) + Math.sin(Math.atan2(z, x) * 8) * 0.007 * r * r); } g.computeVertexNormals(); return g; }
function queijoGeo() { const g = new THREE.BoxGeometry(0.125, 0.006, 0.125, 8, 1, 8), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const d = Math.max(0, Math.hypot(p.getX(i), p.getZ(i)) - R * 0.95); p.setY(i, p.getY(i) + 0.003 - d * 0.75); } g.computeVertexNormals(); return g; }
const sementes = []; for (let i = 0; i < 20; i++) { const a = i * 2.4, r = Math.sqrt(i / 20) * 0.047; sementes.push(peca(bola(0.0035, 6, 5).scale(1, 0.6, 1.6), 0xfff1d6, Math.cos(a) * r, 0.046 * Math.sqrt(1 - (r / R) ** 2) + 0.002, Math.sin(a) * r)); }
const carneGeo = c => { const g = peca(disco(R, 0.02), c), k = g.attributes.color, p = g.attributes.position; for (let i = 0; i < p.count; i++) { const s = 0.88 + 0.2 * Math.abs(Math.sin(p.getX(i) * 260) * Math.cos(p.getZ(i) * 230)); k.setXYZ(i, k.getX(i) * s, k.getY(i) * s, k.getZ(i) * s); } return g; };
const GEO = {
  base: peca(disco(R, 0.026, 0.01), 0xe39a4a),
  topo: mergeGeometries([peca(new THREE.SphereGeometry(R, 28, 12, 0, 6.2832, 0, Math.PI / 2).scale(1, 0.7, 1), 0xe08d3c), peca(cil(R, R * 0.96, 0.006, 28), 0xffe2b0, 0, -0.002, 0), ...sementes]),
  carne: carneGeo(0xe0707a), carneOk: carneGeo(0x7d4226), carneQ: carneGeo(0x2b2326),
  queijo: peca(queijoGeo(), 0xffc02e), alfaceF: peca(alfaceGeo(), 0x7cc142),
  tomateF: mergeGeometries([peca(disco(R * 0.93, 0.01), 0xe8432e), ...[0, 1, 2, 3, 4].map(i => peca(cil(0.012, 0.012, 0.0112, 10), 0xff8f6b, Math.cos(i * 1.257) * 0.036, 0.0052, Math.sin(i * 1.257) * 0.036))]),
  tomate: mergeGeometries([peca(bola(0.052).scale(1, 0.86, 1), 0xe8432e, 0, 0.044, 0), ...[0, 1, 2, 3, 4].map(i => peca(cone(0.009, 0.034, 5), 0x4c9a3b, Math.cos(i * 1.257) * 0.014, 0.089, Math.sin(i * 1.257) * 0.014, 0, 0, i < 2 || i > 3 ? -1.2 : 1.2))]),
  alface: (() => { const g = peca(new THREE.IcosahedronGeometry(0.062, 4), 0x7cc142, 0, 0.054, 0), p = g.attributes.position, k = g.attributes.color; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i) - 0.054, z = p.getZ(i), n = Math.sin(x * 95 + y * 50) * Math.cos(z * 90 - y * 40), s = 1 + n * 0.09; p.setXYZ(i, x * s, y * s + 0.054, z * s); const c = 0.86 + n * 0.22; k.setXYZ(i, k.getX(i) * c, k.getY(i) * c, k.getZ(i) * c); } g.computeVertexNormals(); return g; })(),
  faca: mergeGeometries([peca(caixa(0.022, 0.026, 0.11, 0.01), TOMATE, 0, 0, 0.02), peca(caixa(0.004, 0.05, 0.17, 0.002), 0xe3e8ee, 0, -0.008, -0.12)]),
};
const ALT = { base: 0.026, topo: 0.048, carneOk: 0.02, queijo: 0.007, tomateF: 0.011, alfaceF: 0.012 };
function criar(tipo) { const m = malha(GEO[tipo], tipo.startsWith('tomate') ? matBrilho : mat); m.userData.tipo = tipo; scene.add(m); return m; }
function trocar(m, tipo) { m.geometry = GEO[tipo]; m.userData.tipo = tipo; }

// ───────── Partículas e textos ─────────
const NP = 160, parts = Array.from({ length: NP }, () => ({ p: V(), v: V(), t: 0, d: 1, s: 1, g: 1 }));
const pM = new THREE.InstancedMesh(new THREE.SphereGeometry(0.008, 6, 5), new THREE.MeshBasicMaterial(), NP); pM.frustumCulled = false; scene.add(pM);
const O = new THREE.Object3D(), C = new THREE.Color(); let pI = 0; for (let i = 0; i < NP; i++) pM.setColorAt(i, C.set(0xffffff));
function espirrar(pos, cor, n = 10, f = 0.8, s = 1, g = 1) { for (let i = 0; i < n; i++) { pI = (pI + 1) % NP; const q = parts[pI]; q.p.copy(pos); q.v.set(rnd(-1, 1), rnd(0.3, 1.5), rnd(-1, 1)).multiplyScalar(f); q.t = q.d = rnd(0.3, 0.7); q.s = s * rnd(0.6, 1.4); q.g = g; pM.setColorAt(pI, C.set(cor)); } pM.instanceColor.needsUpdate = true; }
const texs = {}, avisos = [];
function flutuar(txt, pos, cor = '#fff6df', tam = 1) {
  const k = txt + cor;
  if (!texs[k]) { const c = document.createElement('canvas'); c.width = 768; c.height = 128; const x = c.getContext('2d'); x.font = '400 66px Chango,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round'; x.lineWidth = 18; x.strokeStyle = '#3a1f3d'; x.strokeText(txt, 384, 64); x.fillStyle = cor; x.fillText(txt, 384, 64); texs[k] = new THREE.CanvasTexture(c); texs[k].colorSpace = THREE.SRGBColorSpace; }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: texs[k], depthTest: false, fog: false, toneMapped: false })); s.renderOrder = 9; s.position.copy(pos); s.scale.set(0.6 * tam, 0.1 * tam, 1); s.userData.t = 1.2; scene.add(s); avisos.push(s);
}
function painel(w, h, pw, ph) { const c = document.createElement('canvas'); c.width = pw; c.height = ph; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, transparent: true, fog: false, toneMapped: false })); return { m, t, c, x: c.getContext('2d') }; }

// ───────── Estações da bancada ─────────
// Cada estação tem posição, um objeto que "pula" quando a mão chega perto, ativo() e agir(mao).
const estacoes = [], pB = (x, z, y = 0) => V(x, BANCADA + y, z);
function estacao(pos, obj, ativo, agir, raio = ALCANCE) { const e = { pos, obj, ativo, agir, raio, foco: 0 }; estacoes.push(e); return e; }
const caixas = {};
for (const [tipo, x, cor] of [['tomate', -0.56, AZUL], ['alface', -0.33, MOSTARDA], ['pao', -0.1, TOMATE], ['queijo', 0.13, 0x7a4fa3], ['carne', 0.48, AZUL]]) {
  const z = -0.72, l = 0.21, h = 0.07;
  scene.add(malha([peca(caixa(l, 0.02, 0.2), cor, x, BANCADA + 0.01, z), peca(caixa(l, h, 0.016), cor, x, BANCADA + h / 2, z + 0.095), peca(caixa(l, h, 0.016), cor, x, BANCADA + h / 2, z - 0.095), peca(caixa(0.016, h, 0.2), cor, x - l / 2 + 0.008, BANCADA + h / 2, z), peca(caixa(0.016, h, 0.2), cor, x + l / 2 - 0.008, BANCADA + h / 2, z)]));
  const g = new THREE.Group(), geo = GEO[tipo === 'pao' ? 'topo' : tipo]; g.position.copy(pB(x, z, 0.02));
  const pilha = { queijo: 6, carne: 4 }[tipo];
  if (pilha) for (let i = 0; i < pilha; i++) { const m = malha(geo); m.position.y = i * (tipo === 'queijo' ? 0.011 : 0.022) + 0.012; m.rotation.y = i * 0.3; g.add(m); }
  else for (const [a, b, c] of [[-0.045, 0, 0.035], [0.045, 0, 0.03], [-0.04, 0.005, -0.045], [0.045, 0, -0.045], [0, 0.05, 0]]) { const m = malha(geo, tipo === 'tomate' ? matBrilho : mat); m.scale.setScalar(tipo === 'pao' ? 0.78 : 0.86); m.position.set(a, b + 0.005, c); m.rotation.y = a * 40; g.add(m); }
  scene.add(g);
  caixas[tipo] = estacao(pB(x, z, 0.08), g, () => true, mao => segurar(mao, criar(tipo === 'pao' ? 'topo' : tipo)));
}
const tabuas = [-0.54, -0.3].map(x => {
  scene.add(malha([peca(caixa(0.21, 0.018, 0.2, 0.008), 0xc98a52, x, BANCADA + 0.009, -0.45), peca(caixa(0.21, 0.004, 0.02), 0xa56c3c, x, BANCADA + 0.017, -0.37)]));
  const t = { x, tipo: null, cortes: 0, porcoes: 0, g: new THREE.Group(), lugar: pB(x, -0.45, 0.018) }; t.g.position.copy(t.lugar); scene.add(t.g);
  t.est = estacao(pB(x, -0.45, 0.06), t.g, () => !!t.tipo, mao => {
    if (t.porcoes) { segurar(mao, criar(t.tipo + 'F')); t.g.children.at(-1).removeFromParent(); if (!--t.porcoes) t.tipo = null; }
    else { cortar(t); if (!mao.vr) facaPC = { t: 0.18, x }; }
  }); return t;
});
function cortar(t) {
  if (!t.tipo || t.porcoes) return;
  t.cortes++; som.cortar(); espirrar(V(t.x, BANCADA + 0.06, -0.45), t.tipo === 'tomate' ? 0xe8432e : 0x7cc142, 8, 0.6);
  t.g.children[0].scale.set(1 + t.cortes * 0.09, 1 - t.cortes * 0.2, 1 + t.cortes * 0.05);
  if (t.cortes >= CORTES) { t.g.clear(); t.porcoes = PORCOES; for (let i = 0; i < PORCOES; i++) { const m = malha(GEO[t.tipo + 'F'], t.tipo === 'tomate' ? matBrilho : mat); m.position.set((i - 1) * 0.012, i * 0.013, (i - 1) * 0.008); t.g.add(m); } som.pronto(); }
}
const matChapa = new THREE.MeshStandardMaterial({ color: 0x3b3640, roughness: 0.35, metalness: 0.5, emissive: 0x6b1c08, emissiveIntensity: 0.5 });
{ const m = new THREE.Mesh(caixa(0.47, 0.03, 0.24, 0.01), matChapa); m.position.copy(pB(0.52, -0.45, 0.015)); m.receiveShadow = true; scene.add(m); const p = []; for (const s of [-1, 1]) p.push(peca(caixa(0.02, 0.05, 0.26), 0xb9bcc8, 0.52 + s * 0.245, BANCADA + 0.025, -0.45)); for (let i = 0; i < 3; i++) p.push(peca(cil(0.016, 0.016, 0.02), TOMATE, 0.38 + i * 0.14, BANCADA - 0.03, -0.25, Math.PI / 2)); scene.add(malha(p)); }
const chapas = [0.37, 0.52, 0.67].map(x => {
  const c = { x, m: null, t: 0, lugar: pB(x, -0.45, 0.031), vazio: new THREE.Group() };
  c.est = estacao(pB(x, -0.45, 0.06), c.vazio, () => !!c.m && c.m.userData.tipo !== 'carne', mao => { const m = c.m; c.m = null; segurar(mao, m); }); return c;
});
const prato = { itens: [], fechado: false, g: new THREE.Group(), lugar: pB(-0.03, -0.45, 0.014) };
scene.add(malha([peca(disco(0.105, 0.012, 0.005, 36), 0xffffff, -0.03, BANCADA, -0.45), peca(cil(0.078, 0.078, 0.003, 36), 0xbfe6df, -0.03, BANCADA + 0.0115, -0.45)]));
prato.g.position.copy(prato.lugar); scene.add(prato.g);
prato.est = estacao(pB(-0.03, -0.45, 0.07), prato.g, () => prato.itens.length > 0, mao => {
  const m = prato.itens.pop(); if (m.userData.tipo === 'topo') prato.fechado = false; if (m.userData.tipo === 'base') trocar(m, 'topo'); scene.attach(m); segurar(mao, m);
}, 0.11);
const alturaPrato = () => prato.itens.reduce((a, m) => a + ALT[m.userData.tipo], 0);
const sinoG = malha([peca(disco(0.052, 0.014, 0.005), ROXO), peca(new THREE.SphereGeometry(0.043, 24, 12, 0, 6.2832, 0, Math.PI / 2), MOSTARDA, 0, 0.014, 0), peca(cil(0.009, 0.009, 0.02), 0xfff1d6, 0, 0.062, 0)], matBrilho);
sinoG.position.copy(pB(0.17, -0.43)); scene.add(sinoG);
let sinoEspera = 0;
const sinoAtivo = () => sinoEspera <= 0 && (J.fase === 'menu' || prato.fechado);
const sino = estacao(pB(0.17, -0.43, 0.04), sinoG, sinoAtivo, () => tocarSino(), 0.12);
const facaDescanso = pB(-0.42, -0.315, 0.014), faca = malha(GEO.faca, matBrilho); let facaPC = null; scene.add(faca);
function guardarFaca() { scene.attach(faca); faca.position.copy(facaDescanso); faca.rotation.set(0, Math.PI / 2, Math.PI / 2, 'YXZ'); faca.userData.mao = null; } guardarFaca();
estacao(facaDescanso, faca, () => !faca.userData.mao && renderer.xr.isPresenting, mao => { mao.item = faca; faca.userData.mao = mao; som.pegar(); }, 0.1);

// Onde cada item pode ser solto
function destino(m) {
  const t = m.userData.tipo, L = [];
  if (t === 'carne') for (const c of chapas) if (!c.m) L.push({ pos: c.lugar, r: 0.17, por: () => { c.m = m; c.t = 0; som.por(); sopro(4000, 0.3, 0.25, 'highpass'); } });
  if (t === 'tomate' || t === 'alface') for (const b of tabuas) if (!b.tipo) L.push({ pos: b.lugar, r: 0.17, por: () => { b.tipo = t; b.cortes = b.porcoes = 0; b.g.add(m); m.position.set(0, 0, 0); m.rotation.set(0, 0, 0); som.por(); } });
  if (podePrato(t)) L.push({ pos: prato.lugar, r: 0.2, por: () => {
    if (t === 'topo' && !prato.itens.length) trocar(m, 'base');
    const y = alturaPrato(); prato.itens.push(m); prato.g.add(m); m.position.set(0, y, 0); m.rotation.set(0, prato.itens.length * 0.5, 0); som.por(); if (m.userData.tipo === 'topo') { prato.fechado = true; som.pronto(); }
  } });
  return L;
}
const podePrato = t => t === 'topo' ? !prato.itens.length || (!prato.fechado && prato.itens.length > 1) : ['carneOk', 'queijo', 'tomateF', 'alfaceF'].includes(t) && prato.itens.length > 0 && !prato.fechado && prato.itens.length < 8;
function motivo(t) { return t === 'carne' ? 'Grelhe primeiro' : t === 'carneQ' ? 'Queimou' : t === 'tomate' || t === 'alface' ? 'Corte na tábua' : prato.fechado ? 'Toque o sino' : 'Comece pelo pão'; }

// ───────── Mãos: a mesma lógica serve para o óculos e para o mouse ─────────
const novaMao = vr => ({ vr, pos: V(0, 1.2, -0.3), ant: V(), vel: V(), item: null, foco: null, tremer() {} });
function segurar(mao, m) { mao.item = m; scene.attach(m); m.rotation.set(0, 0, 0); m.scale.setScalar(1); som.pegar(); mao.tremer(0.4, 30); }
function apertar(mao) { if (!mao.item && mao.foco?.ativo()) { mao.foco.agir(mao); mao.tremer(0.4, 30); return true; } return false; }
const caindo = [];
function soltar(mao) {
  const m = mao.item; if (!m) return; mao.item = null;
  if (m === faca) return guardarFaca();
  let melhor = null, dm = 9;
  for (const d of destino(m)) { const h = Math.hypot(mao.pos.x - d.pos.x, mao.pos.z - d.pos.z), y = mao.pos.y - d.pos.y; if (h < d.r && y > -0.1 && y < 0.35 && h < dm) { melhor = d; dm = h; } }
  if (melhor) { if (melhor.pos !== prato.lugar) m.position.copy(melhor.pos); melhor.por(); mao.tremer(0.6, 40); return; }
  if (Math.hypot(mao.pos.x - prato.lugar.x, mao.pos.z - prato.lugar.z) < 0.16) { flutuar(motivo(m.userData.tipo), V(-0.03, BANCADA + 0.3, -0.5), '#ffc02e', 0.8); som.errado(); }
  caindo.push({ m, v: mao.vel.clone().clampLength(0, 5), t: 0 });
}

// ───────── Monstros ─────────
const LUGARES = [-0.88, 0, 0.88], Z_M = -1.95;
const ESPECIES = [
  { cor: 0x7a4fa3, barriga: 0xb58ad6, olhos: 1, larg: 1.05, alt: 1, voz: 0.8, extra: 'chifres' },
  { cor: 0x4aa84e, barriga: 0xb9e08a, olhos: 3, larg: 0.95, alt: 1.06, voz: 1.3, extra: 'antenas' },
  { cor: 0xf08a2e, barriga: 0xffd08a, olhos: 2, larg: 1.15, alt: 0.88, voz: 0.6, extra: 'orelhas' },
  { cor: 0x2f8fc4, barriga: 0xa8e0f0, olhos: 2, larg: 0.85, alt: 1.12, voz: 1.6, extra: 'crista' },
];
const matEscuro = new THREE.MeshStandardMaterial({ color: 0x4a1226, roughness: 0.8 }), matOlho = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2 }), matPupila = new THREE.MeshStandardMaterial({ color: 0x1c1020, roughness: 0.15 });
for (const E of ESPECIES) {
  const w = E.larg, h = E.alt, p = [peca(bola(0.3, 28, 22).scale(w, 1.45 * h, 0.85), E.cor, 0, 0.42, 0), peca(bola(0.25, 24, 16).scale(w, 1.15 * h, 0.5), E.barriga, 0, 0.27, 0.15)];
  for (const s of [-1, 1]) {
    p.push(peca(new THREE.CapsuleGeometry(0.055, 0.2, 5, 12), E.cor, s * 0.3 * w, 0.33, 0.13, -0.9, 0, s * 0.3), peca(bola(0.07, 14, 10), E.cor, s * 0.27 * w, 0.4, 0.26));
    const y = 0.42 + 0.4 * h;
    if (E.extra === 'chifres') p.push(peca(cone(0.055, 0.2), 0xffe9c4, s * 0.16, y, 0, 0, 0, -s * 0.4));
    if (E.extra === 'antenas') p.push(peca(cil(0.012, 0.016, 0.2, 8), E.cor, s * 0.1, y + 0.05, 0, 0, 0, -s * 0.3), peca(bola(0.035, 12, 8), 0xf5b52e, s * 0.13, y + 0.15, 0));
    if (E.extra === 'orelhas') p.push(peca(bola(0.1, 14, 10).scale(1, 1, 0.5), E.cor, s * 0.25, y - 0.06, 0), peca(bola(0.06, 12, 8).scale(1, 1, 0.5), E.barriga, s * 0.25, y - 0.06, 0.035));
  }
  if (E.extra === 'crista') for (let i = 0; i < 3; i++) p.push(peca(cone(0.05, 0.16), 0xe8432e, (i - 1) * 0.09, 0.42 + 0.42 * h + (i === 1 ? 0.04 : 0), 0, 0, 0, (1 - i) * 0.35));
  E.geo = mergeGeometries(p);
}
const clientes = [null, null, null];
function criarCliente(i, pedido, paciencia) {
  const anteriores = clientes.filter(Boolean).map(c => c.E), livres = ESPECIES.filter(e => !anteriores.includes(e)), E = livres[Math.floor(Math.random() * livres.length)];
  const g = new THREE.Group(), corpo = new THREE.Group(), pele = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }); g.add(corpo); corpo.add(malha(E.geo, pele, false));
  const olhos = [], n = E.olhos, r = n === 1 ? 0.105 : n === 2 ? 0.075 : 0.055;
  for (let k = 0; k < n; k++) { const o = new THREE.Group(); o.position.set((k - (n - 1) / 2) * r * 2.05, 0.62 * E.alt + (n === 3 && k === 1 ? 0.045 : 0), 0.215); const b = new THREE.Mesh(bola(r), matOlho), pu = new THREE.Mesh(bola(r * 0.5, 14, 10), matPupila); pu.position.z = r * 0.66; o.add(b, pu); corpo.add(o); olhos.push(o); }
  const boca = new THREE.Mesh(bola(0.1, 18, 12).scale(1, 1, 0.45), matEscuro); boca.position.set(0, 0.42, 0.245); corpo.add(boca);
  const dente = malha([peca(cone(0.016, 0.035, 6), 0xffffff, -0.045, 0, 0, Math.PI), peca(cone(0.016, 0.035, 6), 0xffffff, 0.045, 0, 0, Math.PI)], mat, false); dente.position.set(0, 0.43, 0.29); corpo.add(dente);
  const cartao = painel(0.56, 0.56, 420, 420), barra = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.035).translate(0.24, 0, 0), new THREE.MeshBasicMaterial({ color: 0x4aa84e, fog: false, toneMapped: false }));
  desenharCartao(cartao, pedido); barra.position.set(-0.24, -0.222, 0.004); cartao.m.add(barra); cartao.m.position.set(0, 1.06, 0.1); cartao.m.visible = false; g.add(cartao.m);
  const lado = i === 1 ? (Math.random() < 0.5 ? -1 : 1) : i - 1;
  g.position.set(LUGARES[i] + lado * 2.4, 0.72, Z_M); scene.add(g);
  clientes[i] = { i, E, g, corpo, pele, olhos, boca, dente, cartao, barra, pedido, pac: paciencia, max: paciencia, estado: 'chega', t: 0, lado, fase: rnd(0, 6), abre: 0 };
  som.ola(E.voz);
}
const CORES = { carne: '#7d4226', queijo: '#ffc02e', tomateF: '#e8432e', alfaceF: '#7cc142' };
function desenharCartao({ x, t }, pedido) {
  x.clearRect(0, 0, 420, 420); x.fillStyle = '#3a1f3d'; x.beginPath(); x.roundRect(0, 0, 420, 420, 40); x.fill(); x.fillStyle = '#fff6df'; x.beginPath(); x.roundRect(10, 10, 400, 400, 32); x.fill();
  const n = pedido.length, h = 46, total = n * (h + 6) + 124, y0 = 190 - total / 2 + 4, cx = 130;
  x.fillStyle = '#e08d3c'; x.beginPath(); x.moveTo(cx - 88, y0 + 60); x.bezierCurveTo(cx - 88, y0 - 18, cx + 88, y0 - 18, cx + 88, y0 + 60); x.closePath(); x.fill();
  x.fillStyle = '#fff1d6'; for (const [a, b] of [[-40, 28], [0, 16], [40, 28], [-14, 40], [22, 42]]) { x.beginPath(); x.ellipse(cx + a, y0 + b, 6, 4, 0, 0, 7); x.fill(); }
  x.textBaseline = 'middle'; x.font = '700 44px "Baloo 2",sans-serif';
  [...pedido].reverse().forEach((k, i) => {
    const y = y0 + 68 + i * (h + 6); x.fillStyle = CORES[k];
    if (k === 'alfaceF') { x.beginPath(); x.moveTo(cx - 98, y + 12); for (let j = 0; j <= 8; j++) x.quadraticCurveTo(cx - 98 + j * 24.5 - 12, y + (j & 1 ? 46 : 26), cx - 98 + j * 24.5, y + 18); x.lineTo(cx + 98, y + 6); x.lineTo(cx - 98, y + 6); x.fill(); }
    else if (k === 'queijo') { x.fillRect(cx - 94, y + 8, 188, 16); x.beginPath(); x.moveTo(cx - 30, y + 23); x.lineTo(cx + 50, y + 23); x.lineTo(cx + 10, y + 44); x.fill(); }
    else { x.beginPath(); x.roundRect(cx - 88, y + 3, 176, k === 'carne' ? h - 6 : 28, 16); x.fill(); }
    x.fillStyle = '#3a1f3d'; x.fillText(NOMES[k], 244, y + 23);
  });
  x.fillStyle = '#e39a4a'; x.beginPath(); x.roundRect(cx - 88, y0 + 72 + n * (h + 6), 176, 42, [8, 8, 22, 22]); x.fill(); t.needsUpdate = true;
}
function removerCliente(c) { scene.remove(c.g); c.pele.dispose(); c.cartao.t.dispose(); c.cartao.m.material.dispose(); if (clientes[c.i] === c) clientes[c.i] = null; }
const olhar = V(), VERM = new THREE.Color(0xff3020);
function moverCliente(c, dt) {
  c.t += dt; c.fase += dt; const alvoX = LUGARES[c.i], p = c.g.position, raiva = c.estado === 'espera' ? clamp(1 - c.pac / c.max / 0.35, 0, 1) : c.estado === 'bravo' ? 1 : 0;
  let abre = 0;
  if (c.estado === 'chega') { p.x += (alvoX - p.x) * (1 - Math.exp(-dt * 4)); if (Math.abs(p.x - alvoX) < 0.03) { p.x = alvoX; c.estado = 'espera'; c.t = 0; } }
  if (c.estado === 'espera') {
    if (J.fase === 'jogo') c.pac -= dt * (J.servidos === 0 ? 0.35 : 1);
    const k = clamp(c.pac / c.max, 0, 1); c.barra.scale.x = Math.max(k, 0.001); c.barra.material.color.set(k > 0.5 ? 0x4aa84e : k > 0.25 ? 0xf5b52e : 0xe8432e);
    if (c.pac <= 0) { c.estado = 'bravo'; c.t = 0; J.combo = 0; J.perdidos++; som.bravo(c.E.voz); flutuar('Cansei!', V(p.x, 1.75, Z_M + 0.2), '#ff7a5c', 1.4); }
  }
  if (c.estado === 'recebe') abre = 1;
  if (c.estado === 'come') { abre = Math.abs(Math.sin(c.t * 18)) * 0.6; if (c.t > 0.75) { c.estado = 'sai'; c.t = 0; } }
  if (c.estado === 'sai' || c.estado === 'bravo') { if (c.t > (c.estado === 'bravo' ? 0.5 : 0.15)) p.x += c.lado * dt * 2.6; if (Math.abs(p.x) > 4) return removerCliente(c); }
  c.cartao.m.visible = c.estado === 'espera' || (c.estado === 'chega' && Math.abs(p.x - alvoX) < 0.4);
  const anda = c.estado === 'chega' || c.estado === 'sai' || c.estado === 'bravo';
  p.y = 0.72 + (anda ? Math.abs(Math.sin(c.fase * 9)) * 0.06 : Math.sin(c.fase * 2.4) * 0.008);
  c.corpo.rotation.z = anda ? Math.sin(c.fase * 9) * 0.08 : raiva * Math.sin(c.fase * 34) * 0.025;
  const pulso = c.estado === 'come' ? Math.sin(c.t * 18) * 0.06 : Math.sin(c.fase * 2.4) * 0.015; c.corpo.scale.set(1 - pulso * 0.6, 1 + pulso, 1);
  c.abre += (abre - c.abre) * (1 - Math.exp(-dt * 16)); c.boca.scale.set(0.75 + c.abre * 0.45, 0.16 + c.abre * 0.95, 1); c.dente.position.y = 0.425 + c.abre * 0.075;
  c.pele.emissive.copy(VERM).multiplyScalar(raiva * 0.3);
  // os olhos seguem a comida
  const m = maoAtiva(); if (c.estado === 'recebe' && voo) olhar.copy(voo.g.position); else olhar.copy(m.pos); for (const o of c.olhos) o.lookAt(olhar);
}

// ───────── Sino e entrega ─────────
let voo = null;
function tocarSino() {
  sinoEspera = 0.8; som.sino(); sino.foco = 1.6; for (const m of maos) m.tremer(0.5, 50);
  if (J.fase === 'menu') return comecar();
  if (J.fase !== 'jogo' || !prato.fechado || voo) return;
  const tem = prato.itens.slice(1, -1).map(m => m.userData.tipo.replace('Ok', '')).sort().join();
  const c = clientes.filter(c => c && c.estado === 'espera' && [...c.pedido].sort().join() === tem).sort((a, b) => a.pac - b.pac)[0];
  const g = new THREE.Group(); g.position.copy(prato.lugar); scene.add(g); for (const m of prato.itens) g.add(m); prato.itens = []; prato.fechado = false;
  voo = { g, c, t: 0, de: prato.lugar.clone(), ate: c ? V(LUGARES[c.i], 0.72 + 0.42, Z_M + 0.3) : V(rnd(-0.6, 0.6), 0.4, -5) };
  if (c) { c.estado = 'recebe'; c.t = 0; } else { J.combo = 0; som.errado(); flutuar('Ninguém pediu esse!', V(0, 1.45, -1), '#ff7a5c', 1.1); }
}
function moverVoo(dt) {
  if (!voo) return; voo.t += dt / (voo.c ? 0.6 : 0.8); const k = Math.min(voo.t, 1); voo.g.position.lerpVectors(voo.de, voo.ate, k); voo.g.position.y += Math.sin(k * Math.PI) * 0.42; voo.g.rotation.x = -k * 6.283; if (voo.c) voo.g.scale.setScalar(1 - Math.max(0, k - 0.75) * 1.6);
  if (k < 1) return; const { c, g } = voo; scene.remove(g); voo = null; if (!c) return;
  c.estado = 'come'; c.t = 0; som.mastigar(c.E.voz); som.moeda(); J.servidos++; J.combo++;
  const pts = Math.round((20 + c.pedido.length * 10 + 20 * clamp(c.pac / c.max, 0, 1)) * (1 + Math.min(J.combo - 1, 5) * 0.1) * (J.tempo < RUSH ? 2 : 1) / 5) * 5;
  J.pontos += pts; espirrar(V(LUGARES[c.i], 1.15, Z_M + 0.35), 0xe08d3c, 16, 1.3, 2); flutuar('+' + pts, V(LUGARES[c.i], 1.62, Z_M + 0.3), '#ffc02e', 1.8);
}

// ───────── Partida ─────────
let recorde = 0; try { recorde = +localStorage.getItem('cozinha-maluca') || 0; } catch {}
const J = { fase: 'menu', tempo: DURACAO, pontos: 0, servidos: 0, perdidos: 0, combo: 0, prox: 0, espera: 0, msgT: 0, ult: '' };
const caixaReg = painel(0.62, 0.135, 744, 162); caixaReg.m.position.set(0, BANCADA + 0.09, -0.905); caixaReg.m.rotation.x = -0.35; scene.add(caixaReg.m);
{ const m = malha([peca(caixa(0.66, 0.165, 0.05, 0.02), ROXO)]); m.position.set(0, BANCADA + 0.082, -0.935); m.rotation.x = -0.35; scene.add(m); }
const letreiro = painel(2.2, 0.95, 1400, 604); letreiro.m.position.set(0, 1.74, -1.55); letreiro.m.scale.setScalar(0.72); letreiro.m.renderOrder = 8; scene.add(letreiro.m);
function hud() {
  const t = Math.max(0, Math.ceil(J.tempo)), k = [t, J.pontos, J.fase, recorde].join(); if (k === J.ult) return; J.ult = k;
  const { x, t: tx } = caixaReg; x.fillStyle = '#1d3b36'; x.fillRect(0, 0, 744, 162); x.textBaseline = 'middle'; x.font = '400 82px Chango,sans-serif';
  x.fillStyle = t <= RUSH && J.fase === 'jogo' ? '#ff7a5c' : '#9df5c8'; x.textAlign = 'left'; x.fillText(`${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`, 28, 86);
  x.fillStyle = '#ffc02e'; x.textAlign = 'right'; const menu = J.fase === 'menu' && !J.servidos; x.fillText(menu ? recorde : J.pontos, 716, 86);
  x.font = '700 34px "Baloo 2",sans-serif'; x.fillStyle = '#9df5c8'; x.textAlign = 'center'; x.fillText(menu ? 'recorde' : 'pontos', 372, 88); tx.needsUpdate = true;
}
let msgAtual = ['', ''];
function mensagem(tit, sub = '', dur = 0) {
  msgAtual = [tit, sub]; J.msgT = dur; const [h, p] = $('msg').children; h.textContent = tit; p.textContent = sub; $('msg').hidden = renderer.xr.isPresenting;
  const { x, t, c, m } = letreiro; x.clearRect(0, 0, c.width, c.height); x.textAlign = 'center'; x.lineJoin = 'round'; x.textBaseline = 'alphabetic'; x.font = `400 ${tit.length > 14 ? 105 : 140}px Chango,sans-serif`; x.lineWidth = 34; x.strokeStyle = '#3a1f3d'; x.strokeText(tit, 700, 160); x.fillStyle = '#fff6df'; x.fillText(tit, 700, 160);
  if (sub) { x.font = '700 56px "Baloo 2",sans-serif'; const L = ['']; for (const w of sub.split(' ')) { if (x.measureText(L.at(-1) + w).width > 1220) L.push(''); L[L.length - 1] += w + ' '; } x.fillStyle = '#fff6df'; x.beginPath(); x.roundRect(30, 215, 1340, L.length * 68 + 40, 30); x.fill(); x.fillStyle = '#3a1f3d'; L.forEach((l, i) => x.fillText(l.trim(), 700, 288 + i * 68)); }
  t.needsUpdate = true; m.visible = renderer.xr.isPresenting && !!tit;
}
const instrucao = () => renderer.xr.isPresenting ? 'Aproxime a mão, aperte o gatilho para pegar e solte para largar. Botão A ou X ajusta a sua altura. Toque o sino para abrir!' : 'Clique para pegar e clique de novo para largar. Siga a seta. Toque o sino para abrir!';
function limpar() {
  for (const c of [...clientes]) if (c) removerCliente(c); for (const m of prato.itens) m.removeFromParent(); prato.itens = []; prato.fechado = false;
  for (const c of chapas) { c.m?.removeFromParent(); c.m = null; } for (const t of tabuas) { t.g.clear(); t.tipo = null; t.porcoes = t.cortes = 0; }
  for (const m of maos) if (m.item && m.item !== faca) { m.item.removeFromParent(); m.item = null; } if (voo) { scene.remove(voo.g); voo = null; }
}
function comecar() { limpar(); Object.assign(J, { fase: 'jogo', tempo: DURACAO, pontos: 0, servidos: 0, perdidos: 0, combo: 0, prox: 0.4, rush: false }); mensagem('Cozinha aberta!', '', 1.6); }
function terminar() {
  J.fase = 'fim'; J.espera = 1.5; som.fim(); const novo = J.pontos > recorde; if (novo) { recorde = J.pontos; try { localStorage.setItem('cozinha-maluca', recorde); } catch {} }
  for (const c of clientes) if (c && c.estado !== 'come') { c.estado = 'sai'; c.t = 0; }
  mensagem(`${J.pontos} pontos`, `${J.servidos} ${J.servidos === 1 ? 'monstro alimentado' : 'monstros alimentados'}${J.perdidos ? `, ${J.perdidos} foram embora com fome` : ''}.${novo ? ' Novo recorde!' : ''} Toque o sino para jogar de novo.`);
}
function novoCliente() {
  const passou = DURACAO - J.tempo, nivel = J.servidos === 0 ? -1 : Math.min(3, Math.floor(passou / 38)), max = passou < 28 ? 1 : passou < 75 ? 2 : 3;
  const n = clientes.filter(Boolean).length; if (n >= max) return; const i = [1, 0, 2].find(i => !clientes[i]); if (i === undefined) return;
  const op = nivel < 0 ? [['carne']] : PEDIDOS[nivel], ped = op[Math.floor(Math.random() * op.length)]; criarCliente(i, ped, 34 + ped.length * 9 - Math.max(nivel, 0) * 3); J.prox = rnd(2.5, 5);
}

// ───────── Seta que ensina os primeiros pedidos ─────────
const seta = malha([peca(cone(0.03, 0.045, 16), ROXO, 0, 0.022, 0, Math.PI), peca(cil(0.012, 0.012, 0.045, 12), ROXO, 0, 0.065, 0)], new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), false); scene.add(seta);
function dica() {
  if (J.fase === 'menu') return sino.pos; if (J.fase !== 'jogo' || (J.servidos >= 3 && !J.ajuda)) return null;
  const c = clientes.filter(c => c && c.estado === 'espera').sort((a, b) => a.pac / a.max - b.pac / b.max)[0]; if (!c) return null;
  const h = maos.map(m => m.item).find(m => m && m !== faca); if (h) return destino(h)[0]?.pos ?? null;
  if (prato.fechado) return sino.pos; if (!prato.itens.length) return caixas.pao.pos;
  const falta = [...c.pedido]; for (const m of prato.itens) { const k = falta.indexOf(m.userData.tipo.replace('Ok', '')); if (k >= 0) falta.splice(k, 1); }
  let esperar = null;
  for (const f of falta) {
    if (f === 'queijo') return caixas.queijo.pos;
    if (f === 'carne') { const ok = chapas.find(c => c.m?.userData.tipo === 'carneOk'); if (ok) return ok.est.pos; const cru = chapas.find(c => c.m?.userData.tipo === 'carne'); if (cru) { esperar = cru.est.pos; continue; } return caixas.carne.pos; }
    const t = f.slice(0, -1), b = tabuas.find(b => b.tipo === t); return b ? b.est.pos : caixas[t].pos;
  }
  return falta.length ? esperar : caixas.pao.pos;
}

// ───────── Mouse e toque ─────────
const maoPC = novaMao(false), raio = new THREE.Raycaster(), mouse = new THREE.Vector2(0, -0.3), plano = new THREE.Plane(V(0, 1, 0), -(BANCADA + 0.09)), tela = renderer.domElement, tmp = V();
let clique = null;
const mirar = e => mouse.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2);
addEventListener('pointermove', mirar);
tela.addEventListener('pointerdown', e => { ligarSom(); if (e.button || renderer.xr.isPresenting) return; mirar(e); atualizarPC(0); if (maoPC.item) { soltar(maoPC); clique = null; } else { focar(maoPC, 0); apertar(maoPC); clique = [e.clientX, e.clientY]; } });
addEventListener('pointerup', e => { if (clique && maoPC.item && Math.hypot(e.clientX - clique[0], e.clientY - clique[1]) > 30) { mirar(e); atualizarPC(0); soltar(maoPC); } clique = null; });
function atualizarPC(dt) {
  camera.position.set(0, 1.86, 0.36); camera.lookAt(0, 1.265, -1.0); camera.updateMatrixWorld(); raio.setFromCamera(mouse, camera);
  if (raio.ray.intersectPlane(plano, tmp)) { tmp.x = clamp(tmp.x, -0.9, 0.9); tmp.z = clamp(tmp.z, -1, -0.2); maoPC.pos.copy(tmp); }
}
function focar(mao, dt) {
  let melhor = null, dm = 9;
  if (!mao.item) for (const e of estacoes) { if (!e.ativo()) continue; const d = mao.vr ? mao.pos.distanceTo(e.pos) : raio.ray.distanceToPoint(e.pos); if (d < (mao.vr ? e.raio : Math.min(e.raio, 0.1)) && d < dm) { melhor = e; dm = d; } }
  if (melhor && melhor !== mao.foco) mao.tremer(0.12, 12); mao.foco = melhor;
}

// ───────── Mãos no óculos ─────────
const maosVR = [0, 1].map(i => {
  const m = novaMao(true), raioC = renderer.xr.getController(i), punho = renderer.xr.getControllerGrip(i); m.punho = punho; m.raio = raioC; m.ativa = false; m.botao = false; let n = 0;
  const luva = malha([peca(bola(0.042).scale(0.9, 0.62, 1.1), CREME, 0, 0, 0), ...[-1, 0, 1].map(k => peca(new THREE.CapsuleGeometry(0.012, 0.03, 4, 8), CREME, k * 0.022, 0.002, -0.052, Math.PI / 2)), peca(new THREE.CapsuleGeometry(0.012, 0.022, 4, 8), CREME, 0.04 * (i ? -1 : 1), 0.004, -0.018, Math.PI / 2, i ? 0.6 : -0.6), peca(cil(0.034, 0.04, 0.045), TOMATE, 0, 0, 0.056, Math.PI / 2)], mat, false); punho.add(luva); m.luva = luva;
  raioC.addEventListener('connected', e => { m.src = e.data; m.ativa = true; }); raioC.addEventListener('disconnected', () => { soltar(m); m.src = null; m.ativa = false; n = 0; });
  const ap = () => { ligarSom(); if (n++ === 0) apertar(m); }, so = () => { n = Math.max(0, n - 1); if (!n) soltar(m); };
  for (const b of ['select', 'squeeze']) { raioC.addEventListener(b + 'start', ap); raioC.addEventListener(b + 'end', so); }
  m.tremer = (f, ms) => { try { m.src?.gamepad?.hapticActuators?.[0]?.pulse(f, ms); } catch {} };
  rig.add(raioC, punho); return m;
});
const maos = [maoPC, ...maosVR];
let ultimaMao = maoPC; const maoAtiva = () => ultimaMao;
// Coloca a cabeça do jogador no lugar certo, em pé ou sentado, sem mexer na cena.
const eul = new THREE.Euler(); let ajustarEm = 0;
function ajustarAltura() {
  eul.setFromQuaternion(camera.quaternion, 'YXZ'); rig.rotation.y = -eul.y; tmp.copy(camera.position).applyAxisAngle(V(0, 1, 0), -eul.y); rig.position.set(-tmp.x, BANCADA + OLHOS - tmp.y, 0.06 - tmp.z); rig.updateMatrixWorld(true);
}
const qt = new THREE.Quaternion(), lam = V();
function atualizarVR(dt) {
  if (ajustarEm > 0 && --ajustarEm === 0) ajustarAltura();
  for (const m of maosVR) {
    if (!m.ativa) continue; m.ant.copy(m.pos); m.raio.getWorldQuaternion(qt); m.punho.getWorldQuaternion(m.luva.quaternion).invert().multiply(qt); m.punho.getWorldPosition(m.pos).add(tmp.set(0, 0, -0.05).applyQuaternion(qt)); if (dt) m.vel.lerp(tmp.copy(m.pos).sub(m.ant).divideScalar(dt), 0.4);
    if (m.vel.length() > 0.15 || m.item) ultimaMao = m;
    const b = !!(m.src?.gamepad?.buttons[4]?.pressed); if (b && !m.botao) ajustarEm = 1; m.botao = b;
    // sino: basta encostar
    if (!m.item && sinoAtivo() && m.pos.distanceTo(sino.pos) < 0.075) tocarSino();
    if (m.item === faca) {
      faca.quaternion.copy(qt); faca.position.copy(m.pos); lam.set(0, 0, -0.12).applyQuaternion(qt).add(m.pos);
      if (lam.y > BANCADA + 0.13) m.armada = true;
      if (m.armada && lam.y < BANCADA + 0.095) for (const t of tabuas) if (t.tipo && !t.porcoes && Math.hypot(lam.x - t.x, lam.z + 0.45) < 0.15) { m.armada = false; cortar(t); m.tremer(0.8, 40); break; }
    }
  }
}
const bvr = $('vr');
(async () => { try { bvr.hidden = !(await navigator.xr?.isSessionSupported('immersive-vr')); } catch {} })();
bvr.onclick = async () => { ligarSom(); try { await renderer.xr.setSession(await navigator.xr.requestSession('immersive-vr', { requiredFeatures: ['local-floor'] })); } catch (e) { console.error(e); mensagem('VR não abriu', 'Confira se o óculos está ativo e tente de novo.', 5); } };
renderer.xr.addEventListener('sessionstart', () => {
  soltar(maoPC); maoPC.foco = null; sol.castShadow = false; bvr.hidden = true; ajustarEm = 20; renderer.xr.setFoveation(0.6);
  renderer.xr.getReferenceSpace()?.addEventListener('reset', () => { ajustarEm = 5; }); mensagem(...(J.fase === 'menu' && !J.servidos ? ['Cozinha Maluca', instrucao()] : msgAtual));
});
renderer.xr.addEventListener('sessionend', () => { for (const m of maosVR) soltar(m); sol.castShadow = true; bvr.hidden = false; rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0); ultimaMao = maoPC; redimensionar(); mensagem(...(J.fase === 'menu' && !J.servidos ? ['Cozinha Maluca', instrucao()] : msgAtual)); });

// ───────── Laço principal ─────────
let relogio = 0;
function passo(dt) {
  relogio += dt; sinoEspera -= dt; const vr = renderer.xr.isPresenting; vr ? atualizarVR(dt) : atualizarPC(dt);
  for (const m of vr ? maosVR : [maoPC]) { focar(m, dt); if (m.item && m.item !== faca) { tmp.copy(m.pos); tmp.y += vr ? 0.01 : 0.04; vr ? m.item.position.copy(tmp) : m.item.position.lerp(tmp, 1 - Math.exp(-dt * 30)); } }
  for (const e of estacoes) { const f = maos.some(m => m.foco === e) ? 1 : 0; e.foco += (f - e.foco) * (1 - Math.exp(-dt * 18)); if (e.obj !== faca) e.obj.scale.setScalar(1 + e.foco * 0.12); }
  tela.style.cursor = maoPC.item ? 'grabbing' : maoPC.foco ? 'pointer' : 'default';
  // chapa
  let fritando = 0;
  for (const c of chapas) if (c.m) {
    c.t += dt; fritando++; const u = c.m.userData; c.m.scale.setScalar(1 + c.est.foco * 0.12); c.m.position.copy(c.lugar); c.m.position.y += Math.abs(Math.sin(relogio * 25 + c.x * 9)) * 0.0015;
    if (u.tipo === 'carne' && c.t > T_CARNE) { trocar(c.m, 'carneOk'); som.pronto(); flutuar('No ponto!', V(c.x, BANCADA + 0.2, -0.45), '#9df5c8', 0.6); }
    if (u.tipo === 'carneOk' && c.t > T_QUEIMA) { trocar(c.m, 'carneQ'); som.errado(); flutuar('Queimou!', V(c.x, BANCADA + 0.2, -0.45), '#ff7a5c', 0.6); }
    if (Math.random() < dt * (u.tipo === 'carneQ' ? 14 : 4)) espirrar(tmp.copy(c.lugar).setY(BANCADA + 0.06), u.tipo === 'carneQ' ? 0x5a5058 : 0xfff6e6, 1, 0.18, u.tipo === 'carneQ' ? 2.2 : 0.9, -0.12);
  }
  if (chiadoG) chiadoG.gain.value += ((fritando ? 0.035 + fritando * 0.015 : 0) - chiadoG.gain.value) * 0.1;
  // faca no computador
  if (facaPC) { facaPC.t -= dt; faca.position.set(facaPC.x, BANCADA + 0.07 + Math.max(0, facaPC.t - 0.08) * 1.4, -0.42); faca.rotation.set(0, 0.25, 0); if (facaPC.t < -0.25) { facaPC = null; guardarFaca(); } }
  for (let i = caindo.length - 1; i >= 0; i--) { const q = caindo[i], p = q.m.position; q.t += dt; q.v.y -= 9 * dt; p.addScaledVector(q.v, dt); q.m.rotation.x += dt * 5; const naBancada = p.y < BANCADA + 0.02 && p.z < -0.24 && p.z > -1.2; if (naBancada || p.y < 0 || q.t > 2) { espirrar(p, 0xfff6e6, 9, 0.4, 1.6, 0.2); som.sumir(); q.m.removeFromParent(); caindo.splice(i, 1); } }
  moverVoo(dt); for (const c of [...clientes]) if (c) moverCliente(c, dt);
  if (J.fase === 'jogo') {
    J.tempo -= dt; musica(dt); if (!clientes.some(Boolean)) J.prox = Math.min(J.prox, 0.6); if ((J.prox -= dt) <= 0) novoCliente();
    if (!J.rush && J.tempo < RUSH) { J.rush = true; flutuar('Hora do rush! Pontos em dobro', V(0, 1.5, -1.1), '#ffc02e', 1.9); som.pronto(); }
    if (J.tempo <= 0 && !voo) terminar();
  } else if (J.fase === 'fim' && (J.espera -= dt) <= 0) J.fase = 'menu';
  if (J.msgT > 0 && (J.msgT -= dt) <= 0) mensagem('');
  const d = dica(); seta.visible = !!d; if (d) seta.position.set(d.x, d.y + 0.045 + Math.abs(Math.sin(relogio * 4)) * 0.03, d.z);
  for (let i = 0; i < NP; i++) { const q = parts[i]; if (q.t > 0) { q.t -= dt; q.v.y -= 5 * q.g * dt; q.p.addScaledVector(q.v, dt); } O.position.copy(q.p); O.scale.setScalar(Math.max(0, q.t / q.d) * q.s); O.updateMatrix(); pM.setMatrixAt(i, O.matrix); } pM.instanceMatrix.needsUpdate = true;
  for (let i = avisos.length - 1; i >= 0; i--) { const s = avisos[i]; s.userData.t -= dt; s.position.y += dt * 0.12; s.material.opacity = Math.min(1, s.userData.t * 3); if (s.userData.t <= 0) { scene.remove(s); s.material.dispose(); avisos.splice(i, 1); } }
  hud();
}
function redimensionar() { if (renderer.xr.isPresenting) return; camera.aspect = innerWidth / innerHeight; camera.fov = clamp(66 * Math.max(1, 1.45 / camera.aspect), 66, 98); camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); }
addEventListener('resize', redimensionar); redimensionar(); mensagem('Cozinha Maluca', instrucao());
Promise.all([document.fonts?.load('400 60px Chango'), document.fonts?.load('700 40px "Baloo 2"')]).then(() => { J.ult = ''; for (const k in texs) delete texs[k]; if (J.fase === 'menu') mensagem(...msgAtual); }).catch(() => {});
const rel = new THREE.Clock(); renderer.setAnimationLoop(() => { passo(Math.min(rel.getDelta(), 0.05)); renderer.render(scene, camera); });
if (local) window.jogo = { J, passo, V, renderer, scene, camera, rig, maoPC, maosVR, caixas, tabuas, chapas, prato, sino, clientes, criarCliente, dica, soltar, apertar, desenhar: () => renderer.render(scene, camera) };
