/* Web Audio 合成音效与背景音乐，中文语音走浏览器 speechSynthesis，无需外部音频文件 */
(function (global) {
  'use strict';

  var MUSIC_STEP = 60 / 120 / 2; // 120 BPM 的八分音符
  var MUSIC_CHORDS = [
    [261.63, 329.63, 392.0, 523.25], // C
    [196.0, 246.94, 293.66, 392.0], // G
    [220.0, 261.63, 329.63, 440.0], // Am
    [174.61, 220.0, 261.63, 349.23] // F
  ];
  var MUSIC_PATTERN = [0, 2, 3, 2, 1, 2, 3, 1];

  function SoundEngine() {
    this.enabled = true;
    this.ctx = null;
    this.musicGain = null;
    this.musicPlaying = false;
    this.musicTimer = null;
    this.musicStep = 0;
    this.musicNextTime = 0;
    this.lastSpoken = '';
  }

  SoundEngine.prototype._getCtx = function () {
    var AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return null;
    if (!this.ctx) {
      this.ctx = new AC();
      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 1;
      this.musicGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      var promise = this.ctx.resume();
      if (promise && promise.catch) promise.catch(function () {});
    }
    return this.ctx;
  };

  SoundEngine.prototype._tone = function (freq, offset, duration, type, volume) {
    if (!this.enabled) return;
    var ctx = this._getCtx();
    if (!ctx) return;
    var start = ctx.currentTime + offset;
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume == null ? 0.16 : volume, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration + 0.05);
  };

  SoundEngine.prototype._musicNote = function (freq, when, duration, type, volume) {
    var ctx = this.ctx;
    if (!ctx || !this.musicGain) return;
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = type || 'triangle';
    osc.frequency.setValueAtTime(freq, when);
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(volume, when + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + duration);
    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(when);
    osc.stop(when + duration + 0.05);
  };

  SoundEngine.prototype._scheduleMusic = function () {
    if (!this.musicPlaying || !this.ctx) return;
    var horizon = this.ctx.currentTime + 0.35;
    while (this.musicNextTime < horizon) {
      var step = this.musicStep % 32;
      var chord = MUSIC_CHORDS[Math.floor(step / 8) % MUSIC_CHORDS.length];
      var noteAt = MUSIC_PATTERN[step % 8];
      this._musicNote(chord[noteAt], this.musicNextTime, 0.22, 'triangle', 0.055);
      if (step % 8 === 0 || step % 8 === 4) {
        this._musicNote(chord[0] / 2, this.musicNextTime, 0.4, 'sine', 0.045);
      }
      this.musicNextTime += MUSIC_STEP;
      this.musicStep += 1;
    }
  };

  SoundEngine.prototype.startMusic = function () {
    if (!this.enabled || this.musicPlaying) return;
    var ctx = this._getCtx();
    if (!ctx) return;
    this.musicPlaying = true;
    this.musicStep = 0;
    this.musicNextTime = ctx.currentTime + 0.08;
    var self = this;
    this._scheduleMusic();
    this.musicTimer = setInterval(function () {
      self._scheduleMusic();
    }, 120);
  };

  SoundEngine.prototype.stopMusic = function () {
    this.musicPlaying = false;
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  };

  SoundEngine.prototype._duckMusic = function (on) {
    if (!this.musicGain || !this.ctx) return;
    var now = this.ctx.currentTime;
    var param = this.musicGain.gain;
    param.cancelScheduledValues(now);
    param.setValueAtTime(param.value, now);
    param.linearRampToValueAtTime(on ? 0.28 : 1, now + 0.15);
  };

  SoundEngine.prototype._pickVoice = function () {
    var synth = global.speechSynthesis;
    if (!synth || !synth.getVoices) return null;
    var voices = synth.getVoices() || [];
    var zh = [];
    for (var i = 0; i < voices.length; i++) {
      var lang = String(voices[i].lang || '').toLowerCase();
      if (lang.indexOf('zh') === 0) zh.push(voices[i]);
    }
    if (!zh.length) return null;
    var preferred = ['xiaoxiao', 'xiaoyi', 'huihui', 'yaoyao', 'tingting', 'meijia', 'sinji'];
    for (var p = 0; p < preferred.length; p++) {
      for (var z = 0; z < zh.length; z++) {
        if (String(zh[z].name || '').toLowerCase().indexOf(preferred[p]) !== -1) return zh[z];
      }
    }
    return zh[0];
  };

  SoundEngine.prototype.speak = function (text) {
    if (!this.enabled || !text) return;
    this.lastSpoken = text;
    var synth = global.speechSynthesis;
    var Utterance = global.SpeechSynthesisUtterance;
    if (!synth || !Utterance) return;
    try {
      synth.cancel();
      var utter = new Utterance(text);
      utter.lang = 'zh-CN';
      utter.rate = 1.05;
      utter.pitch = 1.25;
      utter.volume = 0.95;
      var voice = this._pickVoice();
      if (voice) utter.voice = voice;
      var self = this;
      utter.onstart = function () {
        self._duckMusic(true);
      };
      utter.onend = function () {
        self._duckMusic(false);
      };
      utter.onerror = function () {
        self._duckMusic(false);
      };
      synth.speak(utter);
    } catch (err) {
      this._duckMusic(false);
    }
  };

  SoundEngine.prototype.cancelSpeech = function () {
    var synth = global.speechSynthesis;
    if (synth && synth.cancel) {
      try {
        synth.cancel();
      } catch (err) {}
    }
    this._duckMusic(false);
  };

  SoundEngine.prototype.click = function () {
    this._tone(680, 0, 0.07, 'triangle', 0.06);
  };

  SoundEngine.prototype.correct = function () {
    this._tone(523.25, 0, 0.16, 'sine', 0.16);
    this._tone(659.25, 0.09, 0.16, 'sine', 0.16);
    this._tone(783.99, 0.18, 0.22, 'sine', 0.16);
  };

  SoundEngine.prototype.wrong = function () {
    this._tone(246.94, 0, 0.16, 'triangle', 0.12);
    this._tone(196.0, 0.14, 0.26, 'triangle', 0.12);
  };

  SoundEngine.prototype.roundWin = function () {
    var notes = [523.25, 659.25, 783.99, 1046.5];
    for (var i = 0; i < notes.length; i++) {
      this._tone(notes[i], i * 0.11, 0.2, 'sine', 0.16);
    }
  };

  SoundEngine.prototype.taskWin = function () {
    var notes = [523.25, 659.25, 783.99, 659.25, 783.99, 1046.5, 1318.51];
    for (var i = 0; i < notes.length; i++) {
      this._tone(notes[i], i * 0.13, 0.24, 'sine', 0.17);
    }
  };

  global.SoundEngine = SoundEngine;
})(typeof window !== 'undefined' ? window : globalThis);