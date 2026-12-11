/* 语音答题：封装浏览器 SpeechRecognition，识别中文/阿拉伯数字答案，听到即自动提交 */
(function (global) {
  'use strict';

  var CN_DIGITS = {
    '零': 0, '〇': 0, '一': 1, '二': 2, '两': 2, '三': 3, '四': 4,
    '五': 5, '六': 6, '七': 7, '八': 8, '九': 9
  };

  var NUM_CHAR = '[〇零一二两三四五六七八九]';

  // 从一句话里认出 0~18 的答案：取最后一个数字，兼容「嗯，等于六」
  function parseAnswer(text) {
    if (typeof text !== 'string' || !text) return null;
    var s = text.replace(/\s+/g, '');
    if (/[百千]/.test(s)) return null;
    var re = new RegExp('\\d+|(' + NUM_CHAR + ')?十(' + NUM_CHAR + ')?|' + NUM_CHAR, 'g');
    var result = null;
    var m;
    while ((m = re.exec(s)) !== null) {
      var value;
      if (/^\d+$/.test(m[0])) {
        value = parseInt(m[0], 10);
      } else if (m[0].indexOf('十') !== -1) {
        var tens = m[1] !== undefined ? CN_DIGITS[m[1]] * 10 : 10;
        var unit = m[2] !== undefined ? CN_DIGITS[m[2]] : 0;
        value = tens + unit;
      } else {
        value = CN_DIGITS[m[0]];
      }
      if (value >= 0 && value <= 18) result = value;
    }
    return result;
  }

  function VoicePad(opts) {
    opts = opts || {};
    this.onAnswer = opts.onAnswer || function () {};
    this.onTranscript = opts.onTranscript || function () {};
    this.onState = opts.onState || function () {};
    this.supported = VoicePad.supported();
    this.enabled = false;
    this.failed = false;
    this.rec = null;
    this.restartTimer = null;
    this.listenStartedAt = 0;
    if (!this.supported) return;

    var Ctor = global.SpeechRecognition || global.webkitSpeechRecognition;
    var rec = new Ctor();
    rec.lang = 'zh-CN';
    rec.interimResults = true;
    rec.continuous = true;
    rec.maxAlternatives = 1;
    var self = this;

    rec.onstart = function () {
      self.listenStartedAt = Date.now();
      self.onState('listening');
    };
    rec.onresult = function (e) {
      var interim = '';
      var finalText = '';
      for (var i = e.resultIndex; i < e.results.length; i++) {
        var res = e.results[i];
        var text = res[0] ? res[0].transcript : '';
        if (res.isFinal) finalText += text;
        else interim += text;
      }
      if (interim) self.onTranscript(interim, false);
      if (!finalText) return;
      self.onTranscript(finalText, true);
      if (!self.enabled) return;
      // 刚开听时可能拾到上一题的回声或提示音，先跳过一小段
      if (Date.now() - self.listenStartedAt < 500) return;
      var value = parseAnswer(finalText);
      if (value !== null) self.onAnswer(value);
    };
    rec.onerror = function (e) {
      if (e.error === 'not-allowed') {
        self.failed = true;
        self.onState('blocked');
      } else if (e.error === 'service-not-allowed' || e.error === 'language-not-supported') {
        self.failed = true;
        self.onState('service');
      } else if (e.error === 'network') {
        self.failed = true;
        self.onState('network');
      } else if (e.error === 'audio-capture') {
        self.failed = true;
        self.onState('no-mic');
      } else if (e.error === 'no-speech') {
        self.onState('no-speech');
      } else if (e.error === 'aborted') {
        self.onState('idle');
      } else {
        self.onState('error');
      }
    };
    rec.onend = function () {
      if (self.enabled && !self.failed) {
        self.restartTimer = setTimeout(function () {
          self._start();
        }, 250);
      } else {
        self.onState('idle');
      }
    };
    this.rec = rec;
  }

  VoicePad.supported = function () {
    return !!(global.SpeechRecognition || global.webkitSpeechRecognition);
  };

  VoicePad.prototype._start = function () {
    if (!this.enabled || this.failed) return;
    try {
      this.rec.start();
    } catch (err) {
      // 已经在监听时会抛 InvalidStateError，等 onend 后再重启
    }
  };

  VoicePad.prototype.setEnabled = function (enabled) {
    this.enabled = !!enabled;
    clearTimeout(this.restartTimer);
    this.restartTimer = null;
    if (!this.supported) return;
    if (enabled) {
      this.failed = false;
      this._start();
      return;
    }
    try {
      this.rec.stop();
    } catch (err) {
      // 没在监听时 stop 会抛错，忽略
    }
  };

  VoicePad.prototype.retry = function () {
    if (!this.supported) return;
    this.failed = false;
    this.enabled = true;
    this._start();
  };

  var api = { VoicePad: VoicePad, parseAnswer: parseAnswer };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  global.MathVoice = api;
})(typeof window !== 'undefined' ? window : globalThis);