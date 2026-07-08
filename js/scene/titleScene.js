// scene/titleScene.js — 3Dタイトルシーン（要件定義 §5.5.1 FR-60・任意機能）
// 建コンマスター_タイトル画面_3Dモデリング版.html の即時実行ブロックを移植・モジュール化。
// ローポリ「トイ建設都市」: スカイライン・斜張橋・カーブ高架・建設中ビル・クレーン・港湾。
// WebGL初期化に失敗した場合は null を返し、呼び出し側が静止背景版で代替する（FR-70）。
'use strict';

const C = {
  sky: 0xA8E0F7,
  sand: 0xE8C98A, grass: 0x7ECB5F, grassD: 0x63B84A,
  water: 0x2E9FD6,
  concrete: 0xC9CDD2, concreteD: 0xAEB4BB, slab: 0xD8DCE0,
  bldgBlue: 0x9FC4E8, bldgBlue2: 0x7FA8D8, bldgGray: 0xDDE3E8, bldgTan: 0xE0B183, bldgWhite: 0xF2F5F7,
  crane: 0xF5B01E, craneD: 0xD99A0C,
  truckO: 0xF59B1E, truckY: 0xFFC93E, wheel: 0x3A3F45,
  roof: 0xC8CFD6, red: 0xE05545, cone: 0xF07020, coneW: 0xFFFFFF,
  tree: 0x4CAF50, treeD: 0x3E9B43, trunk: 0x8D6E4A,
  road: 0xB9BFC6, roadLine: 0xF5F7F9, brick: 0xC96F45, steel: 0x9AA2AB,
  hull: 0xD84848, cargo1: 0x4C7FD8, cargo2: 0xE08A2E, cargo3: 0x58B368,
};

/**
 * 3Dタイトルシーンを生成して描画ループを開始する。
 * @param wrap   コンテナ要素（サイズ基準）
 * @param canvas 描画先 <canvas>
 * @returns { layout, setRunning } / 失敗時 null（静止背景版で代替）
 */
