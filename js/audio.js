// audio.js — 効果音（要件定義 §5.3。カード配布・プレイ・完了・イベント公開(良/悪)・勝利）
// NFR-01（外部CDN・音声ファイル依存禁止）のため WebAudio API でその場で合成する。
// ON/OFF は localStorage に保存。AudioContext はユーザー操作後に遅延生成する（自動再生制限対策）。
'use strict';

const LS_KEY = 'kencon.sound';
let enabled = localStorage.getItem(LS_KEY) !== 'off'; // 既定ON
let actx = null;

function ctx() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  if (!actx) actx = new AC();
  if (actx.state === 'suspended') actx.resume();
  return actx;
}

/** 単音。f→f2 へグライドし d 秒で減衰する */
function tone(ac, { f = 440, f2 = 0, t = 0, d = 0.12, type = 'triangle', g = 0.16 }) {
  const t0 = ac.currentTime + t;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(f, t0);
  if (f2) osc.frequency.exponentialRampToValueAtTime(f2, t0 + d);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.linearRampToValueAtTime(g, t0 + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
  osc.connect(gain).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + d + 0.05);
}

/** バンドパスをかけたホワイトノイズ（カードをすべらせる音などに使用） */
function swish(ac, { t = 0, d = 0.1, g = 0.12, f = 2400, f2 = 0 }) {
  const t0 = ac.currentTime + t;
  const len = Math.ceil(ac.sampleRate * d);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = ac.createBufferSource();
  src.buffer = buf;
  const bp = ac.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 1.2;
  bp.frequency.setValueAtTime(f, t0);
  if (f2) bp.frequency.exponentialRampToValueAtTime(f2, t0 + d);
  const gain = ac.createGain();
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.linearRampToValueAtTime(g, t0 + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
  src.connect(bp).connect(gain).connect(ac.destination);
  src.start(t0);
}

// ---- 5種の効果音（§5.3） ----
const SOUNDS = {
  /** カード配布（山札/捨て札から引く）: シュッというカードの摩擦音 */
  draw(ac) {
    swish(ac, { d: 0.09, g: 0.14, f: 2000, f2: 3600 });
  },
  /** カードプレイ: ポンッと場に置く音 */
  play(ac) {
    tone(ac, { f: 660, f2: 880, d: 0.09, type: 'triangle', g: 0.18 });
    tone(ac, { f: 330, d: 0.07, t: 0.01, type: 'sine', g: 0.12 });
  },
  /** 業務段階完了: 上昇アルペジオ（ドミソ） */
  complete(ac) {
    tone(ac, { f: 523.25, d: 0.14, t: 0,    type: 'triangle', g: 0.16 });
    tone(ac, { f: 659.25, d: 0.14, t: 0.09, type: 'triangle', g: 0.16 });
    tone(ac, { f: 783.99, d: 0.24, t: 0.18, type: 'triangle', g: 0.18 });
  },
  /** イベント公開（良いイベント）: 明るい上昇チャイム */
  eventGood(ac) {
    tone(ac, { f: 659.25, d: 0.14, t: 0,    type: 'triangle', g: 0.15 });
    tone(ac, { f: 880,    d: 0.16, t: 0.11, type: 'triangle', g: 0.16 });
    tone(ac, { f: 1318.5, d: 0.30, t: 0.22, type: 'sine',     g: 0.13 });
    swish(ac, { d: 0.25, g: 0.04, f: 3000, f2: 6000 });
  },
  /** イベント公開（悪いイベント）: 下降する低音2連の警告音 */
  eventBad(ac) {
    tone(ac, { f: 220, f2: 175, d: 0.16, t: 0,    type: 'sawtooth', g: 0.10 });
    tone(ac, { f: 196, f2: 147, d: 0.30, t: 0.18, type: 'sawtooth', g: 0.12 });
    swish(ac, { d: 0.35, g: 0.05, f: 500, f2: 180 });
  },
  /** 勝利: ファンファーレ（ドソド↑＋和音） */
  win(ac) {
    tone(ac, { f: 523.25, d: 0.16, t: 0,    type: 'square', g: 0.09 });
    tone(ac, { f: 783.99, d: 0.16, t: 0.13, type: 'square', g: 0.09 });
    tone(ac, { f: 1046.5, d: 0.42, t: 0.26, type: 'square', g: 0.10 });
    // 締めの和音（C E G）
    for (const [f, t] of [[523.25, 0.30], [659.25, 0.30], [783.99, 0.30]]) {
      tone(ac, { f, d: 0.5, t, type: 'triangle', g: 0.07 });
    }
  },
};

export const sfx = {
  get enabled() { return enabled; },
  /** ON/OFF を切り替えて localStorage に保存。新しい状態を返す */
  toggle() {
    enabled = !enabled;
    localStorage.setItem(LS_KEY, enabled ? 'on' : 'off');
    if (enabled) ctx(); // トグル操作＝ユーザー操作なのでここで解錠
    return enabled;
  },
  /** 効果音を鳴らす。name: draw | play | complete | eventGood | eventBad | win */
  play(name) {
    if (!enabled) return;
    const ac = ctx();
    if (!ac || !SOUNDS[name]) return;
    try { SOUNDS[name](ac); } catch (e) { /* 音は演出のみ。失敗してもゲームは続行 */ }
  },
  /** ユーザー操作のタイミングで AudioContext を作成・再開しておく */
  unlock() { if (enabled) ctx(); },
};
