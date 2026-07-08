// main.js — 画面遷移・DOM描画・入力ハンドリング（要件定義 §5）
// GameController(game.js) から ui.* が呼ばれ、人間の入力を Promise で返す。
'use strict';

import { createGame, GameController } from './game.js';
import * as RE from './rulesEngine.js';
import * as CR from './cardRenderer.js';
import { initTown } from './scene/town.js';
import { createFxManager } from './scene/effects.js';
import { initTitleScene } from './scene/titleScene.js';
import { sfx } from './audio.js';

// FR-60: タイトル画面の表示モード。true=3Dシーン / false=静止背景版（推奨既定）
const USE_3D_TITLE = true;

const $ = id => document.getElementById(id);
const sleep = ms => new Promise(r => setTimeout(r, ms));

let DATA = null;        // { rules, cards, events, palettes }
let state = null;       // GameState
let controller = null;
let townCtx = null;     // 3Dミニマップ（null=フォールバック中）
let fxMan = null;
let viewPlayer = null;  // いま端末を持っている（手札を表示する）プレイヤー
let humanCount = 0;
let lastConfigs = null; // 「もう一度」用
let titleCtx = null;    // 3Dタイトルシーン（USE_3D_TITLE=true かつ初期化成功時のみ）

// ============================================================
// 起動: データ読み込み（§6.3 データ駆動）
// ============================================================
async function boot() {
  const [rules, cards, events, palettes] = await Promise.all(
    ['rules', 'cards', 'events', 'palettes'].map(n => fetch(`data/${n}.json`).then(r => r.json()))
  );
  DATA = { rules, cards, events, palettes };
  await CR.init(DATA);
  initTitle();
  initSetup();
  initRules();
}
boot().catch(err => {
  console.error(err);
  document.body.insertAdjacentHTML('beforeend',
    `<div style="position:fixed;inset:0;background:#fff;padding:24px;font-weight:800;z-index:999">
     読み込みエラー: ${err.message}<br><br>ローカルで開く場合は簡易サーバーを使ってください:<br>
     <code>python -m http.server</code> → http://localhost:8000</div>`);
});

// ============================================================
// 画面切替
// ============================================================
function show(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  $(id).classList.add('active');
  if (id === 'scr-game' && townCtx) townCtx.layout(); // 非表示中はcanvasサイズ0のため
  if (titleCtx) titleCtx.setRunning(id === 'scr-title'); // タイトル以外では3D描画を停止
}

// ============================================================
// タイトル / ルール
// ============================================================
function initTitle() {
  $('btnStart').addEventListener('click', () => { sfx.unlock(); show('scr-setup'); });
  $('btnRulesTitle').addEventListener('click', () => $('rulesModal').classList.remove('hidden'));
  initSound();
  // FR-60: 3Dタイトルシーン（既定は静止背景版。失敗時も静止背景のまま）
  if (USE_3D_TITLE) {
    const bg = document.querySelector('#scr-title .title-bg');
    titleCtx = initTitleScene(bg, $('titleCv'));
    if (titleCtx) {
      bg.classList.add('mode3d');
      titleCtx.setRunning(true);
    }
  }
}

// 効果音ON/OFF（§5.3。localStorage保存は audio.js が担当）
function initSound() {
  const btns = [$('btnSoundTitle'), $('btnSoundGame')];
  const sync = () => btns.forEach(b => {
    b.textContent = sfx.enabled ? '🔊 音あり' : '🔇 音なし';
    b.classList.toggle('off', !sfx.enabled);
  });
  btns.forEach(b => b.addEventListener('click', () => { sfx.toggle(); sync(); }));
  sync();
}
function initRules() {
  $('btnRulesClose').addEventListener('click', () => $('rulesModal').classList.add('hidden'));
  $('btnRulesGame').addEventListener('click', () => $('rulesModal').classList.remove('hidden'));
}

// ============================================================
// プレイヤー設定（FR-01/02）
// ============================================================
let setupCount = 2;
const setupPlayers = []; // {name, type, difficulty}