export function initTitleScene(wrap, canvas) {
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
  scene.fog = new THREE.Fog(C.sky, 90, 210);
  const camera = new THREE.PerspectiveCamera(42, 2, 1, 400);

  scene.add(new THREE.HemisphereLight(0xEAF6FF, 0xC7A56A, 0.85));
  const sun = new THREE.DirectionalLight(0xFFF4DC, 1.0);
  sun.position.set(45, 70, 30);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024); // NFR-07: タイトル用途は1024で十分
  sun.shadow.camera.left = -90; sun.shadow.camera.right = 90;
  sun.shadow.camera.top = 90; sun.shadow.camera.bottom = -90;
  sun.shadow.camera.far = 220; sun.shadow.bias = -0.0004;
  scene.add(sun);

  // ---- ヘルパ（ジオメトリ/マテリアル共有。NFR-07） ----
  const mat = {};
  const M = c => (mat[c] || (mat[c] = new THREE.MeshLambertMaterial({ color: c })));
  function box(w, h, d, c, x, y, z, parent, ry) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), M(c));
    m.position.set(x, y, z); if (ry) m.rotation.y = ry;
    m.castShadow = m.receiveShadow = true; (parent || scene).add(m); return m;
  }
  function cyl(rT, rB, h, c, x, y, z, parent, seg) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rT, rB, h, seg || 10), M(c));
    m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; (parent || scene).add(m); return m;
  }

  // 窓テクスチャ（Canvas生成・ビル色ごと）
  const winTexCache = {};
  function winTex(base, cols, rows) {
    const key = base + '_' + cols + '_' + rows;
    if (winTexCache[key]) return winTexCache[key];
    const cv = document.createElement('canvas'); cv.width = cols * 16; cv.height = rows * 16;
    const g = cv.getContext('2d');
    g.fillStyle = '#' + base.toString(16).padStart(6, '0'); g.fillRect(0, 0, cv.width, cv.height);
    for (let r = 0; r < rows; r++) for (let c2 = 0; c2 < cols; c2++) {
      g.fillStyle = Math.random() < 0.18 ? '#BFE3FF' : '#5E92C8';
      g.fillRect(c2 * 16 + 4, r * 16 + 4, 8, 9);
    }
    const t = new THREE.CanvasTexture(cv);
    t.magFilter = THREE.NearestFilter;
    winTexCache[key] = t; return t;
  }
  function building(w, h, d, base, x, z, roofC) {
    const g = new THREE.Group();
    const cols = Math.max(2, Math.round(w * 1.2)), rows = Math.max(3, Math.round(h * 1.1));
    const bm = new THREE.MeshLambertMaterial({ map: winTex(base, cols, rows) });
    const top = new THREE.MeshLambertMaterial({ color: roofC || C.roof });
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [bm, bm, top, top, bm, bm]);
    body.position.y = h / 2; body.castShadow = body.receiveShadow = true;
    g.add(body);
    box(w * 0.5, 0.5, d * 0.5, roofC || C.roof, 0, h + 0.25, 0, g); // 屋上小屋
    if (h > 14 && Math.random() < 0.5) { cyl(0.06, 0.06, 2.2, C.steel, 0, h + 1.1, 0, g); box(0.5, 0.25, 0.1, C.red, 0, h + 2.1, 0, g); } // アンテナ
    g.position.set(x, 0, z); scene.add(g); return g;
  }
  // 建設中ビル（躯体: 柱＋スラブ、下層はオレンジ外装）
  function frameBuilding(w, d, floors, x, z, ry) {
    const g = new THREE.Group(); const fh = 1.6;
    const doneF = Math.max(1, Math.floor(floors * 0.4));
    const cols = Math.max(2, Math.round(w * 0.9)), rows = doneF * 2;
    const bm = new THREE.MeshLambertMaterial({ map: winTex(C.bldgTan, cols, rows) });
    const lower = new THREE.Mesh(new THREE.BoxGeometry(w, doneF * fh, d), [bm, bm, M(C.slab), M(C.slab), bm, bm]);
    lower.position.y = doneF * fh / 2; lower.castShadow = lower.receiveShadow = true; g.add(lower);
    for (let f = doneF; f <= floors; f++) {
      box(w + 0.3, 0.22, d + 0.3, C.slab, 0, f * fh, 0, g); // スラブ
      if (f < floors) {
        const nx = Math.max(2, Math.round(w / 2.4)), nz = Math.max(2, Math.round(d / 2.4));
        for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
          if (i > 0 && i < nx && j > 0 && j < nz) continue;
          box(0.28, fh, 0.28, C.concrete, -w / 2 + i * (w / nx), f * fh + fh / 2, -d / 2 + j * (d / nz), g);
        }
      }
    }
    // 最上部の飛び出し柱
    const nx = Math.max(2, Math.round(w / 2.4)), nz = Math.max(2, Math.round(d / 2.4));
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
      if (i > 0 && i < nx && j > 0 && j < nz) continue;
      if (Math.random() < 0.7) box(0.28, 1.0, 0.28, C.concreteD, -w / 2 + i * (w / nx), floors * fh + 0.6, -d / 2 + j * (d / nz), g);
    }
    g.position.set(x, 0, z); if (ry) g.rotation.y = ry; scene.add(g); return g;
  }
  // タワークレーン
  const cranes = [];
  function crane(x, z, h, jib, ry) {
    const g = new THREE.Group();
    cyl(1.1, 1.4, 1.2, C.concreteD, 0, 0.6, 0, g, 8);
    for (let y = 1.2; y < h; y += 1.2) {
      box(0.9, 0.12, 0.9, C.crane, 0, y, 0, g);
      box(0.12, 1.2, 0.12, C.crane, -0.38, y + 0.6, -0.38, g); box(0.12, 1.2, 0.12, C.crane, 0.38, y + 0.6, -0.38, g);
      box(0.12, 1.2, 0.12, C.crane, -0.38, y + 0.6, 0.38, g); box(0.12, 1.2, 0.12, C.crane, 0.38, y + 0.6, 0.38, g);
    }
    const top = new THREE.Group(); top.position.y = h; g.add(top);
    box(1.1, 1.0, 1.2, C.craneD, 0, 0.2, 0.2, top);            // 運転席
    box(0.5, 0.6, 0.7, 0x9AD4F0, 0, 0.35, 0.85, top);          // ガラス
    box(0.6, 0.6, jib, C.crane, 0, 0.9, jib / 2 - 1, top);     // ジブ
    box(0.7, 0.8, 3.2, C.craneD, 0, 0.9, -2.4, top);           // カウンタージブ
    box(0.9, 1.0, 1.1, C.concreteD, 0, 0.9, -3.6, top);        // カウンターウェイト
    cyl(0.1, 0.1, 3.0, C.crane, 0, 2.3, 0, top, 6);            // 頂部タワー
    box(0.1, 0.1, jib * 0.95, C.steel, 0, 2.2, jib * 0.45 - 1, top).rotation.x = Math.atan2(2.6, jib); // ワイヤ表現
    box(0.5, 0.3, 0.5, C.craneD, 0, 0.55, jib - 2.2, top);     // トロリー
    const cable = cyl(0.035, 0.035, 1, C.steel, 0, 0, 0, top, 4);
    const hook = box(0.35, 0.5, 0.35, C.craneD, 0, 0, 0, top);
    g.userData = { top, cable, hook, jib, phase: Math.random() * Math.PI * 2 };
    g.position.set(x, 0, z); if (ry) top.rotation.y = ry;
    scene.add(g); cranes.push(g); return g;
  }
  // ダンプトラック
  function truck(color) {
    const g = new THREE.Group();
    box(1.1, 0.9, 1.2, color, 0, 1.0, 1.5, g);              // キャブ
    box(1.0, 0.45, 0.1, 0x9AD4F0, 0, 1.2, 2.08, g);         // フロントガラス
    box(1.2, 0.35, 3.4, C.steel, 0, 0.55, 0, g);            // シャシ
    box(1.25, 0.8, 2.2, color === C.truckO ? C.truckY : C.truckO, 0, 1.15, -0.7, g); // 荷台
    box(1.05, 0.35, 1.9, 0x9E9E9E, 0, 1.65, -0.7, g);       // 砂利
    [[-0.62, 1.35], [0.62, 1.35], [-0.62, -0.2], [0.62, -0.2], [-0.62, -1.35], [0.62, -1.35]].forEach(p => {
      const w = cyl(0.32, 0.32, 0.22, C.wheel, p[0], 0.32, p[1], g, 10); w.rotation.z = Math.PI / 2;
    });
    scene.add(g); return g;
  }
  // 樹木
  function tree(x, z, s) {
    s = s || 1; const g = new THREE.Group();
    cyl(0.12 * s, 0.16 * s, 0.7 * s, C.trunk, 0, 0.35 * s, 0, g, 6);
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.75 * s, 7, 6), M(Math.random() < 0.5 ? C.tree : C.treeD));
    m.position.y = 1.15 * s; m.scale.y = 1.25; m.castShadow = true; g.add(m);
    g.position.set(x, 0, z); scene.add(g);
  }
  function conePylon(x, z) {
    const g = new THREE.Group();
    cyl(0.02, 0.3, 0.7, C.cone, 0, 0.35, 0, g, 8);
    cyl(0.13, 0.19, 0.14, C.coneW, 0, 0.38, 0, g, 8);
    box(0.5, 0.05, 0.5, C.cone, 0, 0.03, 0, g);
    g.position.set(x, 0, z); scene.add(g);
  }
  function pile(x, z, c, n) { // 資材（鋼材/木材の山）
    for (let i = 0; i < n; i++) {
      const m = cyl(0.14, 0.14, 3 + Math.random(), c, x + (i % 3) * 0.32 - 0.3, 0.15 + Math.floor(i / 3) * 0.3, z + Math.random() * 0.3, null, 7);
      m.rotation.z = Math.PI / 2; m.rotation.y = (Math.random() - 0.5) * 0.15;
    }
  }
  function gravel(x, z, s) { cyl(0.01, s, s * 0.8, 0x9E9E9E, x, s * 0.4, z, null, 9); }

  // ============================================================
  // シーン構築
  // ============================================================
  // 地面: 手前=造成地(砂)、奥=芝生
  box(120, 1, 60, C.sand, 0, -0.5, 22);
  box(220, 1, 66, C.grass, 0, -0.52, -64);   // 対岸の芝生（川を覆わない）
  box(220, 1, 6, C.grass, 0, -0.52, -10.5);  // 手前側の川岸グリーン
  box(220, 1, 200, C.grassD, 0, -1.6, -20);  // ベース

  // 河川（奥を横断）＋護岸
  box(220, 0.8, 16, C.water, 0, -0.75, -22);
  box(220, 0.9, 1.2, C.concrete, 0, -0.35, -30.5);
  box(220, 0.9, 1.2, C.concrete, 0, -0.35, -13.6);

  // ---- 斜張橋（左奥） ----
  (function () {
    const g = new THREE.Group();
    box(4.5, 0.7, 30, C.concrete, 0, 4.2, 0, g);   // 桁
    box(4.5, 0.15, 30, 0x6B7480, 0, 4.62, 0, g);   // 路面
    cyl(0.5, 0.7, 18, C.bldgWhite, -1.8, 9, 0, g, 8); cyl(0.5, 0.7, 18, C.bldgWhite, 1.8, 9, 0, g, 8); // 主塔
    box(4.6, 0.8, 0.8, C.bldgWhite, 0, 16.5, 0, g);
    const cm = new THREE.LineBasicMaterial({ color: 0xF2F5F7 });
    for (let i = 1; i <= 6; i++) {
      [[-1.8, i * 2.1], [-1.8, -i * 2.1], [1.8, i * 2.1], [1.8, -i * 2.1]].forEach(p => {
        const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(p[0], 17, 0), new THREE.Vector3(p[0], 4.7, p[1])]);
        g.add(new THREE.Line(geo, cm));
      });
    }
    cyl(0.9, 1.1, 4, C.concrete, -1.8, 2, 10, g, 8); cyl(0.9, 1.1, 4, C.concrete, 1.8, 2, 10, g, 8);
    cyl(0.9, 1.1, 4, C.concrete, -1.8, 2, -10, g, 8); cyl(0.9, 1.1, 4, C.concrete, 1.8, 2, -10, g, 8);
    g.position.set(-34, 0, -22); scene.add(g);
  })();

  // ---- 高架道路（右・川を渡って手前へカーブ） ----
  const roadCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(58, 7.5, -46), new THREE.Vector3(44, 7, -20), new THREE.Vector3(34, 5.5, -2),
    new THREE.Vector3(18, 3.2, 10), new THREE.Vector3(2, 1.2, 16), new THREE.Vector3(-16, 0.6, 18),
  ]);
  (function () {
    const N = 64;
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1), p = roadCurve.getPoint(t), tan = roadCurve.getTangent(t);
      const seg = box(6, 0.5, 2.6, C.road, p.x, p.y, p.z);
      seg.lookAt(p.clone().add(tan));
      // 白線
      if (i % 2 === 0) { const l = box(0.18, 0.06, 1.2, C.roadLine, p.x, p.y + 0.28, p.z); l.lookAt(p.clone().add(tan)); }
      // 橋脚
      if (i % 9 === 4 && p.y > 1.2) cyl(0.7, 0.9, p.y, C.concrete, p.x, p.y / 2, p.z, null, 8);
      // 側壁
      const n = new THREE.Vector3(-tan.z, 0, tan.x).normalize();
      [[2.9, 1], [-2.9, 1]].forEach(s => {
        const w = box(0.15, 0.5, 2.6, C.bldgWhite, 0, 0, 0);
        w.position.copy(p).addScaledVector(n, s[0]); w.position.y += 0.4;
        w.lookAt(w.position.clone().add(tan));
      });
    }
  })();

  // ---- 奥のスカイライン ----
  const skyline = [
    [-52, -40, 5, 22, 5, C.bldgBlue], [-45, -44, 6, 17, 6, C.bldgGray], [-38, -39, 4, 26, 4, C.bldgBlue2],
    [-30, -45, 7, 14, 6, C.bldgWhite], [-24, -38, 5, 20, 5, C.bldgBlue], [-16, -43, 6, 24, 6, C.bldgGray],
    [-8, -39, 5, 16, 5, C.bldgTan], [0, -44, 7, 28, 6, C.bldgBlue2], [8, -38, 5, 18, 5, C.bldgWhite],
    [15, -45, 6, 22, 6, C.bldgBlue], [23, -39, 5, 15, 5, C.bldgGray], [30, -44, 6, 25, 5, C.bldgBlue2],
    [40, -40, 5, 19, 5, C.bldgWhite], [48, -45, 7, 23, 6, C.bldgBlue], [56, -39, 5, 16, 5, C.bldgGray],
    [-58, -34, 4, 12, 4, C.bldgTan], [62, -34, 4, 13, 4, C.bldgTan],
  ];
  skyline.forEach(b => building(b[2], b[3], b[4], b[5], b[0], b[1]));
  // 中景（川の対岸）
  [[-50, -31, 4, 8, 4, C.bldgWhite], [-20, -32, 4, 9, 4, C.bldgGray], [6, -32, 4, 7, 4, C.bldgTan], [26, -32, 4, 8, 4, C.bldgWhite]]
    .forEach(b => building(b[2], b[3], b[4], b[5], b[0], b[1]));

  // ---- 港湾（中央奥・対岸） ----
  (function () {
    box(16, 1.4, 7, C.concrete, -6, 0.2, -31); // 埠頭
    box(7, 3, 5, C.bldgWhite, -9, 2.4, -32); box(7, 0.8, 5, 0x7FA8D8, -9, 4.3, -32); // 倉庫
    // コンテナ
    [[-2, C.cargo1], [-0.4, C.cargo2], [1.2, C.cargo3], [-1.2, C.cargo1], [0.4, C.cargo2]].forEach((c, i) => {
      box(1.4, 0.7, 0.7, c[1], c[0], 1.3 + Math.floor(i / 3) * 0.7, -31.5);
    });
    // 港クレーン
    const g = new THREE.Group();
    box(0.3, 5, 0.3, C.truckO, -1.2, 2.5, 0, g); box(0.3, 5, 0.3, C.truckO, 1.2, 2.5, 0, g);
    box(0.35, 0.5, 6, C.truckO, 0, 5, 1.5, g);
    g.position.set(1.5, 1, -31); scene.add(g);
  })();

  // ---- 手前: 建設サイト ----
  frameBuilding(9, 7, 5, -17, 8, 0.1);
  frameBuilding(7, 6, 4, -26, 16, -0.08);
  frameBuilding(8, 6, 6, 26, 14, 0.12);
  frameBuilding(11, 7, 4, -2, -2, 0.03);
  building(6, 9, 5, C.bldgTan, -30, 2, C.roof);
  building(5, 7, 4, C.bldgWhite, 31, 4);

  // 基礎掘削ピット
  (function () {
    box(9, 0.3, 7, 0xB08A55, 6, 0.16, 12);
    box(7.6, 1.2, 5.6, 0x8F6C3E, 6, -0.45, 12);
    box(9, 0.5, 0.5, C.brick, 6, 0.3, 8.6); box(9, 0.5, 0.5, C.brick, 6, 0.3, 15.4);
    box(0.5, 0.5, 7, C.brick, 1.75, 0.3, 12); box(0.5, 0.5, 7, C.brick, 10.25, 0.3, 12);
  })();

  // クレーン3基
  crane(14, 2, 20, 14, 0.6);
  crane(-10, 14, 13, 10, -0.5);
  crane(40, -14, 16, 12, 2.2);

  // 掘削機（簡易ショベル）
  (function () {
    const g = new THREE.Group();
    box(1.6, 0.5, 2.4, C.truckY, 0, 0.7, 0, g);
    box(1.3, 0.9, 1.3, C.truckY, 0, 1.4, -0.3, g);
    box(0.6, 0.6, 0.7, 0x9AD4F0, 0.2, 1.5, 0.35, g);
    box(0.35, 0.35, 2.2, C.truckY, 0, 1.6, 1.4, g).rotation.x = 0.5;
    box(0.3, 0.3, 1.6, C.truckY, 0, 1.0, 2.6, g).rotation.x = -0.9;
    box(0.7, 0.5, 0.5, C.steel, 0, 0.45, 3.1, g);
    box(0.5, 0.55, 2.8, C.wheel, -0.75, 0.35, 0, g); box(0.5, 0.55, 2.8, C.wheel, 0.75, 0.35, 0, g);
    g.position.set(16, 0, 16); g.rotation.y = -0.7; scene.add(g);
  })();

  // 資材・小物
  pile(-8, 20, C.steel, 6); pile(20, 7, C.brick, 5); pile(34, 20, C.steel, 4);
  gravel(0, 22, 1.4); gravel(2.4, 22.5, 1.0); gravel(-13, 6, 1.2);
  [[-5, 17], [9, 18], [24, 18], [-20, 5], [36, 10], [12, 6]].forEach(p => conePylon(p[0], p[1]));
  box(2.2, 1.6, 1.6, 0x7FA8D8, -14, 0.8, 22); box(0.9, 0.5, 0.05, 0x9AD4F0, -14, 1.0, 22.81); // 現場事務所
  box(2.0, 1.5, 1.5, C.bldgWhite, 42, 0.75, 4, null, 0.3);

  // 樹木（芝生エリア）
  [[-44, -34], [-40, -36], [20, -35], [36, -36], [52, -35], [-12, -34], [2, -35], [-56, -36], [60, -36], [44, -33], [-28, -34]]
    .forEach(p => tree(p[0], p[1], 1 + Math.random() * 0.5));
  [[-33, 12], [35, 24], [-38, 20], [28, 2]].forEach(p => tree(p[0], p[1], 0.9));

  // ---- 動くもの ----
  const trucks = [
    { m: truck(C.truckO), t: 0.15, sp: 0.028 },
    { m: truck(C.truckY), t: 0.55, sp: 0.026 },
    { m: truck(C.truckO), t: 0.85, sp: 0.03 },
  ];
  // 船（川）
  function boat(x, dir) {
    const g = new THREE.Group();
    box(3.2, 0.7, 1.3, C.hull, 0, 0.1, 0, g);
    box(1.0, 0.8, 1.0, C.bldgWhite, -1.0, 0.8, 0, g);
    box(1.5, 0.5, 0.9, C.cargo1, 0.5, 0.6, 0, g); box(1.5, 0.5, 0.9, C.cargo2, 0.5, 1.1, 0, g);
    g.position.set(x, -0.35, -22 + (dir > 0 ? -2.5 : 2.5)); g.rotation.y = dir > 0 ? 0 : Math.PI;
    scene.add(g); return { g, dir, sp: 1.6 + Math.random() };
  }
  const boats = [boat(-50, 1), boat(30, -1), boat(70, 1)];

  // 雲
  const clouds = [];
  for (let i = 0; i < 7; i++) {
    const g = new THREE.Group();
    const s = 2 + Math.random() * 2;
    [[0, 0, 0, s], [s * 0.8, 0.1, 0, s * 0.7], [-s * 0.8, -0.05, 0, s * 0.65], [0.3, s * 0.4, 0, s * 0.6]].forEach(p => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(p[3], 8, 6), new THREE.MeshLambertMaterial({ color: 0xffffff }));
      m.position.set(p[0], p[1], p[2]); g.add(m);
    });
    g.position.set(-80 + Math.random() * 160, 30 + Math.random() * 14, -70 - Math.random() * 30);
    scene.add(g); clouds.push({ g, sp: 0.4 + Math.random() * 0.6 });
  }

  // ---- カメラ・リサイズ・ループ ----
  const camBase = new THREE.Vector3(-4, 24, 56);
  const camTgt = new THREE.Vector3(0, 4, -6);
  camera.position.copy(camBase);
  camera.lookAt(camTgt);

  function layout() {
    const w = wrap.clientWidth, h = wrap.clientHeight;
    if (!w || !h) return;
    camera.aspect = w / h; camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }
  layout();
  addEventListener('resize', layout);

  const clock = new THREE.Clock();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches; // FR-69
  let running = false;

  function tick() {
    if (!running) return;
    requestAnimationFrame(tick);
    const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
    if (!reduced) {
      // クレーン旋回＋フック上下
      cranes.forEach(cr => {
        const u = cr.userData;
        u.top.rotation.y += 0.0016;
        const hy = 3 + 3.5 * (0.5 + 0.5 * Math.sin(t * 0.5 + u.phase));
        u.cable.scale.y = hy; u.cable.position.set(0, 0.55 - hy / 2, u.jib - 2.2);
        u.hook.position.set(0, 0.4 - hy, u.jib - 2.2);
      });
      // トラック（高架カーブ追従）
      trucks.forEach(tr => {
        tr.t = (tr.t + tr.sp * dt) % 1;
        const p = roadCurve.getPoint(1 - tr.t), tan = roadCurve.getTangent(1 - tr.t).negate();
        tr.m.position.copy(p); tr.m.position.y += 0.55;
        tr.m.lookAt(p.clone().add(tan));
      });
      // 船
      boats.forEach(b => {
        b.g.position.x += b.sp * b.dir * dt;
        b.g.position.y = -0.35 + Math.sin(t * 1.4 + b.g.position.x) * 0.05;
        if (b.g.position.x > 85) b.g.position.x = -85;
        if (b.g.position.x < -85) b.g.position.x = 85;
      });
      // 雲
      clouds.forEach(c => { c.g.position.x += c.sp * dt; if (c.g.position.x > 95) c.g.position.x = -95; });
      // カメラ微ドリフト
      camera.position.x = camBase.x + Math.sin(t * 0.12) * 2.2;
      camera.position.y = camBase.y + Math.sin(t * 0.09) * 0.8;
      camera.lookAt(camTgt);
    }
    renderer.render(scene, camera);
  }

  return {
    layout,
    /** タイトル画面の表示/非表示に合わせて描画ループを開始・停止する */
    setRunning(on) {
      if (running === !!on) return;
      running = !!on;
      if (running) { clock.getDelta(); layout(); tick(); }
    },
  };
}
