/*!
 * HDB3 编码 / 解码核心算法（浏览器与 Node 通用）
 * 规则与 hdb3_sim/hdb3.py 保持一致。
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.HDB3 = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function parseBits(input) {
    if (typeof input === 'string') {
      var compact = input.replace(/\s+/g, '');
      if (!/^[01]*$/.test(compact)) {
        throw new Error('二进制序列只能包含 0 和 1');
      }
      return Array.from(compact, function (ch) { return ch === '1' ? 1 : 0; });
    }
    if (input == null) {
      throw new Error('缺少二进制序列');
    }
    var arr = Array.from(input);
    return arr.map(function (x) {
      if (x === 0 || x === 1) return Number(x);
      if (x === '0' || x === '1') return Number(x);
      throw new Error('二进制序列只能包含 0 和 1');
    });
  }

  function parseLevels(input) {
    if (input == null) throw new Error('缺少电平序列');
    return Array.from(input, function (x) {
      var value = Number(x);
      if (value !== -1 && value !== 0 && value !== 1) {
        throw new Error('HDB3 电平只能取 -1、0 或 +1');
      }
      return value;
    });
  }

  /** AMI 编码：数据 1 交替输出 +1 / -1，数据 0 输出 0。 */
  function amiEncode(bitsInput) {
    var bits = parseBits(bitsInput);
    var last = -1;
    return bits.map(function (bit) {
      if (bit === 1) {
        last = -last;
        return last;
      }
      return 0;
    });
  }

  /**
   * HDB3 编码。
   * 返回 levels、marks（'1' / '0' / 'B' / 'V'）以及 B/V 位置（0 起始下标）。
   */
  function hdb3Encode(bitsInput) {
    var bits = parseBits(bitsInput);
    var n = bits.length;
    var levels = new Array(n).fill(0);
    var marks = new Array(n).fill('0');
    var last = -1;          // 上一个非零脉冲；初始 -1 使第一个 1 编码为 +1
    var onesSinceV = 0;     // 自上一个 V 脉冲以来的数据 1 个数
    var i = 0;

    while (i < n) {
      if (bits[i] === 1) {
        last = -last;
        levels[i] = last;
        marks[i] = '1';
        onesSinceV += 1;
        i += 1;
        continue;
      }

      var run = 0;
      while (i + run < n && bits[i + run] === 0) {
        run += 1;
      }

      if (run >= 4) {
        if (onesSinceV % 2 === 1) {
          // 奇数：000V，V 与前一个非零脉冲同极性
          levels[i + 3] = last;
          marks[i + 3] = 'V';
        } else {
          // 偶数：B00V，B 与前一脉冲反极性，V 与 B 同极性
          var b = -last;
          levels[i] = b;
          levels[i + 3] = b;
          marks[i] = 'B';
          marks[i + 3] = 'V';
          last = b;
        }
        onesSinceV = 0;
        i += 4;
      } else {
        i += run;
      }
    }

    var vPositions = [];
    var bPositions = [];
    for (var k = 0; k < n; k += 1) {
      if (marks[k] === 'V') vPositions.push(k);
      else if (marks[k] === 'B') bPositions.push(k);
    }

    return {
      levels: levels,
      marks: marks,
      vPositions: vPositions,
      bPositions: bPositions
    };
  }

  /**
   * HDB3 解码。
   * 与上一个非零脉冲同极性的非零脉冲是 V；将 V 及其前 3 位还原为 0000。
   */
  function hdb3Decode(levelsInput) {
    var levels = parseLevels(levelsInput);
    var n = levels.length;
    var bits = new Array(n).fill(0);
    var vPositions = [];
    var last = 0;

    for (var i = 0; i < n; i += 1) {
      var a = levels[i];
      if (a === 0) continue;
      if (last !== 0 && a === last) {
        vPositions.push(i);
        for (var j = Math.max(0, i - 3); j <= i; j += 1) {
          bits[j] = 0;
        }
      } else {
        bits[i] = 1;
      }
      last = a;
    }

    return { bits: bits, vPositions: vPositions };
  }

  function maxZeroRun(levelsInput) {
    var levels = Array.from(levelsInput, Number);
    var best = 0;
    var cur = 0;
    for (var i = 0; i < levels.length; i += 1) {
      if (levels[i] === 0) {
        cur += 1;
        if (cur > best) best = cur;
      } else {
        cur = 0;
      }
    }
    return best;
  }

  function vPolarities(levelsInput, vPositions) {
    var levels = Array.from(levelsInput, Number);
    return Array.from(vPositions, function (i) { return levels[i]; });
  }

  function isAlternatingPolarities(levelsInput, vPositions) {
    var polarities = vPolarities(levelsInput, vPositions);
    for (var i = 1; i < polarities.length; i += 1) {
      if (polarities[i] === polarities[i - 1]) return false;
    }
    return true;
  }

  function levelsToString(levelsInput) {
    return Array.from(levelsInput, function (x) {
      var value = Number(x);
      if (value > 0) return '+1';
      if (value < 0) return '-1';
      return '0';
    }).join(' ');
  }

  /** 一次性完成编码、译码、统计，供页面与测试使用。 */
  function simulate(bitsInput) {
    var bits = parseBits(bitsInput);
    var ami = amiEncode(bits);
    var encoded = hdb3Encode(bits);
    var decoded = hdb3Decode(encoded.levels);
    var mismatchPositions = [];
    for (var i = 0; i < bits.length; i += 1) {
      if (bits[i] !== decoded.bits[i]) mismatchPositions.push(i);
    }
    var vPol = vPolarities(encoded.levels, encoded.vPositions);

    return {
      bits: bits,
      bitString: bits.join(''),
      n: bits.length,
      ami: ami,
      levels: encoded.levels,
      marks: encoded.marks,
      markString: encoded.marks.join(''),
      vPositions: encoded.vPositions,
      bPositions: encoded.bPositions,
      vPolarities: vPol,
      vAlternating: isAlternatingPolarities(encoded.levels, encoded.vPositions),
      decoded: decoded.bits,
      decodedString: decoded.bits.join(''),
      decodedVPositions: decoded.vPositions,
      errors: mismatchPositions.length,
      mismatchPositions: mismatchPositions,
      maxZeroAmi: maxZeroRun(ami),
      maxZeroHdb3: maxZeroRun(encoded.levels)
    };
  }

  return {
    parseBits: parseBits,
    parseLevels: parseLevels,
    amiEncode: amiEncode,
    hdb3Encode: hdb3Encode,
    hdb3Decode: hdb3Decode,
    maxZeroRun: maxZeroRun,
    vPolarities: vPolarities,
    isAlternatingPolarities: isAlternatingPolarities,
    levelsToString: levelsToString,
    simulate: simulate
  };
});