function initSetup() {
  const cb = $('countBtns');
  for (const n of [2, 3, 4]) {
    const b = document.createElement('button');
    b.textContent = `${n}人`;
    b.addEventListener('click', () => { setupCount = n; renderSetup(); });
    cb.appendChild(b);
  }
  $('btnSetupBack').addEventListener('click', () => show('scr-title'));
  $('btnToSpecialty').addEventListener('click', () => {
    const cfgs = setupPlayers.slice(0, setupCount).map(p => ({ ...p }));
    if (!cfgs.some(p => p.type === 'human')) { alert('人間プレイヤーを1人以上入れてください'); return; }
    startSpecialtySelect(cfgs);
  });
  for (let i = 0; i < 4; i++) {
    setupPlayers.push({ name: i === 0 ? 'あなた' : `CPU${i + 1}`, type: i === 0 ? 'human' : 'cpu', difficulty: 'normal' });
  }
  renderSetup();
}

function renderSetup() {
  $('countBtns').querySelectorAll('button').forEach((b, i) => b.classList.toggle('on', [2, 3, 4][i] === setupCount));
  const wrap = $('playerRows');
  wrap.innerHTML = '';
  for (let i = 0; i < setupCount; i++) {
    const p = setupPlayers[i];
    const row = document.createElement('div');
    row.className = 'p-row';
    row.innerHTML = `
      <span class="p-no">P${i + 1}</span>
      <input type="text" maxlength="8" value="${p.name}">
      <span class="seg">
        <button class="tp-h ${p.type === 'human' ? 'on' : ''}">人間</button>
        <button class="tp-c ${p.type === 'cpu' ? 'on' : ''}">CPU</button>
      </span>
      <select class="diff" ${p.type === 'human' ? 'style="display:none"' : ''}>
        <option value="easy" ${p.difficulty === 'easy' ? 'selected' : ''}>やさしい</option>
        <option value="normal" ${p.difficulty === 'normal' ? 'selected' : ''}>ふつう</option>
      </select>`;
    row.querySelector('input').addEventListener('input', e => { p.name = e.target.value || `P${i + 1}`; });
    row.querySelector('.tp-h').addEventListener('click', () => {
      p.type = 'human';
      if (/^CPU/.test(p.name)) { p.name = `P${i + 1}`; }
      renderSetup();
    });
    row.querySelector('.tp-c').addEventListener('click', () => {
      p.type = 'cpu';
      if (/^(あなた|P\d)$/.test(p.name)) p.name = `CPU${i + 1}`;
      renderSetup();
    });
    row.querySelector('.diff').addEventListener('change', e => { p.difficulty = e.target.value; });
    wrap.appendChild(row);
  }
}

// ============================================================
// 得意分野選択（FR-03。人間=カードから選択 / CPU=自動）
// ============================================================
function startSpecialtySelect(cfgs) {
  show('scr-specialty');
  const fields = Object.keys(DATA.rules.fields);
  const chosen = [];
  let idx = 0;

  const summary = $('spSummary');
  summary.innerHTML = '';
  $('btnSpBack').onclick = () => show('scr-setup');

  const renderCards = (onPick) => {
    const box = $('spCards');
    box.innerHTML = '';
    for (const f of fields) {
      const b = document.createElement('button');
      b.className = 'sp-card';
      b.innerHTML = `<span class="cardface">${CR.specialtyCard(f, DATA.cards)}</span>`;
      b.addEventListener('click', () => onPick(f));
      box.appendChild(b);
    }
  };

  const next = () => {
    if (idx >= cfgs.length) { beginGame(cfgs); return; }
    const p = cfgs[idx];
    if (p.type === 'cpu') {
      // 未使用の分野を優先して自動選択
      const used = cfgs.filter(c => c.specialty).map(c => c.specialty);
      const free = fields.filter(f => !used.includes(f));
      p.specialty = (free.length ? free : fields)[Math.floor(Math.random() * (free.length ? free.length : fields.length))];
      addSummary(p);
      idx++; next();
    } else {
      $('spWho').textContent = `${p.name} の得意分野をえらんでタップ！`;
      renderCards(f => {
        p.specialty = f;
        addSummary(p);
        idx++; next();
      });
    }
  };
  const addSummary = (p) => {
    const div = document.createElement('div');
    div.className = 'done';
    div.textContent = `✔ ${p.name}: ${DATA.rules.fields[p.specialty].name}`;
    summary.appendChild(div);
  };
  next();
}

