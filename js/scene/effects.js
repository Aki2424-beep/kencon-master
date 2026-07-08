// scene/effects.js — イベント → ミニマップ演出（要件定義 §5.5.3 FR-66/67）
// events.json の fx キー → 演出関数のマッピングテーブルで管理。
// 未定義イベントは共通演出（関連ゾーンのラベル点滅）にフォールバックする（FR-67）。
'use strict';

// events.json の category / effect.stages → ゾーンラベルindex（共通演出用）
// ラベル: 0=調査 1=河川 2=道路 3=上下水道 4=港湾
const STAGE_TO_ZONE = { survey: 0, planning: 2, design: 2, maintenance: 2, all: 2 };
const FIELD_TO_ZONE = { kasen: 1, douro: 2, jousui: 3, kouwan: 4 };

/**
 * FXマネージャを生成。
 * @param ctx  town.js の initTown 戻り値（null 可 = 3D無効時はDOMフォールバックのみ）
 * @param labelEls ゾーンラベルDOM 5個
 */
export function createFxManager(ctx, labelEls) {
  let fx = null; // { name, t, dur }
  const skyStorm = ctx ? new ctx.THREE.Color(0x5E7791) : null;
  const skyGold = ctx ? new ctx.THREE.Color(0xC8E8FA) : null;

  function endFx() {
    if (!ctx) return;
    ctx.rain.visible = false; ctx.confetti.visible = false; ctx.sinkG.visible = false;
    ctx.scene.background.copy(ctx.skyDay); ctx.scene.fog.color.copy(ctx.skyDay);
    ctx.hemi.intensity = 0.85; ctx.sun.intensity = 0.95;
    ctx.town.position.set(0, 0, 0); ctx.town.rotation.set(0, 0, 0);
    ctx.seaMesh.position.y = -0.35;
    ctx.trees.forEach(t => { t.rotation.z = 0; t.rotation.x = 0; });
    fx = null;
  }

  // ---- 3D演出（プロトタイプ実装済みの5種。§5.5.3表） ----
  const FX3D = {
    typhoon() { fx = { name: 'typhoon', t: 0, dur: 5 }; ctx.rain.visible = true; },
    quake()   { fx = { name: 'quake', t: 0, dur: 2.6 }; },
    sinkhole() {
      fx = { name: 'sinkhole', t: 0, dur: 5 };
      ctx.sinkG.visible = true; ctx.sinkG.scale.set(0.01, 0.01, 0.01);
    },
    surge()   { fx = { name: 'surge', t: 0, dur: 5 }; },
    budget() {
      fx = { name: 'budget', t: 0, dur: 3.5 }; ctx.confetti.visible = true;
      const { cp, CN, cfGeo } = ctx;
      for (let i = 0; i < CN; i++) { cp[i * 3] = (Math.random() - 0.5) * 10; cp[i * 3 + 1] = 14 + Math.random() * 4; cp[i * 3 + 2] = (Math.random() - 0.5) * 6; }
      cfGeo.attributes.position.needsUpdate = true;
    },
  };

  // per-frame 進行（town.js のループから呼ばれる）
  if (ctx) {
    ctx.onFrame = (dt, t) => {
      if (!fx) return;
      fx.t += dt; const k = fx.t / fx.dur;
      if (fx.name === 'typhoon') {
        const s = Math.min(1, fx.t * 1.5) * (k > 0.8 ? (1 - k) * 5 : 1);
        ctx.scene.background.copy(ctx.skyDay).lerp(skyStorm, s * 0.85);
        ctx.scene.fog.color.copy(ctx.scene.background);
        ctx.hemi.intensity = 0.85 - 0.35 * s; ctx.sun.intensity = 0.95 - 0.5 * s;
        const pos = ctx.rainGeo.attributes.position.array;
        for (let i = 0; i < ctx.RN; i++) {
          pos[i * 3 + 1] -= dt * (22 + (i % 5)); pos[i * 3] -= dt * 6;
          if (pos[i * 3 + 1] < 0) { pos[i * 3 + 1] = 28; pos[i * 3] = (Math.random() - 0.5) * ctx.BW; }
        }
        ctx.rainGeo.attributes.position.needsUpdate = true;
        ctx.trees.forEach((tr, i) => { tr.rotation.z = Math.sin(t * 7 + i) * 0.16 * s; });
      }
      if (fx.name === 'quake') {
        const amp = 0.5 * (1 - k);
        ctx.town.position.x = (Math.random() - 0.5) * amp;
        ctx.town.position.z = (Math.random() - 0.5) * amp;
        ctx.town.rotation.z = (Math.random() - 0.5) * amp * 0.012;
      }
      if (fx.name === 'sinkhole') {
        const s = Math.min(1, fx.t * 2.5);
        ctx.sinkG.scale.set(s, s, s);
        ctx.town.position.x = fx.t < 0.5 ? (Math.random() - 0.5) * 0.25 : 0;
      }
      if (fx.name === 'surge') {
        const s = Math.sin(Math.min(1, k) * Math.PI);
        ctx.seaMesh.position.y = -0.35 + s * 0.9;
        ctx.ship.position.y = -0.1 + s * 0.85 + Math.sin(t * 3) * 0.1;
        ctx.trees.forEach((tr, i) => { tr.rotation.x = Math.sin(t * 6 + i) * 0.08 * s; });
      }
      if (fx.name === 'budget') {
        ctx.scene.background.copy(ctx.skyDay).lerp(skyGold, Math.sin(k * Math.PI) * 0.6);
        ctx.hemi.intensity = 0.85 + 0.3 * Math.sin(k * Math.PI);
        const pos = ctx.cfGeo.attributes.position.array;
        for (let i = 0; i < ctx.CN; i++) {
          pos[i * 3] += ctx.cv[i].vx * dt; pos[i * 3 + 1] += ctx.cv[i].vy * dt; pos[i * 3 + 2] += ctx.cv[i].vz * dt;
          ctx.cv[i].vy -= dt * 1.2;
        }
        ctx.cfGeo.attributes.position.needsUpdate = true;
      }
      if (fx.t >= fx.dur) endFx();
    };
  }

  /** 共通演出フォールバック: 関連ゾーンのラベルを点滅（FR-67） */
  function genericPulse(ev) {
    const zones = new Set();
    if (ev.effect && ev.effect.fields) ev.effect.fields.forEach(f => zones.add(FIELD_TO_ZONE[f]));
    else if (ev.effect && ev.effect.stages) ev.effect.stages.forEach(st => zones.add(STAGE_TO_ZONE[st]));
    else zones.add(STAGE_TO_ZONE[ev.category] ?? 2);
    zones.forEach(z => {
      const el = labelEls[z];
      if (!el) return;
      el.classList.remove('pulse');
      void el.offsetWidth; // アニメーション再トリガ
      el.classList.add('pulse');
    });
  }

  return {
    /** イベント公開時に呼ぶ。3D有効なら該当演出、なければ/未定義なら共通演出。 */
    play(ev) {
      if (ctx && ev.fx && FX3D[ev.fx]) FX3D[ev.fx]();
      else genericPulse(ev);
    },
    /** 勝利演出（紙吹雪を流用） */
    celebrate() {
      if (ctx && FX3D.budget) FX3D.budget();
    },
    stop: endFx,
  };
}
