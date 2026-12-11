/* Web Audio 合成音效，无需外部音频文件 */
(function (global) {
  'use strict';

  function SoundEngine() {
    this.enabled = true;
    this.ctx = null;
  }

  SoundEngine.prototype._getCtx = function () {
    var AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return null;
    if (!this.ctx) this.ctx = new AC();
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