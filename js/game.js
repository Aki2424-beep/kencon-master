// game.js — GameState 生成とターン進行コントローラ（要件定義 §4・§12）
// 人間の入力は ui.* の Promise、CPU の思考は ai.* を経由し、ルール処理は rulesEngine の純粋関数に集約する。
'use strict';

import { buildGyoumuDeck, buildEventDeck, drawFromDeck, drawFromDiscard, drawEvent, shuffle } from './deck.js';
import * as RE from './rulesEngine.js';
import * as AI from './ai.js';

/** プレイヤー設定からゲーム状態を生成（FR-01〜06） */
export function createGame(playerConfigs, data) {
  const { rules, cards, events } = data;
  // R-7: 手番順はランダム
  const order = shuffle(playerConfigs);
  const players = order.map((cfg, i) => ({
    id: i,
    name: cfg.name,
    type: cfg.type,            // 'human' | 'cpu'
    difficulty: cfg.difficulty || 'normal',
    specialty: cfg.specialty,  // field key
    hand: [],
    lanes: Object.fromEntries(RE.STAGES.map(st => [st, { cards: [], complete: false }])),
  }));

  const state = {
    phase: 'playing',
    players,
    deck: buildGyoumuDeck(cards, rules),
    discard: [],
    eventDeck: buildEventDeck(events),
    eventDiscard: [],
    turnIndex: 0,
    round: 1,
    extraEventsNext: 0,
    winner: null,
  };

  // FR-05: 各プレイヤーに5枚配る
  for (const p of players) {
    for (let i = 0; i < rules.hand.size; i++) p.hand.push(drawFromDeck(state));
  }
  return state;
}

export class GameController {
  /**
   * @param state createGame の戻り値
   * @param data  { rules, cards, events, eventById }
   * @param ui    人間入力・描画コールバック群（main.js が実装）
   */
  constructor(state, data, ui) {
    this.state = state;
    this.data = data;
    this.ui = ui;
    this.eventById = Object.fromEntries(data.events.events.map(e => [e.id, e]));
    this.aborted = false;
  }

  get rules() { return this.data.rules; }

  stageName(st) { return this.rules.stages[st].name; }
  fieldName(f) { return this.rules.fields[f].name; }
  cardLabel(c) { return `${this.fieldName(c.field)}×${this.stageName(c.stage)}`; }

  /** 人間なら ui、CPUなら ai に委譲する分岐ヘルパ */
  async decide(player, method, ...args) {
    if (player.type === 'human') return this.ui[method](player, ...args);
    await this.ui.cpuDelay(player);
    return AI[method](this.state, player, this.rules, ...args);
  }

  /** ゲームループ本体。勝者が出るまで「1巡 → イベント」を繰り返す（R-5/R-6） */
  async run() {
    const s = this.state;
    while (!s.winner && !this.aborted) {
      for (let i = 0; i < s.players.length; i++) {
        s.turnIndex = i;
        await this.playTurn(s.players[i]);
        if (s.winner || this.aborted) break;
      }
      if (s.winner || this.aborted) break;
      await this.eventPhase();
      s.round++;
    }
    if (s.winner) {
      s.phase = 'finished';
      await this.ui.gameOver(s.winner);
    }
  }

  /** 1ターン: 選択肢A（進める）/ B（業務調整）（FR-11〜13） */
  async playTurn(player) {
    const s = this.state;
    await this.ui.beginTurn(player);
    const action = await this.decide(player, 'chooseAction');

    if (action === 'A') {
      await this.drawOne(player);
      const candidates = RE.legalPlays(player);
      if (candidates.length === 0) {
        this.ui.log(`${player.name}: 出せるカードがなくターン終了`);
      } else {
        const card = await this.decide(player, 'choosePlay', candidates, { optional: false });
        await this.resolvePlay(player, card);
      }
    } else {
      // 選択肢B（R-2）: ①1枚引く → ②2枚以上捨てる → ③5枚まで補充
      await this.drawOne(player);
      const min = this.rules.adjustAction.minDiscard;
      const discards = await this.decide(player, 'chooseDiscards', min);
      for (const c of discards) {
        const idx = player.hand.findIndex(h => h.uid === c.uid);
        player.hand.splice(idx, 1);
        s.discard.push(c);
      }
      this.ui.log(`${player.name}: 業務調整で${discards.length}枚整理`);
      this.refillHand(player);
    }
    this.ui.refresh();
    await this.ui.endTurn(player);
  }

