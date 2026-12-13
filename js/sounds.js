/* Web Audio 合成音效与背景音乐，中文语音优先播放打包的卡通童声，失败时回退 speechSynthesis */
(function (global) {
  'use strict';

  var VOICE_DIR = 'assets/voice/';
  var VOICE_VERSION = '20261211-3';
  var VOICE_CLIPS = [
    'praise_1', 'praise_2', 'praise_3', 'praise_4', 'praise_5', 'praise_6',
    'wrong_1', 'wrong_2', 'wrong_3',
    'num_0', 'num_1', 'num_2', 'num_3', 'num_4', 'num_5', 'num_6', 'num_7', 'num_8',
    'num_9', 'num_10', 'num_11', 'num_12', 'num_13', 'num_14', 'num_15', 'num_16',
    'num_17', 'num_18', 'num_19', 'num_20',
    'welcome', 'roundwin', 'challenge_intro', 'tail_question', 'taskwin'
  ];

  var MUSIC_STEP = 60 / 126 / 2; // 126 BPM 的八分音符，偏轻快的儿童游戏节奏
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
    this.musicLevel = 1;
    this.musicDuck = 1;
    this.speechActive = false;
    this.speechEndedAt = 0;
    this.lastSpoken = '';
    this.voiceToken = 0;
    this.clipSources = [];
    this.clipCache = {};
    this.clipPending = {};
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
    // 音频上下文被系统暂停过的话，跳过漏掉的音符而不是一口气补播
    if (this.musicNextTime < this.ctx.currentTime - 0.25) {
      this.musicNextTime = this.ctx.currentTime + 0.05;
    }
    var horizon = this.ctx.currentTime + 0.35;
    while (this.musicNextTime < horizon) {
      var step = this.musicStep % 32;
      var chord = MUSIC_CHORDS[Math.floor(step / 8) % MUSIC_CHORDS.length];
      var noteAt = MUSIC_PATTERN[step % 8];
      this._musicNote(chord[noteAt] * 2, this.musicNextTime, 0.18, 'sine', 0.05);
      if (step % 8 === 0) {
        this._musicNote(chord[3] * 2, this.musicNextTime, 0.3, 'sine', 0.032);
      }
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
    this.musicNextTime = ctx.currentTime + 0.08;
    this._applyMusicGain();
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

  SoundEngine.prototype._applyMusicGain = function () {
    if (!this.musicGain || !this.ctx) return;
    var now = this.ctx.currentTime;
    var param = this.musicGain.gain;
    param.cancelScheduledValues(now);
    param.setValueAtTime(param.value, now);
    param.linearRampToValueAtTime(this.musicLevel * this.musicDuck, now + 0.15);
  };

  SoundEngine.prototype.setMusicLevel = function (level) {
    this.musicLevel = Math.max(0, Math.min(1, level == null ? 1 : level));
    this._applyMusicGain();
  };

  SoundEngine.prototype._duckMusic = function (on) {
    this.musicDuck = on ? 0.28 : 1;
    this._applyMusicGain();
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
    var preferred = ['xiaoyi', 'yaoyao', 'xiaoxiao', 'yoyo', 'lili', 'kangkang', 'huihui', 'tingting', 'meijia', 'sinji'];
    for (var p = 0; p < preferred.length; p++) {
      for (var z = 0; z < zh.length; z++) {
        if (String(zh[z].name || '').toLowerCase().indexOf(preferred[p]) !== -1) return zh[z];
      }
    }
    return zh[0];
  };

  SoundEngine.prototype.loadClip = function (name) {
    var self = this;
    if (this.clipCache[name]) return Promise.resolve(this.clipCache[name]);
    if (this.clipPending[name]) return this.clipPending[name];
    var ctx = this._getCtx();
    if (!ctx || !global.fetch) return Promise.resolve(null);
    this.clipPending[name] = fetch(VOICE_DIR + name + '.mp3?v=' + VOICE_VERSION)
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.arrayBuffer();
      })
      .then(function (buf) {
        return new Promise(function (resolve, reject) {
          ctx.decodeAudioData(buf, resolve, reject);
        });
      })
      .then(function (audio) {
        self.clipCache[name] = audio;
        self.clipPending[name] = null;
        return audio;
      })
      .catch(function () {
        self.clipPending[name] = null;
        return null;
      });
    return this.clipPending[name];
  };

  SoundEngine.prototype.preloadVoice = function () {
    if (!this.enabled || !global.fetch) return;
    for (var i = 0; i < VOICE_CLIPS.length; i++) this.loadClip(VOICE_CLIPS[i]);
  };

  SoundEngine.prototype._playClipNow = function (audio) {
    var self = this;
    var ctx = this.ctx;
    return new Promise(function (resolve) {
      var src = ctx.createBufferSource();
      src.buffer = audio;
      var gain = ctx.createGain();
      gain.gain.value = 1;
      src.connect(gain);
      gain.connect(ctx.destination);
      self.clipSources.push(src);
      var done = function () {
        var idx = self.clipSources.indexOf(src);
        if (idx !== -1) self.clipSources.splice(idx, 1);
        resolve();
      };
      src.onended = done;
      try {
        src.start(0);
      } catch (err) {
        done();
      }
    });
  };

  SoundEngine.prototype.saySequence = function (names, fallbackText, gap) {
    if (!this.enabled) return Promise.resolve();
    this.lastSpoken = fallbackText || '';
    var self = this;
    this.cancelSpeech();
    this.speechActive = true;
    if (!names || !names.length || !this._getCtx()) {
      return this.speak(fallbackText);
    }
    var token = this.voiceToken;
    var i = 0;
    this._duckMusic(true);
    return new Promise(function (resolve) {
      var finish = function () {
        if (token === self.voiceToken) {
          self.speechActive = false;
          self.speechEndedAt = Date.now();
          self._duckMusic(false);
        }
        resolve();
      };
      var next = function () {
        if (token !== self.voiceToken) { resolve(); return; }
        if (i >= names.length) { finish(); return; }
        var name = names[i++];
        self.loadClip(name).then(function (audio) {
          if (token !== self.voiceToken) { resolve(); return; }
          if (!audio) {
            if (fallbackText) {
              self.speak(fallbackText).then(resolve);
            } else {
              finish();
            }
            return;
          }
          self._playClipNow(audio).then(function () {
            if (token !== self.voiceToken) { resolve(); return; }
            setTimeout(next, gap == null ? 90 : gap);
          });
        });
      };
      next();
    });
  };

  SoundEngine.prototype.speak = function (text) {
    if (!this.enabled || !text) {
      this.speechActive = false;
      this.speechEndedAt = Date.now();
      return Promise.resolve();
    }
    this.lastSpoken = text;
    var synth = global.speechSynthesis;
    var Utterance = global.SpeechSynthesisUtterance;
    if (!synth || !Utterance) {
      this.speechActive = false;
      this.speechEndedAt = Date.now();
      return Promise.resolve();
    }
    var self = this;
    return new Promise(function (resolve) {
      var done = function () {
        self.speechActive = false;
        self.speechEndedAt = Date.now();
        self._duckMusic(false);
        resolve();
      };
      try {
        synth.cancel();
        var utter = new Utterance(text);
        utter.lang = 'zh-CN';
        utter.rate = 1.12;
        utter.pitch = 1.85;
        utter.volume = 1;
        var voice = self._pickVoice();
        if (voice) utter.voice = voice;
        utter.onstart = function () {
          self.speechActive = true;
          self._duckMusic(true);
        };
        utter.onend = done;
        utter.onerror = done;
        self.speechActive = true;
        synth.speak(utter);
      } catch (err) {
        done();
      }
    });
  };

  SoundEngine.prototype.cancelSpeech = function () {
    this.voiceToken += 1;
    for (var i = 0; i < this.clipSources.length; i++) {
      try {
        this.clipSources[i].stop();
      } catch (err) {}
    }
    this.clipSources.length = 0;
    var synth = global.speechSynthesis;
    if (synth && synth.cancel) {
      try {
        synth.cancel();
      } catch (err) {}
    }
    this.speechActive = false;
    this.speechEndedAt = Date.now();
    this._duckMusic(false);
  };

  SoundEngine.prototype.isSpeaking = function () {
    return this.speechActive;
  };

  // 播报刚结束的一小段时间里，麦克风可能还收到回声，一并忽略
  SoundEngine.prototype.spokeRecently = function (ms) {
    return this.speechEndedAt > 0 && Date.now() - this.speechEndedAt < (ms || 400);
  };

  SoundEngine.prototype.click = function () {
    this._tone(680, 0, 0.07, 'triangle', 0.06);
  };

  SoundEngine.prototype.correct = function () {
    var notes = [1046.5, 1318.51, 1567.98, 2093.0];
    for (var i = 0; i < notes.length; i++) {
      this._tone(notes[i], i * 0.07, i === 3 ? 0.28 : 0.14, 'triangle', 0.1);
    }
  };

  SoundEngine.prototype.wrong = function () {
    if (!this.enabled) return;
    var ctx = this._getCtx();
    if (!ctx) return;
    var start = ctx.currentTime;
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(330, start);
    osc.frequency.exponentialRampToValueAtTime(110, start + 0.32);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.14, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.38);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.42);
    this._tone(196.0, 0.02, 0.18, 'triangle', 0.05);
  };

  SoundEngine.prototype.roundWin = function () {
    var notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    for (var i = 0; i < notes.length; i++) {
      this._tone(notes[i], i * 0.1, 0.2, 'triangle', 0.12);
    }
  };

  SoundEngine.prototype.taskWin = function () {
    var notes = [523.25, 659.25, 783.99, 659.25, 783.99, 1046.5, 1318.51, 1567.98, 2093.0];
    for (var i = 0; i < notes.length; i++) {
      this._tone(notes[i], i * 0.11, 0.22, 'triangle', 0.12);
    }
  };

  global.SoundEngine = SoundEngine;
})(typeof window !== 'undefined' ? window : globalThis);