/**
 * 《成語投壺》核心 HTML5 Canvas 遊戲引擎
 * 邏輯解析度：1920 × 1080（16:9 iPad 橫屏優先）
 * 負責：場景繪製、拋物線＋風力物理、移動銅壺、壺口／壺沿碰撞、
 *      單指／Apple Pencil／滑鼠向後拖拉蓄力瞄準、鍵盤方向鍵＋空白鍵控制、
 *      單題命中過關動畫（彈性回彈、微震發光、紅金綢帶）與通關煙花。
 */
(function (global) {
  'use strict';

  // 向下相容舊版 iPadOS 14–15.3 Safari（補齊 CanvasRenderingContext2D.roundRect）
  if (typeof CanvasRenderingContext2D !== 'undefined' && !CanvasRenderingContext2D.prototype.roundRect) {
    CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
      const rad = typeof r === 'number' ? r : Array.isArray(r) ? r[0] : 0;
      const rr = Math.min(rad, Math.abs(w) / 2, Math.abs(h) / 2);
      this.moveTo(x + rr, y);
      this.arcTo(x + w, y, x + w, y + h, rr);
      this.arcTo(x + w, y + h, x, y + h, rr);
      this.arcTo(x, y + h, x, y, rr);
      this.arcTo(x, y, x + w, y, rr);
      this.closePath();
      return this;
    };
  }

  const W = 1920;
  const H = 1080;

  // 物理與手投發射參數（平滑手感，易於掌握仰角與力度）
  const GRAVITY = 1050;
  const V_MIN = 450;
  const V_MAX = 1480;
  const MIN_DRAG = 24;
  const MAX_DRAG = 260;
  const MAX_ARROWS = 5;

  // 左側真道學生投壺人物位置（3:4 比例，雙腳自然踏於青石板地面）
  const THROWER_W = 435;
  const THROWER_H = 580;
  const THROWER_X = 115;
  const THROWER_FOOT_Y = 975;
  const THROWER_Y = THROWER_FOOT_Y - THROWER_H * 0.9475;
  const THROWER_PIVOT_X = THROWER_X + THROWER_W * 0.45;
  const THROWER_PIVOT_Y = THROWER_FOOT_Y - 12;

  // 人物舉手投箭的精確手指座標（對應兩張精靈圖之量測值）
  const HAND_READY_NORM = { x: 0.791, y: 0.243 };
  const HAND_WINDUP_NORM = { x: 0.753, y: 0.232 };
  const LAUNCH_ORIGIN_X = THROWER_X + THROWER_W * HAND_READY_NORM.x;
  const LAUNCH_ORIGIN_Y = THROWER_Y + THROWER_H * HAND_READY_NORM.y;

  // 右側紅布木枱上三個青銅投壺的基準座標（對齊 bg_courtyard.jpg 紅布枱面）
  const POT_SIZE = 316;
  const POT_SLOTS = [
    { baseX: 1235, baseY: 762 },
    { baseX: 1420, baseY: 769 },
    { baseX: 1605, baseY: 776 }
  ];

  // sprite_pot.png 精確比例常數
  const POT_BASE_NORM_Y = 0.9336;
  const POT_MOUTH_NORM_Y = 0.116;
  const POT_MEDALLION_NORM_Y = 0.6517;

  // sprite_arrow.png 繪製尺寸
  const ARROW_DRAW_W = 240;
  const ARROW_DRAW_H = 60;
  const ARROW_TIP_OFFSET = ARROW_DRAW_W * 0.45;

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  class TouhuEngine {
    constructor(canvas, audio, callbacks) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.audio = audio;
      this.cb = callbacks || {};

      this.particles = new global.TouhuParticles();
      this.assets = {};
      this.assetsReady = false;

      // 遊戲狀態：'title' | 'playing' | 'paused' | 'victory'
      this.mode = 'title';
      this.phase = 'ready'; // 'ready' | 'flying' | 'hit_celebration' | 'miss_reveal'
      this.paused = false;

      // 當前題目與關卡環境
      this.question = null;
      this.questionIndex = 0; // 0..4
      this.arrowsLeft = 3;
      this.windAx = 0;
      this.windLabel = '無風';
      this.potsMoving = false;
      this.potMoveSpeed = 1.05;
      this.potMoveAmp = 48;
      this.sceneTime = 0;

      // 三個青銅投壺
      this.pots = [];

      // 飛行中或入壺箭矢
      this.arrow = null;
      this.settledArrows = [];

      // 人物投擲出手跟進動作計時器（0.45s 順暢前傾與揮袖弧線）
      this.character = 'male'; // 'male' | 'female'
      this.throwFollowTimer = 0;
      this.lastThrowAngle = -0.68;

      // 瞄準狀態（觸控／滑鼠／Apple Pencil）
      this.drag = {
        active: false,
        pointerId: null,
        startX: 0,
        startY: 0,
        curX: 0,
        curY: 0,
        angle: -0.68,
        power: 0,
        valid: false
      };

      // 鍵盤瞄準狀態
      this.kb = {
        active: false,
        angle: -0.72, // 約 41 度仰角
        power: 0.68,
        charging: false,
        chargeDir: 1,
        chargeStartAt: 0,
        keys: { up: false, down: false, left: false, right: false }
      };

      // 單題命中過關橫幅動畫狀態（~1.6s）
      this.hitBanner = null;
      this.phaseTimer = 0;
      this.fireworkCooldown = 0;

      // 動畫迴圈
      this.rafId = null;
      this.lastFrameTime = 0;

      this.bindInputs();
      this.loadAssets();
    }

    setCharacter(gender) {
      this.character = gender === 'female' ? 'female' : 'male';
    }

    loadAssets() {
      const manifest = {
        bg: 'assets/bg_courtyard.jpg',
        pot: 'assets/sprite_pot.png',
        arrow: 'assets/sprite_arrow.png',
        throwerReady: 'assets/sprite_thrower_ready.png',
        throwerWindup: 'assets/sprite_thrower_windup.png',
        throwerFemaleReady: 'assets/sprite_thrower_female_ready.png',
        throwerFemaleWindup: 'assets/sprite_thrower_female_windup.png',
        lantern: 'assets/sprite_lantern_lit.png'
      };
      const entries = Object.entries(manifest);
      let loaded = 0;
      entries.forEach(([key, src]) => {
        const img = new Image();
        img.onload = () => {
          this.assets[key] = img;
          loaded += 1;
          if (loaded === entries.length) {
            this.assetsReady = true;
          }
        };
        img.onerror = () => {
          loaded += 1;
          if (loaded === entries.length) {
            this.assetsReady = true;
          }
        };
        img.src = src;
      });
    }

    startLoop() {
      if (this.rafId) return;
      this.lastFrameTime = performance.now();
      const tick = (now) => {
        const rawDt = (now - this.lastFrameTime) / 1000;
        this.lastFrameTime = now;
        const dt = Math.min(rawDt, 0.05);
        this.update(dt);
        this.render();
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    }

    setMode(mode) {
      this.mode = mode;
      this.paused = mode === 'paused';
      if (mode === 'title') {
        this.windAx = 0;
        this.arrow = null;
        this.hitBanner = null;
        this.drag.active = false;
        this.kb.charging = false;
      } else if (mode === 'victory') {
        this.windAx = 0;
        this.drag.active = false;
        this.kb.charging = false;
        this.fireworkCooldown = 0.05;
      }
    }

    setPaused(flag) {
      this.paused = Boolean(flag);
      if (this.paused) {
        this.drag.active = false;
        this.kb.charging = false;
      }
    }

    /** 載入一題並設定關卡物理（第 1–2 題無風靜止；第 3 題起加風；第 4–5 題銅壺橫移） */
    setupQuestion(question, questionIndex) {
      this.question = question;
      this.questionIndex = questionIndex;
      this.arrowsLeft = MAX_ARROWS;
      this.phase = 'ready';
      this.phaseTimer = 0;
      this.arrow = null;
      this.settledArrows = [];
      this.hitBanner = null;
      this.drag.active = false;
      this.drag.valid = false;
      this.kb.charging = false;
      this.sceneTime = 0;

      // 風力設定（第 1–2 題無風＋完整落點輔助；第 3 題起加入柔和順逆風）
      if (questionIndex < 2) {
        this.windAx = 0;
        this.windLabel = '無風・新手輔助';
      } else {
        const dir = Math.random() < 0.5 ? 1 : -1;
        const strength = questionIndex === 2
          ? 105 + Math.random() * 60
          : 135 + Math.random() * 75;
        this.windAx = Math.round(dir * strength);
        const absW = Math.abs(this.windAx);
        if (dir > 0) {
          this.windLabel = absW > 180 ? '順風 →→' : '微風 →';
        } else {
          this.windLabel = absW > 180 ? '←← 逆風' : '← 微逆風';
        }
      }

      // 銅壺橫移設定（第 4–5 題）
      this.potsMoving = questionIndex >= 3;
      this.potMoveSpeed = questionIndex === 3 ? 0.92 : 1.18;
      this.potMoveAmp = questionIndex === 3 ? 36 : 44;

      // 初始化三個青銅投壺
      const opts = question.shuffledOptions || question.options;
      this.pots = POT_SLOTS.map((slot, idx) => {
        const label = opts[idx] || '';
        return {
          index: idx,
          label,
          isCorrect: label === question.answer,
          baseX: slot.baseX,
          baseY: slot.baseY,
          x: slot.baseX,
          y: slot.baseY,
          shakeTime: 0,
          shakeIntensity: 0,
          glowAlpha: 0,
          wrongFlash: 0,
          revealGlow: 0
        };
      });

      if (this.cb.onEnvironmentUpdate) {
        this.cb.onEnvironmentUpdate({
          windAx: this.windAx,
          windLabel: this.windLabel,
          potsMoving: this.potsMoving,
          arrowsLeft: this.arrowsLeft
        });
      }
    }

    /** 通關瞬間煙花齊發 */
    burstVictoryFireworks() {
      const spots = [
        [420, 260],
        [960, 195],
        [1520, 250]
      ];
      spots.forEach(([fx, fy], i) => {
        setTimeout(() => {
          if (this.mode !== 'victory') return;
          this.particles.spawnFireworkBurst(fx, fy, 46, 1.15);
          this.audio.playFirework();
        }, i * 190);
      });
    }

    /** 落章瞬間在卷軸左側印章位置爆出朱紅印泥粒子 */
    triggerSealInkBurst() {
      this.particles.spawnSealInkBurst(625, 515);
    }

    /* ================= 輸入事件綁定（觸控／Apple Pencil／滑鼠／鍵盤） ================= */
    screenToCanvas(clientX, clientY) {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: ((clientX - rect.left) / rect.width) * W,
        y: ((clientY - rect.top) / rect.height) * H
      };
    }

    bindInputs() {
      this.canvas.addEventListener('pointerdown', (e) => {
        this.audio.unlock();
        if (this.mode !== 'playing' || this.paused || this.phase !== 'ready') return;
        const pt = this.screenToCanvas(e.clientX, e.clientY);
        // 允許於左側及中段場地任意位置向後拖拉蓄力，極大提升 iPad 單指／Apple Pencil 手感
        if (pt.x > 1180) return;

        this.kb.active = false;
        this.drag.active = true;
        this.drag.pointerId = e.pointerId;
        this.drag.startX = pt.x;
        this.drag.startY = pt.y;
        this.drag.curX = pt.x;
        this.drag.curY = pt.y;
        this.drag.power = 0;
        this.drag.valid = false;
        try {
          this.canvas.setPointerCapture(e.pointerId);
        } catch (_) {}
      });

      this.canvas.addEventListener('pointermove', (e) => {
        if (!this.drag.active || e.pointerId !== this.drag.pointerId) return;
        const pt = this.screenToCanvas(e.clientX, e.clientY);
        this.drag.curX = pt.x;
        this.drag.curY = pt.y;
        this.computeDragVector();
        if (this.drag.valid) {
          this.audio.playDrawTick(this.drag.power);
        }
      });

      const endDrag = (e) => {
        if (!this.drag.active || e.pointerId !== this.drag.pointerId) return;
        const wasValid = this.drag.valid;
        const angle = this.drag.angle;
        const power = this.drag.power;
        this.drag.active = false;
        this.drag.pointerId = null;
        this.drag.valid = false;
        try {
          this.canvas.releasePointerCapture(e.pointerId);
        } catch (_) {}

        if (wasValid && this.mode === 'playing' && !this.paused && this.phase === 'ready') {
          this.fireArrow(angle, power);
        }
      };

      this.canvas.addEventListener('pointerup', endDrag);
      this.canvas.addEventListener('pointercancel', endDrag);

      // 桌面鍵盤控制：↑↓ 調角度、←→ 調力度、按住或輕按空白鍵發射
      global.addEventListener('keydown', (e) => {
        if (this.mode !== 'playing' || this.paused) return;
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', ' '].includes(e.key)) {
          e.preventDefault();
          this.audio.unlock();
        }
        if (this.phase !== 'ready') return;

        if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
          this.kb.active = true;
          this.kb.keys.up = true;
        } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
          this.kb.active = true;
          this.kb.keys.down = true;
        } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
          this.kb.active = true;
          this.kb.keys.left = true;
        } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
          this.kb.active = true;
          this.kb.keys.right = true;
        } else if ((e.code === 'Space' || e.key === ' ') && !e.repeat) {
          this.kb.active = true;
          this.kb.charging = true;
          this.kb.chargeDir = 1;
          this.kb.chargeStartAt = performance.now();
        }
      });

      global.addEventListener('keyup', (e) => {
        if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') this.kb.keys.up = false;
        if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') this.kb.keys.down = false;
        if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') this.kb.keys.left = false;
        if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') this.kb.keys.right = false;

        if ((e.code === 'Space' || e.key === ' ') && this.kb.charging) {
          this.kb.charging = false;
          if (this.mode === 'playing' && !this.paused && this.phase === 'ready') {
            this.fireArrow(this.kb.angle, this.kb.power);
          }
        }
      });
    }

    computeDragVector() {
      // 向後拖拉（起點減目前位置）即為射出方向
      const dx = this.drag.startX - this.drag.curX;
      const dy = this.drag.startY - this.drag.curY;
      const dist = Math.hypot(dx, dy);
      if (dist < MIN_DRAG) {
        this.drag.valid = false;
        this.drag.power = 0;
        return;
      }
      // 確保向右上方發射（防止誤向右拖導致箭朝後飛）
      const forwardDx = Math.max(24, dx);
      let rawAngle = Math.atan2(dy, forwardDx);
      // 仰角範圍：-76° 到 -12°
      rawAngle = clamp(rawAngle, -1.33, -0.21);

      this.drag.angle = rawAngle;
      this.drag.power = clamp((dist - MIN_DRAG) / (MAX_DRAG - MIN_DRAG), 0.08, 1);
      this.drag.valid = true;
    }

    fireArrow(angle, power) {
      if (this.arrowsLeft <= 0 || this.phase !== 'ready') return;
      const speed = V_MIN + power * (V_MAX - V_MIN);
      const vx = Math.cos(angle) * speed;
      const vy = Math.sin(angle) * speed;

      this.arrowsLeft -= 1;
      this.phase = 'flying';
      this.throwFollowTimer = 0.45;
      this.lastThrowAngle = angle;
      this.audio.playWhoosh(power);

      this.arrow = {
        x: LAUNCH_ORIGIN_X,
        y: LAUNCH_ORIGIN_Y,
        vx,
        vy,
        angle,
        state: 'flying', // 'flying' | 'bouncing' | 'in_pot' | 'grounded'
        spin: 0,
        alpha: 1,
        timer: 0,
        targetPot: null,
        springTime: 0,
        embedAngle: 0,
        embedDepth: 0
      };

      if (this.cb.onArrowFired) {
        this.cb.onArrowFired(this.arrowsLeft);
      }
    }

    /* ================= 主更新迴圈 ================= */
    update(dt) {
      this.sceneTime += dt;

      // 通關背景煙花持續綻放
      if (this.mode === 'victory') {
        this.particles.update(dt, 0);
        this.fireworkCooldown -= dt;
        if (this.fireworkCooldown <= 0) {
          const fx = 240 + Math.random() * 1440;
          const fy = 140 + Math.random() * 270;
          this.particles.spawnFireworkBurst(fx, fy, 40, 1.0);
          if (Math.random() < 0.45) this.audio.playFirework();
          this.fireworkCooldown = 0.72 + Math.random() * 0.65;
        }
        return;
      }

      if (this.mode === 'title') {
        this.particles.update(dt, 20);
        return;
      }

      if (this.paused) return;

      if (this.throwFollowTimer > 0) {
        this.throwFollowTimer = Math.max(0, this.throwFollowTimer - dt);
      }

      // 更新粒子（隨當前風力飄散）
      this.particles.update(dt, this.windAx);

      // 鍵盤持續微調
      if (this.phase === 'ready' && this.kb.active) {
        if (this.kb.keys.up) this.kb.angle = clamp(this.kb.angle - 0.85 * dt, -1.33, -0.21);
        if (this.kb.keys.down) this.kb.angle = clamp(this.kb.angle + 0.85 * dt, -1.33, -0.21);
        if (this.kb.keys.left) this.kb.power = clamp(this.kb.power - 0.65 * dt, 0.1, 1);
        if (this.kb.keys.right) this.kb.power = clamp(this.kb.power + 0.65 * dt, 0.1, 1);

        if (this.kb.charging) {
          const heldMs = performance.now() - this.kb.chargeStartAt;
          if (heldMs > 160) {
            this.kb.power += this.kb.chargeDir * 0.78 * dt;
            if (this.kb.power >= 1) {
              this.kb.power = 1;
              this.kb.chargeDir = -1;
            } else if (this.kb.power <= 0.14) {
              this.kb.power = 0.14;
              this.kb.chargeDir = 1;
            }
            this.audio.playDrawTick(this.kb.power);
          }
        }
      }

      // 更新三個銅壺（第 4–5 題平滑左右橫移 + 震動與光暈衰減）
      const offset = this.potsMoving
        ? Math.sin(this.sceneTime * this.potMoveSpeed) * this.potMoveAmp
        : 0;

      for (const pot of this.pots) {
        pot.x = pot.baseX + offset;
        if (pot.shakeTime > 0) {
          pot.shakeTime = Math.max(0, pot.shakeTime - dt);
        }
        if (pot.wrongFlash > 0) {
          pot.wrongFlash = Math.max(0, pot.wrongFlash - dt * 2.2);
        }
        if (this.phase === 'hit_celebration' && pot.isCorrect) {
          pot.glowAlpha = Math.min(1, pot.glowAlpha + dt * 4.5);
        } else if (this.phase === 'miss_reveal' && pot.isCorrect) {
          pot.revealGlow = 0.55 + 0.45 * Math.sin(this.sceneTime * 7);
        } else {
          pot.glowAlpha = Math.max(0, pot.glowAlpha - dt * 3);
          pot.revealGlow = 0;
        }
      }

      // 更新命中紅金綢帶動畫
      if (this.hitBanner) {
        this.hitBanner.t += dt;
      }

      // 更新箭矢物理
      if (this.arrow) {
        this.updateArrow(dt);
      }

      // 過關動畫或揭示答案倒數自動推進
      if (this.phase === 'hit_celebration' || this.phase === 'miss_reveal') {
        this.phaseTimer += dt;
        const waitDuration = this.phase === 'hit_celebration' ? 1.65 : 1.85;
        if (this.phaseTimer >= waitDuration) {
          this.phase = 'advancing';
          if (this.cb.onQuestionComplete) {
            this.cb.onQuestionComplete();
          }
        }
      }
    }

    getPotMouth(pot) {
      const drawY = pot.baseY - POT_SIZE * POT_BASE_NORM_Y;
      return {
        x: pot.x,
        y: drawY + POT_SIZE * POT_MOUTH_NORM_Y
      };
    }

    updateArrow(dt) {
      const a = this.arrow;
      if (a.state === 'flying') {
        const prevTipX = a.x + Math.cos(a.angle) * ARROW_TIP_OFFSET;
        const prevTipY = a.y + Math.sin(a.angle) * ARROW_TIP_OFFSET;

        // 施加重力與水平風力加速度
        a.vx += this.windAx * dt;
        a.vy += GRAVITY * dt;
        a.x += a.vx * dt;
        a.y += a.vy * dt;
        a.angle = Math.atan2(a.vy, a.vx);

        const tipX = a.x + Math.cos(a.angle) * ARROW_TIP_OFFSET;
        const tipY = a.y + Math.sin(a.angle) * ARROW_TIP_OFFSET;

        // 逐壺偵測：壺口投入 → 壺沿碰撞 → 壺身碰撞（第 1–2 題放寬壺口判定，降低新手投射難度）
        const isBeginnerStage = this.questionIndex < 2;
        const mouthCaptureRadius = isBeginnerStage ? 64 : this.questionIndex === 2 ? 50 : 46;
        const rimBounceRadius = mouthCaptureRadius + 16;
        const minVy = isBeginnerStage ? -25 : 10;
        const yPadTop = isBeginnerStage ? 26 : 16;
        const yPadBottom = isBeginnerStage ? 44 : 32;

        for (const pot of this.pots) {
          const mouth = this.getPotMouth(pot);

          // 1. 判斷箭尖是否穿過壺口平面
          if (a.vy > minVy && prevTipY <= mouth.y + yPadBottom && tipY >= mouth.y - yPadTop) {
            // 線性插值求箭尖穿過 mouth.y 時的精確水平位置，避免高速穿透
            const denom = tipY - prevTipY || 1;
            const frac = clamp((mouth.y - prevTipY) / denom, 0, 1);
            const crossX = prevTipX + (tipX - prevTipX) * frac;
            const dx = Math.abs(crossX - mouth.x);

            if (dx <= mouthCaptureRadius) {
              this.handlePotEntry(pot, a);
              return;
            }
            if (dx <= rimBounceRadius) {
              // 擦碰青銅壺沿彈開
              this.handleRimBounce(pot, a, crossX, mouth.y);
              return;
            }
          }

          // 2. 撞擊壺身兩側青銅壁
          if (tipY > mouth.y + yPadBottom && tipY < pot.baseY - 12) {
            const bodyHalfW = tipY > mouth.y + 110 ? 52 : 36;
            if (Math.abs(tipX - pot.x) <= bodyHalfW) {
              this.handleRimBounce(pot, a, tipX, tipY);
              return;
            }
          }
        }

        // 落地或飛出畫面邊界
        const hitTable = tipX >= 1150 && tipX <= 1780 && tipY >= 774;
        const hitFloor = tipY >= 948;
        const outOfBounds = a.x > W + 160 || a.x < -160 || a.y > H + 120;

        if (hitTable || hitFloor || outOfBounds) {
          if (!outOfBounds) this.audio.playWoodThud();
          a.state = 'grounded';
          a.timer = 0;
        }
      } else if (a.state === 'bouncing') {
        a.vy += GRAVITY * dt;
        a.x += a.vx * dt;
        a.y += a.vy * dt;
        a.angle += a.spin * dt;
        a.timer += dt;
        if (a.timer > 0.45) {
          a.alpha = Math.max(0, 1 - (a.timer - 0.45) / 0.35);
        }
        if (a.timer >= 0.8 || a.y > H + 80) {
          this.finishFailedShot();
        }
      } else if (a.state === 'grounded') {
        a.timer += dt;
        a.alpha = Math.max(0, 1 - a.timer / 0.42);
        if (a.timer >= 0.42) {
          this.finishFailedShot();
        }
      } else if (a.state === 'in_pot') {
        // 入壺彈性回彈動畫（阻尼正弦回彈，並跟隨橫移銅壺）
        a.springTime += dt;
        const pot = a.targetPot;
        const mouth = this.getPotMouth(pot);
        const damping = Math.exp(-a.springTime * 6.5);
        const bounceY = Math.sin(a.springTime * 28) * 18 * damping;
        const wobbleAng = Math.sin(a.springTime * 22) * 0.08 * damping;
        const currentAng = a.embedAngle + wobbleAng;
        // 箭尾露於壺口上方
        a.angle = currentAng;
        a.x = mouth.x - Math.cos(currentAng) * (ARROW_DRAW_W * 0.24);
        a.y = mouth.y - Math.sin(currentAng) * (ARROW_DRAW_W * 0.24) + bounceY;
      }
    }

    handlePotEntry(pot, a) {
      const mouth = this.getPotMouth(pot);
      if (pot.isCorrect) {
        // 命中正確成語壺！（每題 5 支箭計分階梯）
        const shotNumber = MAX_ARROWS - this.arrowsLeft; // 1..5
        const scoreTable = [150, 130, 115, 105, 100];
        const titleTable = ['一發入壺！', '妙手入壺！', '穩健入壺！', '再接再厲！', '壓軸入壺！'];
        const idx = clamp(shotNumber - 1, 0, scoreTable.length - 1);
        const points = scoreTable[idx];
        const title = `${titleTable[idx]}+${points}`;

        a.state = 'in_pot';
        a.targetPot = pot;
        a.springTime = 0;
        // 保留自然斜插入壺口的角度
        a.embedAngle = clamp(a.angle, 0.88, 1.38);

        pot.shakeTime = 0.48;
        pot.shakeIntensity = 7;
        pot.glowAlpha = 1;

        this.phase = 'hit_celebration';
        this.phaseTimer = 0;
        this.hitBanner = {
          text: title,
          idiom: this.question.fullIdiom,
          t: 0
        };

        this.audio.playBianzhong(shotNumber === 1);
        setTimeout(() => this.audio.playFirework(), 160);
        this.particles.spawnHitCelebration(mouth.x, mouth.y);

        if (this.cb.onQuestionSolved) {
          this.cb.onQuestionSolved({
            points,
            shotNumber,
            potLabel: pot.label,
            question: this.question
          });
        }
      } else {
        // 投入錯誤選項壺
        pot.shakeTime = 0.42;
        pot.shakeIntensity = 9;
        pot.wrongFlash = 1;
        this.audio.playWrongHit();
        this.particles.spawnWrongPuff(mouth.x, mouth.y);

        a.state = 'bouncing';
        a.vx = -220 - Math.random() * 110;
        a.vy = -340;
        a.spin = -7.5;
        a.timer = 0;

        if (this.cb.onWrongPot) {
          this.cb.onWrongPot(pot.label);
        }
      }
    }

    handleRimBounce(pot, a, hitX, hitY) {
      pot.shakeTime = 0.25;
      pot.shakeIntensity = 4.5;
      this.audio.playRimClank();
      this.particles.spawnRimSparks(hitX, hitY);

      a.state = 'bouncing';
      a.vx = -Math.abs(a.vx) * 0.36 - 110;
      a.vy = -Math.max(180, Math.abs(a.vy) * 0.42);
      a.spin = -9.5;
      a.timer = 0;
    }

    finishFailedShot() {
      this.arrow = null;
      if (this.arrowsLeft <= 0) {
        this.phase = 'miss_reveal';
        this.phaseTimer = 0;
        if (this.cb.onQuestionFailed) {
          this.cb.onQuestionFailed(this.question);
        }
      } else {
        this.phase = 'ready';
      }
    }

    /* ================= 畫面渲染 ================= */
    render() {
      const ctx = this.ctx;
      ctx.clearRect(0, 0, W, H);

      // 1. 元宵校園市集背景底圖
      if (this.assets.bg) {
        ctx.drawImage(this.assets.bg, 0, 0, W, H);
      } else {
        ctx.fillStyle = '#331d13';
        ctx.fillRect(0, 0, W, H);
      }

      // 柔和的燈籠暖光呼吸氛圍
      this.drawAmbientLanternGlows(ctx);

      // 2. 背景層風力氣流絲帶
      this.particles.drawBackgroundLayer(ctx);

      // 遊戲進行中繪製投壺、箭架、瞄準線與箭矢
      if (this.mode === 'playing' || this.mode === 'paused') {
        // 第 4–5 題於紅布木枱上繪製細緻金紋滑軌暗示
        if (this.potsMoving) {
          this.drawTableGlideTrack(ctx);
        }

        // 3. 三個青銅投壺（先畫壺身，若箭入壺則讓箭身露出於壺口）
        this.drawPotsAndEmbeddedArrow(ctx);

        // 4. 左側木製彈弓箭架與蓄力狀態
        this.drawLauncherAndAiming(ctx);

        // 5. 飛行中或彈開中的箭矢
        if (this.arrow && this.arrow.state !== 'in_pot') {
          this.drawFlyingArrow(ctx, this.arrow);
        }
      }

      // 6. 前景粒子（煙花、桃花瓣、火花、金星、古銅錢、印泥）
      this.particles.drawForegroundLayer(ctx);

      // 7. 單題命中過關紅金綢帶橫幅
      if (this.hitBanner && (this.mode === 'playing' || this.mode === 'paused')) {
        this.drawHitRibbonBanner(ctx, this.hitBanner);
      }
    }

    drawAmbientLanternGlows(ctx) {
      const pulse = 0.85 + 0.15 * Math.sin(this.sceneTime * 2.4);
      const glowSpots = [
        [534, 290, 95],
        [770, 345, 78],
        [942, 412, 92],
        [1718, 128, 125]
      ];
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      for (const [gx, gy, gr] of glowSpots) {
        const g = ctx.createRadialGradient(gx, gy, 4, gx, gy, gr * pulse);
        g.addColorStop(0, 'rgba(255, 206, 108, 0.28)');
        g.addColorStop(1, 'rgba(255, 160, 60, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(gx, gy, gr * pulse, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    drawTableGlideTrack(ctx) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 224, 138, 0.42)';
      ctx.lineWidth = 4;
      ctx.setLineDash([12, 10]);
      ctx.beginPath();
      ctx.moveTo(1182, 761);
      ctx.lineTo(1665, 779);
      ctx.stroke();
      ctx.restore();
    }

    drawPotsAndEmbeddedArrow(ctx) {
      for (const pot of this.pots) {
        const shakeX = pot.shakeTime > 0
          ? Math.sin(this.sceneTime * 65) * pot.shakeIntensity * (pot.shakeTime / 0.45)
          : 0;
        const px = pot.x + shakeX;
        const drawX = px - POT_SIZE / 2;
        const drawY = pot.baseY - POT_SIZE * POT_BASE_NORM_Y;
        const mouthY = drawY + POT_SIZE * POT_MOUTH_NORM_Y;

        // 紅布木枱上的柔和橢圓陰影
        ctx.save();
        ctx.fillStyle = 'rgba(56, 10, 4, 0.38)';
        ctx.beginPath();
        ctx.ellipse(px, pot.baseY - 4, 56, 14, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // 命中發光光柱與金芒（參考 03_hit_fx.jpg）
        const activeGlow = Math.max(pot.glowAlpha, pot.revealGlow);
        if (activeGlow > 0.02) {
          ctx.save();
          ctx.globalCompositeOperation = 'screen';
          // 壺口向上金光光束
          const beam = ctx.createLinearGradient(px, mouthY + 10, px, mouthY - 260);
          beam.addColorStop(0, `rgba(255, 232, 130, ${0.72 * activeGlow})`);
          beam.addColorStop(0.55, `rgba(255, 195, 75, ${0.32 * activeGlow})`);
          beam.addColorStop(1, 'rgba(255, 190, 70, 0)');
          ctx.fillStyle = beam;
          ctx.beginPath();
          ctx.moveTo(px - 34, mouthY + 8);
          ctx.lineTo(px + 34, mouthY + 8);
          ctx.lineTo(px + 112, mouthY - 260);
          ctx.lineTo(px - 112, mouthY - 260);
          ctx.closePath();
          ctx.fill();

          // 壺身暖金光暈
          const aura = ctx.createRadialGradient(px, mouthY + 95, 22, px, mouthY + 95, 150);
          aura.addColorStop(0, `rgba(255, 224, 120, ${0.62 * activeGlow})`);
          aura.addColorStop(1, 'rgba(255, 170, 45, 0)');
          ctx.fillStyle = aura;
          ctx.beginPath();
          ctx.arc(px, mouthY + 95, 150, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // 若命中箭已入此壺，繪製露出於壺口上方的箭羽部分（剪裁至壺口線以上，呈現真實插進壺內的立體遮擋）
        if (this.arrow && this.arrow.state === 'in_pot' && this.arrow.targetPot === pot) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(0, 0, W, mouthY + 6);
          ctx.clip();
          this.drawFlyingArrow(ctx, this.arrow);
          ctx.restore();
        }

        // 繪製透明青銅雙耳投壺精靈圖
        if (this.assets.pot) {
          ctx.save();
          if (pot.wrongFlash > 0.05) {
            ctx.filter = `sepia(0.45) saturate(${1 + pot.wrongFlash * 1.4})`;
          } else if (activeGlow > 0.1) {
            ctx.filter = `brightness(${1 + activeGlow * 0.22})`;
          }
          ctx.drawImage(this.assets.pot, drawX, drawY, POT_SIZE, POT_SIZE);
          ctx.restore();
        }

        // 壺腹米白圓牌動態書寫單字或四字成語
        this.drawPotMedallionText(ctx, px, drawY + POT_SIZE * POT_MEDALLION_NORM_Y, pot.label);

        // 四字成語題型：於壺座下方紅布處加設雅致米金小名牌，確保 iPad 遠觀亦一目了然
        if (pot.label.length > 1) {
          this.drawPotFootPlaque(ctx, px, pot.baseY + 26, pot.label, activeGlow > 0.2);
        }
      }
    }

    drawPotMedallionText(ctx, cx, cy, text) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#6f1610';

      if (text.length <= 1) {
        ctx.font = '900 44px "Noto Serif TC", "Kaiti TC", "STKaiti", serif';
        ctx.fillText(text, cx, cy + 2);
      } else if (text.length === 4) {
        // 2×2 四字田字格古典排版，清晰端正地置於圓牌之內
        ctx.font = '900 22px "Noto Serif TC", "Kaiti TC", "STKaiti", serif';
        const dx = 12.5;
        const dy = 13;
        ctx.fillText(text[0], cx - dx, cy - dy + 1);
        ctx.fillText(text[1], cx + dx, cy - dy + 1);
        ctx.fillText(text[2], cx - dx, cy + dy + 1);
        ctx.fillText(text[3], cx + dx, cy + dy + 1);
      } else {
        ctx.font = '900 20px "Noto Serif TC", "Kaiti TC", serif';
        ctx.fillText(text, cx, cy + 1, 56);
      }
      ctx.restore();
    }

    drawPotFootPlaque(ctx, cx, cy, text, highlighted) {
      const w = 136;
      const h = 36;
      const r = 10;
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(cx - w / 2, cy - h / 2, w, h, r);
      const grad = ctx.createLinearGradient(cx, cy - h / 2, cx, cy + h / 2);
      grad.addColorStop(0, highlighted ? '#fff6cc' : '#fcf2d9');
      grad.addColorStop(1, highlighted ? '#f5cb62' : '#ecd4a0');
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.lineWidth = highlighted ? 3 : 2;
      ctx.strokeStyle = highlighted ? '#d98916' : '#9c2d1c';
      ctx.stroke();

      ctx.font = '900 23px "Noto Serif TC", "PingFang HK", serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#47180a';
      ctx.fillText(text, cx, cy + 1);
      ctx.restore();
    }

    drawLauncherAndAiming(ctx) {
      // 判斷目前是否處於手執竹箭蓄力瞄準狀態（觸控拖拉或鍵盤微調）
      const isAimingDrag = this.phase === 'ready' && this.drag.active && this.drag.valid;
      const isAimingKb = this.phase === 'ready' && !this.drag.active && this.kb.active;
      const isAiming = isAimingDrag || isAimingKb;

      const angle = isAimingDrag ? this.drag.angle : this.kb.angle;
      const power = isAimingDrag ? this.drag.power : this.kb.power;

      // 計算人物姿勢參數（依男女角色切換對應立繪，並以雙腳為軸心自然前後傾與蓄力／出手／歡呼動作）
      const readySprite = this.character === 'female'
        ? (this.assets.throwerFemaleReady || this.assets.throwerReady)
        : this.assets.throwerReady;
      const windupSprite = this.character === 'female'
        ? (this.assets.throwerFemaleWindup || readySprite)
        : (this.assets.throwerWindup || readySprite);

      let sprite = readySprite;
      let handNorm = HAND_READY_NORM;
      let leanAngle = 0;
      let shiftX = 0;
      let shiftY = 0;

      if (isAiming) {
        sprite = windupSprite;
        handNorm = HAND_WINDUP_NORM;
        leanAngle = -0.04 - power * 0.13; // 蓄力越大，重心越自然後仰
        shiftX = -6 - power * 18;
        shiftY = power * 4;
      } else if (this.throwFollowTimer > 0) {
        const ratio = this.throwFollowTimer / 0.45;
        const ease = ratio * ratio;
        leanAngle = 0.13 * ease; // 投出瞬間自然前傾送箭
        shiftX = 18 * ease;
      } else if (this.phase === 'hit_celebration') {
        // 命中歡呼輕跳
        shiftY = -Math.abs(Math.sin(this.phaseTimer * 9.5)) * 18;
      } else {
        // 待機自然呼吸微動
        shiftY = Math.sin(this.sceneTime * 2.5) * 2.5;
      }

      // 1. 蓄力時先繪製金色拋物線瞄準預覽虛線
      if (isAiming) {
        this.drawTrajectoryPreview(ctx, angle, power);
      }

      // 2. 人物雙腳接地橢圓陰影
      ctx.save();
      ctx.fillStyle = 'rgba(42, 18, 6, 0.34)';
      ctx.beginPath();
      ctx.ellipse(THROWER_PIVOT_X + shiftX * 0.35, THROWER_FOOT_Y - 6, 118, 24, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 計算人物變換後「舉手處」於畫布的精確世界座標
      const localHandX = THROWER_X + THROWER_W * handNorm.x - THROWER_PIVOT_X;
      const localHandY = THROWER_Y + THROWER_H * handNorm.y - THROWER_PIVOT_Y;
      const cosL = Math.cos(leanAngle);
      const sinL = Math.sin(leanAngle);
      const worldHandX = THROWER_PIVOT_X + shiftX + localHandX * cosL - localHandY * sinL;
      const worldHandY = THROWER_PIVOT_Y + shiftY + localHandX * sinL + localHandY * cosL;

      // 3. 繪製真道書院學生人物精靈（蓄力後仰／出手前傾／歡呼輕跳）
      if (sprite) {
        ctx.save();
        ctx.translate(THROWER_PIVOT_X + shiftX, THROWER_PIVOT_Y + shiftY);
        ctx.rotate(leanAngle);
        ctx.drawImage(
          sprite,
          THROWER_X - THROWER_PIVOT_X,
          THROWER_Y - THROWER_PIVOT_Y,
          THROWER_W,
          THROWER_H
        );
        ctx.restore();
      }

      // 4. 投箭出手瞬間的揮袖弧線殘影
      if (this.throwFollowTimer > 0.16) {
        const swooshAlpha = ((this.throwFollowTimer - 0.16) / 0.29) * 0.65;
        ctx.save();
        ctx.globalAlpha = swooshAlpha;
        ctx.strokeStyle = '#fff1c2';
        ctx.lineWidth = 7;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(worldHandX - 46, worldHandY + 34, 86, -1.75, -0.35);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(246, 198, 92, 0.75)';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(worldHandX - 58, worldHandY + 46, 102, -1.65, -0.45);
        ctx.stroke();
        ctx.restore();
      }

      // 5. 手中執持的紅羽竹箭
      if (isAiming) {
        // 箭身緊握於學生手指之間，隨瞄準角度靈活轉動
        const gripX = worldHandX + Math.cos(angle) * 8;
        const gripY = worldHandY + Math.sin(angle) * 8;
        this.drawArrowSpriteAt(ctx, gripX, gripY, angle, 1);

        // 手部蓄力弧形光暈（取代機械拉弦，純粹展現手投蓄力節奏）
        ctx.save();
        const arcR = 54;
        ctx.strokeStyle = 'rgba(255, 224, 132, 0.32)';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(worldHandX, worldHandY, arcR, Math.PI * 0.65, Math.PI * 1.45);
        ctx.stroke();

        const pGrad = ctx.createLinearGradient(worldHandX - arcR, worldHandY + arcR, worldHandX, worldHandY - arcR);
        pGrad.addColorStop(0, '#ffe38a');
        pGrad.addColorStop(0.6, '#f09432');
        pGrad.addColorStop(1, '#d62d20');
        ctx.strokeStyle = pGrad;
        ctx.lineWidth = 7;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(worldHandX, worldHandY, arcR, Math.PI * 0.65, Math.PI * (0.65 + 0.8 * power));
        ctx.stroke();
        ctx.restore();

        // 蓄力與仰角數值讀條（置於人物上方空白處，不遮擋人臉）
        this.drawPowerMeter(ctx, THROWER_PIVOT_X + 25, THROWER_Y - 12, power, angle);
      } else if (this.phase === 'ready' && this.arrowsLeft > 0) {
        // 待機時手持紅羽竹箭，手心浮現柔和金色呼吸引導環
        this.drawArrowSpriteAt(ctx, worldHandX + 10, worldHandY - 4, -0.42, 0.98);

        const pulse = 0.5 + 0.5 * Math.sin(this.sceneTime * 3.6);
        ctx.save();
        ctx.strokeStyle = `rgba(255, 232, 155, ${0.32 + pulse * 0.45})`;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(worldHandX, worldHandY, 34 + pulse * 10, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    drawTrajectoryPreview(ctx, angle, power) {
      const speed = V_MIN + power * (V_MAX - V_MIN);
      const vx0 = Math.cos(angle) * speed;
      const vy0 = Math.sin(angle) * speed;

      // 依題數漸進調整拋物線輔助長度：
      // 第 1–2 題：完整顯示箭尖落至壺口高度（y ≈ 512）的軌跡與落點準星，方便掌握角度與力度
      // 第 3 題：顯示約 75% 彈道；第 4–5 題：顯示約 62% 彈道
      const isBeginner = this.questionIndex < 2;
      const potMouthLineY = 514;
      const stepDt = 0.045;
      const fullPts = [];

      for (let step = 1; step <= 60; step++) {
        const t = step * stepDt;
        const cx = LAUNCH_ORIGIN_X + vx0 * t + 0.5 * this.windAx * t * t;
        const cy = LAUNCH_ORIGIN_Y + vy0 * t + 0.5 * GRAVITY * t * t;
        const curVx = vx0 + this.windAx * t;
        const curVy = vy0 + GRAVITY * t;
        const curAng = Math.atan2(curVy, curVx);
        const tipX = cx + Math.cos(curAng) * ARROW_TIP_OFFSET;
        const tipY = cy + Math.sin(curAng) * ARROW_TIP_OFFSET;

        fullPts.push({ x: tipX, y: tipY, vy: curVy });

        // 到達壺口平面下方或地板時停止追蹤
        if ((curVy > 0 && tipY >= potMouthLineY) || tipY > 860 || tipX > W - 40) {
          break;
        }
      }

      if (fullPts.length === 0) return;

      const visibleRatio = isBeginner ? 1.0 : this.questionIndex === 2 ? 0.75 : 0.62;
      const visibleCount = Math.max(8, Math.round(fullPts.length * visibleRatio));
      const pts = fullPts.slice(0, visibleCount);

      ctx.save();
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const ratio = i / Math.max(1, pts.length - 1);
        const fade = isBeginner
          ? Math.max(0.42, 1 - ratio * 0.48)
          : Math.max(0.14, 1 - ratio * 0.85);
        const radius = isBeginner
          ? 7.2 - ratio * 2.1
          : 7.0 - ratio * 3.0;

        ctx.fillStyle = `rgba(255, 242, 182, ${fade * 0.94})`;
        ctx.shadowColor = 'rgba(255, 198, 66, 0.85)';
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
        ctx.fill();
      }

      const endPt = pts[pts.length - 1];

      if (isBeginner) {
        // 第 1–2 題：判斷落點是否已對準任一青銅投壺壺口
        let aimedPot = null;
        for (const pot of this.pots) {
          const mouth = this.getPotMouth(pot);
          if (Math.abs(endPt.x - mouth.x) <= 64 && Math.abs(endPt.y - mouth.y) <= 55) {
            aimedPot = pot;
            break;
          }
        }

        const pulse = 0.5 + 0.5 * Math.sin(this.sceneTime * 9);
        const targetX = aimedPot ? this.getPotMouth(aimedPot).x : endPt.x;
        const targetY = aimedPot ? this.getPotMouth(aimedPot).y : endPt.y;

        // 清楚的落點準星雙環（對準壺口時亮起金綠提示環）
        ctx.shadowColor = aimedPot ? 'rgba(130, 255, 175, 0.9)' : 'rgba(255, 214, 96, 0.85)';
        ctx.shadowBlur = 14;
        ctx.strokeStyle = aimedPot ? 'rgba(154, 255, 186, 0.95)' : 'rgba(255, 236, 158, 0.85)';
        ctx.lineWidth = aimedPot ? 4.2 : 3.2;
        ctx.beginPath();
        ctx.ellipse(targetX, targetY, (aimedPot ? 38 : 26) + pulse * 5, (aimedPot ? 16 : 12) + pulse * 2.5, 0, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = aimedPot ? 'rgba(176, 255, 200, 0.95)' : 'rgba(255, 240, 175, 0.85)';
        ctx.beginPath();
        ctx.arc(targetX, targetY, aimedPot ? 6.5 : 5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // 第 3–5 題：保留簡約末端淡金光環
        const ringPulse = 16 + Math.sin(this.sceneTime * 8) * 3.5;
        ctx.strokeStyle = 'rgba(255, 232, 148, 0.52)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(endPt.x, endPt.y, ringPulse, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    drawPowerMeter(ctx, x, y, power, angle) {
      const w = 176;
      const h = 22;
      const pct = Math.round(power * 100);
      const deg = Math.round((-angle * 180) / Math.PI);

      ctx.save();
      // 外框
      ctx.fillStyle = 'rgba(42, 15, 8, 0.78)';
      ctx.strokeStyle = '#f2c86b';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(x - w / 2, y, w, h, 11);
      ctx.fill();
      ctx.stroke();

      // 填充條
      const fillW = Math.max(10, (w - 6) * power);
      const grad = ctx.createLinearGradient(x - w / 2, y, x + w / 2, y);
      grad.addColorStop(0, '#f5d26b');
      grad.addColorStop(0.55, '#eb8b2d');
      grad.addColorStop(1, '#d62d20');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(x - w / 2 + 3, y + 3, fillW, h - 6, 8);
      ctx.fill();

      // 力度與仰角數值（加設深棕底牌確保於明亮屋簷背景前依然清晰易讀）
      const label = `蓄力 ${pct}% ・ 仰角 ${deg}°`;
      ctx.font = '700 19px "Noto Serif TC", "PingFang HK", serif';
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = 'rgba(42, 15, 8, 0.8)';
      ctx.strokeStyle = 'rgba(242, 200, 107, 0.65)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(x - tw / 2 - 14, y - 34, tw + 28, 28, 14);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fff5d8';
      ctx.fillText(label, x, y - 20);
      ctx.restore();
    }

    drawArrowSpriteAt(ctx, x, y, angle, alpha = 1) {
      if (!this.assets.arrow) return;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.drawImage(
        this.assets.arrow,
        -ARROW_DRAW_W / 2,
        -ARROW_DRAW_H / 2,
        ARROW_DRAW_W,
        ARROW_DRAW_H
      );
      ctx.restore();
    }

    drawFlyingArrow(ctx, a) {
      // 飛行拖尾金光
      if (a.state === 'flying') {
        ctx.save();
        const tailX = a.x - Math.cos(a.angle) * 145;
        const tailY = a.y - Math.sin(a.angle) * 145;
        const trail = ctx.createLinearGradient(a.x, a.y, tailX, tailY);
        trail.addColorStop(0, 'rgba(255, 232, 152, 0.55)');
        trail.addColorStop(1, 'rgba(255, 200, 90, 0)');
        ctx.strokeStyle = trail;
        ctx.lineWidth = 7;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(tailX, tailY);
        ctx.stroke();
        ctx.restore();
      }
      this.drawArrowSpriteAt(ctx, a.x, a.y, a.angle, a.alpha);
    }

    /** 單題命中過關彈出紅金綢帶：「一發入壺！+150」 */
    drawHitRibbonBanner(ctx, banner) {
      const t = banner.t;
      // 0.0–0.28s 彈性展開，1.35–1.65s 柔和淡出
      const enter = Math.min(1, t / 0.26);
      const scale = enter < 1
        ? 0.55 + 0.54 * Math.sin(enter * Math.PI * 0.65)
        : 1;
      const alpha = t > 1.38 ? Math.max(0, 1 - (t - 1.38) / 0.27) : Math.min(1, t / 0.14);

      const cx = W * 0.5;
      const cy = 448 - Math.min(22, t * 24);

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(cx, cy);
      ctx.scale(scale, scale);

      // 兩側綢帶飄尾
      ctx.fillStyle = '#9c1c15';
      ctx.strokeStyle = '#f5cb6e';
      ctx.lineWidth = 3.5;
      // 左飄尾
      ctx.beginPath();
      ctx.moveTo(-250, -24);
      ctx.lineTo(-332, -8);
      ctx.lineTo(-304, 24);
      ctx.lineTo(-330, 52);
      ctx.lineTo(-238, 38);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 右飄尾
      ctx.beginPath();
      ctx.moveTo(250, -24);
      ctx.lineTo(332, -8);
      ctx.lineTo(304, 24);
      ctx.lineTo(330, 52);
      ctx.lineTo(238, 38);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 主紅金弧形綢帶
      const bw = 540;
      const bh = 88;
      const grad = ctx.createLinearGradient(0, -bh / 2, 0, bh / 2);
      grad.addColorStop(0, '#dc3b26');
      grad.addColorStop(0.55, '#ad1d16');
      grad.addColorStop(1, '#7f110d');
      ctx.fillStyle = grad;
      ctx.shadowColor = 'rgba(40, 8, 4, 0.55)';
      ctx.shadowBlur = 22;
      ctx.beginPath();
      ctx.roundRect(-bw / 2, -bh / 2, bw, bh, 44);
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#f8d278';
      ctx.stroke();

      // 內層細金線
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = 'rgba(255, 242, 195, 0.65)';
      ctx.beginPath();
      ctx.roundRect(-bw / 2 + 8, -bh / 2 + 8, bw - 16, bh - 16, 36);
      ctx.stroke();

      // 標題文字
      ctx.font = '900 46px "Noto Serif TC", "Kaiti TC", serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fff3c4';
      ctx.shadowColor = 'rgba(72, 10, 4, 0.85)';
      ctx.shadowBlur = 8;
      ctx.fillText(banner.text, 0, 2);

      ctx.restore();
    }
  }

  global.TouhuEngine = TouhuEngine;
})(window);