// ============================================================
// ゲーム開始
// ============================================================
function beginGame(cfgs) {
  lastConfigs = cfgs.map(c => ({ ...c }));
  humanCount = cfgs.filter(c => c.type === 'human').length;
  state = createGame(cfgs, DATA);
  viewPlayer = state.players.find(p => p.type === 'human');

  show('scr-game');
  initMinimapOnce();
  $('logBox').innerHTML = '';
  uiLog(`ゲーム開始！ 手番順: ${state.players.map(p => p.name).join(' → ')}`);

  controller = new GameController(state, DATA, UI);
  refresh();
  controller.run().catch(err => { console.error(err); uiLog('エラー: ' + err.message); });
}

function initMinimapOnce() {
  if (townCtx || fxMan) { if (townCtx) townCtx.layout(); return; }
  const labels = [0, 1, 2, 3, 4].map(i => $('lb' + i));
  // ゾーン1「調査」は業務段階であり得意分野ではないため、ラベルは出さない（風景のみ）。
  // 残る4ラベルは得意分野なので、カードと同じ分野色のピルで表示して対応づける。
  const ZONE_FIELD = { 1: 'kasen', 2: 'douro', 3: 'jousui', 4: 'kouwan' };
  labels.forEach((el, i) => {
    const f = ZONE_FIELD[i];
    if (!f) { el.classList.add('hidden'); return; }
    el.classList.add('fieldZone');
    el.style.background = DATA.rules.fields[f].color;
  });
  townCtx = initTown($('mapWrap'), $('cv'), labels); // 失敗時 null（FR-70）
  if (!townCtx) $('mapWrap').classList.add('static');
  fxMan = createFxManager(townCtx, labels);
}

// ============================================================
// 描画（refresh）
// ============================================================
function refresh() {
  if (!state) return;
  renderPiles();
  renderChips();
  renderLanes();
  renderHand();
}

function renderPiles() {
  $('cntDeck').textContent = state.deck.length;
  $('cntDiscard').textContent = state.discard.length + '枚';
  $('cntEvent').textContent = state.eventDeck.length;
  if (!$('pileDeckCard').dataset.done) {
    $('pileDeckCard').innerHTML = CR.backCard('gyoumu');
    $('pileEventCard').innerHTML = CR.backCard('event');
    $('pileDeckCard').dataset.done = '1';
  }
  const top = state.discard[state.discard.length - 1];
  const dc = $('pileDiscardCard');
  if (top) { dc.classList.add('has'); dc.innerHTML = CR.gyoumuCard(top, DATA.cards); }
  else { dc.classList.remove('has'); dc.textContent = '捨て札'; }
}

function renderChips() {
  const wrap = $('oppChips');
  wrap.innerHTML = '';
  for (const p of state.players) {
    if (p === viewPlayer) continue;
    const chip = document.createElement('button');
    chip.className = 'oppChip' + (state.players[state.turnIndex] === p ? ' turn' : '');
    // 段階別進捗: 完了=段階色✓ / 進行中=枚数 / 未着手=グレー
    const prog = RE.STAGES.map(st => {
      const lane = p.lanes[st];
      const col = DATA.rules.stages[st].color;
      if (lane.complete) return `<i class="on" style="background:${col}">✓</i>`;
      if (lane.cards.length) return `<i class="part" style="color:${col};border-color:${col}">${lane.cards.length}</i>`;
      return '<i></i>';
    }).join('');
    chip.innerHTML = `<span class="dot" style="background:${DATA.rules.fields[p.specialty].color}"></span>
      ${p.name}<span class="prog">${prog}</span><span class="hand">✋${p.hand.length}</span><span class="peek">👀</span>`;
    chip.addEventListener('click', () => showOpponentBoard(p));
    wrap.appendChild(chip);
  }
}

