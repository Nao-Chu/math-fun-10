/* 运行：node tests/core.test.js */
'use strict';

const assert = require('assert');
const core = require('../js/core.js');

let passed = 0;

function test(name, fn) {
  fn();
  passed += 1;
  console.log('✓ ' + name);
}

function fakeStorage(initial) {
  const store = Object.assign({}, initial || {});
  return {
    store: store,
    getItem: function (k) { return k in store ? store[k] : null; },
    setItem: function (k, v) { store[k] = String(v); },
    removeItem: function (k) { delete store[k]; }
  };
}

test('出题：默认简易版，每轮 10 道、不重复、10 以内', function () {
  for (let round = 0; round < 300; round += 1) {
    const questions = core.generateRound(10);
    assert.strictEqual(questions.length, 10);
    const keys = new Set(questions.map(core.questionKey));
    assert.strictEqual(keys.size, 10);
    questions.forEach(function (q) {
      assert.ok(q.a >= 0 && q.a <= 10, 'a 越界');
      assert.ok(q.b >= 0 && q.b <= 10, 'b 越界');
      assert.ok(q.answer >= 0 && q.answer <= 10, '答案应为 0-10');
      if (q.op === '+') {
        assert.strictEqual(q.a + q.b, q.answer);
        assert.ok(q.a + q.b <= 10);
      } else {
        assert.strictEqual(q.op, '-');
        assert.strictEqual(q.a - q.b, q.answer);
        assert.ok(q.b <= q.a, '减法不应出现负数');
      }
    });
  }
});

test('出题：进阶版保持 20 以内范围', function () {
  let sawBig = false;
  for (let round = 0; round < 200; round += 1) {
    const questions = core.generateRound(10, 'full');
    assert.strictEqual(questions.length, 10);
    questions.forEach(function (q) {
      assert.ok(q.a >= 0 && q.a <= 9, 'a 越界');
      assert.ok(q.b >= 0 && q.b <= 9, 'b 越界');
      assert.ok(q.answer >= 0 && q.answer <= 18, '答案应为 0-18');
      if (q.op === '+') {
        assert.ok(q.a + q.b <= 18);
      } else {
        assert.ok(q.b <= q.a, '减法不应出现负数');
      }
      if (q.answer > 10) sawBig = true;
    });
  }
  assert.ok(sawBig, '进阶版应出现大于 10 的答案');
});

test('加减法生成器覆盖各自答案范围', function () {
  const easyAdd = new Set();
  const easySub = new Set();
  const fullAdd = new Set();
  const fullSub = new Set();
  for (let i = 0; i < 6000; i += 1) {
    easyAdd.add(core.makeAddition().answer);
    easySub.add(core.makeSubtraction().answer);
    fullAdd.add(core.makeAddition('full').answer);
    fullSub.add(core.makeSubtraction('full').answer);
  }
  for (let n = 0; n <= 10; n += 1) {
    assert.ok(easyAdd.has(n), '简易加法缺少答案 ' + n);
    assert.ok(easySub.has(n), '简易减法缺少答案 ' + n);
  }
  for (let n = 0; n <= 18; n += 1) {
    assert.ok(fullAdd.has(n), '进阶加法缺少答案 ' + n);
  }
  for (let n = 0; n <= 9; n += 1) {
    assert.ok(fullSub.has(n), '进阶减法缺少答案 ' + n);
  }
});

test('难度：默认为简易版，存档可切换并容错', function () {
  assert.strictEqual(core.DEFAULT_DIFFICULTY, 'easy');
  assert.strictEqual(core.defaultProfile('甲').difficulty, 'easy');
  assert.strictEqual(core.normalizeProfile({}, '甲').difficulty, 'easy');
  assert.strictEqual(core.normalizeProfile({ difficulty: 'full' }, '甲').difficulty, 'full');
  assert.strictEqual(core.normalizeProfile({ difficulty: '没这个' }, '甲').difficulty, 'easy');
  const easyEntry = { a: 10, b: 3, op: '-', answer: 7, wrongCount: 1, streak: 0, lastWrong: 1 };
  const tooBig = { a: 11, b: 3, op: '-', answer: 8, wrongCount: 1, streak: 0, lastWrong: 1 };
  const book = core.normalizeProfile({ wrongBook: [easyEntry, tooBig] }, '甲').wrongBook;
  assert.strictEqual(book.length, 1, '错题本应接受 10、拒绝 11');
  assert.strictEqual(book[0].a, 10);
});

