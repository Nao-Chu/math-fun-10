/* 语音答题：封装浏览器 SpeechRecognition，识别中文/阿拉伯数字答案，听到即自动提交 */
(function (global) {
  'use strict';

  var CN_DIGITS = {
    '零': 0, '〇': 0, '一': 1, '二': 2, '两': 2, '三': 3, '四': 4,
    '五': 5, '六': 6, '七': 7, '八': 8, '九': 9
  };

  function inRange(n) {
    return typeof n === 'number' && n >= 0 && n <= 18 ? n : null;
  }

  // 从一句话里认出 0~18 的答案，认不出返回 null
  function parseAnswer(text) {
    if (typeof text !== 'string' || !text) return null;
    var s = text.replace(/\s+/g, '');
    var m = s.match(/\d+/);
    if (m) {
      var n = parseInt(m[0], 10);
      if (n >= 0 && n <= 18) return n;
    }
    var chars = Array.from(s);
    for (var i = 0; i < chars.length; i++) {
      var ch = chars[i];
      if (CN_DIGITS[ch] !== undefined && chars[i + 1] === '十') {
        var tail = i + 2 < chars.length ? CN_DIGITS[chars[i + 2]] : undefined;
        return inRange(CN_DIGITS[ch] * 10 + (tail === undefined ? 0 : tail));
      }
      if (CN_DIGITS[ch] !== undefined && (chars[i + 1] === '百' || chars[i + 1] === '千')) {
        return null;
      }
      if (ch === '十') {
        var next = i + 1 < chars.length ? CN_DIGITS[chars[i + 1]] : undefined;
        return inRange(10 + (next === undefined ? 0 : next));
      }
      if (CN_DIGITS[ch] !== undefined) return CN_DIGITS[ch];
    }
    return null;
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
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed' ||
        e.error === 'language-not-supported') {
        self.failed = true;
        self.onState('blocked');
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