/** 相手の場（公開情報）をモーダルで閲覧（UX: 戦況把握） */
function showOpponentBoard(p) {
  if (!$('modal').classList.contains('hidden')) return; // ゲーム進行中のモーダルを壊さない
  const lanes = RE.STAGES.map(st => {
    const stDef = DATA.rules.stages[st];
    const lane = p.lanes[st];
    const remain = Math.max(0, DATA.rules.stageComplete.default - lane.cards.length);
    const cards = lane.cards.map(c => `<span class="ob-card">${CR.gyoumuCard(c, DATA.cards)}</span>`).join('');
    const slots = lane.complete ? '' : '<span class="ob-slot"></span>'.repeat(remain);
    const badge = lane.complete
      ? '<span class="done-badge">✔ 完了</span>'
      : `<span class="need">あと${remain}枚</span>`;
    return `<div class="ob-lane${lane.complete ? ' done' : ''}">
      <header style="background:${stDef.color}">${stDef.name} ${badge}</header>
      <div class="ob-slots">${cards}${slots}</div></div>`;
  }).join('');
  modalOpen(`
    <h3>👀 ${p.name} の現場</h3>
    <p class="m-note">得意分野:
      <b style="color:${DATA.rules.fields[p.specialty].color}">${DATA.rules.fields[p.specialty].name}</b>
      ／ 手札 ${p.hand.length}枚（手札の中身はひみつ）</p>
    <div class="ob-lanes">${lanes}</div>
    <div class="m-btns"><button class="btn primary" id="mNo">とじる</button></div>`);
  $('mNo').onclick = modalClose;
}

function renderLanes() {
  const wrap = $('lanes');
  wrap.innerHTML = '';
  if (!viewPlayer) return;
  $('lanesOwner').textContent = `🏗 ${viewPlayer.name} の現場（得意: ${DATA.rules.fields[viewPlayer.specialty].name}）`;
  for (const st of RE.STAGES) {
    const stDef = DATA.rules.stages[st];
    const lane = viewPlayer.lanes[st];
    // R-1: 通常あと3枚。カードが全て得意分野なら「得意ルート（2枚）」の残りも併記
    const remainDefault = DATA.rules.stageComplete.default - lane.cards.length;
    const allSpecialty = lane.cards.every(c => c.field === viewPlayer.specialty);
    const remainSpec = allSpecialty ? DATA.rules.stageComplete.specialty - lane.cards.length : null;
    const div = document.createElement('div');
    div.className = 'lane' + (lane.complete ? ' done' : '');
    div.dataset.stage = st;
    const badge = lane.complete
      ? `<span class="done-badge">✔ 完了</span>`
      : `<span class="need">あと${remainDefault}枚${lane.cards.length > 0 && remainSpec !== null && remainSpec < remainDefault ? `(得意${remainSpec})` : ''}</span>`;
    const slots = [];
    for (const c of lane.cards) {
      slots.push(`<span class="fieldcard" data-uid="${c.uid}">${CR.gyoumuCard(c, DATA.cards)}</span>`);
    }
    if (!lane.complete) for (let i = 0; i < remainDefault; i++) slots.push('<span class="slot"></span>');
    div.innerHTML = `<header style="background:${stDef.color}">${stDef.name} ${badge}</header>
      <div class="slots">${slots.join('')}</div>`;
    wrap.appendChild(div);
  }
}

let handMode = null; // null | {type:'play',...} | {type:'discard',...}
function renderHand() {
  const wrap = $('hand');
  wrap.innerHTML = '';
  if (!viewPlayer) return;
  for (const c of viewPlayer.hand) {
    const b = document.createElement('button');
    b.className = 'handcard';
    b.dataset.uid = c.uid;
    b.innerHTML = CR.gyoumuCard(c, DATA.cards);
    if (handMode) {
      const cand = handMode.candidates.some(x => x.uid === c.uid);
      if (handMode.type === 'play') {
        if (cand) b.classList.add('selectable'); else b.classList.add('dead');
      } else if (handMode.type === 'discard') {
        b.classList.add('selectable');
        if (handMode.selected.has(c.uid)) b.classList.add('selected');
      }
    }
    b.addEventListener('click', () => onHandCardTap(c));
    wrap.appendChild(b);
  }
}

