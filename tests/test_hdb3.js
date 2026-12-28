'use strict';

/* Node 端算法测试：node tests/test_hdb3.js */
const assert = require('assert');
const H = require('../js/hdb3.js');

let passed = 0;

function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log('PASS  ' + name);
  } catch (err) {
    console.error('FAIL  ' + name);
    console.error(err && err.stack ? err.stack : err);
    process.exitCode = 1;
  }
}

test('AMI：1 极性交替、0 输出 0', () => {
  assert.deepStrictEqual(H.amiEncode('110100'), [1, -1, 0, 1, 0, 0]);
  assert.deepStrictEqual(H.amiEncode('1111'), [1, -1, 1, -1]);
  assert.deepStrictEqual(H.amiEncode('0000'), [0, 0, 0, 0]);
});

test('HDB3：奇数个 1 时使用 000V', () => {
  const out = H.hdb3Encode('10000');
  assert.deepStrictEqual(out.levels, [1, 0, 0, 0, 1]);
  assert.strictEqual(out.marks.join(''), '1000V');
  assert.deepStrictEqual(out.vPositions, [4]);
  assert.deepStrictEqual(out.bPositions, []);
});

test('HDB3：偶数个 1 时使用 B00V', () => {
  const out = H.hdb3Encode('110000');
  assert.deepStrictEqual(out.levels, [1, -1, 1, 0, 0, 1]);
  assert.strictEqual(out.marks.join(''), '11B00V');
  assert.deepStrictEqual(out.vPositions, [5]);
  assert.deepStrictEqual(out.bPositions, [2]);
});

test('HDB3：从 4 个 0 开头时按偶数情形处理', () => {
  const out = H.hdb3Encode('0000');
  assert.deepStrictEqual(out.levels, [1, 0, 0, 1]);
  assert.strictEqual(out.marks.join(''), 'B00V');
});

test('HDB3：连续多个 0000 块', () => {
  const out = H.hdb3Encode('1000010000');
  assert.deepStrictEqual(out.levels, [1, 0, 0, 0, 1, -1, 0, 0, 0, -1]);
  assert.strictEqual(out.marks.join(''), '1000V1000V');
  assert.deepStrictEqual(out.vPositions, [4, 9]);
});

test('HDB3：尾部不足 4 个 0 保持为 0', () => {
  const out = H.hdb3Encode('100');
  assert.deepStrictEqual(out.levels, [1, 0, 0]);
  assert.strictEqual(out.marks.join(''), '100');
});

test('译码：识别同极性 V 并还原 0000', () => {
  const out = H.hdb3Decode([1, 0, 0, 0, 1]);
  assert.deepStrictEqual(out.bits, [1, 0, 0, 0, 0]);
  assert.deepStrictEqual(out.vPositions, [4]);
});

test('译码：B00V 块还原为 4 个 0', () => {
  const out = H.hdb3Decode([1, -1, 1, 0, 0, 1]);
  assert.deepStrictEqual(out.bits, [1, 1, 0, 0, 0, 0]);
  assert.deepStrictEqual(out.vPositions, [5]);
});

test('输入校验：空白与非法字符', () => {
  assert.deepStrictEqual(H.parseBits('1 0 1 0'), [1, 0, 1, 0]);
  assert.throws(() => H.parseBits('102'), /只能包含 0 和 1/);
  assert.throws(() => H.parseLevels([2]), /只能取/);
});

test('默认示例与长连 0 示例', () => {
  const demo = H.simulate('100001000011000011');
  assert.strictEqual(demo.errors, 0);
  assert.strictEqual(demo.maxZeroHdb3, 3);
  assert.strictEqual(demo.maxZeroAmi, 4);
  assert.strictEqual(demo.vAlternating, true);
  assert.deepStrictEqual(demo.vPositions, [4, 9, 15]);
  assert.deepStrictEqual(demo.bPositions, [12]);

  const longZero = H.simulate('1' + '0'.repeat(14) + '1');
  assert.strictEqual(longZero.errors, 0);
  assert.strictEqual(longZero.maxZeroHdb3, 3);
  assert.strictEqual(longZero.maxZeroAmi, 14);
  assert.strictEqual(longZero.vAlternating, true);
  assert.deepStrictEqual(longZero.vPositions, [4, 8, 12]);
});

test('典型边界与 2000 组随机回归', () => {
  const fixed = [
    '0'.repeat(16),
    '1'.repeat(16),
    '1010101010101010',
    '100001000011000011',
    '1' + '0'.repeat(14) + '1'
  ];
  let seed = 0x5eed1234;
  function nextRandom() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  let count = 0;
  function check(bits) {
    const sim = H.simulate(bits);
    assert.strictEqual(sim.n, bits.length);
    assert.strictEqual(sim.levels.length, bits.length);
    assert.strictEqual(sim.marks.length, bits.length);
    assert.strictEqual(sim.errors, 0, '译码误码：' + bits);
    assert.strictEqual(sim.decodedString, sim.bitString, '往返不一致：' + bits);
    assert.ok(sim.maxZeroHdb3 <= 3, '最大连 0 超限：' + sim.maxZeroHdb3 + ' / ' + bits);
    assert.strictEqual(sim.vAlternating, true, 'V 极性未交替：' + bits);
    count += 1;
  }

  fixed.forEach(check);
  for (let t = 0; t < 2000; t += 1) {
    const len = Math.floor(nextRandom() * 81);
    let bits = '';
    for (let i = 0; i < len; i += 1) bits += nextRandom() < 0.5 ? '0' : '1';
    check(bits);
  }
  assert.strictEqual(count, 2005);
});

console.log('\n' + passed + ' tests passed.');
