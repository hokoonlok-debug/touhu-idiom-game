/**
 * 《成語投壺》主程式控制器
 * 統籌畫面切換、組別選擇、HUD 題目牌匾更新、單題流光填字、
 * 全場通關三段式時間軸動畫（0.0–0.8s 升燈煙花、0.8–1.4s 展卷滾分、1.4–2.0s 蓋印震動鼓聲）、
 * 完成時間戳記（YYYY-MM-DD HH:mm）、本局成語複習清單與本機排行榜。
 */
(function (global) {
  'use strict';

  const LB_STORAGE_KEY = 'touhu_leaderboard_v1';

  // 涵蓋題庫全部 28 題成語的精準釋義，供結算「本局成語複習」使用
  const IDIOM_MEANINGS = {
    '畫龍點睛': '比喻寫文章或說話時，在關鍵處加上精闢語句，使內容更生動。',
    '雪中送炭': '比喻在別人最困難的時候給予及時的幫助。',
    '守株待兔': '比喻妄想不勞而獲，或死守狹隘經驗不知變通。',
    '張冠李戴': '比喻弄錯了對象或事實。',
    '掩耳盜鈴': '比喻自己欺騙自己，以為瞞得過別人。',
    '畫蛇添足': '比喻做了多餘的事，不但無益反而弄巧反拙。',
    '亡羊補牢': '比喻出了差錯後及時設法補救，還不算太晚。',
    '井底之蛙': '比喻見識狹隘短淺的人。',
    '胸有成竹': '比喻做事之前已經有周全的盤算與充分把握。',
    '水落石出': '比喻事情經過追查後，真相完全顯露出來。',
    '望梅止渴': '比喻用空想來安慰自己，無法解決實際問題。',
    '持之以恆': '長久堅持下去，有恆心而不半途而廢。',
    '落井下石': '比喻趁別人陷入危難時，加以打擊或陷害。',
    '一石二鳥': '比喻做一件事同時獲得兩種好處（與「一舉兩得」近義）。',
    '破釜沉舟': '比喻下定決心，不留退路，誓死拚搏到底。',
    '趨之若鶩': '形容許多人爭先恐後地追逐某種事物。',
    '未雨綢繆': '比喻趁著事情尚未發生前，先做好防備工作。',
    '按圖索驥': '比喻拘泥於成規去辦事，不知靈活變通。',
    '買櫝還珠': '比喻沒有眼光，只看重外表而捨棄真正有價值的東西。',
    '韋編三絕': '形容讀書非常勤奮刻苦，反覆翻閱至書簡繩索斷裂。',
    '南轅北轍': '比喻行動和目的完全相反。',
    '曲突徙薪': '比喻事先採取預防措施，消除可能發生的禍患。',
    '味同嚼蠟': '形容文章或說話平淡乏味，毫無吸引力。',
    '捉襟見肘': '比喻處境窘迫，顧此失彼，難以應付。',
    '管中窺豹': '比喻只見到事物的一小部分，片面而不全面。',
    '足智多謀': '形容人聰明機智，善於策劃謀略。',
    '臨渴掘井': '比喻平時不作準備，事到臨頭才倉促應對。',
    '本末倒置': '比喻把根本大事與次要小事的主次輕重弄顛倒了。'
  };

  function getIdiomMeaning(question) {
    if (IDIOM_MEANINGS[question.fullIdiom]) return IDIOM_MEANINGS[question.fullIdiom];
    return question.type === 'meaning_to_idiom' ? question.prompt : question.hint;
  }

  const $ = (id) => document.getElementById(id);

  function formatTimestamp(date = new Date()) {
    const pad = (n) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  class TouhuApp {
    constructor() {
      this.audio = new global.TouhuAudio();
      this.bank = new global.TouhuQuestions();

      this.selectedGroup = 'junior'; // 'junior' | 'senior'
      this.selectedCharacter = null; // 'male' | 'female'（須於進入遊戲前選擇）
      this.roundQuestions = [];
      this.currentIndex = 0;
      this.score = 0;
      this.correctCount = 0;
      this.history = []; // 每題結果紀錄供結算複習
      this.victoryTimers = [];
      this.toastTimer = null;
      this.lbActiveGroup = 'junior';

      this.els = {
        stage: $('game-stage'),
        canvas: $('game-canvas'),
        hud: $('gameplay-hud'),
        titleScreen: $('title-screen'),
        characterScreen: $('character-screen'),
        resultScreen: $('result-screen'),
        rulesModal: $('rules-modal'),
        lbModal: $('leaderboard-modal'),
        pauseModal: $('pause-modal'),

        hudQIndex: $('hud-q-index'),
        hudScore: $('hud-score'),
        hudArrowsCount: $('hud-arrows-count'),
        hudArrowsIcons: $('hud-arrows-icons'),

        qPlaque: $('question-plaque'),
        qTag: $('question-tag'),
        qGroup: $('question-group-badge'),
        qPrompt: $('question-prompt'),
        qHint: $('question-hint'),
        qSheen: $('question-sheen'),

        windBadge: $('wind-badge'),
        windText: $('wind-text'),
        motionBadge: $('motion-badge'),
        nextQBtn: $('btn-next-q'),
        feedbackToast: $('feedback-toast'),

        cardJunior: $('card-junior'),
        cardSenior: $('card-senior'),
        btnStart: $('btn-start-game'),

        charSelectedGroupLabel: $('char-selected-group-label'),
        charMale: $('char-male'),
        charFemale: $('char-female'),
        btnCharBack: $('btn-char-back'),
        btnCharConfirm: $('btn-char-confirm'),
        btnCharConfirmText: $('btn-char-confirm-text'),

        victoryLantern: $('victory-lantern'),
        resultScroll: $('result-scroll-modal'),
        resultRibbonText: $('result-ribbon-text'),
        victorySeal: $('victory-seal'),
        encourageBadge: $('encourage-badge'),
        resultTimestamp: $('result-timestamp'),
        resultGroupTag: $('result-group-tag'),
        resultScoreNum: $('result-score-num'),
        resultAccuracyText: $('result-accuracy-text'),
        resultReviewList: $('result-review-list'),

        lbListWrap: $('lb-list-wrap'),
        lbTabJunior: $('lb-tab-junior'),
        lbTabSenior: $('lb-tab-senior')
      };

      this.engine = new global.TouhuEngine(this.els.canvas, this.audio, {
        onEnvironmentUpdate: (env) => this.updateEnvUI(env),
        onArrowFired: (left) => this.updateArrowsUI(left),
        onWrongPot: (label) => this.showToast(`「${label}」未合題意，再試一箭！`),
        onQuestionSolved: (info) => this.handleQuestionSolved(info),
        onQuestionFailed: (q) => this.handleQuestionFailed(q),
        onQuestionComplete: () => this.advanceQuestion()
      });

      this.bindUI();
      this.syncMuteButtons();
      this.init();
    }

    async init() {
      await this.bank.load();
      this.engine.setMode('title');
      this.engine.startLoop();
    }

    bindUI() {
      // 組別選擇
      const selectGroup = (group) => {
        this.audio.unlock();
        this.audio.playClick();
        this.selectedGroup = group;
        this.els.cardJunior.classList.toggle('is-selected', group === 'junior');
        this.els.cardJunior.setAttribute('aria-checked', String(group === 'junior'));
        this.els.cardSenior.classList.toggle('is-selected', group === 'senior');
        this.els.cardSenior.setAttribute('aria-checked', String(group === 'senior'));
      };

      this.els.cardJunior.addEventListener('click', () => selectGroup('junior'));
      this.els.cardSenior.addEventListener('click', () => selectGroup('senior'));

      // 進入男女角色選擇畫面（先選角色才開始遊戲）
      this.els.btnStart.addEventListener('click', () => {
        this.audio.unlock();
        this.audio.playClick();
        this.openCharacterScreen();
      });

      const selectCharacter = (gender) => {
        this.audio.unlock();
        this.audio.playClick();
        this.selectedCharacter = gender;
        this.els.charMale.classList.toggle('is-selected', gender === 'male');
        this.els.charMale.setAttribute('aria-checked', String(gender === 'male'));
        this.els.charFemale.classList.toggle('is-selected', gender === 'female');
        this.els.charFemale.setAttribute('aria-checked', String(gender === 'female'));
        this.els.btnCharConfirm.disabled = false;
        this.els.btnCharConfirmText.textContent = '開始投壺';
      };

      this.els.charMale.addEventListener('click', () => selectCharacter('male'));
      this.els.charFemale.addEventListener('click', () => selectCharacter('female'));

      this.els.btnCharBack.addEventListener('click', () => {
        this.audio.playClick();
        this.els.characterScreen.classList.add('hidden');
        this.els.titleScreen.classList.remove('hidden');
      });

      this.els.btnCharConfirm.addEventListener('click', () => {
        if (!this.selectedCharacter) return;
        this.audio.unlock();
        this.audio.playClick();
        this.engine.setCharacter(this.selectedCharacter);
        this.startNewRound(this.selectedGroup);
      });

      // 靜音切換（全部靜音鈕同步）
      document.querySelectorAll('.mute-toggle-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.audio.toggleMute();
          this.syncMuteButtons();
        });
      });

      // 規則彈窗
      const openRules = () => {
        this.audio.unlock();
        this.audio.playClick();
        if (this.engine.mode === 'playing') this.engine.setPaused(true);
        this.els.rulesModal.classList.remove('hidden');
      };
      const closeRules = () => {
        this.audio.playClick();
        this.els.rulesModal.classList.add('hidden');
        if (this.engine.mode === 'playing' && this.els.pauseModal.classList.contains('hidden')) {
          this.engine.setPaused(false);
        }
      };
      $('btn-open-rules').addEventListener('click', openRules);
      $('btn-hud-rules').addEventListener('click', openRules);
      $('btn-close-rules').addEventListener('click', closeRules);
      $('btn-rules-ok').addEventListener('click', closeRules);

      // 排行榜彈窗
      $('btn-open-leaderboard').addEventListener('click', () => {
        this.audio.unlock();
        this.audio.playClick();
        this.lbActiveGroup = this.selectedGroup;
        this.renderLeaderboard();
        this.els.lbModal.classList.remove('hidden');
      });
      const closeLb = () => {
        this.audio.playClick();
        this.els.lbModal.classList.add('hidden');
      };
      $('btn-close-lb').addEventListener('click', closeLb);
      $('btn-lb-ok').addEventListener('click', closeLb);
      this.els.lbTabJunior.addEventListener('click', () => {
        this.audio.playClick();
        this.lbActiveGroup = 'junior';
        this.renderLeaderboard();
      });
      this.els.lbTabSenior.addEventListener('click', () => {
        this.audio.playClick();
        this.lbActiveGroup = 'senior';
        this.renderLeaderboard();
      });

      // 暫停與返回主頁
      const openPause = () => {
        if (this.engine.mode !== 'playing') return;
        this.audio.playClick();
        this.engine.setPaused(true);
        this.els.pauseModal.classList.remove('hidden');
      };
      const closePause = () => {
        this.audio.playClick();
        this.els.pauseModal.classList.add('hidden');
        this.engine.setPaused(false);
      };
      $('btn-pause').addEventListener('click', openPause);
      $('btn-resume').addEventListener('click', closePause);
      $('btn-restart-round').addEventListener('click', () => {
        this.audio.playClick();
        this.els.pauseModal.classList.add('hidden');
        this.startNewRound(this.selectedGroup);
      });
      $('btn-pause-home').addEventListener('click', () => {
        this.audio.playClick();
        this.returnToTitle();
      });
      $('btn-home').addEventListener('click', () => {
        this.audio.playClick();
        this.returnToTitle();
      });

      // 手動快轉下一題按鈕
      this.els.nextQBtn.addEventListener('click', () => {
        if (this.engine.phase === 'hit_celebration' || this.engine.phase === 'miss_reveal') {
          this.audio.playClick();
          this.engine.phase = 'advancing';
          this.advanceQuestion();
        }
      });

      // 結算卷軸按鈕
      $('btn-replay').addEventListener('click', () => {
        this.audio.playClick();
        this.startNewRound(this.selectedGroup);
      });
      $('btn-switch-group').addEventListener('click', () => {
        this.audio.playClick();
        this.returnToTitle();
      });

      // 鍵盤快捷鍵：M 靜音，Escape / P 暫停
      global.addEventListener('keydown', (e) => {
        if (e.key === 'm' || e.key === 'M') {
          this.audio.toggleMute();
          this.syncMuteButtons();
        } else if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
          if (!this.els.rulesModal.classList.contains('hidden')) {
            closeRules();
          } else if (!this.els.lbModal.classList.contains('hidden')) {
            closeLb();
          } else if (this.engine.mode === 'playing') {
            if (this.els.pauseModal.classList.contains('hidden')) openPause();
            else closePause();
          }
        }
      });
    }

    syncMuteButtons() {
      const muted = this.audio.isMuted();
      document.querySelectorAll('.mute-toggle-btn').forEach((btn) => {
        const onIcon = btn.querySelector('.icon-sound-on');
        const offIcon = btn.querySelector('.icon-sound-off');
        if (onIcon) onIcon.classList.toggle('hidden', muted);
        if (offIcon) offIcon.classList.toggle('hidden', !muted);
        btn.setAttribute('aria-pressed', String(muted));
      });
    }

    clearVictoryTimers() {
      this.victoryTimers.forEach((id) => clearTimeout(id));
      this.victoryTimers = [];
    }

    openCharacterScreen() {
      this.els.charSelectedGroupLabel.textContent = this.selectedGroup === 'junior' ? '初級組' : '進階組';
      this.els.titleScreen.classList.add('hidden');
      this.els.characterScreen.classList.remove('hidden');
    }

    returnToTitle() {
      this.clearVictoryTimers();
      this.els.pauseModal.classList.add('hidden');
      this.els.rulesModal.classList.add('hidden');
      this.els.lbModal.classList.add('hidden');
      this.els.resultScreen.classList.add('hidden');
      this.els.characterScreen.classList.add('hidden');
      this.els.hud.classList.add('hidden');
      this.els.titleScreen.classList.remove('hidden');
      this.engine.setMode('title');
    }

    startNewRound(group) {
      this.clearVictoryTimers();
      this.selectedGroup = group;
      this.engine.setCharacter(this.selectedCharacter || 'male');
      this.roundQuestions = this.bank.drawRound(group, 5);
      this.currentIndex = 0;
      this.score = 0;
      this.correctCount = 0;
      this.history = [];

      this.els.titleScreen.classList.add('hidden');
      this.els.characterScreen.classList.add('hidden');
      this.els.resultScreen.classList.add('hidden');
      this.els.pauseModal.classList.add('hidden');
      this.els.hud.classList.remove('hidden');
      this.els.hudScore.textContent = '0';

      this.engine.setMode('playing');
      this.loadCurrentQuestion();
    }

    loadCurrentQuestion() {
      const q = this.roundQuestions[this.currentIndex];
      if (!q) {
        this.showResultScreen();
        return;
      }

      this.els.nextQBtn.classList.add('hidden');
      this.els.feedbackToast.classList.add('hidden');
      this.els.hudQIndex.textContent = `${this.currentIndex + 1}/${this.roundQuestions.length}`;
      this.els.qGroup.textContent = this.selectedGroup === 'junior' ? '初級組' : '進階組';
      this.els.qTag.textContent = q.tag;
      this.els.qHint.textContent = q.hint;

      // 重置牌匾外觀與流光
      this.els.qPlaque.classList.remove('is-solved');
      this.els.qSheen.classList.remove('is-sweeping');

      // 渲染題幹（自動標亮【？】空格）
      const promptHtml = escapeHtml(q.prompt).replace(
        /【？】/g,
        '<span class="q-blank">【？】</span>'
      );
      this.els.qPrompt.innerHTML = promptHtml;
      this.els.qPrompt.classList.toggle('is-long', q.prompt.length > 10);

      this.engine.setupQuestion(q, this.currentIndex);
    }

    updateEnvUI(env) {
      this.updateArrowsUI(env.arrowsLeft);

      this.els.windText.textContent = env.windLabel;
      const hasWind = Math.abs(env.windAx) > 0;
      this.els.windBadge.classList.toggle('env-badge--wind', hasWind);
      this.els.windBadge.classList.toggle('env-badge--calm', !hasWind);

      this.els.motionBadge.classList.toggle('hidden', !env.potsMoving);
    }

    updateArrowsUI(arrowsLeft) {
      this.els.hudArrowsCount.textContent = String(arrowsLeft);
      const pips = [];
      for (let i = 0; i < 5; i++) {
        const spent = i >= arrowsLeft ? ' is-spent' : '';
        pips.push(`<span class="arrow-pip${spent}"></span>`);
      }
      this.els.hudArrowsIcons.innerHTML = pips.join('');
    }

    showToast(msg, duration = 1500) {
      if (this.toastTimer) clearTimeout(this.toastTimer);
      this.els.feedbackToast.textContent = msg;
      this.els.feedbackToast.classList.remove('hidden');
      this.toastTimer = setTimeout(() => {
        this.els.feedbackToast.classList.add('hidden');
      }, duration);
    }

    /** 單題命中過關：補齊上方成語牌匾並掃過金色流光 */
    handleQuestionSolved({ points, question }) {
      this.score += points;
      this.correctCount += 1;
      this.els.hudScore.textContent = String(this.score);

      this.history.push({
        idiom: question.fullIdiom,
        hint: getIdiomMeaning(question),
        hit: true
      });

      this.els.qPlaque.classList.add('is-solved');

      if (question.prompt.includes('【？】')) {
        const filled = escapeHtml(question.prompt).replace(
          /【？】/g,
          `<span class="q-filled">${escapeHtml(question.answer)}</span>`
        );
        this.els.qPrompt.innerHTML = filled;
      } else {
        this.els.qPrompt.innerHTML = `<span class="q-filled">${escapeHtml(question.fullIdiom)}</span>`;
        this.els.qPrompt.classList.remove('is-long');
      }

      // 觸發金色流光動畫
      this.els.qSheen.classList.remove('is-sweeping');
      void this.els.qSheen.offsetWidth;
      this.els.qSheen.classList.add('is-sweeping');

      this.els.nextQBtn.classList.remove('hidden');
    }

    /** 3 支箭用盡未命中：溫和揭示正確成語後推進 */
    handleQuestionFailed(question) {
      this.history.push({
        idiom: question.fullIdiom,
        hint: getIdiomMeaning(question),
        hit: false
      });

      if (question.prompt.includes('【？】')) {
        const filled = escapeHtml(question.prompt).replace(
          /【？】/g,
          `<span class="q-filled">${escapeHtml(question.answer)}</span>`
        );
        this.els.qPrompt.innerHTML = filled;
      } else {
        this.els.qPrompt.innerHTML = `<span class="q-filled">${escapeHtml(question.fullIdiom)}</span>`;
        this.els.qPrompt.classList.remove('is-long');
      }

      this.showToast(`箭矢用盡！正確答案為「${question.fullIdiom}」`, 1800);
      this.els.nextQBtn.classList.remove('hidden');
    }

    advanceQuestion() {
      this.currentIndex += 1;
      if (this.currentIndex >= this.roundQuestions.length) {
        this.showResultScreen();
      } else {
        this.loadCurrentQuestion();
      }
    }

    /**
     * 全場通關／結算三段式動畫（答對 ≥ 3/5 題通關，總時長 ~2.5s）：
     *   0.0s–0.8s：sprite_lantern_lit.png 由下方亮起升至卷軸左側，背景綻放慶祝煙花。
     *   0.8s–1.4s：sprite_scroll_panel.png 卷軸展開，總分由 0 動態滾動至最終得分。
     *   1.4s–2.0s：朱紅「通關」方印從 scale(2.2) 猛力蓋落卷軸，伴隨 120ms 震動、印泥粒子與鼓聲。
     */
    showResultScreen() {
      this.clearVictoryTimers();
      const passed = this.correctCount >= 3;
      const timestamp = formatTimestamp(new Date());

      this.saveLeaderboardEntry({
        group: this.selectedGroup,
        score: this.score,
        correct: this.correctCount,
        total: this.roundQuestions.length,
        passed,
        timestamp
      });

      this.els.hud.classList.add('hidden');
      this.els.resultScreen.classList.remove('hidden');

      // 重置所有進場動畫狀態
      this.els.victoryLantern.classList.remove('is-risen');
      this.els.resultScroll.classList.remove('is-unfurled');
      this.els.victorySeal.classList.remove('is-stamped');
      this.els.victorySeal.classList.toggle('hidden', !passed);
      this.els.encourageBadge.classList.toggle('hidden', passed);

      this.els.resultRibbonText.textContent = passed ? '投壺通關！' : '再接再厲！';
      this.els.resultScoreNum.textContent = '0';
      this.els.resultAccuracyText.textContent = `答對 ${this.correctCount}/${this.roundQuestions.length} 題`;
      this.els.resultTimestamp.textContent = timestamp;
      this.els.resultGroupTag.textContent = this.selectedGroup === 'junior' ? '初級組' : '進階組';

      // 填充本局成語複習清單
      this.els.resultReviewList.innerHTML = this.history.map((item) => `
        <li class="review-item" title="${escapeHtml(item.hint)}">
          <span class="review-status ${item.hit ? 'review-status--hit' : 'review-status--miss'}">${item.hit ? '✓' : '✕'}</span>
          <span class="review-idiom">${escapeHtml(item.idiom)}</span>
          <span class="review-meaning">${escapeHtml(item.hint)}</span>
        </li>
      `).join('');

      // 強制 reflow 讓 CSS transition 從初始狀態啟動
      void this.els.resultScroll.offsetWidth;

      if (passed) {
        this.engine.setMode('victory');
        // 0.0s–0.8s：元宵花燈由下方亮起升至卷軸左側 + 背景綻放慶祝煙花
        this.els.victoryLantern.classList.remove('hidden');
        this.victoryTimers.push(setTimeout(() => {
          this.els.victoryLantern.classList.add('is-risen');
          this.engine.burstVictoryFireworks();
        }, 40));

        // 0.8s–1.4s：卷軸展開 + 總分由 0 動態滾動至最終得分
        this.victoryTimers.push(setTimeout(() => {
          this.audio.playScrollOpen();
          this.els.resultScroll.classList.add('is-unfurled');
          this.animateScoreRoll(this.score, 620);
        }, 800));

        // 1.4s–2.0s：朱紅「通關」方印從 scale(2.2) 猛力蓋落 + 120ms 震動 + 印泥粒子 + 鼓聲
        this.victoryTimers.push(setTimeout(() => {
          this.els.victorySeal.classList.add('is-stamped');
          this.victoryTimers.push(setTimeout(() => {
            this.audio.playSealDrum();
            this.engine.triggerSealInkBurst();
            this.els.stage.classList.remove('is-shaking');
            void this.els.stage.offsetWidth;
            this.els.stage.classList.add('is-shaking');
          }, 150));
        }, 1420));
      } else {
        // 未達 3 題：直接展開鼓勵卷軸並滾動總分
        this.engine.setMode('title');
        this.els.victoryLantern.classList.add('hidden');
        this.victoryTimers.push(setTimeout(() => {
          this.audio.playScrollOpen();
          this.els.resultScroll.classList.add('is-unfurled');
          this.animateScoreRoll(this.score, 580);
        }, 120));
      }
    }

    animateScoreRoll(targetScore, durationMs) {
      if (targetScore <= 0) {
        this.els.resultScoreNum.textContent = '0';
        return;
      }
      const startAt = performance.now();
      let lastTickStep = -1;
      const step = (now) => {
        const progress = Math.min(1, (now - startAt) / durationMs);
        const eased = 1 - Math.pow(1 - progress, 3);
        const val = Math.round(targetScore * eased);
        this.els.resultScoreNum.textContent = String(val);

        const tickStep = Math.floor(progress * 8);
        if (tickStep > lastTickStep && progress < 1) {
          lastTickStep = tickStep;
          this.audio.playScoreTick();
        }
        if (progress < 1) {
          requestAnimationFrame(step);
        }
      };
      requestAnimationFrame(step);
    }

    /* ================= 本機排行榜存取 ================= */
    loadLeaderboard() {
      try {
        const raw = global.localStorage.getItem(LB_STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
      } catch (_) {
        return [];
      }
    }

    saveLeaderboardEntry(entry) {
      const list = this.loadLeaderboard();
      list.push(entry);
      // 每組最多保留前 10 筆最佳成績
      const keep = [];
      ['junior', 'senior'].forEach((grp) => {
        const sub = list
          .filter((x) => x.group === grp)
          .sort((a, b) => b.score - a.score || b.correct - a.correct)
          .slice(0, 10);
        keep.push(...sub);
      });
      try {
        global.localStorage.setItem(LB_STORAGE_KEY, JSON.stringify(keep));
      } catch (_) {}
    }

    renderLeaderboard() {
      this.els.lbTabJunior.classList.toggle('is-active', this.lbActiveGroup === 'junior');
      this.els.lbTabJunior.setAttribute('aria-selected', String(this.lbActiveGroup === 'junior'));
      this.els.lbTabSenior.classList.toggle('is-active', this.lbActiveGroup === 'senior');
      this.els.lbTabSenior.setAttribute('aria-selected', String(this.lbActiveGroup === 'senior'));

      const rows = this.loadLeaderboard()
        .filter((x) => x.group === this.lbActiveGroup)
        .sort((a, b) => b.score - a.score || b.correct - a.correct);

      if (rows.length === 0) {
        this.els.lbListWrap.innerHTML = '<div class="lb-empty">暫無本組挑戰紀錄，快開始第一局成語投壺吧！</div>';
        return;
      }

      this.els.lbListWrap.innerHTML = `
        <table class="lb-table">
          <thead>
            <tr>
              <th>名次</th>
              <th>得分</th>
              <th>命中題數</th>
              <th>通關狀態</th>
              <th>完成時間</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map((r, i) => `
              <tr>
                <td><span class="lb-rank-badge ${i < 3 ? `lb-rank-badge--${i + 1}` : ''}">${i + 1}</span></td>
                <td><strong>${r.score}</strong></td>
                <td>${r.correct}/${r.total}</td>
                <td>${r.passed ? '🏮 通關' : '再接再厲'}</td>
                <td>${escapeHtml(r.timestamp)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      `;
    }
  }

  global.addEventListener('DOMContentLoaded', () => {
    global.__touhuApp = new TouhuApp();
  });
})(window);
