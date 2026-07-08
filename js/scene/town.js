// scene/town.js — 3D町ミニマップ生成（要件定義 §5.5.2 FR-61〜65）
// reference（建コンマスター_盤面テスト.html）の即時実行ブロックを移植・モジュール化。
// 5ゾーン: ①調査（山岳）②河川 ③道路（高架）④上下水道 ⑤港湾。
// WebGL初期化に失敗した場合は null を返し、呼び出し側が静止背景で代替する（FR-70）。
'use strict';

const C = {
  sky: 0xA8E0F7, grass: 0x7ECB5F, grassD: 0x63B84A, sand: 0xE8C98A,
  water: 0x2E9FD6, sea: 0x2A93CC, mtn: 0x5FAF52, mtnD: 0x4A9A44, snow: 0xF2F7F5,
  concrete: 0xC9CDD2, concreteD: 0xAEB4BB, rim: 0xB6BDC6,
  road: 0x8A929B, roadLine: 0xF5F7F9,
  crane: 0xF5B01E, craneD: 0xD99A0C, truckO: 0xF59B1E, truckY: 0xFFC93E, wheel: 0x3A3F45,
  tree: 0x4CAF50, treeD: 0x3E9B43, trunk: 0x8D6E4A,
  bldgWhite: 0xF2F5F7, bldgBlue: 0x9FC4E8, roof: 0x6FA8DC, roofD: 0x4C7FD8,
  hull: 0xD84848, cargo1: 0x4C7FD8, cargo2: 0xE08A2E, cargo3: 0x58B368,
  lhRed: 0xE05545, lhWhite: 0xFAFAFA, tank: 0xDCE6EE, tankW: 0x63C0E8, pipe: 0x3E7FD0,
  steel: 0x9AA2AB, cone: 0xF07020, hole: 0x3A3F45, tripod: 0xE58A00, brick: 0xC96F45,
};

const BW = 100, BD = 36; // 盤の幅・奥行き

/**
 * ミニマップを生成して描画ループを開始する。
 * @param wrap   コンテナ要素（サイズ基準）
 * @param canvas 描画先 <canvas>
 * @param labelEls ゾーンラベルDOM 5個（調査/河川/道路/上下水道/港湾）
 * @returns townCtx（effects.js が使用） / 失敗時 null
 */