test('错题本：答错累计次数并清零连对', function () {
  const book = [];
  const q = { a: 3, b: 4, op: '+', answer: 7 };
  core.addWrong(book, q);
  assert.strictEqual(book.length, 1);
  assert.strictEqual(book[0].wrongCount, 1);
  core.addWrong(book, q);
  assert.strictEqual(book[0].wrongCount, 2);
  assert.strictEqual(book[0].streak, 0);

  core.markReviewCorrect(book, core.questionKey(q));
  assert.strictEqual(book[0].streak, 1);
  core.addWrong(book, q);
  assert.strictEqual(book[0].streak, 0, '再次答错应清零连对');
  assert.strictEqual(book[0].wrongCount, 3);
});

test('错题本：连对 2 次后移除', function () {
  const book = [];
  const q = { a: 9, b: 2, op: '-', answer: 7 };
  core.addWrong(book, q);
  const key = core.questionKey(q);
  const first = core.markReviewCorrect(book, key);
  assert.strictEqual(first.removed, false);
  assert.strictEqual(book.length, 1);
  const second = core.markReviewCorrect(book, key);
  assert.strictEqual(second.removed, true);
  assert.strictEqual(book.length, 0);
  const third = core.markReviewCorrect(book, key);
  assert.strictEqual(third.removed, false);
});

test('错题复习优先挑选错得多的题', function () {
  const book = [
    { key: '1+1', a: 1, b: 1, op: '+', answer: 2, wrongCount: 1, streak: 0, lastWrong: 1 },
    { key: '2+2', a: 2, b: 2, op: '+', answer: 4, wrongCount: 5, streak: 0, lastWrong: 2 }
  ];
  const picked = core.pickReviewQuestions(book, 10);
  assert.strictEqual(picked.length, 2);
  assert.strictEqual(picked[0].a, 2);
  assert.strictEqual(picked[1].a, 1);
});

test('日期 key 为本地日期格式', function () {
  assert.strictEqual(core.todayKey(new Date(2026, 11, 11)), '2026-12-11');
  assert.strictEqual(core.todayKey(new Date(2026, 0, 5)), '2026-01-05');
});

test('计时格式化', function () {
  assert.strictEqual(core.formatClock(0), '0:00');
  assert.strictEqual(core.formatClock(65000), '1:05');
  assert.strictEqual(core.formatClock(600000), '10:00');
});

test('速度评级', function () {
  assert.ok(core.speedLabel(2000).includes('闪电'));
  assert.ok(core.speedLabel(9000).includes('稳'));
});

test('用户名：去空格、截断 12 个字符', function () {
  assert.strictEqual(core.normalizeUsername('  小明  '), '小明');
  assert.strictEqual(core.normalizeUsername(''), '');
  assert.strictEqual(core.normalizeUsername(null), '');
  assert.strictEqual(core.normalizeUsername('一二三四五六七八九十十一十二十三').length, 12);
});

test('账号档案：脏数据回退默认值', function () {
  const fallback = core.normalizeProfile(null, '小明');
  assert.strictEqual(fallback.soundOn, true);
  assert.strictEqual(fallback.dailyGoal, 100);
  assert.strictEqual(fallback.wrongBook.length, 0);
  assert.strictEqual(fallback.xp, 0);
  assert.strictEqual(fallback.challenge.bestScore, 0);

  const cleaned = core.normalizeProfile({
    soundOn: false,
    dailyGoal: 150,
    xp: 120,
    stats: {
      '2026-12-11': { questions: 30, rounds: 3, correct: 25, wrong: 5, seconds: 120.5, challengePlays: 2, challengeCorrect: 11 },
      bad: { questions: 1 },
      '2026-12-10': null
    },
    wrongBook: [
      { a: 2, b: 3, op: '+', answer: 5, wrongCount: 2, streak: 0, lastWrong: 1 },
      { a: 99, b: 3, op: '+', answer: 102, wrongCount: 1 },
      null
    ],
    best: { avgMs: 4000, totalMs: 40000, date: '2026-12-11' },
    challenge: { bestScore: 17, bestDate: '2026-12-11', plays: 3 }
  }, '小明');
  assert.strictEqual(cleaned.soundOn, false);
  assert.strictEqual(cleaned.dailyGoal, 150);
  assert.strictEqual(cleaned.xp, 120);
  assert.strictEqual(cleaned.stats['2026-12-11'].seconds, 120.5);
  assert.strictEqual(cleaned.stats['2026-12-11'].challengePlays, 2);
  assert.ok(!('bad' in cleaned.stats), '非法日期应被丢弃');
  assert.ok(!('2026-12-10' in cleaned.stats), '空记录应被丢弃');
  assert.strictEqual(cleaned.wrongBook.length, 1);
  assert.strictEqual(cleaned.wrongBook[0].key, '2+3');
  assert.strictEqual(cleaned.best.avgMs, 4000);
  assert.strictEqual(cleaned.challenge.bestScore, 17);
});

