/**
 * 國風粒子特效與環境動態系統
 * 包含：飄落桃花瓣、風力氣流絲帶、金屬撞擊火花、命中金星/紅金煙花/旋轉銅錢、
 *      通關慶祝煙花以及朱紅落章印泥粒子。
 */
(function (global) {
  'use strict';

  const W = 1920;
  const H = 1080;

  class ParticleSystem {
    constructor() {
      this.petals = [];
      this.windStreaks = [];
      this.sparks = [];
      this.stars = [];
      this.coins = [];
      this.fireworks = [];
      this.inkDrops = [];
      this.initAmbient();
    }

    initAmbient() {
      this.petals = [];
      for (let i = 0; i < 22; i++) {
        this.petals.push(this.createPetal(true));
      }
      this.windStreaks = [];
    }

    createPetal(randomPos = false, x, y, burst = false) {
      return {
        x: x !== undefined ? x : randomPos ? Math.random() * W : Math.random() * W,
        y: y !== undefined ? y : randomPos ? Math.random() * H : -25 - Math.random() * 120,
        vx: burst ? (Math.random() - 0.5) * 420 : -15 + Math.random() * 35,
        vy: burst ? -280 - Math.random() * 260 : 35 + Math.random() * 48,
        size: burst ? 9 + Math.random() * 9 : 7 + Math.random() * 7,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * (burst ? 7 : 2.2),
        swayPhase: Math.random() * Math.PI * 2,
        swaySpeed: 1.5 + Math.random() * 2,
        alpha: burst ? 1 : 0.65 + Math.random() * 0.3,
        life: burst ? 1.5 + Math.random() * 0.8 : Infinity,
        maxLife: burst ? 2.1 : Infinity,
        burst
      };
    }

    /** 壺沿或壺身碰撞金屬火花 */
    spawnRimSparks(x, y) {
      for (let i = 0; i < 16; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 120 + Math.random() * 280;
        this.sparks.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 90,
          size: 3 + Math.random() * 4,
          color: Math.random() > 0.35 ? '#ffd86b' : '#ff8c3a',
          life: 0.35 + Math.random() * 0.28,
          maxLife: 0.63,
          gravity: 560
        });
      }
    }

    /** 錯壺微紅煙塵 */
    spawnWrongPuff(x, y) {
      for (let i = 0; i < 14; i++) {
        const ang = -Math.PI + Math.random() * Math.PI;
        const spd = 70 + Math.random() * 160;
        this.sparks.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 40,
          size: 7 + Math.random() * 7,
          color: Math.random() > 0.5 ? 'rgba(210, 75, 50, 0.85)' : 'rgba(180, 145, 110, 0.75)',
          life: 0.45 + Math.random() * 0.25,
          maxLife: 0.7,
          gravity: 160
        });
      }
    }

    /** 單題命中過關特效：金星火花 + 紅金煙花 + 桃花瓣 + 旋轉古銅錢 */
    spawnHitCelebration(x, y) {
      // 1. 金星火花
      for (let i = 0; i < 34; i++) {
        const ang = -Math.PI * 0.92 + Math.random() * Math.PI * 0.84;
        const spd = 180 + Math.random() * 440;
        this.stars.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 120,
          size: 9 + Math.random() * 14,
          rot: Math.random() * Math.PI,
          vrot: (Math.random() - 0.5) * 6,
          color: Math.random() > 0.28 ? '#ffe27a' : '#ff5f40',
          life: 0.9 + Math.random() * 0.65,
          maxLife: 1.55
        });
      }

      // 2. 兩朵小型紅金煙花於上方綻放
      this.spawnFireworkBurst(x - 160, y - 220, 32, 0.95);
      this.spawnFireworkBurst(x + 150, y - 250, 34, 1.0);

      // 3. 飛舞桃花瓣
      for (let i = 0; i < 16; i++) {
        this.petals.push(this.createPetal(false, x + (Math.random() - 0.5) * 60, y - 20, true));
      }

      // 4. 古風銅錢飛旋
      for (let i = 0; i < 7; i++) {
        const ang = -Math.PI * 0.78 + (i / 6) * Math.PI * 0.56;
        const spd = 260 + Math.random() * 200;
        this.coins.push({
          x,
          y: y - 10,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 160,
          spin: Math.random() * Math.PI * 2,
          vspin: 7 + Math.random() * 6,
          radius: 16 + Math.random() * 5,
          life: 1.15 + Math.random() * 0.35,
          maxLife: 1.5
        });
      }
    }

    /** 慶祝煙花朵（紅金暖色調） */
    spawnFireworkBurst(x, y, count = 42, scale = 1.0) {
      const palette = ['#ffe47e', '#ff6944', '#ffab38', '#fff4c4', '#e8372a'];
      const primary = palette[Math.floor(Math.random() * palette.length)];
      for (let i = 0; i < count; i++) {
        const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.12;
        const spd = (110 + Math.random() * 210) * scale;
        this.fireworks.push({
          x,
          y,
          prevX: x,
          prevY: y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          color: Math.random() > 0.35 ? primary : palette[Math.floor(Math.random() * palette.length)],
          size: (2.8 + Math.random() * 2.8) * scale,
          life: 0.75 + Math.random() * 0.55,
          maxLife: 1.3
        });
      }
    }

    /** 朱紅落章印泥粒子 */
    spawnSealInkBurst(x, y) {
      for (let i = 0; i < 28; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 140 + Math.random() * 340;
        this.inkDrops.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 60,
          size: 4 + Math.random() * 7,
          color: Math.random() > 0.25 ? '#c6281c' : '#e8472e',
          life: 0.5 + Math.random() * 0.45,
          maxLife: 0.95
        });
      }
    }

    update(dt, windAx = 0) {
      // 1. 桃花瓣（隨風向飄動）
      for (let i = this.petals.length - 1; i >= 0; i--) {
        const p = this.petals[i];
        p.swayPhase += p.swaySpeed * dt;
        const windDrift = windAx * 0.55;
        if (p.burst) {
          p.vy += 320 * dt;
          p.vx *= 0.985;
          p.x += (p.vx + windDrift * 0.35) * dt;
          p.y += p.vy * dt;
          p.life -= dt;
          if (p.life <= 0) {
            this.petals.splice(i, 1);
            continue;
          }
        } else {
          p.x += (p.vx + windDrift + Math.sin(p.swayPhase) * 28) * dt;
          p.y += p.vy * dt;
          if (p.y > H + 30) {
            p.y = -25;
            p.x = Math.random() * W;
          }
          if (p.x > W + 40) p.x = -35;
          if (p.x < -40) p.x = W + 35;
        }
        p.rot += p.vrot * dt;
      }

      // 2. 風力氣流絲帶（第 3 題起有風時生成）
      if (Math.abs(windAx) > 25) {
        const targetCount = Math.min(14, Math.ceil(Math.abs(windAx) / 24) + 4);
        if (this.windStreaks.length < targetCount && Math.random() < dt * 7) {
          const dir = windAx > 0 ? 1 : -1;
          this.windStreaks.push({
            x: dir > 0 ? -160 : W + 160,
            y: 230 + Math.random() * 520,
            vx: windAx * 2.7 + dir * (220 + Math.random() * 140),
            len: 95 + Math.random() * 125,
            amp: 5 + Math.random() * 8,
            phase: Math.random() * Math.PI * 2,
            alpha: 0.24 + Math.random() * 0.24
          });
        }
      }
      for (let i = this.windStreaks.length - 1; i >= 0; i--) {
        const s = this.windStreaks[i];
        s.x += s.vx * dt;
        s.phase += dt * 4.5;
        if ((s.vx > 0 && s.x - s.len > W + 80) || (s.vx < 0 && s.x + s.len < -80) || Math.abs(windAx) <= 10) {
          this.windStreaks.splice(i, 1);
        }
      }

      // 3. 火花
      for (let i = this.sparks.length - 1; i >= 0; i--) {
        const s = this.sparks[i];
        s.vy += s.gravity * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.life -= dt;
        if (s.life <= 0) this.sparks.splice(i, 1);
      }

      // 4. 金星
      for (let i = this.stars.length - 1; i >= 0; i--) {
        const s = this.stars[i];
        s.vy += 380 * dt;
        s.vx *= 0.988;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.rot += s.vrot * dt;
        s.life -= dt;
        if (s.life <= 0) this.stars.splice(i, 1);
      }

      // 5. 古銅錢
      for (let i = this.coins.length - 1; i >= 0; i--) {
        const c = this.coins[i];
        c.vy += 580 * dt;
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.spin += c.vspin * dt;
        c.life -= dt;
        if (c.life <= 0) this.coins.splice(i, 1);
      }

      // 6. 煙花
      for (let i = this.fireworks.length - 1; i >= 0; i--) {
        const f = this.fireworks[i];
        f.prevX = f.x;
        f.prevY = f.y;
        f.vx *= 0.965;
        f.vy = f.vy * 0.965 + 165 * dt;
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        f.life -= dt;
        if (f.life <= 0) this.fireworks.splice(i, 1);
      }

      // 7. 印泥粒子
      for (let i = this.inkDrops.length - 1; i >= 0; i--) {
        const d = this.inkDrops[i];
        d.vy += 420 * dt;
        d.vx *= 0.96;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.life -= dt;
        if (d.life <= 0) this.inkDrops.splice(i, 1);
      }
    }

    drawBackgroundLayer(ctx) {
      // 繪製風力氣流絲帶
      for (const s of this.windStreaks) {
        ctx.save();
        ctx.strokeStyle = `rgba(255, 246, 214, ${s.alpha})`;
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.beginPath();
        const dir = s.vx >= 0 ? 1 : -1;
        const steps = 10;
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          const px = s.x - dir * t * s.len;
          const py = s.y + Math.sin(t * Math.PI * 2 + s.phase) * s.amp;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
        ctx.restore();
      }
    }

    drawForegroundLayer(ctx) {
      // 煙花
      for (const f of this.fireworks) {
        const alpha = Math.max(0, Math.min(1, f.life / (f.maxLife * 0.75)));
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = f.color;
        ctx.lineWidth = f.size;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(f.prevX, f.prevY);
        ctx.lineTo(f.x, f.y);
        ctx.stroke();

        ctx.fillStyle = '#fff9df';
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.size * 0.55, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 桃花瓣
      for (const p of this.petals) {
        const alpha = p.burst ? Math.max(0, (p.life / p.maxLife) * p.alpha) : p.alpha;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.globalAlpha = alpha;
        const grad = ctx.createRadialGradient(-2, -2, 1, 0, 0, p.size);
        grad.addColorStop(0, '#ffe3ea');
        grad.addColorStop(0.65, '#f6a2b6');
        grad.addColorStop(1, '#dc7490');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(0, 0, p.size, p.size * 0.58, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 金屬火花
      for (const s of this.sparks) {
        const alpha = Math.max(0, s.life / s.maxLife);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size * alpha + 1, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 四角金星
      for (const s of this.stars) {
        const alpha = Math.max(0, Math.min(1, s.life / (s.maxLife * 0.7)));
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(s.rot);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = s.color;
        const r = s.size * (0.45 + 0.55 * alpha);
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const rad = i % 2 === 0 ? r : r * 0.34;
          const a = (i * Math.PI) / 4;
          if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
          else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // 旋轉古銅錢
      for (const c of this.coins) {
        const alpha = Math.max(0, Math.min(1, c.life / 0.45));
        const scaleX = Math.max(0.22, Math.abs(Math.cos(c.spin)));
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.scale(scaleX, 1);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = '#f2be42';
        ctx.strokeStyle = '#9c5f0f';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, c.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // 中間方孔
        const sq = c.radius * 0.42;
        ctx.fillStyle = '#6c240c';
        ctx.fillRect(-sq / 2, -sq / 2, sq, sq);
        ctx.restore();
      }

      // 朱紅落章印泥粒子
      for (const d of this.inkDrops) {
        const alpha = Math.max(0, d.life / d.maxLife);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = d.color;
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  global.TouhuParticles = ParticleSystem;
})(window);
