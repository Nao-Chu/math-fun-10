(function () {
  'use strict';

  var core = window.MathCore;

  var safeStorage = (function () {
    try {
      var k = '__mathfun_test__';
      window.localStorage.setItem(k, '1');
      window.localStorage.removeItem(k);
      return window.localStorage;
    } catch (err) {
      return null;
    }
  })();

  var root = core.loadRoot(safeStorage);
  var profile = null;
  var sound = new window.SoundEngine();
  sound.enabled = true;

  function $(id) {
    return document.getElementById(id);
  }

  var els = {
    screens: document.querySelectorAll('.screen'),
    // 登录
    usernameInput: $('usernameInput'),
    loginError: $('loginError'),
    avatarPicker: $('avatarPicker'),
    loginBtn: $('loginBtn'),
    localAccounts: $('localAccounts'),
    // 首页
    profileChip: $('profileChip'),
    homeAvatar: $('homeAvatar'),
    homeName: $('homeName'),
    homeLevel: $('homeLevel'),
    homeSubtitle: $('homeSubtitle'),
    soundToggle: $('soundToggle'),
    todayFraction: $('todayFraction'),
    goalFill: $('goalFill'),
    todayMeta: $('todayMeta'),
    goalDone: $('goalDone'),
    recordLine: $('recordLine'),
    startBtn: $('startBtn'),
    challengeBtn: $('challengeBtn'),
    challengeBest: $('challengeBest'),
    reviewBtn: $('reviewBtn'),
    reviewCount: $('reviewCount'),
    levelEasyBtn: $('levelEasyBtn'),
    levelFullBtn: $('levelFullBtn'),
    calendarBtn: $('calendarBtn'),
    leaderBtn: $('leaderBtn'),
    statsBtn: $('statsBtn'),
    // 答题
    quitBtn: $('quitBtn'),
    quizProgress: $('quizProgress'),
    quizTimer: $('quizTimer'),
    dots: $('dots'),
    challengeInfo: $('challengeInfo'),
    challengeScore: $('challengeScore'),
    challengeAnswered: $('challengeAnswered'),
    questionCard: $('questionCard'),
    questionMode: $('questionMode'),
    questionText: $('questionText'),
    feedback: $('feedback'),
    keypad: $('keypad'),
    inputSwitch: $('inputSwitch'),
    modeKeypadBtn: $('modeKeypadBtn'),
    modeHandBtn: $('modeHandBtn'),
    handpad: $('handpad'),
    handCanvas: $('handCanvas'),
    handPreview: $('handPreview'),
    handHint: $('handHint'),
    handClear: $('handClear'),
    handSubmit: $('handSubmit'),
    // 语音答题
    modeVoiceBtn: $('modeVoiceBtn'),
    voicepad: $('voicepad'),
    voiceTranscript: $('voiceTranscript'),
    voicePreview: $('voicePreview'),
    voiceHint: $('voiceHint'),
    voiceRetry: $('voiceRetry'),
    voiceOfflineBtn: $('voiceOfflineBtn'),
    // 一轮结束
    stars: $('stars'),
    roundTitle: $('roundTitle'),
    roundSummary: $('roundSummary'),
    speedBadge: $('speedBadge'),
    levelUpLine: $('levelUpLine'),
    againBtn: $('againBtn'),
    homeBtn: $('homeBtn'),
    // 挑战结束
    challengeTitle: $('challengeTitle'),
    challengeScoreBig: $('challengeScoreBig'),
    challengeSummary: $('challengeSummary'),
    challengeRecord: $('challengeRecord'),
    challengeXpText: $('challengeXpText'),
    challengeLevelName: $('challengeLevelName'),
    challengeLevelFill: $('challengeLevelFill'),
    challengeLevelNext: $('challengeLevelNext'),
    challengeLevelUp: $('challengeLevelUp'),
    challengeAgainBtn: $('challengeAgainBtn'),
    challengeHomeBtn: $('challengeHomeBtn'),
    // 记录
    statsBackBtn: $('statsBackBtn'),
    statsList: $('statsList'),
    wrongBookCount: $('wrongBookCount'),
    wrongList: $('wrongList'),
    bestCard: $('bestCard'),
    // 日历
    calendarBackBtn: $('calendarBackBtn'),
    calPrev: $('calPrev'),
    calNext: $('calNext'),
    calTitle: $('calTitle'),
    calendarGrid: $('calendarGrid'),
    calendarDetail: $('calendarDetail'),
    // 排行榜
    leaderBackBtn: $('leaderBackBtn'),
    levelAvatar: $('levelAvatar'),
    levelName: $('levelName'),
    levelTitle: $('levelTitle'),
    levelXp: $('levelXp'),
    levelFill: $('levelFill'),
    levelNext: $('levelNext'),
    levelChallenge: $('levelChallenge'),
    switchUserBtn: $('switchUserBtn'),
    bestLine: $('bestLine'),
    leaderList: $('leaderList'),
    // 庆祝
    celebrate: $('celebrate'),
    celebrateText: $('celebrateText'),
    celebrateBtn: $('celebrateBtn'),
    confetti: $('confetti')
  };

  var session = null;
  var locked = false;
  var advanceTimer = null;
  var tickTimer = null;
  var questionShownAt = 0;
  var loginAvatar = core.defaultAvatar('');
  var calYear = 0;
  var calMonth = 0;
  var calSelected = '';
  var handNet = new window.Handwrite.DigitNet();
  var handpad = null;
  var voicepad = null;
  var offlineVoice = null;
  var voiceEngine = null;
  var voiceWatchdog = null;
  var voiceHeard = false;
  var VOICE_ENGINE_KEY = 'mathfun10.voice.engine';

  var PRAISE = ['哇塞，太棒啦！', '哇塞，答对啦！', '好厉害呀！', '真聪明呀！', '绝啦，完美！', '哇塞，答得漂亮！'];
  var PRAISE_CLIPS = ['praise_1', 'praise_2', 'praise_3', 'praise_4', 'praise_5', 'praise_6'];
  var WRONG_VOICE = ['再想想呀，答案是', '差一点点，答案是', '没关系呀，答案是'];
  var WRONG_CLIPS = ['wrong_1', 'wrong_2', 'wrong_3'];
  var CONFETTI_COLORS = ['#FF7A59', '#FFC93C', '#2EC4B6', '#7C5CFF', '#FF5C8A', '#4EA8FF'];

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function todayKey() {
    return core.todayKey();
  }

  function dayStats() {
    return core.ensureDay(profile, todayKey());
  }

  function save() {
    core.saveRoot(safeStorage, root);
  }

  function showScreen(name) {
    for (var i = 0; i < els.screens.length; i++) {
      els.screens[i].classList.remove('active');
    }
    $('screen-' + name).classList.add('active');
    window.scrollTo(0, 0);
  }

  function formatSeconds(seconds) {
    return core.formatClock(Math.max(0, seconds) * 1000);
  }

  // ---------- 登录 / 切换用户 ----------

  function buildAvatarPicker() {
    els.avatarPicker.innerHTML = '';
    core.AVATARS.forEach(function (avatar) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'avatar-option' + (avatar === loginAvatar ? ' selected' : '');
      btn.textContent = avatar;
      btn.setAttribute('aria-label', '头像 ' + avatar);
      btn.addEventListener('click', function () {
        loginAvatar = avatar;
        buildAvatarPicker();
        sound.click();
      });
      els.avatarPicker.appendChild(btn);
    });
  }

  function renderLocalAccounts() {
    els.localAccounts.innerHTML = '';
    var names = Object.keys(root.users);
    if (!names.length) return;

    var title = document.createElement('p');
    title.className = 'local-title';
    title.textContent = '本地已有账号，点一下就进入：';

    var list = document.createElement('div');
    list.className = 'local-list';

    names
      .sort(function (a, b) {
        return (root.users[b].xp || 0) - (root.users[a].xp || 0);
      })
      .forEach(function (name) {
        var p = root.users[name];
        var info = core.levelInfo(p.xp);
        var chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'account-chip';
        var avatar = document.createElement('span');
        avatar.className = 'chip-avatar';
        avatar.textContent = p.avatar;
        var label = document.createElement('span');
        label.textContent = name;
        var level = document.createElement('span');
        level.className = 'chip-level';
        level.textContent = 'Lv.' + info.level;
        chip.appendChild(avatar);
        chip.appendChild(label);
        chip.appendChild(level);
        chip.addEventListener('click', function () {
          doLogin(name, p.avatar);
        });
        list.appendChild(chip);
      });

    els.localAccounts.appendChild(title);
    els.localAccounts.appendChild(list);
  }

  function renderLogin() {
    els.usernameInput.value = '';
    els.loginError.hidden = true;
    els.usernameInput.classList.remove('error');
    loginAvatar = core.defaultAvatar('');
    buildAvatarPicker();
    renderLocalAccounts();
  }

  function normalizeInputMode() {
    if (profile && profile.inputMode === 'voice' && !voiceSupported()) {
      profile.inputMode = 'keypad';
      save();
    }
  }

  function doLogin(name, avatar) {
    var res = core.loginUser(root, name, avatar || loginAvatar);
    if (!res.ok) {
      loginFailed();
      return;
    }
    profile = res.profile;
    normalizeInputMode();
    root.currentUser = res.username;
    sound.enabled = profile.soundOn;
    save();
    renderHome();
    showScreen('home');
    sound.click();
    if (profile.soundOn) {
      sound.startMusic();
      sound.preloadVoice();
      sound.saySequence(['welcome'], '嗨，欢迎回来！');
    }
    ensureHandModel();
  }

  function loginFailed() {
    els.loginError.hidden = false;
    els.usernameInput.classList.add('error');
    setTimeout(function () {
      els.usernameInput.classList.remove('error');
    }, 450);
  }

  function attemptLogin() {
    var name = core.normalizeUsername(els.usernameInput.value);
    if (!name) {
      loginFailed();
      return;
    }
    doLogin(name, loginAvatar);
  }

  function logout() {
    root.currentUser = '';
    profile = null;
    sound.stopMusic();
    sound.cancelSpeech();
    save();
    renderLogin();
    showScreen('login');
  }

  // ---------- 首页 ----------

  function renderHome() {
    if (!profile) return;
    var day = dayStats();
    var goal = profile.dailyGoal || core.DAILY_GOAL;
    var level = core.levelInfo(profile.xp);

    els.homeAvatar.textContent = profile.avatar;
    els.homeName.textContent = root.currentUser;
    els.homeLevel.textContent = 'Lv.' + level.level + ' ' + level.title;
    applyDifficulty();

    els.todayFraction.textContent = day.questions + ' / ' + goal + ' 道';
    var pct = goal > 0 ? Math.min(100, (day.questions / goal) * 100) : 0;
    els.goalFill.style.width = pct + '%';
    els.todayMeta.textContent =
      '今天练了 ' + day.rounds + ' 次 · ' + day.questions + ' 道 · 用时 ' + formatSeconds(day.seconds);

    var done = day.questions >= goal;
    els.goalDone.hidden = !done;
    els.goalFill.classList.toggle('complete', done);

    var wrongCount = profile.wrongBook.length;
    els.reviewCount.textContent = wrongCount ? wrongCount + ' 道待消灭' : '还没有错题';
    els.reviewBtn.disabled = wrongCount === 0;

    els.challengeBest.textContent = profile.challenge.bestScore
      ? '最佳 ' + profile.challenge.bestScore + ' 题 · 60 秒'
      : '60 秒 · 看看你有多快';

    els.soundToggle.textContent = profile.soundOn ? '🔊' : '🔇';
    els.soundToggle.setAttribute('aria-label', profile.soundOn ? '关闭声音' : '打开声音');

    if (profile.best) {
      els.recordLine.hidden = false;
      els.recordLine.textContent =
        '⚡ 最快全对纪录：平均 ' + (profile.best.avgMs / 1000).toFixed(1) + ' 秒/题';
    } else {
      els.recordLine.hidden = true;
    }
  }

  // ---------- 答题 ----------

  function buildKeypad() {
    var frag = document.createDocumentFragment();
    var order = [];
    for (var n = 1; n <= 18; n++) order.push(n);
    order.push(0);
    order.forEach(function (value) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'key' + (value === 0 ? ' key-zero' : '');
      btn.textContent = String(value);
      btn.dataset.value = String(value);
      btn.addEventListener('click', createAnswerHandler(value, btn));
      frag.appendChild(btn);
    });
    els.keypad.appendChild(frag);
  }

  function createAnswerHandler(value, btn) {
    return function () {
      handleAnswer(value, btn);
    };
  }

  function findKey(value) {
    var keys = els.keypad.querySelectorAll('.key');
    for (var i = 0; i < keys.length; i++) {
      if (keys[i].dataset.value === String(value)) return keys[i];
    }
    return null;
  }

  function setPadEnabled(enabled) {
    var keys = els.keypad.querySelectorAll('.key');
    for (var i = 0; i < keys.length; i++) {
      keys[i].disabled = !enabled;
      if (enabled) keys[i].classList.remove('right', 'wrong', 'hint');
    }
  }

  // ---------- 难度 ----------

  function currentDifficulty() {
    return profile && profile.difficulty === 'full' ? 'full' : 'easy';
  }

  function applyDifficulty() {
    var full = currentDifficulty() === 'full';
    els.levelEasyBtn.classList.toggle('active', !full);
    els.levelFullBtn.classList.toggle('active', full);
    els.levelEasyBtn.setAttribute('aria-pressed', String(!full));
    els.levelFullBtn.setAttribute('aria-pressed', String(full));
    els.homeSubtitle.textContent = full
      ? '20 以内加减法 · 每天闯关 100 道'
      : '10 以内加减法 · 每天闯关 100 道';
  }

  function setDifficulty(diff) {
    if (!profile) return;
    diff = diff === 'full' ? 'full' : 'easy';
    if (diff !== currentDifficulty()) {
      profile.difficulty = diff;
      save();
      sound.click();
    }
    applyDifficulty();
  }

  // ---------- 输入方式 ----------

  function currentInputMode() {
    if (!profile) return 'keypad';
    if (profile.inputMode === 'hand') return 'hand';
    if (profile.inputMode === 'voice' && voiceSupported()) return 'voice';
    return 'keypad';
  }

  function webVoiceSupported() {
    return !!(window.MathVoice && window.MathVoice.VoicePad.supported());
  }

  function offlineVoiceSupported() {
    return !!(window.MathOfflineVoice && window.MathOfflineVoice.supported());
  }

  function voiceSupported() {
    return webVoiceSupported() || offlineVoiceSupported();
  }

  function savedVoiceEngine() {
    try {
      return window.localStorage.getItem(VOICE_ENGINE_KEY);
    } catch (err) {
      return null;
    }
  }

  function rememberVoiceEngine(engine) {
    try {
      window.localStorage.setItem(VOICE_ENGINE_KEY, engine);
    } catch (err) {}
  }

  function preferredVoiceEngine() {
    if (savedVoiceEngine() === 'offline' && offlineVoiceSupported()) return 'offline';
    if (webVoiceSupported()) return 'web';
    return offlineVoiceSupported() ? 'offline' : null;
  }

  function offlineModelDownloaded() {
    try {
      return window.localStorage.getItem('mathfun10.voice.modelReady') === '1';
    } catch (err) {
      return false;
    }
  }

  function ensureHandModel() {
    if (handNet.ready) return;
    handNet.load('assets/model/digits.json').then(function () {
      if (handNet.ready) {
        if (handpad) handpad.resize();
        return;
      }
      if (profile && profile.inputMode === 'hand') {
        profile.inputMode = 'keypad';
        save();
        applyInputMode('keypad');
        if (session && !locked) els.feedback.textContent = '手写暂时连不上，先用按键吧';
      }
    });
  }

  function applyInputMode(mode) {
    var hand = mode === 'hand';
    var voice = mode === 'voice';
    els.keypad.hidden = hand || voice;
    els.handpad.hidden = !hand;
    els.voicepad.hidden = !voice;
    els.modeKeypadBtn.classList.toggle('active', !hand && !voice);
    els.modeHandBtn.classList.toggle('active', hand);
    els.modeVoiceBtn.classList.toggle('active', voice);
    els.modeKeypadBtn.setAttribute('aria-pressed', String(!hand && !voice));
    els.modeHandBtn.setAttribute('aria-pressed', String(hand));
    els.modeVoiceBtn.setAttribute('aria-pressed', String(voice));
    if (hand) {
      ensureHandModel();
      handpad.resize();
      handpad.setEnabled(!locked);
    } else {
      handpad.setEnabled(false);
    }
    if (voice) {
      // 语音识别时停掉背景音乐，避免麦克风把 BGM 当成人声
      sound.stopMusic();
      if (locked) voiceStop();
      else startVoice();
    } else {
      voiceStop();
      if (session && profile && profile.soundOn) sound.startMusic();
    }
  }

  function setInputMode(mode) {
    if (!profile) return;
    if (mode === 'voice' && !voiceSupported()) {
      els.feedback.textContent = '这个浏览器不支持语音，先用按键吧';
      return;
    }
    mode = mode === 'hand' ? 'hand' : mode === 'voice' ? 'voice' : 'keypad';
    if (mode !== currentInputMode()) {
      profile.inputMode = mode;
      save();
      sound.click();
    }
    applyInputMode(mode);
  }

  // ---------- 语音输入 ----------

  function setVoiceListening(on) {
    els.voicepad.classList.toggle('listening', on);
  }

  function ensureOfflineVoice() {
    if (offlineVoice) return offlineVoice;
    offlineVoice = new window.MathOfflineVoice.VoicePad({
      onAnswer: submitVoiceAnswer,
      onTranscript: renderVoiceTranscript,
      onState: function (state, info) {
        renderVoiceState(state, info, 'offline');
      }
    });
    window.__mathfunOfflineVoice = offlineVoice;
    return offlineVoice;
  }

  function startVoice() {
    if (!session || locked) return;
    var engine = preferredVoiceEngine();
    if (!engine) return;
    voiceStop();
    voiceEngine = engine;
    els.voicepad.classList.toggle('offline', engine === 'offline');
    els.voiceOfflineBtn.hidden = true;
    if (engine === 'offline') {
      els.voicePreview.textContent = '?';
      els.voiceTranscript.textContent = '正在准备离线语音…';
      ensureOfflineVoice().setEnabled(true);
    } else {
      voicepad.setEnabled(true);
    }
  }

  function voiceStop() {
    if (voicepad) voicepad.setEnabled(false);
    if (offlineVoice) offlineVoice.setEnabled(false);
    voiceEngine = null;
    clearTimeout(voiceWatchdog);
    setVoiceListening(false);
    els.voicepad.classList.remove('offline', 'loading');
  }

  function switchToOfflineVoice() {
    if (!session || locked || currentInputMode() !== 'voice' || !offlineVoiceSupported()) return false;
    rememberVoiceEngine('offline');
    startVoice();
    return true;
  }

  function fallbackToKeypad(hint, note, message) {
    if (profile && profile.inputMode === 'voice') {
      profile.inputMode = 'keypad';
      save();
    }
    applyInputMode('keypad');
    els.voiceHint.textContent = hint;
    els.voiceTranscript.textContent = note;
    if (message) els.feedback.textContent = message;
  }

  function armVoiceWatchdog() {
    clearTimeout(voiceWatchdog);
    voiceWatchdog = setTimeout(function () {
      if (!session || locked || currentInputMode() !== 'voice' || voiceHeard || voiceEngine !== 'web') return;
      if (offlineVoiceSupported()) {
        els.voiceHint.textContent = '网络语音没反应，可以改用离线语音';
        els.voiceTranscript.textContent = '点下面的「用离线语音」，第一次要下载语音包';
        els.voiceOfflineBtn.hidden = false;
      } else {
        els.voiceHint.textContent = '一直没识别到声音，浏览器语音服务可能连不上';
        els.voiceTranscript.textContent = '试试用 Edge 或 Safari 打开，或切回按键';
      }
    }, 7000);
  }

  function renderVoiceState(state, info, engine) {
    engine = engine || 'web';
    if (currentInputMode() !== 'voice') return;
    if (engine !== voiceEngine) return;
    if (state === 'loading') {
      setVoiceListening(false);
      els.voicepad.classList.add('loading');
      els.voiceHint.textContent = '正在准备离线语音，第一次约 44MB';
      els.voiceTranscript.textContent = offlineModelDownloaded()
        ? '请稍等，正在加载语音包'
        : '请稍等，正在下载语音包';
      return;
    }
    els.voicepad.classList.remove('loading');
    if (state === 'listening') {
      setVoiceListening(true);
      if (engine === 'offline') {
        els.voiceHint.textContent = '离线听写中，直接说出答案';
        els.voiceTranscript.textContent = '对着麦克风说出答案';
      } else {
        els.voiceHint.textContent = '我在听，说「七」或者「7」';
        if (!els.voicePreview.textContent || els.voicePreview.textContent === '?') {
          els.voiceTranscript.textContent = '对着麦克风说出答案';
        }
        armVoiceWatchdog();
      }
      return;
    }
    setVoiceListening(false);
    if (state === 'no-speech') {
      els.voiceHint.textContent = '没听到声音，靠近麦克风再说一次';
      return;
    }
    if (state === 'blocked') {
      fallbackToKeypad('麦克风没打开，先用按键吧', '需要允许麦克风权限', '麦克风没打开，先按键回答吧');
    } else if (state === 'service' || state === 'network') {
      if (engine === 'web' && offlineVoiceSupported()) {
        els.voiceHint.textContent = '网络语音连不上，切换到离线语音…';
        els.voiceTranscript.textContent = '第一次要等它下载语音包';
        switchToOfflineVoice();
        return;
      }
      fallbackToKeypad('语音暂时用不了，先按键吧', '语音服务连接不上', '语音暂时用不了，先按键回答吧');
    } else if (state === 'no-mic') {
      fallbackToKeypad('语音暂时用不了，先按键吧', '没有找到麦克风', '语音暂时用不了，先按键回答吧');
    } else if (state === 'error') {
      els.voiceHint.textContent = engine === 'offline'
        ? '离线语音没起来：' + (info || '再试一次')
        : '语音识别出错了，点「重新听」再试';
      els.voiceTranscript.textContent = '点「重新听」再试，或者切回按键';
      els.voiceRetry.hidden = false;
    } else if (state === 'idle') {
      els.voiceHint.textContent = locked ? '听到答案会自动提交' : '点「重新听」继续';
    }
  }

  function renderVoiceTranscript(text, isFinal) {
    voiceHeard = true;
    clearTimeout(voiceWatchdog);
    els.voiceTranscript.textContent = '听到：' + text;
    var value = window.MathVoice.parseAnswer(text);
    if (value !== null) els.voicePreview.textContent = String(value);
    if (isFinal) els.voiceHint.textContent = value !== null ? '听到答案啦' : '再说一遍试试';
  }

  function submitVoiceAnswer(value) {
    if (!session || locked) return;
    if (value < 0 || value > 18) return;
    voiceStop();
    handleAnswer(value, null);
  }

  // ---------- 手写输入 ----------

  function renderHandResult(result, status) {
    els.handpad.classList.toggle('has-ink', !!(handpad && handpad.strokes.length));
    if (!result) {
      els.handPreview.textContent = '?';
      els.handSubmit.disabled = true;
      els.handHint.textContent =
        status === 'too-many' ? '一次只写一个答案哦'
        : status === 'loading' ? '识别准备中…'
        : '写好后点确定';
      return;
    }
    els.handPreview.textContent = String(result.value);
    var valid = result.value >= 0 && result.value <= 18;
    els.handSubmit.disabled = !valid;
    if (!valid) els.handHint.textContent = '答案在 0~18 之间';
    else if (result.confidence >= 0.9) els.handHint.textContent = '认出来啦，点确定';
    else els.handHint.textContent = '不太确定，写清楚点更准';
  }

  function submitHandAnswer() {
    if (!session || locked || !handpad || !handpad.result) return;
    var value = handpad.result.value;
    if (value < 0 || value > 18) return;
    sound.click();
    handpad.setEnabled(false);
    handleAnswer(value, null);
  }

  function setQuizChrome(mode) {
    var isChallenge = mode === 'challenge';
    els.dots.hidden = isChallenge;
    els.challengeInfo.hidden = !isChallenge;
    els.quizTimer.classList.remove('low');
  }

  function startRound(mode) {
    if (!profile) return;
    var questions;
    if (mode === 'review') {
      questions = core.pickReviewQuestions(profile.wrongBook, core.ROUND_SIZE);
      if (!questions.length) {
        renderHome();
        showScreen('home');
        return;
      }
    } else {
      questions = core.generateRound(core.ROUND_SIZE, currentDifficulty());
    }
    beginSession(mode, questions);
  }

  function startChallenge() {
    if (!profile) return;
    beginSession('challenge', core.generateRound(core.CHALLENGE_MAX_QUESTIONS, currentDifficulty()));
  }

  function beginSession(mode, questions) {
    clearTimeout(advanceTimer);
    advanceTimer = null;
    stopTicker();

    var level = core.levelInfo(profile.xp);
    session = {
      mode: mode,
      questions: questions,
      index: 0,
      correct: 0,
      removedWrong: 0,
      totalMs: 0,
      results: new Array(questions.length),
      xpEarned: 0,
      startLevel: level.level,
      answered: 0,
      challengeEndsAt: mode === 'challenge' ? Date.now() + core.CHALLENGE_SECONDS * 1000 : 0
    };
    locked = false;

    els.quizTimer.textContent =
      mode === 'challenge'
        ? '⏳ ' + core.formatClock(core.CHALLENGE_SECONDS * 1000)
        : '⏱ 0:00';
    setQuizChrome(mode);
    showScreen('quiz');

    if (mode === 'challenge') {
      updateChallengeInfo();
    } else {
      buildDots();
    }
    renderQuestion();
  }

  function buildDots() {
    els.dots.innerHTML = '';
    session.results = new Array(session.questions.length);
    for (var i = 0; i < session.questions.length; i++) {
      var dot = document.createElement('span');
      dot.className = 'dot';
      els.dots.appendChild(dot);
    }
    updateDots();
  }

  function updateDots() {
    if (!session || session.mode === 'challenge') return;
    for (var i = 0; i < els.dots.children.length; i++) {
      var dot = els.dots.children[i];
      var result = session.results[i];
      dot.className = 'dot';
      if (result === 'correct') {
        dot.classList.add('correct');
      } else if (result === 'wrong') {
        dot.classList.add('wrong');
      } else if (i === session.index) {
        dot.classList.add('current');
      }
    }
  }

  function updateChallengeInfo() {
    if (!session || session.mode !== 'challenge') return;
    els.challengeScore.textContent = String(session.correct);
    els.challengeAnswered.textContent =
      '已答 ' + session.answered + ' / ' + core.CHALLENGE_MAX_QUESTIONS;
  }

  function renderQuestion() {
    var q = session.questions[session.index];
    if (session.mode === 'challenge') {
      els.quizProgress.textContent = '⚡ 限时挑战';
      els.questionMode.textContent = '⚡ 60 秒挑战';
      updateChallengeInfo();
    } else {
      els.quizProgress.textContent =
        '第 ' + (session.index + 1) + ' / ' + session.questions.length + ' 题';
      els.questionMode.textContent = session.mode === 'review' ? '📕 错题复习' : '🚀 闯关训练';
    }
    els.questionMode.classList.toggle('review', session.mode === 'review');
    els.questionText.textContent = q.a + ' ' + (q.op === '+' ? '+' : '−') + ' ' + q.b + ' = ?';
    els.feedback.textContent = '';
    els.questionCard.classList.remove('correct', 'wrong');
    updateDots();
    setPadEnabled(true);
    locked = false;
    handpad.clear();
    voiceHeard = false;
    clearTimeout(voiceWatchdog);
    els.voicePreview.textContent = '?';
    els.voiceTranscript.textContent = '对着麦克风说出答案';
    els.voiceHint.textContent = '听到答案会自动提交';
    els.voiceOfflineBtn.hidden = true;
    els.voicepad.classList.remove('loading');
    // 语音模式开听前停掉上一题的语音，避免麦克风把自己的播报当成答案
    if (currentInputMode() === 'voice') sound.cancelSpeech();
    applyInputMode(currentInputMode());
    questionShownAt = performance.now();
    startTicker();
  }

  function startTicker() {
    stopTicker();
    updateTimer();
    tickTimer = setInterval(updateTimer, 200);
  }

  function stopTicker() {
    if (tickTimer) {
      clearInterval(tickTimer);
      tickTimer = null;
    }
  }

  function updateTimer() {
    if (!session) return;
    if (session.mode === 'challenge') {
      var remain = Math.max(0, session.challengeEndsAt - Date.now());
      els.quizTimer.textContent = '⏳ ' + core.formatClock(remain);
      els.quizTimer.classList.toggle('low', remain <= 10000);
      if (remain <= 0) finishChallenge();
      return;
    }
    var current = locked ? 0 : Math.max(0, performance.now() - questionShownAt);
    els.quizTimer.textContent = '⏱ ' + core.formatClock(session.totalMs + current);
  }

  function handleAnswer(value, btn) {
    if (!session || locked) return;

    var q = session.questions[session.index];
    var correct = value === q.answer;
    var responseMs = Math.max(0, performance.now() - questionShownAt);

    locked = true;
    handpad.setEnabled(false);
    voiceStop();
    session.totalMs += responseMs;
    session.answered += 1;
    updateTimer();

    var day = dayStats();
    day.questions += 1;
    day.seconds = Math.round((day.seconds + responseMs / 1000) * 10) / 10;
    session.results[session.index] = correct ? 'correct' : 'wrong';

    if (correct) {
      day.correct += 1;
      session.correct += 1;
      if (session.mode === 'review') {
        var res = core.markReviewCorrect(profile.wrongBook, core.questionKey(q));
        if (res.removed) session.removedWrong += 1;
      }
      if (session.mode !== 'challenge') {
        profile.xp += core.XP_PER_CORRECT;
        session.xpEarned += core.XP_PER_CORRECT;
      }
      if (btn) btn.classList.add('right');
      els.questionCard.classList.add('correct');
      var pi = Math.floor(Math.random() * PRAISE.length);
      var praise = PRAISE[pi];
      els.feedback.textContent = praise + ' ⭐';
      sound.correct();
      sound.saySequence([PRAISE_CLIPS[pi]], praise);
      confettiBurst(session.mode === 'challenge' ? 5 : 8);
      updateDots();
      save();
      setPadEnabled(false);
      if (session.mode === 'challenge') {
        updateChallengeInfo();
        scheduleAdvance(240);
      } else {
        scheduleAdvance(800);
      }
    } else {
      day.wrong += 1;
      core.addWrong(profile.wrongBook, q);
      if (btn) btn.classList.add('wrong');
      var hint = findKey(q.answer);
      if (hint) hint.classList.add('hint');
      els.questionCard.classList.add('wrong');
      els.feedback.textContent = '再想想～ 正确答案是 ' + q.answer;
      sound.wrong();
      var wi = Math.floor(Math.random() * WRONG_VOICE.length);
      sound.saySequence(
        [WRONG_CLIPS[wi], 'num_' + q.answer],
        WRONG_VOICE[wi] + ' ' + q.answer + '。',
        130
      );
      updateDots();
      save();
      setPadEnabled(false);
      updateChallengeInfo();
      scheduleAdvance(session.mode === 'challenge' ? 900 : 2700);
    }
  }

  function scheduleAdvance(ms) {
    clearTimeout(advanceTimer);
    advanceTimer = setTimeout(function () {
      advanceTimer = null;
      if (!session) return;
      session.index += 1;
      if (session.mode === 'challenge') {
        if (session.index >= session.questions.length || Date.now() >= session.challengeEndsAt) {
          finishChallenge();
          return;
        }
        renderQuestion();
        return;
      }
      if (session.index >= session.questions.length) {
        endRound();
      } else {
        renderQuestion();
      }
    }, ms);
  }

  // ---------- 每日目标 ----------

  function checkGoalBonus() {
    if (!profile) return false;
    var day = dayStats();
    var goal = profile.dailyGoal || core.DAILY_GOAL;
    if (day.questions >= goal && profile.celebratedOn !== todayKey()) {
      profile.celebratedOn = todayKey();
      profile.xp += core.DAILY_GOAL_BONUS_XP;
      save();
      return true;
    }
    return false;
  }

  function showCelebration() {
    var day = dayStats();
    els.celebrateText.textContent =
      '今天完成 ' + day.questions + ' 道啦，又快又准！奖励 ' + core.DAILY_GOAL_BONUS_XP +
      ' XP，你是最棒的小勇士！';
    els.celebrate.hidden = false;
    confettiBurst(50);
    setTimeout(function () {
      sound.taskWin();
    }, 450);
    setTimeout(function () {
      sound.saySequence(['taskwin'], '哇塞～今日任务完成，你太棒啦！');
    }, 1000);
  }

  // ---------- 一轮结束 ----------

  function endRound() {
    stopTicker();
    var finished = session;
    session = null;
    locked = false;
    setPadEnabled(false);
    handpad.setEnabled(false);
    voiceStop();

    var day = dayStats();
    day.rounds += 1;

    var total = finished.questions.length;
    var correct = finished.correct;
    var ratio = total ? correct / total : 0;
    var totalMs = finished.totalMs;
    var avgMs = total ? totalMs / total : 0;

    var isRecord = false;
    if (finished.mode === 'main' && total === core.ROUND_SIZE && correct === total && avgMs > 0) {
      if (!profile.best || avgMs < profile.best.avgMs) {
        profile.best = {
          avgMs: Math.round(avgMs),
          totalMs: Math.round(totalMs),
          date: core.todayKey()
        };
        isRecord = true;
      }
    }
    var goalJustDone = checkGoalBonus();
    var levelAfter = core.levelInfo(profile.xp);
    save();

    var stars = correct === total ? 3 : ratio >= 0.7 ? 2 : 1;
    els.stars.innerHTML = '';
    for (var i = 0; i < 3; i++) {
      var star = document.createElement('span');
      star.className = 'star' + (i < stars ? ' filled' : '');
      star.textContent = '⭐';
      star.style.animationDelay = i * 0.12 + 's';
      els.stars.appendChild(star);
    }

    els.roundTitle.textContent =
      correct === total ? '全部答对，太厉害啦！' : ratio >= 0.7 ? '表现真不错！' : '继续加油！';

    var summary =
      '答对 ' + correct + ' / ' + total + ' 道 · 用时 ' + core.formatClock(totalMs) +
      ' · 平均 ' + (avgMs / 1000).toFixed(1) + ' 秒/题 · +' + finished.xpEarned + ' XP';
    if (finished.mode === 'review') {
      summary += ' · 消灭错题 ' + finished.removedWrong + ' 道';
    }
    els.roundSummary.textContent = summary;

    if (isRecord) {
      els.speedBadge.textContent = '⚡ 新纪录！又快又准！';
      els.speedBadge.className = 'speed-badge record';
    } else if (ratio >= 0.7) {
      els.speedBadge.textContent = core.speedLabel(avgMs);
      els.speedBadge.className = 'speed-badge';
    } else {
      els.speedBadge.textContent = '先答准，再提速哦～';
      els.speedBadge.className = 'speed-badge';
    }

    var leveledUp = levelAfter.level > finished.startLevel;
    els.levelUpLine.hidden = !leveledUp;
    if (leveledUp) {
      els.levelUpLine.textContent =
        '🎉 升级啦！现在你是 Lv.' + levelAfter.level + ' ' + levelAfter.title;
    }

    els.againBtn.dataset.mode = finished.mode;
    els.againBtn.textContent = finished.mode === 'review' ? '🔁 再来一轮错题' : '🔁 再来一轮';

    showScreen('round-end');
    confettiBurst(correct === total ? 40 : 18);
    if (correct === total) {
      sound.roundWin();
      setTimeout(function () {
        sound.saySequence(['roundwin'], '哇！全部答对，你太厉害啦！');
      }, 500);
    } else {
      sound.click();
    }
    if (goalJustDone) showCelebration();
  }

  // ---------- 挑战结束 ----------

  function finishChallenge() {
    if (!session || session.mode !== 'challenge') return;
    var finished = session;
    session = null;
    locked = false;
    stopTicker();
    clearTimeout(advanceTimer);
    advanceTimer = null;
    setPadEnabled(false);
    handpad.setEnabled(false);
    voiceStop();

    var day = dayStats();
    day.challengePlays += 1;
    day.challengeCorrect += finished.correct;

    var bonus = core.challengeXp(finished.correct);
    profile.xp += bonus;

    var isRecord = false;
    if (finished.correct > (profile.challenge.bestScore || 0)) {
      profile.challenge.bestScore = finished.correct;
      profile.challenge.bestDate = core.todayKey();
      isRecord = true;
    }
    profile.challenge.plays += 1;

    var goalJustDone = checkGoalBonus();
    var levelAfter = core.levelInfo(profile.xp);
    save();

    var answered = finished.answered || 0;
    var acc = answered ? Math.round((finished.correct / answered) * 100) : 0;

    els.challengeTitle.textContent =
      finished.correct >= 15 ? '太厉害了！' : finished.correct >= 8 ? '挑战完成！' : '挑战结束，继续加油！';
    els.challengeScoreBig.textContent = finished.correct + ' 题';
    els.challengeSummary.textContent =
      '已答 ' + answered + ' 题 · 答对 ' + finished.correct + ' 题 · 正确率 ' + acc + '%';

    els.challengeRecord.textContent = isRecord
      ? '🏆 新挑战纪录！'
      : '本机最佳挑战：' + profile.challenge.bestScore + ' 题';
    els.challengeRecord.className = 'speed-badge' + (isRecord ? ' record' : '');

    els.challengeXpText.textContent = '+' + bonus + ' XP';
    els.challengeLevelName.textContent = 'Lv.' + levelAfter.level + ' ' + levelAfter.title;
    els.challengeLevelFill.style.width = Math.round(levelAfter.progress * 100) + '%';
    els.challengeLevelNext.textContent = levelAfter.next
      ? '再得 ' + (levelAfter.next.minXp - levelAfter.xp) + ' XP 升级到 Lv.' +
        levelAfter.next.level + ' ' + levelAfter.next.title
      : '已达到最高等级，口算超人！';

    var leveledUp = levelAfter.level > finished.startLevel;
    els.challengeLevelUp.hidden = !leveledUp;
    if (leveledUp) {
      els.challengeLevelUp.textContent =
        '🎉 升级啦！现在你是 Lv.' + levelAfter.level + ' ' + levelAfter.title;
    }

    showScreen('challenge-end');
    confettiBurst(finished.correct >= 15 ? 50 : 24);
    if (finished.correct >= 15) {
      sound.taskWin();
    } else {
      sound.roundWin();
    }
    setTimeout(function () {
      sound.saySequence(
        ['challenge_intro', 'num_' + finished.correct, 'tail_question'],
        '挑战结束啦，你答对了 ' + finished.correct + ' 题！',
        120
      );
    }, 500);
    if (goalJustDone) showCelebration();
  }

  // ---------- 我的记录 ----------

  function dateLabel(date) {
    var now = new Date();
    var todayStr = now.getFullYear() + '-' + pad2(now.getMonth() + 1) + '-' + pad2(now.getDate());
    var y = new Date(now.getTime() - 86400000);
    var yesterdayStr = y.getFullYear() + '-' + pad2(y.getMonth() + 1) + '-' + pad2(y.getDate());
    if (date === todayStr) return '今天';
    if (date === yesterdayStr) return '昨天';
    var parts = date.split('-');
    return parts[1] + '月' + parts[2] + '日';
  }

  function renderStats() {
    if (!profile) return;

    var recordBits = [];
    if (profile.best) {
      recordBits.push('⚡ 全对最快：平均 ' + (profile.best.avgMs / 1000).toFixed(1) + ' 秒/题');
    }
    if (profile.challenge.bestScore > 0) {
      recordBits.push('🏆 挑战最佳：' + profile.challenge.bestScore + ' 题');
    }
    els.bestCard.hidden = recordBits.length === 0;
    if (recordBits.length) els.bestCard.textContent = recordBits.join(' · ');

    var dates = Object.keys(profile.stats).sort().reverse().slice(0, 7);
    els.statsList.innerHTML = '';
    if (!dates.length) {
      var empty = document.createElement('p');
      empty.className = 'empty';
      empty.textContent = '还没有训练记录，快去闯关吧！';
      els.statsList.appendChild(empty);
    }

    var goal = profile.dailyGoal || core.DAILY_GOAL;
    dates.forEach(function (date) {
      var s = profile.stats[date];
      var acc = s.questions ? Math.round((s.correct / s.questions) * 100) : 0;

      var row = document.createElement('div');
      row.className = 'stat-row';

      var head = document.createElement('div');
      head.className = 'stat-head';
      var name = document.createElement('span');
      name.className = 'stat-date';
      name.textContent = dateLabel(date);
      var counts = document.createElement('span');
      counts.className = 'stat-counts';
      counts.textContent = s.questions + ' 道 · ' + s.rounds + ' 次';
      head.appendChild(name);
      head.appendChild(counts);

      var bar = document.createElement('div');
      bar.className = 'stat-bar';
      var fill = document.createElement('div');
      fill.className = 'stat-fill';
      fill.style.width = Math.min(100, (s.questions / goal) * 100) + '%';
      bar.appendChild(fill);

      var meta = document.createElement('div');
      meta.className = 'stat-meta';
      meta.textContent =
        '答对 ' + s.correct + ' 道 · 正确率 ' + acc + '% · 用时 ' + formatSeconds(s.seconds) +
        (s.challengePlays ? ' · 挑战 ' + s.challengePlays + ' 次' : '');

      row.appendChild(head);
      row.appendChild(bar);
      row.appendChild(meta);
      els.statsList.appendChild(row);
    });

    els.wrongBookCount.textContent = profile.wrongBook.length
      ? '（' + profile.wrongBook.length + ' 道）'
      : '';
    els.wrongList.innerHTML = '';
    if (!profile.wrongBook.length) {
      var p = document.createElement('p');
      p.className = 'empty';
      p.textContent = '错题本是空的，继续保持！';
      els.wrongList.appendChild(p);
    } else {
      profile.wrongBook
        .slice()
        .sort(function (a, b) {
          return (b.wrongCount - a.wrongCount) || (b.lastWrong - a.lastWrong);
        })
        .forEach(function (e) {
          var chip = document.createElement('div');
          chip.className = 'wrong-chip';
          var q = document.createElement('span');
          q.className = 'wrong-q';
          q.textContent = e.a + ' ' + (e.op === '+' ? '+' : '−') + ' ' + e.b + ' = ' + e.answer;
          var info = document.createElement('span');
          info.className = 'wrong-info';
          info.textContent = '错 ' + e.wrongCount + ' 次';
          chip.appendChild(q);
          chip.appendChild(info);
          els.wrongList.appendChild(chip);
        });
    }
  }

  // ---------- 训练日历 ----------

  function openCalendar() {
    var now = new Date();
    calYear = now.getFullYear();
    calMonth = now.getMonth();
    calSelected = core.todayKey();
    renderCalendar();
    showScreen('calendar');
  }

  function moveMonth(delta) {
    if (delta > 0) {
      var now = new Date();
      if (calYear === now.getFullYear() && calMonth === now.getMonth()) return;
    }
    calMonth += delta;
    if (calMonth < 0) {
      calMonth = 11;
      calYear -= 1;
    } else if (calMonth > 11) {
      calMonth = 0;
      calYear += 1;
    }
    var now2 = new Date();
    calSelected =
      calYear === now2.getFullYear() && calMonth === now2.getMonth() ? core.todayKey() : '';
    renderCalendar();
  }

  function renderCalendar() {
    if (!profile) return;
    els.calTitle.textContent = calYear + ' 年 ' + (calMonth + 1) + ' 月';

    var now = new Date();
    els.calNext.disabled = calYear === now.getFullYear() && calMonth === now.getMonth();

    var firstDow = new Date(calYear, calMonth, 1).getDay();
    var totalDays = new Date(calYear, calMonth + 1, 0).getDate();
    var todayStr = core.todayKey();

    els.calendarGrid.innerHTML = '';
    for (var i = 0; i < firstDow; i++) {
      els.calendarGrid.appendChild(document.createElement('span'));
    }

    for (var d = 1; d <= totalDays; d++) {
      (function (dayNum) {
        var dateStr = calYear + '-' + pad2(calMonth + 1) + '-' + pad2(dayNum);
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'cal-day';
        btn.textContent = String(dayNum);

        var day = profile.stats[dateStr];
        if (day && day.questions > 0) {
          btn.classList.add('trained');
          var ratio = day.questions / (profile.dailyGoal || core.DAILY_GOAL);
          if (ratio >= 1) {
            btn.classList.add('done');
          } else if (ratio >= 0.5) {
            btn.classList.add('half');
          }
          var dot = document.createElement('span');
          dot.className = 'cal-dot';
          btn.appendChild(dot);
        }
        if (dateStr === todayStr) btn.classList.add('today');
        if (dateStr === calSelected) btn.classList.add('selected');
        if (dateStr > todayStr) {
          btn.disabled = true;
          btn.classList.add('future');
        }

        btn.addEventListener('click', function () {
          calSelected = dateStr;
          sound.click();
          renderCalendar();
        });
        els.calendarGrid.appendChild(btn);
      })(d);
    }

    renderCalendarDetail();
  }

  function renderCalendarDetail() {
    els.calendarDetail.innerHTML = '';
    if (!calSelected) {
      var hint = document.createElement('div');
      hint.className = 'detail-empty';
      hint.textContent = '点一个日期，看看当天的训练记录吧。';
      els.calendarDetail.appendChild(hint);
      return;
    }

    var parts = calSelected.split('-');
    var title = document.createElement('div');
    title.className = 'detail-title';
    title.textContent =
      Number(parts[1]) + ' 月 ' + Number(parts[2]) + ' 日' +
      (calSelected === core.todayKey() ? '（今天）' : '');
    els.calendarDetail.appendChild(title);

    var day = profile.stats[calSelected];
    if (!day || day.questions <= 0) {
      var empty = document.createElement('div');
      empty.className = 'detail-empty';
      empty.textContent = '这天还没有训练，去练一练吧～';
      els.calendarDetail.appendChild(empty);
      return;
    }

    var acc = Math.round((day.correct / day.questions) * 100);
    var line1 = document.createElement('div');
    line1.textContent =
      '做了 ' + day.questions + ' 道 · 训练 ' + day.rounds + ' 次 · 正确率 ' + acc + '%';
    var line2 = document.createElement('div');
    line2.textContent =
      '用时 ' + formatSeconds(day.seconds) +
      (day.challengePlays ? ' · 挑战 ' + day.challengePlays + ' 次' : '');
    els.calendarDetail.appendChild(line1);
    els.calendarDetail.appendChild(line2);
  }

  // ---------- 排行榜 ----------

  function renderLeaderboard() {
    if (!profile) return;
    var level = core.levelInfo(profile.xp);

    els.levelAvatar.textContent = profile.avatar;
    els.levelName.textContent = root.currentUser;
    els.levelTitle.textContent = 'Lv.' + level.level + ' ' + level.title;
    els.levelXp.textContent = level.xp + ' XP';
    els.levelFill.style.width = Math.round(level.progress * 100) + '%';
    els.levelNext.textContent = level.next
      ? '距离 Lv.' + level.next.level + ' ' + level.next.title +
        ' 还差 ' + (level.next.minXp - level.xp) + ' XP'
      : '已经是最高等级，口算超人！';
    els.levelChallenge.textContent =
      '⚡ 挑战最佳：' + (profile.challenge.bestScore || 0) + ' 题 · 已挑战 ' +
      (profile.challenge.plays || 0) + ' 次';

    var ranked = core.rankUsers(root);
    els.leaderList.innerHTML = '';

    ranked.forEach(function (u, i) {
      var row = document.createElement('div');
      row.className = 'leader-row' + (u.isCurrent ? ' me' : '');

      var medal = document.createElement('div');
      medal.className = 'leader-medal';
      medal.textContent = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : String(i + 1);

      var avatar = document.createElement('div');
      avatar.className = 'leader-avatar';
      avatar.textContent = u.avatar;

      var info = document.createElement('div');
      info.className = 'leader-info';
      var name = document.createElement('div');
      name.className = 'leader-name';
      name.textContent = u.name + (u.isCurrent ? '（你）' : '');
      var lv = document.createElement('div');
      lv.className = 'leader-level';
      lv.textContent = 'Lv.' + u.level + ' ' + u.title + ' · 挑战最佳 ' + u.challengeBest + ' 题';
      info.appendChild(name);
      info.appendChild(lv);

      var xp = document.createElement('div');
      xp.className = 'leader-xp';
      xp.textContent = u.xp + ' XP';

      row.appendChild(medal);
      row.appendChild(avatar);
      row.appendChild(info);
      row.appendChild(xp);
      els.leaderList.appendChild(row);
    });

    if (ranked.length > 1) {
      var best = ranked[0];
      els.bestLine.textContent =
        '🏆 本机最厉害的是 ' + best.avatar + ' ' + best.name +
        ' · Lv.' + best.level + ' ' + best.title + '（' + best.xp + ' XP）';
    } else {
      els.bestLine.textContent =
        '🏆 目前只有 ' + profile.avatar + ' ' + root.currentUser +
        ' 一位小勇士，快叫上家人一起挑战吧！';
    }
  }

  // ---------- 动效 ----------

  function confettiBurst(count) {
    for (var i = 0; i < count; i++) {
      var piece = document.createElement('span');
      piece.className = 'confetti-piece';
      piece.style.left = Math.random() * 100 + 'vw';
      piece.style.backgroundColor = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
      piece.style.setProperty('--drift', Math.random() * 160 - 80 + 'px');
      piece.style.animationDuration = 1.1 + Math.random() * 0.9 + 's';
      piece.style.animationDelay = Math.random() * 0.15 + 's';
      piece.style.width = 6 + Math.random() * 8 + 'px';
      piece.style.height = 10 + Math.random() * 10 + 'px';
      els.confetti.appendChild(piece);
      (function (node) {
        setTimeout(function () {
          node.remove();
        }, 2600);
      })(piece);
    }
  }

  // ---------- 退出 ----------

  function quitSession() {
    if (!session) {
      renderHome();
      showScreen('home');
      return;
    }
    var message = session.mode === 'challenge' ? '要结束本次挑战吗？' : '要结束本轮回到首页吗？';
    if (!window.confirm(message)) return;
    clearTimeout(advanceTimer);
    advanceTimer = null;
    stopTicker();
    session = null;
    locked = false;
    handpad.setEnabled(false);
    voiceStop();
    renderHome();
    showScreen('home');
  }

  // ---------- 初始化 ----------

  function init() {
    buildAvatarPicker();
    buildKeypad();
    handpad = new window.Handwrite.Handpad(els.handCanvas, {
      net: handNet,
      onChange: renderHandResult
    });
    voicepad = new window.MathVoice.VoicePad({
      onAnswer: submitVoiceAnswer,
      onTranscript: renderVoiceTranscript,
      onState: function (state, info) {
        renderVoiceState(state, info, 'web');
      }
    });
    els.modeVoiceBtn.hidden = !voiceSupported();
    window.__mathfunHand = handpad;
    window.__mathfunHandNet = handNet;
    window.__mathfunVoice = voicepad;
    renderLocalAccounts();

    window.__mathfunSound = sound;

    document.addEventListener('pointerdown', function () {
      if (profile && profile.soundOn && !sound.musicPlaying) sound.startMusic();
    }, { once: true });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        sound.stopMusic();
        sound.cancelSpeech();
      } else if (profile && profile.soundOn) {
        sound.startMusic();
      }
    });

    els.loginBtn.addEventListener('click', function () {
      attemptLogin();
    });

    els.usernameInput.addEventListener('input', function () {
      els.loginError.hidden = true;
      els.usernameInput.classList.remove('error');
      var name = core.normalizeUsername(els.usernameInput.value);
      if (name && root.users[name] && root.users[name].avatar !== loginAvatar) {
        loginAvatar = root.users[name].avatar;
        buildAvatarPicker();
      }
    });

    els.usernameInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        attemptLogin();
      }
    });

    els.soundToggle.addEventListener('click', function () {
      if (!profile) return;
      profile.soundOn = !profile.soundOn;
      sound.enabled = profile.soundOn;
      save();
      renderHome();
      if (profile.soundOn) {
        sound.startMusic();
        sound.preloadVoice();
        sound.click();
      } else {
        sound.stopMusic();
        sound.cancelSpeech();
      }
    });

    els.startBtn.addEventListener('click', function () {
      sound.click();
      startRound('main');
    });

    els.challengeBtn.addEventListener('click', function () {
      sound.click();
      startChallenge();
    });

    els.reviewBtn.addEventListener('click', function () {
      if (!profile || !profile.wrongBook.length) return;
      sound.click();
      startRound('review');
    });

    els.levelEasyBtn.addEventListener('click', function () {
      setDifficulty('easy');
    });

    els.levelFullBtn.addEventListener('click', function () {
      setDifficulty('full');
    });

    els.statsBtn.addEventListener('click', function () {
      sound.click();
      renderStats();
      showScreen('stats');
    });

    els.statsBackBtn.addEventListener('click', function () {
      renderHome();
      showScreen('home');
    });

    els.quitBtn.addEventListener('click', quitSession);

    els.modeKeypadBtn.addEventListener('click', function () {
      setInputMode('keypad');
    });

    els.modeHandBtn.addEventListener('click', function () {
      setInputMode('hand');
    });

    els.modeVoiceBtn.addEventListener('click', function () {
      setInputMode('voice');
    });

    els.voiceRetry.addEventListener('click', function () {
      if (!session || locked) return;
      var pad = voiceEngine === 'offline' ? ensureOfflineVoice() : voicepad;
      if (!pad) return;
      sound.click();
      voiceHeard = false;
      clearTimeout(voiceWatchdog);
      els.voicePreview.textContent = '?';
      els.voiceHint.textContent = voiceEngine === 'offline' ? '离线听写中，直接说出答案' : '我在听，说「七」或者「7」';
      els.voiceTranscript.textContent = '对着麦克风说出答案';
      pad.retry();
    });

    els.voiceOfflineBtn.addEventListener('click', function () {
      if (!session || locked) return;
      sound.click();
      voiceHeard = false;
      clearTimeout(voiceWatchdog);
      els.voiceOfflineBtn.hidden = true;
      els.feedback.textContent = '';
      switchToOfflineVoice();
    });

    els.handClear.addEventListener('click', function () {
      if (!session || locked) return;
      sound.click();
      handpad.clear();
      handpad.setEnabled(true);
    });

    els.handSubmit.addEventListener('click', submitHandAnswer);

    els.againBtn.addEventListener('click', function () {
      var mode = els.againBtn.dataset.mode || 'main';
      sound.click();
      if (mode === 'review' && (!profile || !profile.wrongBook.length)) {
        renderHome();
        showScreen('home');
        return;
      }
      startRound(mode);
    });

    els.homeBtn.addEventListener('click', function () {
      renderHome();
      showScreen('home');
    });

    els.challengeAgainBtn.addEventListener('click', function () {
      sound.click();
      startChallenge();
    });

    els.challengeHomeBtn.addEventListener('click', function () {
      renderHome();
      showScreen('home');
    });

    els.celebrateBtn.addEventListener('click', function () {
      els.celebrate.hidden = true;
    });

    els.profileChip.addEventListener('click', function () {
      sound.click();
      renderLeaderboard();
      showScreen('leader');
    });

    els.leaderBtn.addEventListener('click', function () {
      sound.click();
      renderLeaderboard();
      showScreen('leader');
    });

    els.leaderBackBtn.addEventListener('click', function () {
      renderHome();
      showScreen('home');
    });

    els.switchUserBtn.addEventListener('click', logout);

    els.calendarBtn.addEventListener('click', function () {
      sound.click();
      openCalendar();
    });

    els.calendarBackBtn.addEventListener('click', function () {
      renderHome();
      showScreen('home');
    });

    els.calPrev.addEventListener('click', function () {
      moveMonth(-1);
    });

    els.calNext.addEventListener('click', function () {
      moveMonth(1);
    });

    if (root.currentUser && root.users[root.currentUser]) {
      profile = root.users[root.currentUser];
      normalizeInputMode();
      sound.enabled = profile.soundOn;
      if (profile.soundOn) sound.preloadVoice();
      ensureHandModel();
      renderHome();
      showScreen('home');
    } else {
      profile = null;
      renderLogin();
      showScreen('login');
    }
  }

  init();
})();