test('多用户存档：保存后可读取，损坏数据自动恢复', function () {
  const storage = fakeStorage();
  const root = core.loadRoot(storage);
  assert.strictEqual(root.currentUser, '');
  assert.deepStrictEqual(root.users, {});

  core.loginUser(root, '小明', '🐼');
  core.ensureDay(root.users['小明'], '2026-12-11').questions = 40;
  assert.strictEqual(core.saveRoot(storage, root), true);

  const loaded = core.loadRoot(storage);
  assert.strictEqual(loaded.currentUser, '小明');
  assert.strictEqual(loaded.users['小明'].stats['2026-12-11'].questions, 40);
  assert.strictEqual(loaded.users['小明'].avatar, '🐼');

  storage.store[core.ROOT_KEY] = '{broken json';
  const recovered = core.loadRoot(storage);
  assert.strictEqual(recovered.currentUser, '');
  assert.deepStrictEqual(recovered.users, {});
});

test('迁移：旧版单用户存档归入「小勇士」', function () {
  const storage = fakeStorage({
    'mathfun10.v1': JSON.stringify({
      soundOn: false,
      dailyGoal: 100,
      stats: { '2026-12-10': { questions: 50, rounds: 5, correct: 45, wrong: 5, seconds: 300 } },
      wrongBook: [{ a: 4, b: 4, op: '+', answer: 8, wrongCount: 1, streak: 0, lastWrong: 1 }]
    })
  });
  const root = core.loadRoot(storage);
  assert.strictEqual(root.currentUser, core.LEGACY_USER);
  const profile = root.users[core.LEGACY_USER];
  assert.ok(profile, '应创建旧用户');
  assert.strictEqual(profile.soundOn, false);
  assert.strictEqual(profile.stats['2026-12-10'].questions, 50);
  assert.strictEqual(profile.wrongBook.length, 1);
});

test('登录：同名复用、新名创建、空名拒绝', function () {
  const root = core.defaultRoot();
  const first = core.loginUser(root, '小红', '🐯');
  assert.strictEqual(first.ok, true);
  assert.strictEqual(first.isNew, true);
  assert.strictEqual(first.username, '小红');
  assert.strictEqual(first.profile.avatar, '🐯');

  root.users['小红'].xp = 88;
  const again = core.loginUser(root, ' 小红 ', null);
  assert.strictEqual(again.isNew, false);
  assert.strictEqual(again.profile.xp, 88, '同名应复用档案');

  const empty = core.loginUser(root, '   ', null);
  assert.strictEqual(empty.ok, false);
  assert.strictEqual(empty.reason, 'empty');
});

test('等级：按 XP 阈值升级', function () {
  assert.strictEqual(core.levelInfo(0).level, 1);
  assert.strictEqual(core.levelInfo(59).level, 1);
  assert.strictEqual(core.levelInfo(60).level, 2);
  assert.strictEqual(core.levelInfo(160).level, 3);
  assert.strictEqual(core.levelInfo(2300).level, 10);
  assert.strictEqual(core.levelInfo(9999).level, 10);
  assert.strictEqual(core.levelInfo(9999).next, null);
  const mid = core.levelInfo(110);
  assert.ok(mid.progress > 0 && mid.progress < 1);
});

test('挑战得分换 XP', function () {
  assert.strictEqual(core.challengeXp(0), 10);
  assert.strictEqual(core.challengeXp(15), 40);
  assert.strictEqual(core.challengeXp(-3), 10);
});

test('排行榜：按 XP、挑战分排序', function () {
  const root = core.defaultRoot();
  core.loginUser(root, '甲', null);
  core.loginUser(root, '乙', null);
  core.loginUser(root, '丙', null);
  root.users['甲'].xp = 100;
  root.users['乙'].xp = 100;
  root.users['乙'].challenge.bestScore = 18;
  root.users['丙'].xp = 40;
  root.currentUser = '乙';
  const list = core.rankUsers(root);
  assert.strictEqual(list[0].name, '乙', '同 XP 挑战分高者优先');
  assert.strictEqual(list[1].name, '甲');
  assert.strictEqual(list[2].name, '丙');
  assert.strictEqual(list[0].isCurrent, true);
  assert.strictEqual(list[0].level, 2);
});

test('每日统计：自动补齐常规与挑战字段', function () {
  const profile = core.defaultProfile('小明');
  const day = core.ensureDay(profile, '2026-12-11');
  day.questions = 120;
  day.seconds = 300;
  assert.strictEqual(profile.stats['2026-12-11'].questions, 120);
  const again = core.ensureDay(profile, '2026-12-11');
  assert.strictEqual(again.rounds, 0);
  assert.strictEqual(again.challengePlays, 0);
  assert.strictEqual(again.challengeCorrect, 0);
});

console.log('\n全部 ' + passed + ' 项测试通过 ✅');