// sim_test.mjs — ロジック検証用ヘッドレスシミュレーション（開発用ツール。本番では未使用）
// CPU同士で多数ゲームを回し、例外なく勝者が出ること・ルール不変条件を確認する。
// 実行: node tools/sim_test.mjs
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const load = n => JSON.parse(readFileSync(join(root, 'data', n + '.json'), 'utf8'));
const DATA = { rules: load('rules'), cards: load('cards'), events: load('events'), palettes: load('palettes') };

const { createGame, GameController } = await import('../js/game.js');
const RE = await import('../js/rulesEngine.js');

// UIスタブ（人間なし・演出なし）
const noopUI = {
  log() {}, refresh() {}, onDraw() {},
  cpuDelay: () => Promise.resolve(),
  beginTurn: () => Promise.resolve(),
  endTurn: () => Promise.resolve(),
  revealEvent: () => Promise.resolve(),
  onLaneComplete: () => Promise.resolve(),
  gameOver: () => Promise.resolve(),
};

const N = 1000;
let rounds = [], winnersBySpecialty = {}, errors = 0;
for (let g = 0; g < N; g++) {
  const cfgs = [
    { name: 'A', type: 'cpu', difficulty: 'normal', specialty: 'douro' },
    { name: 'B', type: 'cpu', difficulty: 'normal', specialty: 'kasen' },
    { name: 'C', type: 'cpu', difficulty: 'easy', specialty: 'kouwan' },
  ];
  const state = createGame(cfgs, DATA);
  // 検証: 配札後の総カード数 = 96
  const count = () => state.deck.length + state.discard.length +
    state.players.reduce((s, p) => s + p.hand.length + RE.STAGES.reduce((t, st) => t + p.lanes[st].cards.length, 0), 0);
  if (count() !== 96) throw new Error('総カード数が96でない: ' + count());

  const ctrl = new GameController(state, DATA, noopUI);
  try {
    await ctrl.run();
  } catch (e) {
    errors++; console.error('game', g, e.message); continue;
  }
  if (!state.winner) throw new Error('勝者なしで終了');
  if (!RE.hasWon(state.winner, DATA.rules)) throw new Error('勝者が4段階未完了');
  if (count() !== 96) throw new Error('終了時の総カード数が異常: ' + count());
  rounds.push(state.round);
  winnersBySpecialty[state.winner.specialty] = (winnersBySpecialty[state.winner.specialty] || 0) + 1;
}
rounds.sort((a, b) => a - b);
console.log(`games: ${N}, errors: ${errors}`);
console.log(`rounds  min:${rounds[0]}  median:${rounds[N >> 1]}  max:${rounds[N - 1]}  avg:${(rounds.reduce((a, b) => a + b, 0) / N).toFixed(1)}`);
console.log('wins by specialty:', winnersBySpecialty);
