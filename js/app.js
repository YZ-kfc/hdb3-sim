/*!
 * HDB3 Lab — 页面交互
 * 负责输入校验、波形渲染、标签切换、代码复制、浏览器自测与导航交互。
 */
(function () {
  'use strict';

  var H = window.HDB3;
  var WaveChart = window.WaveChart;
  if (!H || !WaveChart) {
    console.error('HDB3 仿真依赖未加载：请确认 js/hdb3.js 与 js/waveform.js 位于本页面同目录。');
    return;
  }

  var EXAMPLE = '100001000011000011';
  var LONG_ZERO_EXAMPLE = '1' + new Array(15).join('0') + '1'; // 1 + 14 个 0 + 1
  var MAX_BITS = 128;
  var charts = {};
  var state = {
    simulation: null,
    browserTestRunning: false
  };
  var debounceTimer = null;

  function $(id) { return document.getElementById(id); }
  function clearDebounce() {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
  }

  /* ---------- 输入与规则 ---------- */
  function normalizeInput(value) {
    return String(value == null ? '' : value).replace(/\s+/g, '');
  }

  function validateInput(bits) {
    if (!bits) return '请输入二进制序列（只能包含 0 和 1）。';
    if (!/^[01]+$/.test(bits)) return '输入只能包含 0 和 1，请检查是否有多余字符。';
    if (bits.length > MAX_BITS) return '序列过长：最多 ' + MAX_BITS + ' 位，当前 ' + bits.length + ' 位。';
    return '';
  }

  function levelText(value) {
    if (value > 0) return '+1';
    if (value < 0) return '-1';
    return '0';
  }

  function positionText(positions) {
    if (!positions || !positions.length) return '无';
    var all = positions.map(function (p) { return p + 1; });
    var shown = all.slice(0, 4).join(', ');
    return all.length > 4 ? shown + '…' : shown;
  }

  function positionTitle(positions) {
    if (!positions || !positions.length) return '无';
    return '位置（从 1 开始）：' + positions.map(function (p) { return p + 1; }).join(', ');
  }

  function showInputError(message) {
    var input = $('bitsInput');
    input.classList.add('is-error');
    input.setAttribute('aria-invalid', 'true');
    $('inputError').textContent = message;

    var banner = $('validationBanner');
    banner.classList.remove('is-ok', 'is-error', 'is-muted');
    banner.classList.add('is-error');
    banner.querySelector('.validation-icon').textContent = '!';
    $('validationText').textContent = '输入无效：' + message;
  }

  function clearInputError() {
    var input = $('bitsInput');
    input.classList.remove('is-error');
    input.removeAttribute('aria-invalid');
    $('inputError').textContent = '';
  }

  /* ---------- 渲染 ---------- */
  function updateBanner(sim, flash) {
    var banner = $('validationBanner');
    var ok = sim.errors === 0;
    banner.classList.remove('is-ok', 'is-error', 'is-muted');
    banner.classList.add(ok ? 'is-ok' : 'is-error');
    banner.querySelector('.validation-icon').textContent = ok ? '✓' : '!';
    $('validationText').textContent = ok
      ? '译码结果与原始序列完全一致，误码数 0 bit。'
      : '译码结果与原始序列存在 ' + sim.errors + ' bit 差异，请检查输入序列或算法。';

    if (flash) {
      banner.classList.remove('is-flash');
      void banner.offsetWidth;
      banner.classList.add('is-flash');
      window.setTimeout(function () { banner.classList.remove('is-flash'); }, 800);
    }
  }

  function updateStats(sim) {
    var vSub = $('statVSub');
    var bSub = $('statBSub');
    var consistency = $('statConsistency');
    var errors = $('statErrors');
    var ok = sim.errors === 0;

    $('statLength').textContent = sim.n;
    $('statV').textContent = sim.vPositions.length;
    vSub.textContent = sim.vPositions.length ? '位置 ' + positionText(sim.vPositions) : '无';
    vSub.title = positionTitle(sim.vPositions);
    $('statB').textContent = sim.bPositions.length;
    bSub.textContent = sim.bPositions.length ? '位置 ' + positionText(sim.bPositions) : '无';
    bSub.title = positionTitle(sim.bPositions);
    $('statMaxZero').textContent = sim.maxZeroHdb3;
    $('statMaxZeroSub').textContent = 'AMI：' + sim.maxZeroAmi;
    errors.textContent = sim.errors;
    errors.classList.toggle('stat-bad', !ok);
    $('statErrorsSub').textContent = sim.errors ? '位不一致' : 'bit';
    consistency.textContent = ok ? '完全一致' : '存在差异';
    consistency.classList.toggle('stat-ok', ok);
    consistency.classList.toggle('stat-bad', !ok);
    $('statConsistencySub').textContent = ok ? '逐位比对' : '请检查结果';
    $('decodedBits').textContent = sim.decodedString || '—';

    $('decodedBits').title = sim.decodedString || '';
  }

  function updateCharts(sim) {
    charts.input.setData({
      values: sim.bits,
      type: 'binary',
      color: '#2563eb',
      tooltip: function (index) {
        return '码元 #' + (index + 1) + '\n原始比特：' + sim.bits[index];
      }
    });

    charts.ami.setData({
      values: sim.ami,
      type: 'levels',
      color: '#7c3aed',
      tooltip: function (index) {
        return '码元 #' + (index + 1)
          + '\n原始比特：' + sim.bits[index]
          + '\nAMI 电平：' + levelText(sim.ami[index]);
      }
    });

    charts.hdb3.setData({
      values: sim.levels,
      marks: sim.marks,
      type: 'levels',
      color: '#1d4ed8',
      showBlocks: true,
      tooltip: function (index) {
        var mark = sim.marks[index];
        var lines = [
          '码元 #' + (index + 1),
          '原始比特：' + sim.bits[index],
          'AMI 电平：' + levelText(sim.ami[index]),
          'HDB3 电平：' + levelText(sim.levels[index])
        ];
        if (mark === 'V') lines.push('标记：V（破坏脉冲）');
        else if (mark === 'B') lines.push('标记：B（平衡脉冲）');
        return lines.join('\n');
      }
    });

    charts.decoded.setData({
      values: sim.decoded,
      overlayDots: sim.bits,
      overlayColor: '#f59e0b',
      type: 'levels',
      color: '#059669',
      tooltip: function (index) {
        var equal = sim.bits[index] === sim.decoded[index];
        return '码元 #' + (index + 1)
          + '\n原始比特：' + sim.bits[index]
          + '\n译码结果：' + sim.decoded[index]
          + '\n比对：' + (equal ? '一致' : '不一致');
      }
    });
  }

  function runSimulation(options) {
    var raw = $('bitsInput').value;
    var bits = normalizeInput(raw);
    var error = validateInput(bits);
    if (error) {
      showInputError(error);
      return false;
    }

    if (bits !== raw) $('bitsInput').value = bits;
    clearInputError();

    var sim;
    try {
      sim = H.simulate(bits);
    } catch (err) {
      showInputError(err && err.message ? err.message : '编码计算失败，请检查输入。');
      return false;
    }

    state.simulation = sim;
    updateStats(sim);
    updateCharts(sim);
    updateBanner(sim, Boolean(options && options.flash));
    return true;
  }

  function setBitsAndRun(bits) {
    clearDebounce();
    $('bitsInput').value = bits;
    runSimulation();
  }

  function generateRandomBits(length) {
    var arr = new Uint8Array(length);
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(arr);
    } else {
      for (var i = 0; i < length; i += 1) arr[i] = Math.floor(Math.random() * 256);
    }
    var out = '';
    for (var j = 0; j < length; j += 1) out += (arr[j] & 1) ? '1' : '0';
    return out;
  }

  /* ---------- 浏览器自测 ---------- */
  function startBrowserTests() {
    if (state.browserTestRunning) return;

    var btn = $('runBrowserTests');
    var status = $('browserTestStatus');
    var text = $('browserTestText');
    var meta = $('browserTestMeta');
    var originalLabel = btn.textContent;
    var total = 2000;
    var done = 0;
    var failures = [];
    var startTime = (window.performance && performance.now) ? performance.now() : Date.now();
    var seed = (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;

    function nextRandom() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    }

    function checkOne(bits) {
      try {
        var sim = H.simulate(bits);
        if (sim.errors !== 0) return '译码误码 ' + sim.errors + ' bit';
        if (sim.maxZeroHdb3 > 3) return '最大连 0 = ' + sim.maxZeroHdb3;
        if (!sim.vAlternating) return 'V 脉冲极性未交替';
        return '';
      } catch (err) {
        return err && err.message ? err.message : '未知异常';
      }
    }

    state.browserTestRunning = true;
    btn.disabled = true;
    btn.setAttribute('aria-busy', 'true');
    btn.textContent = '运行中…';
    status.className = 'browser-test-status is-running';
    status.querySelector('.status-icon').textContent = '…';
    text.textContent = '正在运行 2000 组随机序列…';
    meta.textContent = '';

    function runBatch() {
      var end = Math.min(done + 100, total);
      for (; done < end; done += 1) {
        var len = Math.floor(nextRandom() * 81);
        var bits = '';
        for (var i = 0; i < len; i += 1) bits += nextRandom() < 0.5 ? '0' : '1';
        var problem = checkOne(bits);
        if (problem) {
          failures.push('len=' + len + '：' + problem + '（' + bits + '）');
        }
      }

      if (done < total) {
        text.textContent = '正在运行 2000 组随机序列… 已完成 ' + done + ' / ' + total;
        window.setTimeout(runBatch, 0);
        return;
      }

      var endTime = (window.performance && performance.now) ? performance.now() : Date.now();
      var duration = endTime - startTime;
      state.browserTestRunning = false;
      btn.disabled = false;
      btn.removeAttribute('aria-busy');
      btn.textContent = originalLabel;

      if (failures.length === 0) {
        status.className = 'browser-test-status is-success';
        status.querySelector('.status-icon').textContent = '✓';
        text.textContent = '自测通过：2000 组随机序列往返译码、最大连 0 ≤ 3、V 极性交替全部通过。';
        meta.textContent = '随机种子：' + seed
          + '\n耗时：' + duration.toFixed(0) + ' ms · 通过：' + total + ' / ' + total;
      } else {
        status.className = 'browser-test-status is-error';
        status.querySelector('.status-icon').textContent = '!';
        text.textContent = '自测发现 ' + failures.length + ' 组异常，请检查实现。';
        meta.textContent = '通过：' + (total - failures.length) + ' / ' + total
          + '\n' + failures.slice(0, 3).join('\n');
      }
    }

    window.setTimeout(runBatch, 30);
  }

  /* ---------- 标签页 ---------- */
  function setupTabs(tabs, panels, tabKey, panelKey) {
    function activate(value) {
      tabs.forEach(function (tab) {
        var active = tab.dataset[tabKey] === value;
        tab.classList.toggle('is-active', active);
        tab.setAttribute('aria-selected', active ? 'true' : 'false');
        tab.tabIndex = active ? 0 : -1;
      });
      panels.forEach(function (panel) {
        panel.hidden = panel.dataset[panelKey] !== value;
      });
    }

    tabs.forEach(function (tab, index) {
      tab.addEventListener('click', function () {
        activate(tab.dataset[tabKey]);
      });
      tab.addEventListener('keydown', function (event) {
        var target = null;
        if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
          target = tabs[(index + 1) % tabs.length];
        } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
          target = tabs[(index - 1 + tabs.length) % tabs.length];
        } else if (event.key === 'Home') {
          target = tabs[0];
        } else if (event.key === 'End') {
          target = tabs[tabs.length - 1];
        }
        if (!target) return;
        event.preventDefault();
        activate(target.dataset[tabKey]);
        target.focus();
      });
    });
  }

  /* ---------- 复制 ---------- */
  function fallbackCopy(text) {
    return new Promise(function (resolve, reject) {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      ta.style.top = '0';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, text.length);
      var ok = false;
      try {
        ok = document.execCommand('copy');
      } catch (err) {
        ok = false;
      }
      document.body.removeChild(ta);
      if (ok) resolve();
      else reject(new Error('剪贴板不可用'));
    });
  }

  function copyText(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(text).catch(function () {
        return fallbackCopy(text);
      });
    }
    return fallbackCopy(text);
  }

  function flashCopyButton(btn, ok) {
    var original = btn.dataset.originalText || btn.textContent;
    if (btn._copyTimer) clearTimeout(btn._copyTimer);
    btn.textContent = ok ? '已复制' : '复制失败';
    btn.classList.toggle('is-copied', ok);
    btn._copyTimer = setTimeout(function () {
      btn.textContent = original;
      btn.classList.remove('is-copied');
      btn._copyTimer = null;
    }, 1600);
  }

  function bindCopyButton(btn, getText) {
    if (!btn) return;
    btn.dataset.originalText = btn.textContent;
    btn.addEventListener('click', function () {
      var text = getText();
      if (!text) return;
      copyText(text).then(function () {
        flashCopyButton(btn, true);
      }, function () {
        flashCopyButton(btn, false);
      });
    });
  }

  /* ---------- 导航与滚动 ---------- */
  function setupNavigation() {
    var header = document.querySelector('.site-header');
    var toggle = $('navToggle');
    var nav = $('mainNav');

    function setNav(open) {
      if (!toggle || !nav) return;
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      toggle.setAttribute('aria-label', open ? '关闭导航菜单' : '打开导航菜单');
      nav.classList.toggle('is-open', open);
    }

    if (toggle && nav) {
      toggle.addEventListener('click', function () {
        setNav(toggle.getAttribute('aria-expanded') !== 'true');
      });
      Array.prototype.forEach.call(nav.querySelectorAll('a'), function (link) {
        link.addEventListener('click', function () { setNav(false); });
      });
      document.addEventListener('click', function (event) {
        if (toggle.getAttribute('aria-expanded') === 'true' && header && !header.contains(event.target)) {
          setNav(false);
        }
      });
      document.addEventListener('keydown', function (event) {
        if (event.key === 'Escape') setNav(false);
      });
      window.addEventListener('resize', function () {
        if (window.innerWidth > 900) setNav(false);
      });
    }

    var navLinks = Array.prototype.slice.call(document.querySelectorAll('.main-nav a[href^="#"]'));
    var sections = navLinks.map(function (link) {
      return document.querySelector(link.getAttribute('href'));
    }).filter(Boolean);
    var backTop = $('backToTop');
    var ticking = false;

    function updateOnScroll() {
      var current = '';
      var threshold = window.scrollY + 140;
      sections.forEach(function (section) {
        var top = section.getBoundingClientRect().top + window.scrollY;
        if (top <= threshold) current = section.id;
      });
      navLinks.forEach(function (link) {
        link.classList.toggle('is-active', link.getAttribute('href') === '#' + current);
      });
      if (backTop) backTop.classList.toggle('is-visible', window.scrollY > 480);
    }

    window.addEventListener('scroll', function () {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(function () {
        ticking = false;
        updateOnScroll();
      });
    }, { passive: true });

    if (backTop) {
      backTop.addEventListener('click', function () {
        var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
      });
    }
    updateOnScroll();
  }

  /* ---------- 初始化 ---------- */
  function initCharts() {
    charts.input = new WaveChart($('chartInput'), { interactive: true });
    charts.ami = new WaveChart($('chartAmi'), { interactive: true });
    charts.hdb3 = new WaveChart($('chartHdb3'), { interactive: true });
    charts.decoded = new WaveChart($('chartDecoded'), { interactive: true });

    charts.hero = new WaveChart($('heroWave'), { interactive: false, compact: true });
    var heroSim = H.simulate(EXAMPLE);
    charts.hero.setData({
      values: heroSim.levels,
      marks: heroSim.marks,
      type: 'levels',
      color: '#2563eb',
      compact: true,
      showBlocks: true
    });
  }

  function bindEvents() {
    var input = $('bitsInput');

    input.addEventListener('input', function () {
      clearDebounce();
      debounceTimer = setTimeout(function () {
        debounceTimer = null;
        runSimulation();
      }, 180);
    });

    input.addEventListener('keydown', function (event) {
      if (event.key === 'Enter') {
        event.preventDefault();
        clearDebounce();
        if (!runSimulation()) input.focus();
      }
    });

    $('encodeBtn').addEventListener('click', function () {
      clearDebounce();
      if (!runSimulation()) input.focus();
    });

    $('decodeBtn').addEventListener('click', function () {
      clearDebounce();
      if (!runSimulation({ flash: true })) input.focus();
    });

    $('exampleBtn').addEventListener('click', function () {
      setBitsAndRun(EXAMPLE);
    });

    $('randomBtn').addEventListener('click', function () {
      setBitsAndRun(generateRandomBits(24));
    });

    $('longZeroBtn').addEventListener('click', function () {
      setBitsAndRun(LONG_ZERO_EXAMPLE);
    });

    $('resetBtn').addEventListener('click', function () {
      setBitsAndRun(EXAMPLE);
    });

    $('runBrowserTests').addEventListener('click', startBrowserTests);

    bindCopyButton($('copyDecodedBtn'), function () {
      return state.simulation ? state.simulation.decodedString : '';
    });

    Array.prototype.forEach.call(document.querySelectorAll('[data-copy-target]'), function (btn) {
      bindCopyButton(btn, function () {
        var target = $(btn.getAttribute('data-copy-target'));
        return target ? target.textContent : '';
      });
    });
  }

  function init() {
    initCharts();
    bindEvents();
    setupTabs(
      Array.prototype.slice.call(document.querySelectorAll('#rules .tabs [role="tab"]')),
      Array.prototype.slice.call(document.querySelectorAll('#rules [data-panel]')),
      'tab',
      'panel'
    );
    setupTabs(
      Array.prototype.slice.call(document.querySelectorAll('.code-tabs [role="tab"]')),
      Array.prototype.slice.call(document.querySelectorAll('#panel-code [data-code-panel]')),
      'codeTab',
      'codePanel'
    );
    setupNavigation();

    if (!$('bitsInput').value) $('bitsInput').value = EXAMPLE;
    runSimulation();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
