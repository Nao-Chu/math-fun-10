/* 数字手写识别：笔画光栅化、数字分割、MNIST 风格归一化与量化 MLP 推理，无第三方依赖 */
(function (global) {
  'use strict';

  var MODEL_URL = 'assets/model/digits.json';
  var MODEL_VERSION = '1';
  var RASTER = 320; // 识别光栅边长
  var PAD = 18; // 光栅内边距
  var MIN_GAP_RATIO = 0.14; // 数字间的最小空隙（相对字高）

  function decodeInt8(b64, scale) {
    var bin = global.atob(b64);
    var data = new Int8Array(bin.length);
    for (var i = 0; i < bin.length; i++) {
      data[i] = (bin.charCodeAt(i) << 24) >> 24;
    }
    return { data: data, scale: scale };
  }

  function DigitNet() {
    this.ready = false;
    this.loading = null;
  }

  DigitNet.prototype.load = function (url) {
    if (this.ready) return Promise.resolve(this);
    if (this.loading) return this.loading;
    if (!global.fetch) return Promise.resolve(null);
    var self = this;
    this.loading = global
      .fetch((url || MODEL_URL) + '?v=' + MODEL_VERSION)
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (json) {
        self.setModel(json);
        return self;
      })
      .catch(function () {
        self.loading = null;
        return null;
      });
    return this.loading;
  };

  DigitNet.prototype.setModel = function (json) {
    this.inSize = json.arch[0];
    this.hidSize = json.arch[1];
    this.outSize = json.arch[2];
    this.w1 = decodeInt8(json.w1.data, json.w1.scale);
    this.b1 = decodeInt8(json.b1.data, json.b1.scale);
    this.w2 = decodeInt8(json.w2.data, json.w2.scale);
    this.b2 = decodeInt8(json.b2.data, json.b2.scale);
    this.ready = true;
    this.loading = Promise.resolve(this);
  };

  DigitNet.prototype.predict = function (pixels) {
    if (!this.ready) return null;
    var n1 = this.hidSize;
    var n2 = this.outSize;
    var w1 = this.w1.data;
    var b1 = this.b1.data;
    var hid = new Float32Array(n1);
    for (var k = 0; k < this.inSize; k++) {
      var v = pixels[k];
      if (v <= 0) continue;
      var base = k * n1;
      for (var j = 0; j < n1; j++) hid[j] += v * w1[base + j];
    }
    var s1 = this.w1.scale;
    var sb1 = this.b1.scale;
    for (var j1 = 0; j1 < n1; j1++) {
      var h = hid[j1] * s1 + b1[j1] * sb1;
      hid[j1] = h > 0 ? h : 0;
    }
    var w2 = this.w2.data;
    var b2 = this.b2.data;
    var s2 = this.w2.scale;
    var sb2 = this.b2.scale;
    var logits = new Float32Array(n2);
    var best = -Infinity;
    for (var c = 0; c < n2; c++) {
      var acc = 0;
      for (var k2 = 0; k2 < n1; k2++) acc += hid[k2] * w2[k2 * n2 + c];
      logits[c] = acc * s2 + b2[c] * sb2;
      if (logits[c] > best) best = logits[c];
    }
    var sum = 0;
    for (var c2 = 0; c2 < n2; c2++) sum += Math.exp(logits[c2] - best);
    var digit = 0;
    for (var c3 = 1; c3 < n2; c3++) {
      if (logits[c3] > logits[digit]) digit = c3;
    }
    return { digit: digit, confidence: 1 / sum, logits: logits };
  };

  // 按竖直投影空隙把光栅切成数字外接框
  function segment(raster, size, gapRatio) {
    var col = new Uint16Array(size);
    var minX = size;
    var maxX = -1;
    var minY = size;
    var maxY = -1;
    for (var y = 0; y < size; y++) {
      var off = y * size;
      for (var x = 0; x < size; x++) {
        if (raster[off + x] > 60) {
          col[x] += 1;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < 0) return null;
    var minGap = Math.max(10, Math.round((maxY - minY + 1) * gapRatio));

    var spans = [];
    var start = -1;
    var gap = 0;
    for (var xx = minX; xx <= maxX; xx++) {
      if (col[xx] > 0) {
        if (start === -1) start = xx;
        gap = 0;
      } else if (start !== -1) {
        gap += 1;
        if (gap >= minGap) {
          spans.push([start, xx - gap]);
          start = -1;
          gap = 0;
        }
      }
    }
    if (start !== -1) spans.push([start, maxX]);

    var boxes = [];
    for (var s = 0; s < spans.length; s++) {
      var bx0 = spans[s][0];
      var bx1 = spans[s][1];
      var top = size;
      var bottom = -1;
      for (var yy = 0; yy < size; yy++) {
        for (var xx2 = bx0; xx2 <= bx1; xx2++) {
          if (raster[yy * size + xx2] > 60) {
            if (yy < top) top = yy;
            bottom = yy;
            break;
          }
        }
      }
      if (bottom < 0) continue;
      boxes.push({ x: bx0, y: top, w: bx1 - bx0 + 1, h: bottom - top + 1 });
    }
    return boxes;
  }

  // 把数字裁片缩放到 20×20，再按质心平移到 28×28 中心
  function normalizeDigit(sourceCanvas, box, scratchCanvas) {
    var sctx = scratchCanvas.getContext('2d');
    sctx.clearRect(0, 0, 20, 20);
    var scale = 20 / Math.max(box.w, box.h);
    var dw = Math.max(1, Math.round(box.w * scale));
    var dh = Math.max(1, Math.round(box.h * scale));
    sctx.drawImage(
      sourceCanvas,
      box.x, box.y, box.w, box.h,
      Math.floor((20 - dw) / 2), Math.floor((20 - dh) / 2), dw, dh
    );
    var data = sctx.getImageData(0, 0, 20, 20).data;
    var small = new Float32Array(400);
    var mass = 0;
    var mx = 0;
    var my = 0;
    for (var y = 0; y < 20; y++) {
      for (var x = 0; x < 20; x++) {
        var v = data[(y * 20 + x) * 4 + 3] / 255;
        small[y * 20 + x] = v;
        mass += v;
        mx += v * (x + 0.5);
        my += v * (y + 0.5);
      }
    }
    var pixels = new Float32Array(784);
    if (mass <= 0) return pixels;
    var dx = Math.round(14 - (mx / mass + 4));
    var dy = Math.round(14 - (my / mass + 4));
    for (var sy = 0; sy < 20; sy++) {
      for (var sx = 0; sx < 20; sx++) {
        var val = small[sy * 20 + sx];
        if (val <= 0) continue;
        var tx = sx + 4 + dx;
        var ty = sy + 4 + dy;
        if (tx < 0 || tx > 27 || ty < 0 || ty > 27) continue;
        pixels[ty * 28 + tx] = val;
      }
    }
    return pixels;
  }

  function Handpad(canvas, opts) {
    opts = opts || {};
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.net = opts.net || null;
    this.onChange = opts.onChange || function () {};
    this.strokes = [];
    this.current = null;
    this.enabled = true;
    this.result = null;
    this.status = 'empty';
    this.recognizeTimer = null;
    this.width = 0;
    this.height = 0;
    this.pixelRatio = 1;
    this._rasterCanvas = null;
    this._scratchCanvas = null;

    var self = this;
    canvas.addEventListener('pointerdown', function (e) { self._down(e); });
    canvas.addEventListener('pointermove', function (e) { self._move(e); });
    canvas.addEventListener('pointerup', function (e) { self._up(e); });
    canvas.addEventListener('pointercancel', function (e) { self._up(e); });
    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    this.resize();
    if (global.ResizeObserver) {
      new global.ResizeObserver(function () { self.resize(); }).observe(canvas);
    }
  }

  Handpad.prototype.resize = function () {
    var rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    var oldW = this.width;
    var oldH = this.height;
    this.width = rect.width;
    this.height = rect.height;
    if (oldW > 0 && oldH > 0 && (oldW !== this.width || oldH !== this.height)) {
      var sx = this.width / oldW;
      var sy = this.height / oldH;
      var lists = [this.strokes];
      if (this.current) lists.push([this.current]);
      for (var i = 0; i < lists.length; i++) {
        for (var j = 0; j < lists[i].length; j++) {
          var pts = lists[i][j].points;
          for (var k = 0; k < pts.length; k++) {
            pts[k].x *= sx;
            pts[k].y *= sy;
          }
        }
      }
    }
    var dpr = Math.min(3, global.devicePixelRatio || 1);
    this.pixelRatio = dpr;
    var w = Math.round(this.width * dpr);
    var h = Math.round(this.height * dpr);
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
    this.redraw();
  };

  Handpad.prototype._point = function (e) {
    var rect = this.canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  Handpad.prototype._down = function (e) {
    if (!this.enabled) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    if (this.canvas.setPointerCapture) {
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch (err) {}
    }
    this.current = { points: [this._point(e)], width: 12 };
    this._clearTimer();
    this.redraw();
  };

  Handpad.prototype._move = function (e) {
    if (!this.enabled || !this.current) return;
    e.preventDefault();
    var pt = this._point(e);
    var pts = this.current.points;
    var last = pts[pts.length - 1];
    if (Math.abs(last.x - pt.x) + Math.abs(last.y - pt.y) < 1.5) return;
    pts.push(pt);
    this.redraw();
  };

  Handpad.prototype._up = function (e) {
    if (!this.current) return;
    var stroke = this.current;
    this.current = null;
    if (stroke.points.length) {
      this.strokes.push(stroke);
      this._scheduleRecognize();
    }
    this.redraw();
  };

  Handpad.prototype._paint = function (ctx, stroke) {
    var pts = stroke.points;
    if (!pts.length) return;
    if (pts.length === 1) {
      ctx.beginPath();
      ctx.arc(pts[0].x, pts[0].y, stroke.width / 2, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    ctx.lineWidth = stroke.width;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
  };

  Handpad.prototype.redraw = function () {
    var ctx = this.ctx;
    ctx.setTransform(this.pixelRatio, 0, 0, this.pixelRatio, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);
    ctx.strokeStyle = '#3B3552';
    ctx.fillStyle = '#3B3552';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (var i = 0; i < this.strokes.length; i++) this._paint(ctx, this.strokes[i]);
    if (this.current) this._paint(ctx, this.current);
  };

  Handpad.prototype._clearTimer = function () {
    if (this.recognizeTimer) {
      clearTimeout(this.recognizeTimer);
      this.recognizeTimer = null;
    }
  };

  Handpad.prototype._scheduleRecognize = function () {
    var self = this;
    this._clearTimer();
    this.recognizeTimer = setTimeout(function () {
      self.recognizeTimer = null;
      self.recognize();
    }, 260);
  };

  Handpad.prototype._setResult = function (result, status) {
    this.result = result;
    this.status = status;
    this.onChange(result, status);
  };

  Handpad.prototype._bounds = function () {
    var minX = Infinity;
    var minY = Infinity;
    var maxX = -Infinity;
    var maxY = -Infinity;
    for (var i = 0; i < this.strokes.length; i++) {
      var stroke = this.strokes[i];
      var half = stroke.width / 2;
      for (var j = 0; j < stroke.points.length; j++) {
        var p = stroke.points[j];
        if (p.x - half < minX) minX = p.x - half;
        if (p.y - half < minY) minY = p.y - half;
        if (p.x + half > maxX) maxX = p.x + half;
        if (p.y + half > maxY) maxY = p.y + half;
      }
    }
    if (!(maxX > minX && maxY > minY)) return null;
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
  };

  Handpad.prototype._rasterize = function () {
    var bbox = this._bounds();
    if (!bbox) return null;
    if (!this._rasterCanvas) {
      this._rasterCanvas = document.createElement('canvas');
    }
    var canvas = this._rasterCanvas;
    canvas.width = RASTER;
    canvas.height = RASTER;
    var ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, RASTER, RASTER);
    var inner = RASTER - PAD * 2;
    var scale = Math.min(inner / bbox.w, inner / bbox.h);
    ctx.save();
    ctx.translate(
      (RASTER - bbox.w * scale) / 2 - bbox.x * scale,
      (RASTER - bbox.h * scale) / 2 - bbox.y * scale
    );
    ctx.scale(scale, scale);
    ctx.strokeStyle = '#000';
    ctx.fillStyle = '#000';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (var i = 0; i < this.strokes.length; i++) this._paint(ctx, this.strokes[i]);
    ctx.restore();
    var img = ctx.getImageData(0, 0, RASTER, RASTER).data;
    var alpha = new Uint8Array(RASTER * RASTER);
    for (var p = 0; p < alpha.length; p++) alpha[p] = img[p * 4 + 3];
    return { image: alpha, canvas: canvas };
  };

  Handpad.prototype._scratch = function () {
    if (!this._scratchCanvas) {
      this._scratchCanvas = document.createElement('canvas');
      this._scratchCanvas.width = 20;
      this._scratchCanvas.height = 20;
    }
    return this._scratchCanvas;
  };

  Handpad.prototype.recognize = function () {
    if (!this.net || !this.net.ready) {
      this._setResult(null, 'loading');
      return;
    }
    if (!this.strokes.length) {
      this._setResult(null, 'empty');
      return;
    }
    var raster = this._rasterize();
    if (!raster) {
      this._setResult(null, 'empty');
      return;
    }
    var boxes = segment(raster.image, RASTER, MIN_GAP_RATIO);
    if (!boxes || !boxes.length) {
      this._setResult(null, 'empty');
      return;
    }
    if (boxes.length > 2) {
      this._setResult(null, 'too-many');
      return;
    }
    var scratch = this._scratch();
    var digits = [];
    var confidence = 1;
    for (var i = 0; i < boxes.length; i++) {
      var pixels = normalizeDigit(raster.canvas, boxes[i], scratch);
      var pred = this.net.predict(pixels);
      if (!pred) {
        this._setResult(null, 'loading');
        return;
      }
      digits.push(pred.digit);
      confidence = Math.min(confidence, pred.confidence);
    }
    var value = digits.length === 2 ? digits[0] * 10 + digits[1] : digits[0];
    if (digits.length === 2 && digits[0] === 0) value = digits[1];
    this._setResult(
      { value: value, digits: digits, confidence: confidence },
      value > 18 ? 'over' : 'ok'
    );
  };

  Handpad.prototype.clear = function () {
    this._clearTimer();
    this.strokes = [];
    this.current = null;
    this.redraw();
    this._setResult(null, 'empty');
  };

  Handpad.prototype.setEnabled = function (enabled) {
    this.enabled = !!enabled;
    if (!enabled && this.current) {
      this.current = null;
      this.redraw();
    }
  };

  global.Handwrite = {
    DigitNet: DigitNet,
    Handpad: Handpad,
    segment: segment,
    normalizeDigit: normalizeDigit
  };
})(typeof window !== 'undefined' ? window : globalThis);