async function onHandCardTap(card) {
  if (handMode && handMode.type === 'play') {
    if (!handMode.candidates.some(x => x.uid === card.uid)) return;
    const ok = await zoomConfirm(card, 'このカードを出す');
    if (ok) { const done = handMode.resolve; handMode = null; hidePrompt(); done(card); refresh(); }
    return;
  }
  if (handMode && handMode.type === 'discard') {
    if (handMode.selected.has(card.uid)) handMode.selected.delete(card.uid);
    else handMode.selected.add(card.uid);
    updateDiscardPrompt();
    renderHand();
    return;
  }
  // 通常時: 拡大表示のみ（FR-51）
  await zoomConfirm(card, null);
}

// ============================================================
// モーダル部品
// ============================================================
function modalOpen(html) { $('modalBox').innerHTML = html; $('modal').classList.remove('hidden'); }
function modalClose() { $('modal').classList.add('hidden'); }

/** カード拡大。actionLabel を渡すと「実行/やめる」の確認になり bool を返す */
function zoomConfirm(card, actionLabel) {
  return new Promise(res => {
    const label = `${DATA.rules.fields[card.field].name} × ${DATA.rules.stages[card.stage].name}`;
    modalOpen(`
      <div class="zoom-card">${CR.gyoumuCard(card, DATA.cards)}</div>
      <p class="m-note">${label}</p>
      <div class="m-btns">
        ${actionLabel ? `<button class="btn primary" id="mOk">${actionLabel}</button>` : ''}
        <button class="btn ghost" id="mNo">${actionLabel ? 'やめる' : 'とじる'}</button>
      </div>`);
    if (actionLabel) $('mOk').onclick = () => { modalClose(); res(true); };
    $('mNo').onclick = () => { modalClose(); res(false); };
  });
}

/** カード一覧から1枚選ぶモーダル。allowPass で「パス」可能（null を返す） */
function pickCardModal(title, note, cards, { allowPass = false, passLabel = 'パスする' } = {}) {
  return new Promise(res => {
    const items = cards.map((c, i) =>
      `<button class="mcard" data-i="${i}">${CR.gyoumuCard(c, DATA.cards)}</button>`).join('');
    modalOpen(`
      <h3>${title}</h3>
      ${note ? `<p class="m-note">${note}</p>` : ''}
      <div class="m-cards">${items}</div>
      ${allowPass ? `<div class="m-btns"><button class="btn ghost" id="mPass">${passLabel}</button></div>` : ''}`);
    $('modalBox').querySelectorAll('.mcard').forEach(b => {
      b.addEventListener('click', () => { modalClose(); res(cards[+b.dataset.i]); });
    });
    if (allowPass) $('mPass').onclick = () => { modalClose(); res(null); };
  });
}

function confirmModal(text, okLabel = 'OK') {
  return new Promise(res => {
    modalOpen(`<h3>${text}</h3>
      <div class="m-btns">
        <button class="btn primary" id="mOk">${okLabel}</button>
        <button class="btn ghost" id="mNo">やめる</button>
      </div>`);
    $('mOk').onclick = () => { modalClose(); res(true); };
    $('mNo').onclick = () => { modalClose(); res(false); };
  });
}

// プロンプトバー（手札選択の案内）
function showPrompt(html) { const p = $('promptBar'); p.innerHTML = html; p.classList.remove('hidden'); }
function hidePrompt() { $('promptBar').classList.add('hidden'); }

