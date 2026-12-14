/**
 * 成語題庫載入與隨機抽題模組
 * 優先從 data/questions.json 載入 28 題題庫（並附內置備援以支援離線 file:// 開啟）。
 * 每局固定抽取 5 題，並確保至少包含 3 種不同題型、每題 3 個銅壺選項隨機排列。
 */
(function (global) {
  'use strict';

  const FALLBACK_BANK = {
    junior: [
      { type: 'fill_char', tag: '缺字填空', prompt: '畫龍點【？】', hint: '比喻寫文章或說話時，在關鍵處加上精闢語句，使內容更生動。', answer: '睛', options: ['睛', '晴', '精'], fullIdiom: '畫龍點睛' },
      { type: 'fill_char', tag: '缺字填空', prompt: '雪中送【？】', hint: '比喻在別人最困難的時候給予及時的幫助。', answer: '炭', options: ['炭', '碳', '灰'], fullIdiom: '雪中送炭' },
      { type: 'fill_char', tag: '缺字填空', prompt: '守株待【？】', hint: '比喻妄想不勞而獲，或死守狹隘經驗不知變通。', answer: '兔', options: ['兔', '免', '鹿'], fullIdiom: '守株待兔' },
      { type: 'fill_char', tag: '缺字填空', prompt: '張冠李【？】', hint: '比喻弄錯了對象或事實。', answer: '戴', options: ['戴', '帶', '載'], fullIdiom: '張冠李戴' },
      { type: 'fill_char', tag: '缺字填空', prompt: '掩耳盜【？】', hint: '比喻自己欺騙自己，以為瞞得過別人。', answer: '鈴', options: ['鈴', '零', '靈'], fullIdiom: '掩耳盜鈴' },
      { type: 'meaning_to_idiom', tag: '釋義配對', prompt: '比喻做了多餘的事，不但無益反而弄巧反拙。', hint: '選出符合此釋義的成語', answer: '畫蛇添足', options: ['畫蛇添足', '錦上添花', '如虎添翼'], fullIdiom: '畫蛇添足' },
      { type: 'meaning_to_idiom', tag: '釋義配對', prompt: '比喻出了差錯後及時設法補救，還不算太晚。', hint: '選出符合此釋義的成語', answer: '亡羊補牢', options: ['亡羊補牢', '守株待兔', '葉公好龍'], fullIdiom: '亡羊補牢' },
      { type: 'meaning_to_idiom', tag: '釋義配對', prompt: '比喻見識狹隘短淺的人。', hint: '選出符合此釋義的成語', answer: '井底之蛙', options: ['井底之蛙', '對牛彈琴', '狐假虎威'], fullIdiom: '井底之蛙' },
      { type: 'context_cloze', tag: '語境填充', prompt: '幸好她在比賽前反覆練習，上場時早已【？】，表現十分淡定。', hint: '選出最切合語境的成語', answer: '胸有成竹', options: ['胸有成竹', '手忙腳亂', '半途而廢'], fullIdiom: '胸有成竹' },
      { type: 'context_cloze', tag: '語境填充', prompt: '這件事的調查報告終於公開，一切真相【？】，再無疑問。', hint: '選出最切合語境的成語', answer: '水落石出', options: ['水落石出', '石沉大海', '捕風捉影'], fullIdiom: '水落石出' },
      { type: 'context_cloze', tag: '語境填充', prompt: '他只憑空想像美食來安慰飢餓的自己，簡直是【？】。', hint: '選出最切合語境的成語', answer: '望梅止渴', options: ['望梅止渴', '對牛彈琴', '飲水思源'], fullIdiom: '望梅止渴' },
      { type: 'syn_ant', tag: '反義配對', prompt: '選出「半途而廢」的【反義】成語', hint: '意思相反：有始有終、堅持到底', answer: '持之以恆', options: ['持之以恆', '功虧一簣', '虎頭蛇尾'], fullIdiom: '持之以恆' },
      { type: 'syn_ant', tag: '反義配對', prompt: '選出「雪中送炭」的【反義】成語', hint: '意思相反：趁人危難時加害', answer: '落井下石', options: ['落井下石', '拔刀相助', '守望相助'], fullIdiom: '落井下石' },
      { type: 'syn_ant', tag: '近義配對', prompt: '選出「一舉兩得」的【近義】成語', hint: '意思相近：做一件事獲得兩種好處', answer: '一石二鳥', options: ['一石二鳥', '得不償失', '因小失大'], fullIdiom: '一石二鳥' }
    ],
    senior: [
      { type: 'fill_char', tag: '缺字填空', prompt: '破釜沉【？】', hint: '比喻下定決心，不留退路，誓死拚搏到底。', answer: '舟', options: ['舟', '州', '洲'], fullIdiom: '破釜沉舟' },
      { type: 'fill_char', tag: '缺字填空', prompt: '趨之若【？】', hint: '形容許多人爭先恐後地追逐某種事物。', answer: '鶩', options: ['鶩', '驚', '霧'], fullIdiom: '趨之若鶩' },
      { type: 'fill_char', tag: '缺字填空', prompt: '未雨綢【？】', hint: '比喻趁著事情尚未發生前，先做好防備工作。', answer: '繆', options: ['繆', '謬', '膠'], fullIdiom: '未雨綢繆' },
      { type: 'fill_char', tag: '缺字填空', prompt: '按圖索【？】', hint: '比喻拘泥於成規去辦事，不知靈活變通。', answer: '驥', options: ['驥', '翼', '冀'], fullIdiom: '按圖索驥' },
      { type: 'fill_char', tag: '缺字填空', prompt: '買櫝還【？】', hint: '比喻沒有眼光，只看重外表而捨棄真正有價值的東西。', answer: '珠', options: ['珠', '朱', '株'], fullIdiom: '買櫝還珠' },
      { type: 'meaning_to_idiom', tag: '釋義配對', prompt: '形容讀書非常勤奮刻苦，反覆翻閱至書簡繩索斷裂。', hint: '選出符合此釋義的成語', answer: '韋編三絕', options: ['韋編三絕', '洛陽紙貴', '汗牛充棟'], fullIdiom: '韋編三絕' },
      { type: 'meaning_to_idiom', tag: '釋義配對', prompt: '比喻行動和目的完全相反。', hint: '選出符合此釋義的成語', answer: '南轅北轍', options: ['南轅北轍', '運籌帷幄', '管中窺豹'], fullIdiom: '南轅北轍' },
      { type: 'meaning_to_idiom', tag: '釋義配對', prompt: '比喻事先採取預防措施，消除可能發生的禍患。', hint: '選出符合此釋義的成語', answer: '曲突徙薪', options: ['曲突徙薪', '釜底抽薪', '杯水車薪'], fullIdiom: '曲突徙薪' },
      { type: 'context_cloze', tag: '語境填充', prompt: '這篇文章寫得平淡乏味、毫無新意，讀起來簡直【？】。', hint: '選出最切合語境的成語', answer: '味同嚼蠟', options: ['味同嚼蠟', '耐人尋味', '引人入勝'], fullIdiom: '味同嚼蠟' },
      { type: 'context_cloze', tag: '語境填充', prompt: '他同時應付學業與多個學會職務，近來已顯得【？】，分身乏術。', hint: '選出最切合語境的成語', answer: '捉襟見肘', options: ['捉襟見肘', '游刃有餘', '得心應手'], fullIdiom: '捉襟見肘' },
      { type: 'context_cloze', tag: '語境填充', prompt: '只看這幾頁筆記就斷定整本書的水平，未免太【？】了。', hint: '選出最切合語境的成語', answer: '管中窺豹', options: ['管中窺豹', '高瞻遠矚', '一目了然'], fullIdiom: '管中窺豹' },
      { type: 'syn_ant', tag: '近義配對', prompt: '選出「運籌帷幄」的【近義】成語', hint: '意思相近：善於策劃謀略', answer: '足智多謀', options: ['足智多謀', '束手無策', '舉棋不定'], fullIdiom: '足智多謀' },
      { type: 'syn_ant', tag: '反義配對', prompt: '選出「未雨綢繆」的【反義】成語', hint: '意思相反：事到臨頭才倉促應對', answer: '臨渴掘井', options: ['臨渴掘井', '防微杜漸', '居安思危'], fullIdiom: '臨渴掘井' },
      { type: 'syn_ant', tag: '近義配對', prompt: '選出「買櫝還珠」的【近義】成語', hint: '意思相近：輕重主次顛倒', answer: '本末倒置', options: ['本末倒置', '慧眼識珠', '明察秋毫'], fullIdiom: '本末倒置' }
    ]
  };

  function shuffleArray(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  class QuestionBank {
    constructor() {
      this.data = FALLBACK_BANK;
      this.loaded = false;
    }

    async load() {
      if (this.loaded) return this.data;
      try {
        const res = await fetch('./data/questions.json', { cache: 'no-cache' });
        if (res.ok) {
          const json = await res.json();
          if (json && Array.isArray(json.junior) && Array.isArray(json.senior)) {
            this.data = json;
          }
        }
      } catch (_) {
        // 使用內置完整題庫備援
      }
      this.loaded = true;
      return this.data;
    }

    /**
     * 抽取一局 5 題，保證至少包含 3 種不同題型（優先涵蓋全部 4 種題型），
     * 並將每題 3 個銅壺選項隨機打亂。
     */
    drawRound(group = 'junior', total = 5) {
      const pool = (this.data[group] || this.data.junior).map((q, idx) => ({
        ...q,
        _id: `${group}_${idx}`
      }));

      // 依題型分組
      const byType = new Map();
      for (const q of pool) {
        if (!byType.has(q.type)) byType.set(q.type, []);
        byType.get(q.type).push(q);
      }

      const types = shuffleArray(Array.from(byType.keys()));
      const selected = [];
      const usedIds = new Set();

      // 先從每個題型各隨機抽 1 題（確保 ≥3 種，實際涵蓋 4 種不同題型）
      for (const t of types) {
        if (selected.length >= total) break;
        const candidates = shuffleArray(byType.get(t));
        if (candidates.length > 0) {
          const pick = candidates[0];
          selected.push(pick);
          usedIds.add(pick._id);
        }
      }

      // 補足餘下題目
      const remaining = shuffleArray(pool.filter((q) => !usedIds.has(q._id)));
      while (selected.length < total && remaining.length > 0) {
        const pick = remaining.pop();
        selected.push(pick);
        usedIds.add(pick._id);
      }

      // 隨機排列出題順序，並隨機排列 3 個銅壺選項
      return shuffleArray(selected).map((q) => ({
        ...q,
        shuffledOptions: shuffleArray(q.options)
      }));
    }
  }

  global.TouhuQuestions = QuestionBank;
})(window);
