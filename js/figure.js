// 簡易火柴人動畫：以關節座標描述姿勢，在姿勢間插值。
// 關節：h 頭, n 頸, p 骨盆, le/lh 左肘/左手, re/rh 右肘/右手, lk/lf 左膝/左腳, rk/rf 右膝/右腳
// 座標系 200x200，地面 y=185。

export const BASES = {
  stand:      { h:[100,36], n:[100,52], p:[100,108], le:[88,80], lh:[84,106], re:[112,80], rh:[116,106], lk:[94,146], lf:[92,184], rk:[106,146], rf:[108,184] },
  standSide:  { h:[100,36], n:[100,52], p:[100,108], le:[103,80], lh:[106,106], re:[97,80], rh:[100,106], lk:[103,146], lf:[101,184], rk:[98,146], rf:[97,184] },
  sitLong:    { h:[62,98], n:[64,114], p:[66,170], le:[74,140], lh:[88,160], re:[70,140], rh:[84,162], lk:[108,172], lf:[152,176], rk:[108,170], rf:[152,174] },
  supine:     { h:[28,168], n:[44,172], p:[104,174], le:[70,178], lh:[94,180], re:[70,176], rh:[94,178], lk:[140,174], lf:[178,178], rk:[140,172], rf:[178,176] },
  hookLying:  { h:[28,168], n:[44,172], p:[100,174], le:[70,178], lh:[92,180], re:[70,176], rh:[92,178], lk:[130,146], lf:[150,180], rk:[132,146], rf:[152,180] },
  sideLying:  { h:[30,156], n:[46,164], p:[108,168], le:[34,176], lh:[22,166], re:[76,162], rh:[92,176], lk:[138,182], lf:[162,170], rk:[146,166], rf:[182,166] },
  sideBent:   { h:[30,156], n:[46,164], p:[108,168], le:[34,176], lh:[22,166], re:[76,162], rh:[92,176], lk:[132,148], lf:[150,176], rk:[134,146], rf:[152,174] },
  quadruped:  { h:[38,104], n:[54,114], p:[132,116], le:[55,148], lh:[56,182], re:[57,148], rh:[58,182], lk:[134,182], lf:[172,184], rk:[136,182], rf:[174,184] },
  child:      { h:[46,168], n:[62,160], p:[132,152], le:[40,176], lh:[18,180], re:[42,174], rh:[20,178], lk:[112,182], lf:[150,184], rk:[114,182], rf:[152,184] },
  horse:      { h:[100,52], n:[100,68], p:[100,124], le:[86,92], lh:[84,118], re:[114,92], rh:[116,118], lk:[68,146], lf:[66,184], rk:[132,146], rf:[134,184] },
};

const JOINTS = ['h','n','p','le','lh','re','rh','lk','lf','rk','rf'];

export function resolvePose(spec) {
  if (!spec) return { ...BASES.stand };
  const base = BASES[spec.base || 'stand'] || BASES.stand;
  const out = {};
  for (const j of JOINTS) out[j] = (spec[j] || base[j]).slice();
  return out;
}

const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => t < .5 ? 2*t*t : 1 - Math.pow(-2*t + 2, 2) / 2;

export class Figure {
  constructor(svg) {
    this.svg = svg;
    this.cur = resolvePose(null);
    this.from = this.cur; this.to = this.cur; this.t0 = 0; this.dur = 1;
    this.mirror = false; this.loop = null; this.raf = null;
    this.build();
  }
  build() {
    const NS = 'http://www.w3.org/2000/svg';
    this.svg.setAttribute('viewBox', '0 0 200 200');
    this.svg.innerHTML = '';
    const g = document.createElementNS(NS, 'g');
    const floor = document.createElementNS(NS, 'line');
    Object.entries({x1:6,y1:186,x2:194,y2:186,class:'fig-floor'}).forEach(([k,v])=>floor.setAttribute(k,v));
    this.svg.appendChild(floor);
    this.svg.appendChild(g);
    this.g = g;
    const mk = (cls) => { const p = document.createElementNS(NS, 'polyline'); p.setAttribute('class', cls); g.appendChild(p); return p; };
    this.lArm = mk('fig-limb fig-far'); this.lLeg = mk('fig-limb fig-far');
    this.torso = mk('fig-limb'); this.rLeg = mk('fig-limb'); this.rArm = mk('fig-limb');
    this.head = document.createElementNS(NS, 'circle'); this.head.setAttribute('r', 11); this.head.setAttribute('class', 'fig-head');
    g.appendChild(this.head);
    this.draw(this.cur);
  }
  setMirror(m) { this.mirror = !!m; this.g.setAttribute('transform', m ? 'translate(200,0) scale(-1,1)' : ''); }
  draw(P) {
    const s = (...ks) => ks.map(k => P[k].join(',')).join(' ');
    this.torso.setAttribute('points', s('n','p'));
    this.lArm.setAttribute('points', s('n','le','lh'));
    this.rArm.setAttribute('points', s('n','re','rh'));
    this.lLeg.setAttribute('points', s('p','lk','lf'));
    this.rLeg.setAttribute('points', s('p','rk','rf'));
    this.head.setAttribute('cx', P.h[0]); this.head.setAttribute('cy', P.h[1]);
  }
  _frame = (now) => {
    let t = Math.min(1, (now - this.t0) / this.dur);
    const e = ease(t), P = {};
    for (const j of JOINTS) P[j] = [lerp(this.from[j][0], this.to[j][0], e), lerp(this.from[j][1], this.to[j][1], e)];
    this.cur = P; this.draw(P);
    if (t < 1) { this.raf = requestAnimationFrame(this._frame); return; }
    this.raf = null;
    if (this.loop) this._nextLoop();
  };
  moveTo(spec, sec = 0.6) {
    this.loop = null;
    this._go(resolvePose(spec), sec);
  }
  _go(target, sec) {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.from = this.cur; this.to = target; this.t0 = performance.now(); this.dur = Math.max(80, sec * 1000);
    this.raf = requestAnimationFrame(this._frame);
  }
  // 依序循環播放多個姿勢
  playLoop(specs, stepSec = 1) {
    if (!specs || !specs.length) return;
    this.loop = { poses: specs.map(resolvePose), i: 0, stepSec };
    this._nextLoop();
  }
  _nextLoop() {
    const L = this.loop; if (!L) return;
    L.i = (L.i + 1) % L.poses.length;
    const tgt = L.poses[L.i];
    if (this.raf) cancelAnimationFrame(this.raf);
    this.from = this.cur; this.to = tgt; this.t0 = performance.now(); this.dur = L.stepSec * 1000;
    this.raf = requestAnimationFrame(this._frame);
  }
  stop() { this.loop = null; if (this.raf) cancelAnimationFrame(this.raf); this.raf = null; }
}
