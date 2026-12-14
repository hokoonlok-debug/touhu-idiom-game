/**
 * Web Audio API 國風合成音效模組
 * 支援：拉弦蓄力、竹箭破空、青銅壺沿金屬碰撞、錯壺沉響、編鐘得分、
 *      慶祝煙花、卷軸展開、分數滾動與朱紅落章堂鼓聲，並附靜音開關。
 */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'touhu_muted_v1';

  class TouhuAudio {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.lastDrawTickAt = 0;
      this.noiseBuffer = null;

      try {
        this.muted = global.localStorage.getItem(STORAGE_KEY) === '1';
      } catch (_) {
        this.muted = false;
      }
    }

    ensureContext() {
      if (this.muted) return null;
      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return null;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      if (!this.noiseBuffer && this.ctx) {
        const len = Math.floor(this.ctx.sampleRate * 1.2);
        const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) {
          data[i] = Math.random() * 2 - 1;
        }
        this.noiseBuffer = buf;
      }
      return this.ctx;
    }

    unlock() {
      if (this.muted) return;
      this.ensureContext();
    }

    setMuted(flag) {
      this.muted = Boolean(flag);
      try {
        global.localStorage.setItem(STORAGE_KEY, this.muted ? '1' : '0');
      } catch (_) {}
      return this.muted;
    }

    toggleMute() {
      const next = this.setMuted(!this.muted);
      if (!next) {
        this.unlock();
        this.playClick();
      }
      return next;
    }

    isMuted() {
      return this.muted;
    }

    /** 清脆竹板／木魚介面點擊聲 */
    playClick() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(680, now);
      osc.frequency.exponentialRampToValueAtTime(320, now + 0.055);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.065);
    }

    /** 執箭蓄力微響（竹箭輕捻與專注韻律，音高隨力度微升） */
    playDrawTick(powerRatio) {
      const nowMs = performance.now();
      if (nowMs - this.lastDrawTickAt < 95) return;
      this.lastDrawTickAt = nowMs;

      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const clamped = Math.max(0, Math.min(1, powerRatio));

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const baseFreq = 260 + clamped * 240;
      osc.frequency.setValueAtTime(baseFreq, now);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.12, now + 0.038);

      gain.gain.setValueAtTime(0.038, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);

      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.05);
    }

    /** 揮袖投箭破空音效（輕盈衣袖揮風＋竹箭劃空） */
    playWhoosh(powerRatio = 0.7) {
      const ctx = this.ensureContext();
      if (!ctx || !this.noiseBuffer) return;
      const now = ctx.currentTime;
      const p = Math.max(0.25, Math.min(1, powerRatio));

      // 1. 揮手衣袖輕風聲
      const sleeve = ctx.createBufferSource();
      sleeve.buffer = this.noiseBuffer;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(750 + p * 350, now);
      lp.frequency.exponentialRampToValueAtTime(240, now + 0.16);
      const sGain = ctx.createGain();
      sGain.gain.setValueAtTime(0.001, now);
      sGain.gain.linearRampToValueAtTime(0.14 * p, now + 0.035);
      sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
      sleeve.connect(lp).connect(sGain).connect(ctx.destination);
      sleeve.start(now);
      sleeve.stop(now + 0.18);

      // 2. 竹箭破空掠風聲
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 2.1;
      bp.frequency.setValueAtTime(620 + p * 480, now);
      bp.frequency.exponentialRampToValueAtTime(2300 + p * 850, now + 0.1);
      bp.frequency.exponentialRampToValueAtTime(420, now + 0.3);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.001, now);
      nGain.gain.linearRampToValueAtTime(0.21 * p, now + 0.055);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);

      noise.connect(bp).connect(nGain).connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.34);
    }

    /** 青銅壺沿金屬碰撞清脆聲 */
    playRimClank() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const partials = [
        { freq: 625, amp: 0.14, dur: 0.38 },
        { freq: 1185, amp: 0.11, dur: 0.28 },
        { freq: 1790, amp: 0.075, dur: 0.20 },
        { freq: 2540, amp: 0.045, dur: 0.14 }
      ];
      for (const part of partials) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(part.freq, now);
        osc.frequency.exponentialRampToValueAtTime(part.freq * 0.985, now + part.dur);
        gain.gain.setValueAtTime(part.amp, now);
        gain.gain.exponentialRampToValueAtTime(0.0008, now + part.dur);
        osc.connect(gain).connect(ctx.destination);
        osc.start(now);
        osc.stop(now + part.dur + 0.02);
      }
    }

    /** 誤中錯誤銅壺的沉悶銅響 */
    playWrongHit() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const freqs = [310, 292, 465];
      freqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = idx === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(f, now);
        osc.frequency.exponentialRampToValueAtTime(f * 0.88, now + 0.34);
        gain.gain.setValueAtTime(idx === 0 ? 0.16 : 0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
        osc.connect(gain).connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.38);
      });
    }

    /** 箭落木枱／石地沉聲 */
    playWoodThud() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(165, now);
      osc.frequency.exponentialRampToValueAtTime(62, now + 0.11);
      gain.gain.setValueAtTime(0.15, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.14);
    }

    /** 命中正確銅壺：中國五聲編鐘慶祝樂音 */
    playBianzhong(firstShotBonus = true) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      // 五聲宮商角徵羽：C5, D5, E5, G5, A5, C6
      const notes = firstShotBonus
        ? [523.25, 659.25, 783.99, 1046.5, 1318.5]
        : [523.25, 659.25, 783.99, 1046.5];

      notes.forEach((freq, i) => {
        const t = now + i * 0.075;
        // 基音 + 編鐘泛音
        [1, 2.02, 2.98].forEach((mult, mIdx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = mIdx === 0 ? 'sine' : 'triangle';
          osc.frequency.setValueAtTime(freq * mult, t);
          const amp = mIdx === 0 ? 0.16 : mIdx === 1 ? 0.055 : 0.025;
          const dur = mIdx === 0 ? 0.95 : 0.42;
          gain.gain.setValueAtTime(0.001, t);
          gain.gain.linearRampToValueAtTime(amp, t + 0.012);
          gain.gain.exponentialRampToValueAtTime(0.0008, t + dur);
          osc.connect(gain).connect(ctx.destination);
          osc.start(t);
          osc.stop(t + dur + 0.02);
        });
      });
    }

    /** 元宵煙花綻放聲 */
    playFirework() {
      const ctx = this.ensureContext();
      if (!ctx || !this.noiseBuffer) return;
      const now = ctx.currentTime;

      // 爆裂閃光
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(2200, now);
      lp.frequency.exponentialRampToValueAtTime(340, now + 0.48);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);

      src.connect(lp).connect(gain).connect(ctx.destination);
      src.start(now);
      src.stop(now + 0.52);

      // 金色餘韻火花小清音
      const shimmer = ctx.createOscillator();
      const sGain = ctx.createGain();
      shimmer.type = 'sine';
      shimmer.frequency.setValueAtTime(1480 + Math.random() * 520, now + 0.04);
      sGain.gain.setValueAtTime(0.045, now + 0.04);
      sGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.34);
      shimmer.connect(sGain).connect(ctx.destination);
      shimmer.start(now + 0.04);
      shimmer.stop(now + 0.36);
    }

    /** 國風卷軸展開宣紙輕響 */
    playScrollOpen() {
      const ctx = this.ensureContext();
      if (!ctx || !this.noiseBuffer) return;
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 1.4;
      bp.frequency.setValueAtTime(900, now);
      bp.frequency.exponentialRampToValueAtTime(1750, now + 0.25);
      bp.frequency.exponentialRampToValueAtTime(650, now + 0.52);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.13, now + 0.12);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.54);

      src.connect(bp).connect(gain).connect(ctx.destination);
      src.start(now);
      src.stop(now + 0.56);
    }

    /** 總分滾動算盤珠輕點 */
    playScoreTick() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(980, now);
      osc.frequency.exponentialRampToValueAtTime(1240, now + 0.03);
      gain.gain.setValueAtTime(0.045, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.04);
    }

    /** 朱紅「通關」落章堂鼓重擊音效 */
    playSealDrum() {
      const ctx = this.ensureContext();
      if (!ctx || !this.noiseBuffer) return;
      const now = ctx.currentTime;

      // 1. 堂鼓深沉鼓腔共鳴
      const drum = ctx.createOscillator();
      const dGain = ctx.createGain();
      drum.type = 'sine';
      drum.frequency.setValueAtTime(145, now);
      drum.frequency.exponentialRampToValueAtTime(46, now + 0.24);
      drum.frequency.exponentialRampToValueAtTime(38, now + 0.72);
      dGain.gain.setValueAtTime(0.45, now);
      dGain.gain.exponentialRampToValueAtTime(0.001, now + 0.78);
      drum.connect(dGain).connect(ctx.destination);
      drum.start(now);
      drum.stop(now + 0.8);

      // 2. 鼓皮瞬間拍擊聲
      const slap = ctx.createBufferSource();
      slap.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(420, now);
      bp.Q.value = 1.1;
      const sGain = ctx.createGain();
      sGain.gain.setValueAtTime(0.32, now);
      sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      slap.connect(bp).connect(sGain).connect(ctx.destination);
      slap.start(now);
      slap.stop(now + 0.16);

      // 3. 伴隨一聲清越銅鑼餘韻
      const gong = ctx.createOscillator();
      const gGain = ctx.createGain();
      gong.type = 'triangle';
      gong.frequency.setValueAtTime(523.25, now + 0.05);
      gGain.gain.setValueAtTime(0.11, now + 0.05);
      gGain.gain.exponentialRampToValueAtTime(0.0008, now + 1.1);
      gong.connect(gGain).connect(ctx.destination);
      gong.start(now + 0.05);
      gong.stop(now + 1.15);
    }
  }

  global.TouhuAudio = TouhuAudio;
})(window);
