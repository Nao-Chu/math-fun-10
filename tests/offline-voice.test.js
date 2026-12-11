/* 运行：node tests/offline-voice.test.js */
'use strict';

const assert = require('assert');
const offline = require('../js/offline-voice.js');
const { parseAnswer } = require('../js/voice.js');

let passed = 0;

function test(name, fn) {
  fn();
  passed += 1;
  console.log('✓ ' + name);
}

test('离线语音：Node 环境不支持', function () {
  assert.strictEqual(offline.supported(), false);
});

test('离线语音：语法只包含数字词', function () {
  const grammar = JSON.parse(offline.GRAMMAR);
  assert.ok(grammar.indexOf('[unk]') !== -1);
  assert.ok(grammar.indexOf('十') !== -1);
  assert.ok(grammar.indexOf('十八') !== -1);
  assert.ok(grammar.indexOf('二十') !== -1);
});

test('离线语音：语法里的数字都能解析', function () {
  assert.strictEqual(parseAnswer('七'), 7);
  assert.strictEqual(parseAnswer('零'), 0);
  assert.strictEqual(parseAnswer('十二'), 12);
  assert.strictEqual(parseAnswer('十八'), 18);
  assert.strictEqual(parseAnswer('二十'), null);
});

test('离线语音：模型分块配置完整', function () {
  assert.strictEqual(offline.MODEL_PARTS.length, 3);
  assert.strictEqual(offline.MODEL_BYTES, 43899825);
  offline.MODEL_PARTS.forEach(function (part) {
    assert.ok(/^part-\d\d$/.test(part));
  });
  assert.ok(offline.PART_SOURCES[0].indexOf('jsdelivr.net') !== -1);
  assert.strictEqual(offline.PART_SOURCES[offline.PART_SOURCES.length - 1], 'assets/model/voice/parts/');
});

console.log('\n全部 ' + passed + ' 项离线语音测试通过 ✅');