  /** 山札/捨て札から1枚引く（FR-12/13。引き先はプレイヤーが選択） */
  async drawOne(player) {
    const s = this.state;
    let source = 'deck';
    if (s.discard.length > 0) {
      source = await this.decide(player, 'chooseDrawSource');
    }
    const card = source === 'discard' ? drawFromDiscard(s) : drawFromDeck(s);
    if (card) {
      player.hand.push(card);
      const label = source === 'discard' ? '捨て札' : '山札';
      this.ui.log(`${player.name}: ${label}から1枚引いた`);
      this.ui.onDraw(player, card, source);
    }
    this.ui.refresh();
    return card;
  }

  /** カードプレイ→完了判定→勝利判定（FR-15/20/40） */
  async resolvePlay(player, card) {
    const { completed } = RE.playCard(player, card, this.rules);
    this.ui.log(`${player.name}: 「${this.cardLabel(card)}」をプレイ`);
    await this.ui.onPlay?.(player, card); // 効果音・CPUプレイ表示等の演出フック（未実装UIでは無視）
    this.ui.refresh();
    if (completed) {
      this.ui.log(`🎉 ${player.name}: 【${this.stageName(card.stage)}】が完了！`);
      await this.ui.onLaneComplete(player, card.stage);
      if (RE.hasWon(player, this.rules)) {
        this.state.winner = player; // R-6: 即終了・先着単独勝利
      }
    }
  }

  refillHand(player) {
    const s = this.state;
    while (player.hand.length < this.rules.hand.size) {
      const c = drawFromDeck(s);
      if (!c) break;
      player.hand.push(c);
    }
    this.ui.refresh();
  }

  // ============================================================
  // イベントフェーズ（FR-30〜35・§5.5.3 演出連動）
  // ============================================================
  async eventPhase() {
    const s = this.state;
    let count = this.rules.eventPhase.cardsPerRound + s.extraEventsNext;
    s.extraEventsNext = 0;
    for (let n = 0; n < count; n++) {
      const evId = drawEvent(s);
      if (!evId) return;
      const ev = this.eventById[evId];
      this.ui.log(`⚡ イベント発生: 「${ev.name}」`);
      // FR-66: ①バナー → ②ミニマップ演出 → ③効果適用
      await this.ui.revealEvent(ev);
      await this.applyEvent(ev);
      s.eventDiscard.push(evId); // FR-31b
      // FR-32: 手札4枚以下のプレイヤーは5枚に補充
      for (const p of s.players) {
        if (p.hand.length < this.rules.hand.size) this.refillHand(p);
      }
      this.ui.refresh();
      if (s.winner) return;
    }
  }

