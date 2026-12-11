/* 数字手写识别：笔画光栅化、数字分割、MNIST 风格归一化与量化 CNN 推理，无第三方依赖 */
(function (global) {
  'use strict';

  var MODEL_URL = 'assets/model/digits.json';
  var MODEL_VERSION = '2';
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
    if (!json || !json.layers || !json.arch) throw new Error('模型格式不对');
    this.arch = json.arch;
    this.layers = {};
    var names = [
      'conv1.weight', 'conv1.bias', 'conv2.weight', 'conv2.bias',
      'fc1.weight', 'fc1.bias', 'fc2.weight', 'fc2.bias'
    ];
    for (var i = 0; i < names.length; i++) {
      var raw = json.layers[names[i]];
      var decoded = decodeInt8(raw.data, raw.scale);
      var floats = new Float32Array(decoded.data.length);
      for (var k = 0; k < floats.length; k++) {
        floats[k] = decoded.data[k] * decoded.scale;
      }
      this.layers[names[i]] = floats;
    }
    this.ready = true;
    this.loading = Promise.resolve(this);
  };

  DigitNet.prototype.predict = function (pixels) {
    if (!this.ready) return null;
    var c1n = this.arch.c1;
    var c2n = this.arch.c2;
    var f1n = this.arch.f1;
    var l = this.layers;
    var w1 = l['conv1.weight'];
    var b1 = l['conv1.bias'];
    var w2 = l['conv2.weight'];
    var b2 = l['conv2.bias'];
    var wf1 = l['fc1.weight'];
    var bf1 = l['fc1.bias'];
    var wf2 = l['fc2.weight'];
    var bf2 = l['fc2.bias'];

    // conv1 5×5 pad2 + ReLU：1×28×28 → c1×28×28
    var conv1 = new Float32Array(c1n * 784);
    for (var oy = 0; oy < 28; oy++) {
      for (var ox = 0; ox < 28; ox++) {
        for (var oc = 0; oc < c1n; oc++) {
          var sum = b1[oc];
          var wb = oc * 25;
          for (var ky = 0; ky < 5; ky++) {
            var iy = oy + ky - 2;
            if (iy < 0 || iy > 27) continue;
            for (var kx = 0; kx < 5; kx++) {
              var ix = ox + kx - 2;
              if (ix < 0 || ix > 27) continue;
              var v = pixels[iy * 28 + ix];
              if (v) sum += v * w1[wb + ky * 5 + kx];
            }
          }
          conv1[(oc * 28 + oy) * 28 + ox] = sum > 0 ? sum : 0;
        }
      }
    }

    // 2×2 最大池化：c1×28×28 → c1×14×14
    var c1w = c1n * 14 * 14;
    var p1 = new Float32Array(c1w);
    for (var c = 0; c < c1n; c++) {
      for (var y = 0; y < 14; y++) {
        for (var x = 0; x < 14; x++) {
          var m = 0;
          for (var dy = 0; dy < 2; dy++) {
            for (var dx = 0; dx < 2; dx++) {
              var pv = conv1[(c * 28 + (y * 2 + dy)) * 28 + (x * 2 + dx)];
              if (pv > m) m = pv;
            }
          }
          p1[(c * 14 + y) * 14 + x] = m;
        }
      }
    }

    // conv2 5×5 pad2 + ReLU：c1×14×14 → c2×14×14
    var conv2 = new Float32Array(c2n * 196);
    var w2Stride = c1n * 25;
    for (var oy2 = 0; oy2 < 14; oy2++) {
      for (var ox2 = 0; ox2 < 14; ox2++) {
        for (var oc2 = 0; oc2 < c2n; oc2++) {
          var sum2 = b2[oc2];
          var wb2 = oc2 * w2Stride;
          for (var ky2 = 0; ky2 < 5; ky2++) {
            var iy2 = oy2 + ky2 - 2;
            if (iy2 < 0 || iy2 > 13) continue;
            for (var kx2 = 0; kx2 < 5; kx2++) {
              var ix2 = ox2 + kx2 - 2;
              if (ix2 < 0 || ix2 > 13) continue;
              var koff = ky2 * 5 + kx2;
              for (var ci = 0; ci < c1n; ci++) {
                var pv2 = p1[(ci * 14 + iy2) * 14 + ix2];
                if (pv2) sum2 += pv2 * w2[wb2 + ci * 25 + koff];
              }
            }
          }
          conv2[(oc2 * 14 + oy2) * 14 + ox2] = sum2 > 0 ? sum2 : 0;
        }
      }
    }

    // 2×2 最大池化：c2×14×14 → c2×7×7
    var flatSize = c2n * 49;
    var flat = new Float32Array(flatSize);
    for (var c2 = 0; c2 < c2n; c2++) {
      for (var y2 = 0; y2 < 7; y2++) {
        for (var x2 = 0; x2 < 7; x2++) {
          var m2 = 0;
          for (var dy2 = 0; dy2 < 2; dy2++) {
            for (var dx2 = 0; dx2 < 2; dx2++) {
              var pv3 = conv2[(c2 * 14 + (y2 * 2 + dy2)) * 14 + (x2 * 2 + dx2)];
              if (pv3 > m2) m2 = pv3;
            }
          }
          flat[(c2 * 7 + y2) * 7 + x2] = m2;
        }
      }
    }

    // 全连接 1：flatSize → f1，ReLU
    var hid = new Float32Array(f1n);
    for (var u = 0; u < f1n; u++) {
      var s1 = bf1[u];
      var base1 = u * flatSize;
      for (var k1 = 0; k1 < flatSize; k1++) s1 += flat[k1] * wf1[base1 + k1];
      hid[u] = s1 > 0 ? s1 : 0;
    }

    // 全连接 2：f1 → 10
    var logits = new Float32Array(10);
    var best = -Infinity;
    for (var c3 = 0; c3 < 10; c3++) {
      var s3 = bf2[c3];
      var base3 = c3 * f1n;
      for (var k3 = 0; k3 < f1n; k3++) s3 += hid[k3] * wf2[base3 + k3];
      logits[c3] = s3;
      if (s3 > best) best = s3;
    }
    var sum3 = 0;
    for (var c4 = 0; c4 < 10; c4++) sum3 += Math.exp(logits[c4] - best);
    var digit = 0;
    for (var c5 = 1; c5 < 10; c5++) {
      if (logits[c5] > logits[digit]) digit = c5;
    }
    return { digit: digit, confidence: 1 / sum3, logits: logits };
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

  Handpad.prototype._paint = function (ctx, stroke, lineWidth) {
    var pts = stroke.points;
    if (!pts.length) return;
    var lw = lineWidth || stroke.width;
    if (pts.length === 1) {
      ctx.beginPath();
      ctx.arc(pts[0].x, pts[0].y, lw / 2, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    ctx.lineWidth = lw;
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
    // MNIST 笔迹在 28×28 里约 3px 粗；按字高换算成识别用线宽，避免大字变细、小字变粗
    var recogWidth = Math.max(12, bbox.h * 0.15);
    for (var i = 0; i < this.strokes.length; i++) {
      this._paint(ctx, this.strokes[i], Math.max(this.strokes[i].width, recogWidth));
    }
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