export function initTown(wrap, canvas, labelEls) {
  if (typeof THREE === 'undefined') return null;
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  } catch (e) {
    return null; // WebGL非対応（FR-70）
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); // NFR-07
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(C.sky);
  scene.fog = new THREE.Fog(C.sky, 110, 220);
  const camera = new THREE.PerspectiveCamera(34, 2, 1, 400);

  const hemi = new THREE.HemisphereLight(0xEAF6FF, 0xC7A56A, 0.85);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xFFF4DC, 0.95);
  sun.position.set(40, 60, 35); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024); // NFR-07
  sun.shadow.camera.left = -70; sun.shadow.camera.right = 70;
  sun.shadow.camera.top = 60; sun.shadow.camera.bottom = -60; sun.shadow.camera.far = 200;
  scene.add(sun);

  // ---- ヘルパ（ジオメトリ/マテリアル共有。NFR-07） ----
  const town = new THREE.Group(); scene.add(town);
  const mat = {};
  const M = c => (mat[c] || (mat[c] = new THREE.MeshLambertMaterial({ color: c })));
  function box(w, h, d, c, x, y, z, parent, ry) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), M(c));
    m.position.set(x, y, z); if (ry) m.rotation.y = ry;
    m.castShadow = m.receiveShadow = true; (parent || town).add(m); return m;
  }
  function cyl(rT, rB, h, c, x, y, z, parent, seg) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rT, rB, h, seg || 10), M(c));
    m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; (parent || town).add(m); return m;
  }
  function coneM(r, h, c, x, y, z, parent, seg) {
    const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, seg || 8), M(c));
    m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; (parent || town).add(m); return m;
  }

  // ---- 盤ベース（ジオラマ台） ----
  box(BW + 4, 2.4, BD + 4, C.rim, 0, -1.6, 0);
  box(BW, 1, BD, C.grass, 0, -0.5, 0);
  [-26, -6, 14, 30].forEach(x => box(0.5, 0.15, BD, 0xFFFFFF, x, 0.03, 0)); // ゾーン境界

  const trees = [];
  function tree(x, z, s) {
    s = s || 1; const g = new THREE.Group();
    cyl(0.1 * s, 0.14 * s, 0.5 * s, C.trunk, 0, 0.25 * s, 0, g, 6);
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.55 * s, 7, 6), M(Math.random() < .5 ? C.tree : C.treeD));
    m.position.y = 0.85 * s; m.scale.y = 1.3; m.castShadow = true; g.add(m);
    g.position.set(x, 0, z); town.add(g); trees.push(g); return g;
  }

  // ==== ゾーン1: 調査（山岳＋測量三脚） x -50..-26 ====
  coneM(7, 10, C.mtn, -42, 4.5, -8, town, 7);
  coneM(5.5, 7.5, C.mtnD, -35, 3.2, -11, town, 7);
  coneM(4.5, 6, C.mtn, -47, 2.6, -2, town, 7);
  coneM(1.6, 2.2, C.snow, -42, 8.6, -8, town, 7); // 冠雪
  cyl(2.6, 3.2, 0.35, C.sand, -38, 0.18, 4, town, 10);
  function tripod(x, z, s) {
    s = s || 1; const g = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const a = i / 3 * Math.PI * 2;
      const leg = box(0.08 * s, 1.4 * s, 0.08 * s, C.steel, Math.sin(a) * 0.42 * s, 0.7 * s, Math.cos(a) * 0.42 * s, g);
      leg.rotation.z = Math.sin(a) * 0.32; leg.rotation.x = Math.cos(a) * 0.32;
    }
    box(0.5 * s, 0.35 * s, 0.3 * s, C.tripod, 0, 1.55 * s, 0, g);
    cyl(0.09 * s, 0.09 * s, 0.42 * s, 0x3A3F45, 0, 1.55 * s, 0, g, 6).rotation.z = Math.PI / 2;
    g.position.set(x, 0, z); town.add(g); return g;
  }
  tripod(-39, 4.5, 1); tripod(-36, 6, 0.85); tripod(-42, 6.5, 0.8);
  tree(-30, 8, 1); tree(-28.5, 3, 0.8); tree(-47, 8, 0.9); tree(-32, -2, 1.1); tree(-45, 10, 0.7);

  // ==== ゾーン2: 河川（橋＋流れる白波） x -26..-6 ====
  box(9, 0.5, BD, 0x8D6E4A, -16, -0.15, 0);
  box(7.4, 0.55, BD, C.water, -16, -0.1, 0);
  box(11, 0.5, 3.2, C.concrete, -16, 1.5, -3);
  box(11, 0.14, 3.2, 0x6B7480, -16, 1.82, -3);
  cyl(0.4, 0.5, 1.6, C.concrete, -19.5, 0.7, -3, town, 8);
  cyl(0.4, 0.5, 1.6, C.concrete, -12.5, 0.7, -3, town, 8);
  [-20.9, -11.1].forEach(x => box(0.4, 1.1, 3.2, C.bldgWhite, x, 2.2, -3));
  const flows = [];
  for (let i = 0; i < 10; i++) {
    flows.push(box(0.5, 0.08, 1.2, 0xCFEBF7, -16 + (Math.random() * 5 - 2.5), 0.22, -BD / 2 + Math.random() * BD));
  }
  tree(-23, 10, 0.9); tree(-9, -9, 1); tree(-8.5, 7, 0.85); tree(-24, -8, 0.8);

  // ==== ゾーン3: 道路（高架カーブ＋クレーン＋トラック） x -6..14 ====
  const roadCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(12, 4.2, -16), new THREE.Vector3(6, 3.6, -6),
    new THREE.Vector3(2, 2.8, 2), new THREE.Vector3(0, 2.2, 9), new THREE.Vector3(-1, 1.9, 16),
  ]);
  (function () {
    const N = 30;
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1), p = roadCurve.getPoint(t), tan = roadCurve.getTangent(t);
      const seg = box(4.4, 0.4, 1.9, C.road, p.x, p.y, p.z);
      seg.lookAt(p.clone().add(tan));
      if (i % 2 === 0) { const l = box(0.14, 0.05, 0.9, C.roadLine, p.x, p.y + 0.23, p.z); l.lookAt(p.clone().add(tan)); }
      if (i % 6 === 3) cyl(0.5, 0.65, p.y, C.concrete, p.x, p.y / 2, p.z, town, 8);
      const n = new THREE.Vector3(-tan.z, 0, tan.x).normalize();
      [[2.1, 1], [-2.1, 1]].forEach(s => {
        const w = box(0.12, 0.4, 1.9, C.bldgWhite, 0, 0, 0);
        w.position.copy(p).addScaledVector(n, s[0]); w.position.y += 0.35;
        w.lookAt(w.position.clone().add(tan));
      });
    }
  })();
  const cranes = [];
  function crane(x, z, h, jib) {
    const g = new THREE.Group();
    cyl(0.7, 0.9, 0.8, C.concreteD, 0, 0.4, 0, g, 8);
    for (let y = 0.8; y < h; y += 1) {
      box(0.55, 0.1, 0.55, C.crane, 0, y, 0, g);
      [[-0.23, -0.23], [0.23, -0.23], [-0.23, 0.23], [0.23, 0.23]].forEach(p => box(0.09, 1, 0.09, C.crane, p[0], y + 0.5, p[1], g));
    }
    const top = new THREE.Group(); top.position.y = h; g.add(top);
    box(0.7, 0.7, 0.8, C.craneD, 0, 0.15, 0.15, top);
    box(0.42, 0.42, jib, C.crane, 0, 0.6, jib / 2 - 0.6, top);
    box(0.5, 0.55, 2, C.craneD, 0, 0.6, -1.5, top);
    box(0.6, 0.7, 0.7, C.concreteD, 0, 0.6, -2.3, top);
    const cable = cyl(0.03, 0.03, 1, C.steel, 0, 0, 0, top, 4);
    const hook = box(0.25, 0.35, 0.25, C.craneD, 0, 0, 0, top);
    g.userData = { top, cable, hook, jib, phase: Math.random() * 6.28 };
    g.position.set(x, 0, z); town.add(g); cranes.push(g); return g;
  }
  crane(9, 6, 9, 6); crane(-3, -8, 7, 5);
  box(2.2, 0.5, 0.8, C.brick, 7, 0.25, 10);
  tree(-4, 13, 0.8); tree(12, 14, 0.9);
  function truck(color) {
    const g = new THREE.Group();
    box(0.75, 0.6, 0.8, color, 0, 0.65, 1.0, g);
    box(0.68, 0.3, 0.06, 0x9AD4F0, 0, 0.78, 1.4, g);
    box(0.8, 0.25, 2.3, C.steel, 0, 0.35, 0, g);
    box(0.85, 0.55, 1.5, color === C.truckO ? C.truckY : C.truckO, 0, 0.75, -0.45, g);
    box(0.7, 0.22, 1.3, 0x9E9E9E, 0, 1.1, -0.45, g);
    [[-0.42, 0.9], [0.42, 0.9], [-0.42, -0.9], [0.42, -0.9]].forEach(p => {
      const w = cyl(0.2, 0.2, 0.16, C.wheel, p[0], 0.2, p[1], g, 9); w.rotation.z = Math.PI / 2;
    });
    town.add(g); return g;
  }
  const trucks = [{ m: truck(C.truckO), t: 0.1, sp: 0.055 }, { m: truck(C.truckY), t: 0.62, sp: 0.05 }];

  // ==== ゾーン4: 上下水道（浄水場） x 14..30 ====
  function tank(x, z, r) {
    cyl(r, r, 1.1, C.tank, x, 0.55, z, town, 14);
    cyl(r * 0.85, r * 0.85, 0.28, C.tankW, x, 1.15, z, town, 14);
  }
  tank(19, -7, 2.4); tank(24.5, -7, 2.4); tank(19, -1, 2.0); tank(24.5, -1, 2.0);
  box(6, 2.4, 3.4, C.bldgWhite, 21.5, 1.2, 6);
  box(6.4, 0.7, 3.8, C.roofD, 21.5, 2.75, 6);
  const p0 = cyl(0.16, 0.16, 5.5, C.pipe, 21.75, 0.5, -7, town, 8); p0.rotation.z = Math.PI / 2;
  const p1 = cyl(0.16, 0.16, 5, C.pipe, 19, 0.5, -4, town, 8); p1.rotation.x = Math.PI / 2;
  const p2 = cyl(0.16, 0.16, 5, C.pipe, 24.5, 0.5, -4, town, 8); p2.rotation.x = Math.PI / 2;
  cyl(0.35, 0.45, 3.4, C.concreteD, 27.5, 1.7, 8, town, 8); // 給水塔
  cyl(1.1, 1.1, 1.2, C.tankW, 27.5, 3.8, 8, town, 10);
  tree(16, 10, 0.85); tree(28, -11, 0.8); tree(16, -12, 0.75);

  // ==== ゾーン5: 港湾（海＋灯台＋船） x 30..50 ====
  const seaMesh = box(20, 0.9, BD, C.sea, 40, -0.35, 0);
  box(1.2, 1.1, BD, C.concrete, 30.6, 0.15, 0);
  box(6, 1.1, 10, C.concrete, 34, 0.15, -10);
  (function () { // 灯台
    const g = new THREE.Group();
    for (let i = 0; i < 4; i++) cyl(0.62 - i * 0.09, 0.7 - i * 0.09, 0.8, i % 2 ? C.lhWhite : C.lhRed, 0, 0.4 + i * 0.8, 0, g, 10);
    cyl(0.34, 0.34, 0.5, 0x9AD4F0, 0, 3.6, 0, g, 8);
    coneM(0.42, 0.5, C.lhRed, 0, 4.1, 0, g, 8);
    g.position.set(34, 0.7, -12); town.add(g);
  })();
  [[32.2, C.cargo1], [33.4, C.cargo2], [32.8, C.cargo3]].forEach((c, i) => box(1.1, 0.55, 0.55, c[1], c[0], 0.95 + (i === 2 ? 0.55 : 0), -7));
  box(3.4, 1.6, 2.4, C.bldgWhite, 32.6, 1.5, -3); box(3.8, 0.5, 2.8, C.roof, 32.6, 2.55, -3);
  const ship = (function () {
    const g = new THREE.Group();
    box(4, 0.8, 1.6, C.hull, 0, 0.15, 0, g);
    box(1.1, 1.0, 1.2, C.bldgWhite, -1.3, 1.0, 0, g);
    box(1.7, 0.55, 1.1, C.cargo1, 0.6, 0.75, 0, g); box(1.7, 0.55, 1.1, C.cargo2, 0.6, 1.3, 0, g);
    g.position.set(41, -0.1, 6); town.add(g); return g;
  })();
  tree(31.5, 12, 0.7);

  // ==== エフェクト用オブジェクト（雨・紙吹雪・陥没穴。effects.js が制御） ====
  const rainGeo = new THREE.BufferGeometry();
  const RN = 900, rp = new Float32Array(RN * 3);
  for (let i = 0; i < RN; i++) { rp[i * 3] = (Math.random() - 0.5) * BW; rp[i * 3 + 1] = Math.random() * 30; rp[i * 3 + 2] = (Math.random() - 0.5) * BD; }
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rp, 3));
  const rain = new THREE.Points(rainGeo, new THREE.PointsMaterial({ color: 0xBFE0F5, size: 0.32, transparent: true, opacity: 0.8 }));
  rain.visible = false; scene.add(rain);

  const cfGeo = new THREE.BufferGeometry(); const CN = 350;
  const cp = new Float32Array(CN * 3), cc = new Float32Array(CN * 3), cv = [];
  const palette = [[1, .72, .2], [1, .87, .35], [.3, .75, .4], [.3, .6, .95], [.95, .4, .35]];
  for (let i = 0; i < CN; i++) {
    cp[i * 3] = (Math.random() - 0.5) * 10; cp[i * 3 + 1] = 14 + Math.random() * 4; cp[i * 3 + 2] = (Math.random() - 0.5) * 6;
    const col = palette[i % palette.length]; cc[i * 3] = col[0]; cc[i * 3 + 1] = col[1]; cc[i * 3 + 2] = col[2];
    cv.push({ vx: (Math.random() - 0.5) * 6, vy: -(1.5 + Math.random() * 2), vz: (Math.random() - 0.5) * 4 });
  }
  cfGeo.setAttribute('position', new THREE.BufferAttribute(cp, 3));
  cfGeo.setAttribute('color', new THREE.BufferAttribute(cc, 3));
  const confetti = new THREE.Points(cfGeo, new THREE.PointsMaterial({ size: 0.55, vertexColors: true }));
  confetti.visible = false; scene.add(confetti);

  const sinkG = new THREE.Group();
  cyl(1.5, 1.7, 0.35, C.hole, 0, 0.02, 0, sinkG, 12);
  const brokenSlab = box(2.4, 0.3, 1.6, C.road, 0.4, 0.15, 0, sinkG);
  brokenSlab.rotation.z = 0.4; brokenSlab.rotation.x = 0.25;
  [[-2, 0.8], [2, -0.6], [0.4, 2]].forEach(p => {
    const g2 = new THREE.Group();
    cyl(0.02, 0.2, 0.5, C.cone, 0, 0.25, 0, g2, 8); cyl(0.09, 0.13, 0.1, 0xffffff, 0, 0.27, 0, g2, 8);
    g2.position.set(p[0], 0, p[1]); sinkG.add(g2);
  });
  const shp = roadCurve.getPoint(0.62);
  sinkG.position.set(shp.x, shp.y + 0.25, shp.z);
  sinkG.visible = false; town.add(sinkG);

  // ==== カメラ・ゾーンラベル投影（FR-63）・ループ ====
  const camBase = new THREE.Vector3(0, 34, 58);
  camera.position.copy(camBase);
  const camTgt = new THREE.Vector3(0, -2, -2);
  camera.lookAt(camTgt);

  // アンカーは盤の奥側（前端 z=14 だと低いミニマップでは投影が横に広がり枠外に出るため、
  // 奥行き方向のパース圧縮を利用して5ラベルを枠内に収める）
  const labelAnchors = [
    { el: labelEls[0], p: new THREE.Vector3(-38, 2.5, -6) },
    { el: labelEls[1], p: new THREE.Vector3(-17, 2.5, -6) },
    { el: labelEls[2], p: new THREE.Vector3(4, 2.5, -5) },
    { el: labelEls[3], p: new THREE.Vector3(22, 2.5, -6) },
    { el: labelEls[4], p: new THREE.Vector3(41, 2.5, -6) },
  ];
  function layout() {
    const w = wrap.clientWidth, h = wrap.clientHeight;
    if (!w || !h) return;
    camera.aspect = w / h; camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    labelAnchors.forEach(a => {
      const v = a.p.clone().project(camera);
      // ミニマップが低いレイアウトでも枠内に収まるようクランプ（FR-63）
      const x = Math.max(30, Math.min(w - 30, (v.x * 0.5 + 0.5) * w));
      const y = Math.max(14, Math.min(h - 12, (-v.y * 0.5 + 0.5) * h));
      a.el.style.left = x + 'px';
      a.el.style.top = y + 'px';
    });
  }
  layout();
  addEventListener('resize', layout);

  const ctx = {
    THREE, scene, camera, renderer, town, hemi, sun,
    trees, cranes, trucks, flows, ship, seaMesh, roadCurve,
    rain, rainGeo, RN,
    confetti, cfGeo, CN, cp, cv,
    sinkG, camBase, camTgt, BW, BD,
    skyDay: new THREE.Color(C.sky),
    layout,
    onFrame: null,   // effects.js が差し込む per-frame コールバック(dt, t)
    running: true,
  };

  const clock = new THREE.Clock();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches; // FR-69
  let frames = 0, fpsChecked = false;

  function tick() {
    if (!ctx.running) return;
    requestAnimationFrame(tick);
    const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;

    // FR-69: 低スペック検出（最初の4秒のFPS計測。低ければ静止化）
    frames++;
    if (!fpsChecked && t > 4) {
      fpsChecked = true;
      if (frames / t < 18 && !reduced) {
        ctx.running = false; // 最終フレームが静止スナップショットとして残る
        return;
      }
    }

    if (!reduced) {
      cranes.forEach(cr => {
        const u = cr.userData;
        u.top.rotation.y += 0.003;
        const hy = 1.6 + 1.8 * (0.5 + 0.5 * Math.sin(t * 0.6 + u.phase));
        u.cable.scale.y = hy; u.cable.position.set(0, 0.35 - hy / 2, u.jib - 1.2);
        u.hook.position.set(0, 0.2 - hy, u.jib - 1.2);
      });
      trucks.forEach(tr => {
        tr.t = (tr.t + tr.sp * dt) % 1;
        const p = roadCurve.getPoint(tr.t), tan = roadCurve.getTangent(tr.t);
        tr.m.position.copy(p); tr.m.position.y += 0.45;
        tr.m.lookAt(p.clone().add(tan));
      });
      flows.forEach(f => { f.position.z += dt * 2.2; if (f.position.z > BD / 2) f.position.z = -BD / 2; });
      ship.position.z += dt * 0.9; ship.position.y = -0.1 + Math.sin(t * 1.5) * 0.06;
      if (ship.position.z > BD / 2 + 4) ship.position.z = -BD / 2 - 4;
      camera.position.x = camBase.x + Math.sin(t * 0.1) * 1.2;
      camera.lookAt(camTgt);
      if (ctx.onFrame) ctx.onFrame(dt, t);
    }
    renderer.render(scene, camera);
  }
  tick();
  return ctx;
}