  /** イベント効果を手番順に全プレイヤーへ適用（FR-31・R-3） */
  async applyEvent(ev) {
    const s = this.state;
    const fx = ev.effect;
    switch (fx.type) {
      case 'PLAY_ONE_OF':
      case 'PLAY_ANY': {
        const stages = fx.type === 'PLAY_ANY' ? null : fx.stages;
        for (const p of s.players) {
          const candidates = RE.playCandidates(p, stages);
          if (candidates.length === 0) { this.ui.log(`${p.name}: 対象カードなし（スキップ）`); continue; }
          const card = await this.decide(p, 'chooseEventPlay', candidates, ev);
          if (card) {
            await this.resolvePlay(p, card);
            if (s.winner) return; // FR-40: 即終了
          } else {
            this.ui.log(`${p.name}: プレイを見送った`);
          }
        }
        break;
      }
      case 'DISCARD_ONE_OF': {
        for (const p of s.players) {
          const candidates = RE.discardCandidates(p, fx.stages, fx.fields || null);
          if (candidates.length === 0) { this.ui.log(`${p.name}: 対象なし（完了レーンは保護）`); continue; }
          // FR-34: 1枚なら自動、複数なら選択
          const card = candidates.length === 1
            ? candidates[0]
            : await this.decide(p, 'chooseEventDiscard', candidates, ev);
          RE.removeFromField(p, card);
          s.discard.push(card);
          this.ui.log(`${p.name}: 場の「${this.cardLabel(card)}」を捨てた`);
          this.ui.refresh();
          await this.ui.onEventEffect?.({ type: 'discard', player: p, card, ev });
        }
        break;
      }
      case 'DISCARD_ALL_OF': {
        for (const p of s.players) {
          const candidates = RE.discardCandidates(p, fx.stages, fx.fields || null);
          for (const card of candidates.slice()) {
            RE.removeFromField(p, card);
            s.discard.push(card);
          }
          if (candidates.length) {
            this.ui.log(`${p.name}: 場のカード${candidates.length}枚を失った…`);
            this.ui.refresh();
            await this.ui.onEventEffect?.({ type: 'discardAll', player: p, cards: candidates, ev });
          } else {
            this.ui.log(`${p.name}: 対象なし`);
          }
        }
        this.ui.refresh();
        break;
      }
      case 'PASS_HAND': {
        // 全員同時に隣（手番順の次）へ渡す
        const hands = s.players.map(p => p.hand);
        for (let i = 0; i < s.players.length; i++) {
          s.players[(i + 1) % s.players.length].hand = hands[i];
        }
        this.ui.log('全員の手札が隣へ渡った！');
        this.ui.refresh();
        await this.ui.onEventEffect?.({ type: 'passHand', ev });
        break;
      }
      case 'EXTRA_EVENTS_NEXT_TURN': {
        s.extraEventsNext += fx.amount || 1;
        this.ui.log(`次のイベントフェーズは${this.rules.eventPhase.cardsPerRound + s.extraEventsNext}枚公開！`);
        break;
      }
      case 'DRAW_LOOK_KEEP': {
        for (const p of s.players) {
          const looked = [];
          for (let i = 0; i < (fx.look || 3); i++) {
            const c = drawFromDeck(s);
            if (c) looked.push(c);
          }
          if (looked.length === 0) continue;
          const keep = looked.length === 1
            ? looked[0]
            : await this.decide(p, 'chooseKeep', looked, fx.keep || 1, ev);
          p.hand.push(keep);
          for (const c of looked) {
            if (c.uid !== keep.uid) s.deck.unshift(c); // 残りは山札の下へ
          }
          this.ui.log(`${p.name}: 山札から1枚選んで手札に加えた`);
          this.ui.refresh();
        }
        break;
      }
      case 'STEAL_HAND_RANDOM': {
        for (let i = 0; i < s.players.length; i++) {
          const p = s.players[i];
          const from = s.players[(i + 1) % s.players.length];
          if (from.hand.length === 0) continue;
          const idx = Math.floor(Math.random() * from.hand.length);
          const card = from.hand.splice(idx, 1)[0];
          p.hand.push(card);
          this.ui.log(`${p.name}: ${from.name}の手札から1枚引き抜いた`);
          this.ui.refresh();
          await this.ui.onEventEffect?.({ type: 'stealHand', player: p, from, ev });
        }
        this.ui.refresh();
        break;
      }
      case 'STEAL_FIELD_CARD': {
        for (let i = 0; i < s.players.length; i++) {
          const p = s.players[i];
          const from = s.players[(i + 1) % s.players.length];
          const candidates = RE.discardCandidates(from, RE.STAGES, null);
          if (candidates.length === 0) { this.ui.log(`${p.name}: 対象なし`); continue; }
          const card = candidates.length === 1
            ? candidates[0]
            : await this.decide(p, 'chooseSteal', candidates, ev, from);
          RE.removeFromField(from, card);
          p.hand.push(card);
          this.ui.log(`${p.name}: ${from.name}の場から「${this.cardLabel(card)}」を得た`);
          this.ui.refresh();
          await this.ui.onEventEffect?.({ type: 'steal', player: p, from, card, ev });
        }
        break;
      }
      default:
        console.warn('未実装のイベント効果タイプ:', fx.type);
    }
  }
}
