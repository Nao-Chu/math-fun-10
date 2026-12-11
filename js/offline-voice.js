/* 离线语音答题：浏览器内运行 Vosk 中文小模型，语法限定数字，不依赖厂商在线服务 */
(function (global) {
  'use strict';

  var MODEL_PARTS = ['part-00', 'part-01', 'part-02'];
  var MODEL_BYTES = 43899825;
  var MODEL_CACHE = 'mathfun-voice-v1';
  var MODEL_CACHE_KEY = 'assets/model/voice/vosk-model-small-cn.tar.gz';
  // 44MB 超过 jsDelivr 单文件 20MB 上限，拆成 3 块并行下载；GitHub Pages 太慢，仅作最后兜底
  var PART_SOURCES = [
    'https://testingcf.jsdelivr.net/gh/Nao-Chu/math-fun-10@5d0411028984af1425c29c6623b2707ef71db567/assets/model/voice/parts/',
    'https://gcore.jsdelivr.net/gh/Nao-Chu/math-fun-10@5d0411028984af1425c29c6623b2707ef71db567/assets/model/voice/parts/',
    'assets/model/voice/parts/'
  ];
  var VOSK_SOURCES = [
    'https://testingcf.jsdelivr.net/gh/Nao-Chu/math-fun-10@5d0411028984af1425c29c6623b2707ef71db567/js/vosk.js',
    'https://gcore.jsdelivr.net/gh/Nao-Chu/math-fun-10@5d0411028984af1425c29c6623b2707ef71db567/js/vosk.js',
    'js/vosk.js'
  ];
  var SAMPLE_RATE = 16000;
  var DIGITS = [
    '零', '〇', '一', '二', '两', '三', '四', '五', '六', '七', '八', '九',
    '十', '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十',
    '[unk]'
  ];
  var GRAMMAR = JSON.stringify(DIGITS);

  var enginePromise = null;
  var modelPromise = null;

  function supported() {
    return !!(global.Worker && global.WebAssembly &&
      global.navigator && global.navigator.mediaDevices &&
      global.navigator.mediaDevices.getUserMedia &&
      (global.AudioContext || global.webkitAudioContext));
  }

  function loadEngine() {
    if (global.Vosk) return Promise.resolve(global.Vosk);
    if (enginePromise) return enginePromise;
    enginePromise = new Promise(function (resolve, reject) {
      var i = 0;
      function next() {
        if (i >= VOSK_SOURCES.length) {
          enginePromise = null;
          reject(new Error('语音引擎下载失败'));
          return;
        }
        var script = global.document.createElement('script');
        script.src = VOSK_SOURCES[i++];
        script.onload = function () {
          if (global.Vosk) resolve(global.Vosk);
          else next();
        };
        script.onerror = next;
        global.document.head.appendChild(script);
      }
      next();
    });
    return enginePromise;
  }

  function fetchPart(url, onBytes) {
    return new Promise(function (resolve, reject) {
      var ctrl = global.AbortController ? new global.AbortController() : null;
      var idle = null;
      function bump() {
        if (!ctrl) return;
        clearTimeout(idle);
        idle = setTimeout(function () { ctrl.abort(); }, 20000);
      }
      function finish(fn, value) {
        clearTimeout(idle);
        fn(value);
      }
      bump();
      global.fetch(url, ctrl ? { signal: ctrl.signal } : undefined).then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        if (!res.body || !res.body.getReader) return res.arrayBuffer();
        var reader = res.body.getReader();
        var chunks = [];
        var total = 0;
        function pump() {
          return reader.read().then(function (r) {
            if (r.done) {
              var out = new Uint8Array(total);
              var off = 0;
              chunks.forEach(function (c) { out.set(c, off); off += c.length; });
              return out.buffer;
            }
            bump();
            chunks.push(r.value);
            total += r.value.length;
            if (onBytes) onBytes(r.value.length);
            return pump();
          });
        }
        return pump();
      }).then(function (buf) {
        finish(resolve, buf);
      }).catch(function (err) {
        finish(reject, err);
      });
    });
  }

  function downloadParts(onProgress) {
    var loaded = [];
    var i;
    for (i = 0; i < MODEL_PARTS.length; i++) loaded.push(0);
    function report() {
      if (!onProgress) return;
      var total = 0;
      for (var j = 0; j < loaded.length; j++) total += loaded[j];
      onProgress(total);
    }
    report();
    return Promise.all(MODEL_PARTS.map(function (name, idx) {
      function trySource(si) {
        if (si >= PART_SOURCES.length) return Promise.reject(new Error('语音包下载失败'));
        loaded[idx] = 0;
        report();
        var url = new URL(PART_SOURCES[si] + name, global.location.href).href;
        return fetchPart(url, function (n) {
          loaded[idx] += n;
          report();
        }).catch(function () {
          return trySource(si + 1);
        });
      }
      return trySource(0);
    })).then(function (parts) {
      return new global.Blob(parts, { type: 'application/gzip' });
    });
  }

  function getModelBlob(onProgress) {
    var key = new URL(MODEL_CACHE_KEY, global.location.href).href;
    var cached = global.caches
      ? global.caches.open(MODEL_CACHE).then(function (c) { return c.match(key); }).catch(function () { return null; })
      : Promise.resolve(null);
    return cached.then(function (hit) {
      if (hit) return hit.blob();
      return downloadParts(onProgress).then(function (blob) {
        if (global.caches) {
          global.caches.open(MODEL_CACHE).then(function (c) {
            return c.put(key, new Response(blob, { headers: { 'Content-Type': 'application/gzip' } }));
          }).catch(function () {});
        }
        return blob;
      });
    });
  }

  function loadModel(onProgress) {
    if (modelPromise) return modelPromise;
    modelPromise = loadEngine().then(function (Vosk) {
      return getModelBlob(onProgress).then(function (blob) {
        var url = URL.createObjectURL(blob);
        return Vosk.createModel(url, -1).then(function (model) {
          URL.revokeObjectURL(url);
          return model;
        }, function (err) {
          URL.revokeObjectURL(url);
          throw err;
        });
      });
    });
    modelPromise.catch(function () {
      modelPromise = null;
    });
    return modelPromise;
  }

  function Resampler(inRate, outRate) {
    this.ratio = inRate / outRate;
    this.pos = 0;
  }

  // 线性插值降采样到 16k，保留跨块的小数位置
  Resampler.prototype.process = function (input) {
    var out = new Float32Array(Math.ceil(input.length / this.ratio) + 1);
    var written = 0;
    var pos = this.pos;
    while (pos < input.length - 1) {
      var i = Math.floor(pos);
      var frac = pos - i;
      out[written++] = input[i] * (1 - frac) + input[i + 1] * frac;
      pos += this.ratio;
    }
    this.pos = pos - input.length;
    return out.subarray(0, written);
  };

  function VoicePad(opts) {
    opts = opts || {};
    this.onAnswer = opts.onAnswer || function () {};
    this.onTranscript = opts.onTranscript || function () {};
    this.onState = opts.onState || function () {};
    this.supported = supported();
    this.enabled = false;
    this.starting = false;
    this.model = null;
    this.rec = null;
    this.stream = null;
    this.ctx = null;
    this.source = null;
    this.processor = null;
    this.sink = null;
    this.resampler = null;
    this.suppressUntil = 0;
  }

  VoicePad.prototype.setEnabled = function (enabled) {
    this.enabled = !!enabled;
    if (enabled) {
      this._start();
    } else {
      this._stopAudio();
    }
  };

  VoicePad.prototype.retry = function () {
    if (!this.supported) return;
    this.failed = false;
    this.setEnabled(true);
  };

  VoicePad.prototype._start = function () {
    if (!this.supported || this.starting) return;
    var self = this;
    this.starting = true;
    this.onState('loading');
    loadModel(function (loaded) {
      self.onState('loading', { progress: Math.min(0.95, loaded / MODEL_BYTES) });
    }).then(function (model) {
      self.model = model;
      if (global.localStorage) {
        try { global.localStorage.setItem('mathfun10.voice.modelReady', '1'); } catch (e) {}
      }
      if (!self.enabled) return null;
      return self._startMic();
    }).catch(function (err) {
      self.enabled = false;
      self._stopAudio();
      self.onState('error', (err && err.message) || '离线语音没有启动成功');
    }).then(function () {
      self.starting = false;
    });
  };

  VoicePad.prototype._startMic = function () {
    var self = this;
    if (this.stream) return Promise.resolve();
    return global.navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true }
    }).then(function (stream) {
      if (!self.enabled) {
        stream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} });
        return;
      }
      self.stream = stream;
      var Ctx = global.AudioContext || global.webkitAudioContext;
      var ctx;
      try {
        ctx = new Ctx({ sampleRate: SAMPLE_RATE });
      } catch (e) {
        ctx = new Ctx();
      }
      self.ctx = ctx;
      self.resampler = ctx.sampleRate === SAMPLE_RATE ? null : new Resampler(ctx.sampleRate, SAMPLE_RATE);
      self._ensureRecognizer();
      self.source = ctx.createMediaStreamSource(stream);
      self.processor = ctx.createScriptProcessor(4096, 1, 1);
      self.processor.onaudioprocess = function (event) {
        if (!self.enabled || !self.rec) return;
        var input = event.inputBuffer.getChannelData(0);
        var data = self.resampler ? self.resampler.process(input) : input;
        if (!data.length) return;
        try {
          self.rec.acceptWaveformFloat(data, SAMPLE_RATE);
        } catch (e) {
          // 识别器切换间隙偶发的发送失败，忽略
        }
      };
      self.sink = ctx.createGain();
      self.sink.gain.value = 0;
      self.source.connect(self.processor);
      self.processor.connect(self.sink);
      self.sink.connect(ctx.destination);
      if (ctx.state === 'suspended' && ctx.resume) ctx.resume().catch(function () {});
      self.onState('listening');
    }).catch(function (err) {
      self.enabled = false;
      self._stopAudio();
      var name = err && err.name;
      if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
        self.onState('blocked');
      } else if (name === 'NotFoundError' || name === 'NotReadableError' || name === 'NotSupportedError') {
        self.onState('no-mic');
      } else {
        self.onState('error', (err && err.message) || '麦克风打开失败');
      }
    });
  };

  VoicePad.prototype._ensureRecognizer = function () {
    if (this.rec || !this.model) return;
    var self = this;
    this.rec = new this.model.KaldiRecognizer(SAMPLE_RATE, GRAMMAR);
    this.rec.on('partialresult', function (message) {
      var text = message && message.result && message.result.partial;
      if (text) self.onTranscript(text, false);
    });
    this.rec.on('result', function (message) {
      var text = message && message.result && message.result.text;
      if (!text) return;
      self.onTranscript(text, true);
      if (!self.enabled || Date.now() < self.suppressUntil) return;
      var value = global.MathVoice && global.MathVoice.parseAnswer(text);
      if (value !== null && value !== undefined) {
        self.suppressUntil = Date.now() + 1200;
        self.onAnswer(value);
      }
    });
    this.rec.on('error', function (message) {
      self.onState('error', (message && message.error) || '离线识别出错');
    });
  };

  VoicePad.prototype._stopAudio = function () {
    if (this.processor) {
      try { this.processor.disconnect(); } catch (e) {}
      this.processor.onaudioprocess = null;
      this.processor = null;
    }
    if (this.source) {
      try { this.source.disconnect(); } catch (e) {}
      this.source = null;
    }
    if (this.sink) {
      try { this.sink.disconnect(); } catch (e) {}
      this.sink = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach(function (track) {
        try { track.stop(); } catch (e) {}
      });
      this.stream = null;
    }
    if (this.ctx) {
      try { this.ctx.close(); } catch (e) {}
      this.ctx = null;
    }
    this.resampler = null;
  };

  var api = {
    VoicePad: VoicePad,
    supported: supported,
    GRAMMAR: GRAMMAR,
    MODEL_PARTS: MODEL_PARTS,
    MODEL_BYTES: MODEL_BYTES,
    MODEL_CACHE_KEY: MODEL_CACHE_KEY,
    PART_SOURCES: PART_SOURCES
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  global.MathOfflineVoice = api;
})(typeof window !== 'undefined' ? window : globalThis);