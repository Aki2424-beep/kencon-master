// cardRenderer.js — カード面描画（要件定義 §9。reference/kencon_card_demo_v2.html の方式を踏襲）
// 支給SVGはインライン展開（クラス名は取り込み時に normalize_svg.py でリネーム済み）。
// 未支給アセットはプレースホルダSVGを自動生成し、支給後は assets/svg/ への追加＋cards.json の available:true だけで差し替わる（§9.8）。
'use strict';

const VIEWBOX = '0 0 172.91 274.96'; // §9.2 全カード共通

const FONT = `'Hiragino Kaku Gothic ProN','Hiragino Sans','Yu Gothic',Meiryo,sans-serif`;

let palettes = null;
let rules = null;
const svgCache = {};   // path -> svg text（取得済みインラインSVG）

async function fetchSvg(path) {
  if (svgCache[path] !== undefined) return svgCache[path];
  try {
    const res = await fetch(path);
    svgCache[path] = res.ok ? await res.text() : null;
  } catch (e) {
    svgCache[path] = null;
  }
  return svgCache[path];
}

/** 初期化: 配色・ルール定義と支給済みSVGを先読みする */
export async function init(data) {
  palettes = data.palettes;
  rules = data.rules;
  const preload = ['assets/svg/back/back.svg'];
  for (const c of data.cards.cards) if (c.available) preload.push('assets/svg/gyoumu/' + c.svg);
  for (const s of data.cards.specialty) if (s.available) preload.push('assets/svg/tokui/' + s.svg);
  for (const ev of data.events.events) if (ev.icon) preload.push(`assets/svg/icons/${ev.icon}.svg`);
  await Promise.all(preload.map(fetchSvg));

  // 裏面の色替え用CSS変数（palettes.json を正とする。§9.5）
  const root = document.documentElement;
  root.style.setProperty('--back-event', palettes.backs.event);
  root.style.setProperty('--back-specialty', palettes.backs.specialty);
  root.style.setProperty('--back-gyoumu', palettes.backs.gyoumu);
}

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// ============================================================
// 表面テンプレート（§9.4 確定ジオメトリ）
// ============================================================
function templateSvg({ bg, ink, circle, circleOpacity, title, lines, iconInner, titleSize }) {
  const tspans = lines.map((l, i) =>
    `<tspan x="86.46" dy="${i === 0 ? 0 : 12.9}">${esc(l)}</tspan>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${VIEWBOX}">
  <rect width="172.91" height="274.96" fill="${bg}"/>
  <path fill="${ink}" d="M25.51,39.69c0-7.83,6.34-14.17,14.17-14.17h93.55c7.83,0,14.17,6.35,14.17,14.17h0c0,7.83-6.34,14.17-14.17,14.17H39.68c-7.83,0-14.17-6.35-14.17-14.17h0Z"/>
  <text x="86.46" y="45.1" text-anchor="middle" fill="#fff" font-size="${titleSize || 15.5}" font-weight="900" letter-spacing="1" font-family="${FONT}">${esc(title)}</text>
  <path fill="${circle}" opacity="${circleOpacity}" fill-rule="evenodd" d="M43.94,106.3c0-23.48,19.04-42.52,42.52-42.52s42.52,19.04,42.52,42.52-19.04,42.52-42.52,42.52-42.52-19.04-42.52-42.52h0Z"/>
  <g>${iconInner}</g>
  <rect x="25.51" y="158.74" width="121.89" height="90.71" rx="8.5" fill="${ink}"/>
  <text x="86.46" y="179.5" text-anchor="middle" fill="#fff" font-size="11" font-weight="700" letter-spacing=".4" font-family="${FONT}">${tspans}</text>
</svg>`;
}

/** アイコン未支給時のプレースホルダ（§9.8: 点線円＋差し替え表記） */
function iconPlaceholder() {
  return `<circle cx="86.46" cy="106.3" r="30" fill="none" stroke="#fff" stroke-width="1.6" stroke-dasharray="5 4" opacity=".75"/>
  <text x="86.46" y="103" text-anchor="middle" fill="#fff" font-size="8.5" font-weight="700" opacity=".85" font-family="${FONT}">アイコンSVG</text>
  <text x="86.46" y="114" text-anchor="middle" fill="#fff" font-size="8.5" font-weight="700" opacity=".85" font-family="${FONT}">差し替え箇所</text>`;
}

/** アイコンSVG（viewBox="43.94 63.78 85.04 85.04"、カード座標系）から中身のパスを抽出 */
function extractInner(svgText) {
  const m = svgText.match(/<svg[^>]*>([\s\S]*)<\/svg>/);
  return m ? m[1] : '';
}

// ============================================================
// 公開API — いずれも SVG文字列を返す（呼び出し側が .card-face 等の要素へ innerHTML）
// ============================================================

/** イベントカード表面（§9.3: 共通テンプレート＋JSON差し込み） */
export function eventCard(ev) {
  const p = palettes.cards.event;
  const iconSvg = ev.icon ? svgCache[`assets/svg/icons/${ev.icon}.svg`] : null;
  return templateSvg({
    bg: p.bg, ink: p.ink, circle: p.circle, circleOpacity: p.circleOpacity,
    title: ev.name, lines: ev.lines || [ev.flavor],
    iconInner: iconSvg ? extractInner(iconSvg) : iconPlaceholder(),
    titleSize: ev.name.length > 8 ? 12.5 : 15.5,
  });
}

/** 得意分野カード表面（支給SVGあり=そのまま / なし=テンプレート＋specialty配色のダミー） */
export function specialtyCard(field, cardsData) {
  const def = cardsData.specialty.find(s => s.field === field);
  if (def && def.available) {
    const svg = svgCache['assets/svg/tokui/' + def.svg];
    if (svg) return svg;
  }
  const p = palettes.cards.specialty;
  const f = rules.fields[field];
  return templateSvg({
    bg: p.bg, ink: p.ink, circle: p.circle, circleOpacity: p.circleOpacity,
    title: f.name,
    lines: ['【得意分野】', f.name + 'のスペシャリスト。', 'この分野のカードだけで', '揃えると、業務段階が', '2枚で完了する。', '(ダミーカード)'],
    iconInner: `<text x="86.46" y="118" text-anchor="middle" fill="${p.ink}" font-size="34" font-weight="900" font-family="${FONT}">${esc(f.name)}</text>`,
  });
}

/** 業務段階カード表面（支給SVGあり=フルSVG / なし=分野色ダミー。§9.8） */
export function gyoumuCard(card, cardsData) {
  const def = cardsData.cards.find(c => c.field === card.field && c.stage === card.stage);
  if (def && def.available) {
    const svg = svgCache['assets/svg/gyoumu/' + def.svg];
    if (svg) return svg;
  }
  // ---- プレースホルダ（フルSVG受領後に自動で置き換わる） ----
  const f = rules.fields[card.field];
  const st = rules.stages[card.stage];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${VIEWBOX}">
  <rect width="172.91" height="274.96" fill="${f.color}"/>
  <rect width="172.91" height="274.96" fill="#fff" opacity=".08"/>
  <path fill="rgba(0,0,0,.35)" d="M25.51,39.69c0-7.83,6.34-14.17,14.17-14.17h93.55c7.83,0,14.17,6.35,14.17,14.17h0c0,7.83-6.34,14.17-14.17,14.17H39.68c-7.83,0-14.17-6.35-14.17-14.17h0Z"/>
  <text x="86.46" y="45.1" text-anchor="middle" fill="#fff" font-size="15.5" font-weight="900" letter-spacing="2" font-family="${FONT}">${esc(f.name)}</text>
  <circle cx="86.46" cy="120" r="46" fill="#fff" opacity=".22"/>
  <text x="86.46" y="112" text-anchor="middle" fill="#fff" font-size="${st.name.length > 2 ? 20 : 30}" font-weight="900" letter-spacing="2" font-family="${FONT}">${esc(st.name)}</text>
  <text x="86.46" y="140" text-anchor="middle" fill="#fff" font-size="11" font-weight="700" opacity=".9" font-family="${FONT}">${esc(f.name)}</text>
  <rect x="25.51" y="195" width="121.89" height="54" rx="8.5" fill="rgba(0,0,0,.3)"/>
  <text x="86.46" y="216" text-anchor="middle" fill="#fff" font-size="10" font-weight="700" font-family="${FONT}"><tspan x="86.46" dy="0">イラストSVG</tspan><tspan x="86.46" dy="13">差し替え箇所</tspan><tspan x="86.46" dy="13">(ダミーカード)</tspan></text>
</svg>`;
}

/**
 * 裏面（§9.3: エンブレムSVG1個＋背景色差し替え）。
 * type: 'event' | 'specialty' | 'gyoumu' — 外側コンテナのクラスでCSS変数の色に切り替える。
 */
export function backCard(type) {
  const svg = svgCache['assets/svg/back/back.svg'];
  if (svg) return `<div class="cardback bk-${type}">${svg}</div>`;
  return `<div class="cardback bk-${type}"><svg viewBox="${VIEWBOX}" xmlns="http://www.w3.org/2000/svg"><rect width="172.91" height="274.96" fill="${palettes.backs[type] || '#7d4698'}"/></svg></div>`;
}