function updateDiscardPrompt() {
  const n = handMode.selected.size;
  const min = handMode.min;
  showPrompt(`🗑 捨てるカードをタップ（${n}/${min}枚以上）<span class="sep"></span>
    <button class="btn primary" id="pOk" ${n >= min ? '' : 'disabled'}>すてる</button>`);
  $('pOk')?.addEventListener('click', async () => {
    const cards = viewPlayer.hand.filter(c => handMode.selected.has(c.uid));
    const ok = await confirmModal(`${cards.length}枚すてて、5枚まで引き直します。よろしいですか？`, 'すてる');
    if (!ok) return;
    const done = handMode.resolve; handMode = null; hidePrompt();
    done(cards); refresh();
  });
}

// 手番交代カバー（パス&プレイ。§5.2 手札秘匿）
function handoff(player) {
  return new Promise(res => {
    $('handoffName').textContent = `${player.name} のばん！`;
    $('handoff').classList.remove('hidden');
    $('btnHandoffOk').onclick = () => { $('handoff').classList.add('hidden'); res(); };
  });
}

async function ensureView(player) {
  if (viewPlayer !== player) {
    if (humanCount > 1) await handoff(player);
    viewPlayer = player;
    refresh();
  }
}

function showBanner(name, flavor) {
  $('evtName').textContent = name;
  $('evtFlavor').textContent = flavor || '';
  $('evtBanner').classList.add('show');
  setTimeout(() => $('evtBanner').classList.remove('show'), 2200);
}

// ============================================================
// アクショントースト / イベント可視化
// ============================================================
const cardLabel = c => `${DATA.rules.fields[c.field].name}×${DATA.rules.stages[c.stage].name}`;

/** 起きたことをカード付きで画面中央に大きく表示する。kind: '' | 'bad' | 'good' */
async function actionToast(text, cards = [], kind = '', dur = 1400) {
  const toast = $('playToast');
  toast.classList.remove('bad', 'good');
  if (kind) toast.classList.add(kind);
  $('ptCards').innerHTML = cards.map(c => `<span class="pt-c">${CR.gyoumuCard(c, DATA.cards)}</span>`).join('');
  $('ptText').textContent = text;
  toast.classList.remove('hidden');
  await sleep(dur);
  toast.classList.add('hidden');
}

/** 自分のレーンを赤くフラッシュ（イベント被弾の可視化） */
function flashLane(stage) {
  const lane = document.querySelector(`.lane[data-stage="${stage}"]`);
  if (!lane) return;
  lane.classList.remove('hit');
  void lane.offsetWidth;
  lane.classList.add('hit');
}

/** イベント効果の予告文（カード公開モーダルに表示。直感的な理解のため） */
function eventSummary(ev) {
  const fx = ev.effect;
  const stg = ks => (ks || []).map(k => DATA.rules.stages[k].name).join('・');
  const fld = ks => (ks || []).map(k => DATA.rules.fields[k].name).join('・');
  const guard = '（完了ずみの段階は無事！）';
  switch (fx.type) {
    case 'PLAY_ONE_OF': return `全員、手札から【${stg(fx.stages)}】のカードを1枚出せる！（出さなくてもOK）`;
    case 'PLAY_ANY': return '全員、手札から好きなカードを1枚出せる！（出さなくてもOK）';
    case 'DISCARD_ONE_OF': return `全員、場の${fx.fields ? `【${fld(fx.fields)}】の` : ''}【${stg(fx.stages)}】カードを1枚捨てる…${guard}`;
    case 'DISCARD_ALL_OF': return `全員、場の【${stg(fx.stages)}】カードをすべて失う…！${guard}`;
    case 'PASS_HAND': return '全員の手札が、となりのプレイヤーにわたる！';
    case 'EXTRA_EVENTS_NEXT_TURN': return `次のイベントフェーズでは、イベントが${DATA.rules.eventPhase.cardsPerRound + (fx.amount || 1)}枚めくられる！`;
    case 'DRAW_LOOK_KEEP': return `全員、山札の上から${fx.look || 3}枚を見て、1枚を手札にもらえる！`;
    case 'STEAL_HAND_RANDOM': return 'となりのプレイヤーの手札から、1枚ランダムにうばう！';
    case 'STEAL_FIELD_CARD': return `となりのプレイヤーの場から、カードを1枚うばう！${guard}`;
    default: return '';
  }
}

