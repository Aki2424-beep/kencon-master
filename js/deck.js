// deck.js — 山札生成・シャッフル・ドロー（要件定義 §13-1, FR-05/06/14/35）
'use strict';

let uidCounter = 0;

/** Fisher–Yates シャッフル（元配列は破壊しない） */
export function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** 業務段階カード山札を生成（16種 × copiesPerCard = 96枚。§7.1） */
export function buildGyoumuDeck(cardsData, rules) {
  const copies = rules.deck.copiesPerCard;
  const deck = [];
  for (const def of cardsData.cards) {
    for (let i = 0; i < copies; i++) {
      deck.push({ uid: 'c' + (uidCounter++), field: def.field, stage: def.stage });
    }
  }
  return shuffle(deck);
}

/** イベント山札を生成（copies 展開してシャッフル。FR-06） */
export function buildEventDeck(eventsData) {
  const deck = [];
  for (const ev of eventsData.events) {
    for (let i = 0; i < (ev.copies || 0); i++) deck.push(ev.id);
  }
  return shuffle(deck);
}

/**
 * 山札から1枚引く。山札が尽きたら捨て札をシャッフルして山札に戻す（FR-14）。
 * 両方空なら null（場のカードが多い極端な状況）。state を直接更新する。
 */
export function drawFromDeck(state) {
  if (state.deck.length === 0) {
    if (state.discard.length === 0) return null;
    state.deck = shuffle(state.discard);
    state.discard = [];
  }
  return state.deck.pop();
}

/** 捨て札の一番上から1枚取る（選択肢A/Bの「山札/捨て札から引く」。FR-12/13） */
export function drawFromDiscard(state) {
  return state.discard.length ? state.discard.pop() : null;
}

/** イベント山札から1枚公開。尽きたら捨て札をシャッフルして戻す（FR-35） */
export function drawEvent(state) {
  if (state.eventDeck.length === 0) {
    if (state.eventDiscard.length === 0) return null;
    state.eventDeck = shuffle(state.eventDiscard);
    state.eventDiscard = [];
  }
  return state.eventDeck.pop();
}
