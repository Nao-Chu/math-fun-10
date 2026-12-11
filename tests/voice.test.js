/* 运行：node tests/voice.test.js */
'use strict';

const assert = require('assert');
const { parseAnswer } = require('../js/voice.js');

let passed = 0;

function test(name, fn) {
  fn();
  passed += 1;
  console.log('✓ ' + name);
}

test('语音答案：阿拉伯数字 0~18', function () {
  assert.strictEqual(parseAnswer('7'), 7);
  assert.strictEqual(parseAnswer(' 12 '), 12);
  assert.strictEqual(parseAnswer('0'), 0);
  assert.strictEqual(parseAnswer('18'), 18);
  assert.strictEqual(parseAnswer('19'), null);
  assert.strictEqual(parseAnswer('一百'), null);
});

test('语音答案：中文数字', function () {
  assert.strictEqual(parseAnswer('七'), 7);
  assert.strictEqual(parseAnswer('零'), 0);
  assert.strictEqual(parseAnswer('两'), 2);
  assert.strictEqual(parseAnswer('十'), 10);
  assert.strictEqual(parseAnswer('十一'), 11);
  assert.strictEqual(parseAnswer('十八'), 18);
  assert.strictEqual(parseAnswer('一十八'), 18);
  assert.strictEqual(parseAnswer('二十'), null);
});

test('语音答案：句子中提取', function () {
  assert.strictEqual(parseAnswer('答案是七'), 7);
  assert.strictEqual(parseAnswer('等于 15 呀'), 15);
  assert.strictEqual(parseAnswer('我觉得是十二。'), 12);
  assert.strictEqual(parseAnswer('不知道'), null);
  assert.strictEqual(parseAnswer(''), null);
  assert.strictEqual(parseAnswer(null), null);
});

test('语音答案：取句子里最后一个数字', function () {
  assert.strictEqual(parseAnswer('嗯，等于六'), 6);
  assert.strictEqual(parseAnswer('八加八等于十六'), 16);
  assert.strictEqual(parseAnswer('一 六'), 6);
  assert.strictEqual(parseAnswer('十九'), null);
});

console.log('\n全部 ' + passed + ' 项语音测试通过 ✅');