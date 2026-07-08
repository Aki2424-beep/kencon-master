// rulesEngine.js — 完了判定・合法手生成・イベント対象抽出（純粋関数。要件定義 §4.3/§7.2/§12）
'use strict';

export const STAGES = ['survey', 'planning', 'design', 'maintenance'];

/**
 * レーン完了判定（R-1）:
 *   通常 = 同段階カード rules.stageComplete.default(3) 枚（分野不問）
 *   全て得意分野一致 = rules.stageComplete.specialty(2) 枚
 */
export function isLaneComplete(laneCards, specialty, rules) {
  const n = laneCards.length;
  if (n >= rules.stageComplete.default) return true;
  if (n >= rules.stageComplete.specialty && laneCards.every(c => c.field === specialty)) return true;
  return false;
}

/** レーン完了まであと何枚か（UI表示用。得意分野で揃えている場合は少なく出る） */
export function remainingForLane(laneCards, specialty, rules) {
  if (isLaneComplete(laneCards, specialty, rules)) return 0;
  const defaultRemain = rules.stageComplete.default - laneCards.length;
  if (laneCards.every(c => c.field === specialty)) {
    return Math.min(defaultRemain, rules.stageComplete.specialty - laneCards.length);
  }
  return defaultRemain;
}

/** 全4段階完了か（R-6 勝利判定） */
export function hasWon(player, rules) {
  return STAGES.every(st => player.lanes[st].complete);
}

/** 手札のうち場に出せるカード（完了済みレーンへは出せない。R-3の保護と整合） */
export function legalPlays(player) {
  return player.hand.filter(c => !player.lanes[c.stage].complete);
}

/**
 * カードを場に出し、完了判定まで行う（FR-12/15/21）。
 * 戻り値: { completed: bool } — このプレイでレーンが完了したか。
 */
export function playCard(player, card, rules) {
  const idx = player.hand.findIndex(c => c.uid === card.uid);
  if (idx < 0) throw new Error('手札にないカードをプレイしようとした: ' + card.uid);
  const lane = player.lanes[card.stage];
  if (lane.complete) throw new Error('完了済みレーンへのプレイは不可: ' + card.stage);
  player.hand.splice(idx, 1);
  lane.cards.push(card);
  if (isLaneComplete(lane.cards, player.specialty, rules)) {
    lane.complete = true; // 以後イベント保護（FR-22）
    return { completed: true };
  }
  return { completed: false };
}

/**
 * DISCARD系イベントの対象候補（FR-34）:
 * 「場にプレイ済みかつ未完了レーン」のカードのみ。fields 指定があれば分野も絞る。
 */
export function discardCandidates(player, stages, fields) {
  const out = [];
  for (const st of stages) {
    const lane = player.lanes[st];
    if (lane.complete) continue; // 完了レーンは保護（R-3）
    for (const c of lane.cards) {
      if (fields && !fields.includes(c.field)) continue;
      out.push(c);
    }
  }
  return out;
}

/** 場の未完了レーンからカードを1枚取り除く（捨て札行きや人事交流用） */
export function removeFromField(player, card) {
  const lane = player.lanes[card.stage];
  const idx = lane.cards.findIndex(c => c.uid === card.uid);
  if (idx < 0) throw new Error('場にないカード: ' + card.uid);
  lane.cards.splice(idx, 1);
  return card;
}

/** PLAY系イベントの対象候補: 手札のうち指定段階かつ未完了レーンのカード */
export function playCandidates(player, stages) {
  const list = legalPlays(player);
  return stages ? list.filter(c => stages.includes(c.stage)) : list;
}
