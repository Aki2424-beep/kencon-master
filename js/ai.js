// ai.js — CPU 思考ロジック（要件定義 §10）
// すべて rulesEngine の合法手・候補生成を経由し、反則手を打たない（FR-A1）。
'use strict';

import * as RE from './rulesEngine.js';

const rand = arr => arr[Math.floor(Math.random() * arr.length)];

function isEasy(player) { return player.difficulty === 'easy'; }

/**
 * カードを場に出したときの価値スコア。
 * 完了 > 得意分野2枚リーチ維持 > 進んでいるレーンへの上積み。
 */
function playScore(player, card, rules) {
  const lane = player.lanes[card.stage];
  const after = lane.cards.concat([card]);
  if (RE.isLaneComplete(after, player.specialty, rules)) return 1000; // 即完了
  let score = lane.cards.length * 10; // リーチ優先（§10-1）
  const allSpecialty = after.every(c => c.field === player.specialty);
  if (allSpecialty) score += 15; // 2枚完了ルートを維持（§10-2）
  // 得意分野カードを混在レーンに使うのはややもったいない
  if (card.field === player.specialty && !allSpecialty) score -= 4;
  return score;
}

/** 手札に「出す価値のある」カードがあるか。なければ選択肢Bを選ぶ（§10-3） */
export function chooseAction(state, player, rules) {
  const plays = RE.legalPlays(player);
  if (plays.length === 0) return 'B';
  if (isEasy(player)) return Math.random() < 0.85 ? 'A' : 'B';
  // 手札が完了済み段階のカードで偏っているなら整理する
  const deadCards = player.hand.length - plays.length;
  const best = Math.max(...plays.map(c => playScore(player, c, rules)));
  if (deadCards >= 3 && best < 20) return 'B';
  return 'A';
}

/** 捨て札の一番上が有効なら拾う */
export function chooseDrawSource(state, player, rules) {
  const top = state.discard[state.discard.length - 1];
  if (!top) return 'deck';
  if (isEasy(player)) return 'deck';
  const lane = player.lanes[top.stage];
  if (lane.complete) return 'deck';
  return playScore(player, top, rules) >= 20 ? 'discard' : 'deck';
}

export function choosePlay(state, player, rules, candidates) {
  if (isEasy(player) && Math.random() < 0.3) return rand(candidates);
  let best = candidates[0], bestScore = -Infinity;
  for (const c of candidates) {
    const sc = playScore(player, c, rules);
    if (sc > bestScore) { bestScore = sc; best = c; }
  }
  return best;
}

/** 選択肢Bで捨てるカード: 完了済み段階→重複→非得意の順で価値が低いものから（§10-5と同基準） */
export function chooseDiscards(state, player, rules, min) {
  const scored = player.hand.map(c => {
    let sc = 0;
    if (player.lanes[c.stage].complete) sc -= 100;      // 完了済み段階＝死に札
    else sc += playScore(player, c, rules);
    if (c.field === player.specialty) sc += 8;          // 得意分野は保持（§10-2）
    return { c, sc };
  }).sort((a, b) => a.sc - b.sc);
  // 死に札は全部、その他は最低 min 枚
  let n = Math.max(min, scored.filter(x => x.sc < 0).length);
  n = Math.min(n, player.hand.length);
  return scored.slice(0, n).map(x => x.c);
}

/** イベント: 任意プレイ（完了に寄与するなら出す。§10-4） */
export function chooseEventPlay(state, player, rules, candidates, ev) {
  if (candidates.length === 0) return null;
  const best = choosePlay(state, player, rules, candidates);
  if (isEasy(player)) return Math.random() < 0.7 ? best : null;
  return playScore(player, best, rules) >= 10 ? best : best; // 無償プレイは基本得なので出す
}

/** イベント: 強制捨て（完了に不要な分野・段階を優先して捨てる。§10-5） */
export function chooseEventDiscard(state, player, rules, candidates, ev) {
  if (isEasy(player)) return rand(candidates);
  let worst = candidates[0], worstScore = Infinity;
  for (const c of candidates) {
    const lane = player.lanes[c.stage];
    let sc = lane.cards.length * 10;                      // 進んだレーンほど失いたくない
    if (lane.cards.every(x => x.field === player.specialty)) sc += 15;
    if (sc < worstScore) { worstScore = sc; worst = c; }
  }
  return worst;
}

/** イベント: 3枚見て1枚キープ */
export function chooseKeep(state, player, rules, looked, keepN, ev) {
  if (isEasy(player)) return rand(looked);
  let best = looked[0], bestScore = -Infinity;
  for (const c of looked) {
    const sc = player.lanes[c.stage].complete ? -50 : playScore(player, c, rules);
    if (sc > bestScore) { bestScore = sc; best = c; }
  }
  return best;
}

/** イベント: 隣の場から1枚奪う（自分に最も有効なカード） */
export function chooseSteal(state, player, rules, candidates, ev, from) {
  if (isEasy(player)) return rand(candidates);
  let best = candidates[0], bestScore = -Infinity;
  for (const c of candidates) {
    const sc = player.lanes[c.stage].complete ? -50 : playScore(player, c, rules);
    if (sc > bestScore) { bestScore = sc; best = c; }
  }
  return best;
}