const BAD_EVENT_TYPES = ['DISCARD_ONE_OF', 'DISCARD_ALL_OF', 'PASS_HAND', 'STEAL_HAND_RANDOM', 'STEAL_FIELD_CARD'];

function uiLog(msg) {
  const box = $('logBox');
  box.querySelectorAll('.new').forEach(e => e.classList.remove('new'));
  const div = document.createElement('div');
  div.className = 'new';
  div.textContent = msg;
  box.appendChild(div);
  box.scrollTop = box.scrollHeight;
}

// ============================================================
// UIアダプタ — GameController から呼ばれる実装
// ============================================================
const UI = {
  log: uiLog,
  refresh,
  cpuDelay: () => sleep(850), // CPUの思考待ち。速すぎると何が起きたか追えない（UX）

  async beginTurn(player) {
    $('turnWho').textContent = `${player.name} のターン（得意: ${DATA.rules.fields[player.specialty].name}）`;
    refresh();
    if (player.type === 'human') {
      await ensureView(player);
    } else {
      await sleep(600);
    }
  },
  async endTurn() { await sleep(650); },

  // 選択肢A/B（FR-11）
  chooseAction(player) {
    return new Promise(res => {
      const a = $('btnActA'), b = $('btnActB');
      a.disabled = b.disabled = false;
      const pick = v => { a.disabled = b.disabled = true; a.onclick = b.onclick = null; res(v); };
      a.onclick = () => pick('A');
      b.onclick = () => pick('B');
    });
  },

  // 山札 or 捨て札（FR-12/13）
  chooseDrawSource(player) {
    return new Promise(res => {
      const top = state.discard[state.discard.length - 1];
      modalOpen(`
        <h3>どこから引く？</h3>
        <div class="m-cards">
          <button class="mcard" id="mDeck" style="position:relative">${CR.backCard('gyoumu')}</button>
          <button class="mcard" id="mDisc">${CR.gyoumuCard(top, DATA.cards)}</button>
        </div>
        <p class="m-note">左: 山札（うら向き） ／ 右: 捨て札のいちばん上</p>`);
      $('mDeck').onclick = () => { modalClose(); res('deck'); };
      $('mDisc').onclick = () => { modalClose(); res('discard'); };
    });
  },

  // 手札から1枚プレイ（選択肢A）
  choosePlay(player, candidates) {
    return new Promise(res => {
      handMode = { type: 'play', candidates, resolve: res };
      showPrompt('▶ 場に出すカードをえらんでタップ！');
      renderHand();
    });
  },

  // 選択肢B: 2枚以上選んで捨てる
  chooseDiscards(player, min) {
    return new Promise(res => {
      handMode = { type: 'discard', min, selected: new Set(), candidates: player.hand, resolve: res };
      updateDiscardPrompt();
      renderHand();
    });
  },

  // ==== イベント（FR-30〜34・§5.5.3） ====
  async revealEvent(ev) {
    // FR-66: ①バナー → ②カード公開（吉凶＋効果の予告つき）→ ③ミニマップ演出 → ④効果適用（呼び出し元）
    const isBad = BAD_EVENT_TYPES.includes(ev.effect.type);
    sfx.play(isBad ? 'eventBad' : 'eventGood'); // 聞くだけで吉凶がわかる
    showBanner(ev.name, ev.flavor);
    await sleep(600);
    await new Promise(res => {
      modalOpen(`
        <div class="flip-stage"><div class="flip-inner" id="flipIn">
          <div class="flip-face back">${CR.backCard('event')}</div>
          <div class="flip-face front">${CR.eventCard(ev)}</div>
        </div></div>
        <p class="ev-verdict ${isBad ? 'bad' : 'good'}">${isBad ? '😱 ピンチ！' : '😊 チャンス！'}</p>
        <p class="ev-desc">${eventSummary(ev)}</p>
        <div class="m-btns"><button class="btn primary" id="mGo" disabled>効果を発動！</button></div>`);
      setTimeout(() => $('flipIn').classList.add('flipped'), 150);
      setTimeout(() => { const b = $('mGo'); if (b) b.disabled = false; }, 800);
      $('mGo').onclick = () => { modalClose(); res(); };
    });
    // モーダルを閉じてからミニマップ演出。裏で再生されて見えなかったのを修正
    fxMan.play(ev);
    await sleep(900);
  },

  // イベントで起きたことをカード付きトーストで1件ずつ見せる（直感的な理解のため）
  async onEventEffect(info) {
    switch (info.type) {
      case 'discard':
        if (info.player === viewPlayer) flashLane(info.card.stage);
        await actionToast(`${info.player.name}: 場の「${cardLabel(info.card)}」を捨てさせられた…`, [info.card], 'bad');
        break;
      case 'discardAll':
        if (info.player === viewPlayer) info.cards.forEach(c => flashLane(c.stage));
        await actionToast(`${info.player.name}: 場のカード${info.cards.length}枚を失った…`, info.cards.slice(0, 4), 'bad', 1700);
        break;
      case 'steal':
        if (info.from === viewPlayer) flashLane(info.card.stage);
        await actionToast(`${info.player.name} が ${info.from.name} の場から「${cardLabel(info.card)}」をうばった！`, [info.card], 'bad');
        break;
      case 'stealHand':
        await actionToast(`${info.player.name} が ${info.from.name} の手札から1枚うばった！`, [], 'bad', 1100);
        break;
      case 'passHand':
        await actionToast('🔄 全員の手札が、となりのプレイヤーにわたった！', [], 'bad', 1700);
        break;
    }
  },

  async chooseEventPlay(player, candidates, ev) {
    await ensureView(player);
    return pickCardModal(`⚡ ${ev.name}`, `${player.name}: 出したいカードをタップ（出さなくてもOK）`,
      candidates, { allowPass: true, passLabel: '出さない' });
  },

  async chooseEventDiscard(player, candidates, ev) {
    await ensureView(player);
    return pickCardModal(`⚡ ${ev.name}`, `${player.name}: 場から捨てるカードを1枚えらぶ（強制）`, candidates);
  },

  async chooseKeep(player, looked, keepN, ev) {
    await ensureView(player);
    return pickCardModal(`⚡ ${ev.name}`, `${player.name}: 山札の上から${looked.length}枚。1枚えらんで手札へ！`, looked);
  },

  async chooseSteal(player, candidates, ev, from) {
    await ensureView(player);
    return pickCardModal(`⚡ ${ev.name}`, `${player.name}: ${from.name}の場からもらうカードをえらぶ`, candidates);
  },

  onDraw() { sfx.play('draw'); },

  // CPUのプレイは手元の操作がなく見落としやすいので、カードを中央に大きく表示して一拍置く
  async onPlay(player, card) {
    sfx.play('play');
    if (player.type !== 'cpu') return;
    await actionToast(`${player.name} が「${cardLabel(card)}」をプレイ！`, [card], '', 1500);
  },

  async onLaneComplete(player, stage) {
    sfx.play('complete');
    if (player === viewPlayer) {
      const lane = document.querySelector(`.lane[data-stage="${stage}"]`);
      if (lane) lane.classList.add('flash');
    }
    showBanner(`${DATA.rules.stages[stage].name} 完了！`, `${player.name} が業務段階をひとつ完了させた！`);
    await sleep(900);
  },

  async gameOver(winner) {
    uiLog(`🏆 ${winner.name} が全業務段階を完了！ 建コンマスター誕生！`);
    sfx.play('win');
    fxMan.celebrate();
    await sleep(1400);
    $('resultName').textContent = winner.name;
    show('scr-result');
  },
};

// リザルト（FR-42）
$('btnAgain').addEventListener('click', () => {
  if (lastConfigs) beginGame(lastConfigs.map(c => ({ ...c })));
});
$('btnToTitle').addEventListener('click', () => show('scr-title'));
