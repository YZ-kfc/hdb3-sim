/*!
 * 轻量 Canvas 波形绘制器（无第三方依赖）
 * 支持阶梯波形、V/B 标记、000V/B00V 阴影、译码结果圆点叠加与悬浮提示。
 */
(function () {
  'use strict';

  var FONT = '"Segoe UI", "Microsoft YaHei", "PingFang SC", Arial, sans-serif';
  var MONO = '"Cascadia Mono", "JetBrains Mono", Consolas, "Courier New", monospace';

  function rgba(hex, alpha) {
    var value = String(hex || '#2563eb').replace('#', '');
    if (value.length === 3) {
      value = value.split('').map(function (c) { return c + c; }).join('');
    }
    var num = parseInt(value, 16);
    if (Number.isNaN(num)) return 'rgba(37, 99, 235, ' + alpha + ')';
    var r = (num >> 16) & 255;
    var g = (num >> 8) & 255;
    var b = num & 255;
    return 'rgba(' + r + ', ' + g + ', ' + b + ', ' + alpha + ')';
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function WaveChart(canvas, options) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.options = Object.assign(
      { interactive: true, tooltipEl: null, compact: false },
      options || {}
    );
    this.spec = null;
    this.hoverIndex = null;
    this.geometry = null;
    this._raf = 0;
    this.tooltipEl = this.options.tooltipEl;
    if (!this.tooltipEl) {
      var wrap = canvas.closest ? canvas.closest('.chart-canvas-wrap') : null;
      if (wrap) this.tooltipEl = wrap.querySelector('.chart-tooltip');
    }

    this._onMouseMove = this.handleMouseMove.bind(this);
    this._onMouseLeave = this.handleMouseLeave.bind(this);

    if (this.options.interactive) {
      canvas.addEventListener('mousemove', this._onMouseMove);
      canvas.addEventListener('mouseleave', this._onMouseLeave);
    }

    if (typeof ResizeObserver !== 'undefined') {
      this._resizeObserver = new ResizeObserver(function () {
        this.requestDraw();
      }.bind(this));
      this._resizeObserver.observe(canvas.parentElement || canvas);
    } else {
      this._onResize = this.requestDraw.bind(this);
      window.addEventListener('resize', this._onResize);
    }

    this.draw();
  }

  WaveChart.prototype.requestDraw = function () {
    if (this._raf) return;
    this._raf = window.requestAnimationFrame(function () {
      this._raf = 0;
      this.draw();
    }.bind(this));
  };

  WaveChart.prototype.setData = function (spec) {
    this.spec = spec || null;
    this.hoverIndex = null;
    this.hideTooltip();
    this.draw();
  };

  WaveChart.prototype.setHover = function (index) {
    if (this.hoverIndex === index) return;
    this.hoverIndex = index;
    this.draw();
  };

  WaveChart.prototype.handleMouseMove = function (event) {
    var spec = this.spec;
    var geom = this.geometry;
    if (!spec || !geom || !geom.n) return;
    var rect = this.canvas.getBoundingClientRect();
    var x = event.clientX - rect.left;
    if (x < geom.plotLeft || x > geom.plotRight) {
      this.setHover(null);
      this.hideTooltip();
      return;
    }
    var index = Math.floor(((x - geom.plotLeft) / geom.plotWidth) * geom.n);
    index = clamp(index, 0, geom.n - 1);
    this.setHover(index);
    this.updateTooltip(index, event);
  };

  WaveChart.prototype.handleMouseLeave = function () {
    this.setHover(null);
    this.hideTooltip();
  };

  WaveChart.prototype.updateTooltip = function (index, event) {
    if (!this.tooltipEl || !this.spec || typeof this.spec.tooltip !== 'function') return;
    var content = this.spec.tooltip(index);
    if (!content) {
      this.hideTooltip();
      return;
    }
    var tooltip = this.tooltipEl;
    tooltip.textContent = content;
    tooltip.style.display = 'block';
    tooltip.classList.add('is-visible');

    var wrap = tooltip.parentElement;
    var wrapRect = wrap.getBoundingClientRect();
    var relativeX = event.clientX - wrapRect.left;
    var relativeY = event.clientY - wrapRect.top;
    var tipWidth = tooltip.offsetWidth;
    var tipHeight = tooltip.offsetHeight;
    var left = clamp(relativeX + 14, 8, wrap.clientWidth - tipWidth - 8);
    var top = clamp(relativeY - tipHeight - 12, 8, wrap.clientHeight - tipHeight - 8);
    tooltip.style.left = left + 'px';
    tooltip.style.top = top + 'px';
  };

  WaveChart.prototype.hideTooltip = function () {
    if (this.tooltipEl) {
      this.tooltipEl.style.display = 'none';
      this.tooltipEl.classList.remove('is-visible');
    }
  };

  WaveChart.prototype.draw = function () {
    var canvas = this.canvas;
    var ctx = this.ctx;
    var rect = canvas.getBoundingClientRect();
    var cssWidth = Math.max(1, Math.round(rect.width));
    var cssHeight = Math.max(1, Math.round(rect.height));
    var dpr = Math.min(window.devicePixelRatio || 1, 3);

    if (canvas.width !== Math.round(cssWidth * dpr) || canvas.height !== Math.round(cssHeight * dpr)) {
      canvas.width = Math.round(cssWidth * dpr);
      canvas.height = Math.round(cssHeight * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssWidth, cssHeight);

    var spec = this.spec;
    var compact = Boolean((spec && spec.compact) || this.options.compact);
    var values = spec && spec.values ? spec.values : [];
    var n = values.length;

    if (!n) {
      this.geometry = null;
      ctx.fillStyle = '#94a3b8';
      ctx.font = '13px ' + FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText((spec && spec.emptyMessage) || '请输入二进制序列', cssWidth / 2, cssHeight / 2);
      return;
    }

    var type = (spec && spec.type) || 'levels';
    var isBinary = type === 'binary';
    var marks = (spec && spec.marks) || null;
    var lineColor = (spec && spec.color) || (isBinary ? '#2563eb' : '#0284c7');
    var overlayDots = (spec && spec.overlayDots) || null;
    var overlayColor = (spec && spec.overlayColor) || '#f59e0b';

    var plot = compact
      ? { left: 8, right: 8, top: 22, bottom: 12 }
      : { left: 46, right: 16, top: 32, bottom: 38 };
    var plotLeft = plot.left;
    var plotRight = cssWidth - plot.right;
    var plotTop = plot.top;
    var plotBottom = cssHeight - plot.bottom;
    var plotWidth = Math.max(1, plotRight - plotLeft);
    var plotHeight = Math.max(1, plotBottom - plotTop);
    var yMin = isBinary ? -0.12 : -1.12;
    var yMax = 1.12;
    var yTicks = isBinary ? [0, 1] : [-1, 0, 1];

    function xAt(index) {
      return plotLeft + (index / n) * plotWidth;
    }
    function yAt(value) {
      return plotTop + ((yMax - value) / (yMax - yMin)) * plotHeight;
    }

    this.geometry = {
      plotLeft: plotLeft,
      plotRight: plotRight,
      plotTop: plotTop,
      plotBottom: plotBottom,
      plotWidth: plotWidth,
      plotHeight: plotHeight,
      n: n
    };

    if (!compact) {
      // 横向网格线与纵轴标签
      ctx.save();
      ctx.setLineDash([4, 5]);
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.30)';
      ctx.font = '10.5px ' + MONO;
      ctx.fillStyle = '#64748b';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      yTicks.forEach(function (tick) {
        var y = yAt(tick);
        ctx.beginPath();
        ctx.moveTo(plotLeft, y);
        ctx.lineTo(plotRight, y);
        ctx.stroke();
        var label = tick > 0 ? '+1' : String(tick);
        if (isBinary) label = String(tick);
        ctx.fillText(label, plotLeft - 8, y);
      });
      ctx.restore();

      // 底部坐标轴
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.40)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(plotLeft, plotBottom);
      ctx.lineTo(plotRight, plotBottom);
      ctx.stroke();

      // 码元序号：按空间自动抽稀
      var maxLabels = Math.max(2, Math.floor(plotWidth / 38));
      var tickEvery = Math.max(1, Math.ceil(n / maxLabels));
      ctx.save();
      ctx.font = '10px ' + MONO;
      ctx.fillStyle = '#64748b';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      var lastLabelX = -Infinity;
      for (var ti = 0; ti < n; ti += 1) {
        var isLast = ti === n - 1;
        if (ti % tickEvery !== 0 && !isLast) continue;
        var tickX = xAt(ti + 0.5);
        if (tickX - lastLabelX < 24 && !(ti === 0)) continue;
        ctx.fillText(String(ti + 1), tickX, plotBottom + 9);
        lastLabelX = tickX;
      }
      ctx.restore();
    }

    // 000V / B00V 替换区间阴影
    if (marks && spec && spec.showBlocks !== false) {
      for (var vi = 0; vi < n; vi += 1) {
        if (marks[vi] !== 'V') continue;
        var blockStart = Math.max(0, vi - 3);
        var isB = marks[blockStart] === 'B';
        ctx.fillStyle = isB ? 'rgba(217, 119, 6, 0.085)' : 'rgba(220, 38, 38, 0.065)';
        ctx.fillRect(
          xAt(blockStart),
          plotTop,
          xAt(vi + 1) - xAt(blockStart),
          plotHeight
        );
      }
    }

    // 悬浮码元高亮带
    if (this.hoverIndex !== null && this.hoverIndex >= 0 && this.hoverIndex < n) {
      ctx.fillStyle = 'rgba(37, 99, 235, 0.075)';
      ctx.fillRect(xAt(this.hoverIndex), plotTop, plotWidth / n, plotHeight);
      ctx.save();
      ctx.strokeStyle = 'rgba(37, 99, 235, 0.32)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(xAt(this.hoverIndex + 0.5), plotTop);
      ctx.lineTo(xAt(this.hoverIndex + 0.5), plotBottom);
      ctx.stroke();
      ctx.restore();
    }

    // 波形下方的淡色填充
    var baseline = yAt(0);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(xAt(0), baseline);
    for (var fi = 0; fi < n; fi += 1) {
      ctx.lineTo(xAt(fi), yAt(values[fi]));
      ctx.lineTo(xAt(fi + 1), yAt(values[fi]));
    }
    ctx.lineTo(xAt(n), baseline);
    ctx.closePath();
    ctx.fillStyle = rgba(lineColor, compact ? 0.10 : 0.06);
    ctx.fill();
    ctx.restore();

    // 阶梯波形线
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.lineWidth = compact ? 2.25 : 2.5;
    ctx.strokeStyle = lineColor;
    ctx.beginPath();
    ctx.moveTo(xAt(0), yAt(values[0]));
    ctx.lineTo(xAt(1), yAt(values[0]));
    for (var si = 1; si < n; si += 1) {
      ctx.lineTo(xAt(si), yAt(values[si]));
      ctx.lineTo(xAt(si + 1), yAt(values[si]));
    }
    ctx.stroke();
    ctx.restore();

    // 译码图中用圆点叠加原始序列，便于逐位对照
    if (overlayDots && overlayDots.length === n) {
      ctx.save();
      var radius = compact ? 2.4 : 3.1;
      overlayDots.forEach(function (bit, di) {
        var dotX = xAt(di + 0.5);
        var dotY = yAt(Number(bit));
        ctx.beginPath();
        ctx.arc(dotX, dotY, radius, 0, Math.PI * 2);
        ctx.fillStyle = overlayColor;
        ctx.fill();
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
        ctx.stroke();
      });
      ctx.restore();
    }

    // B / V 脉冲标记与文字
    if (marks) {
      ctx.save();
      var markerRadius = compact ? 4.5 : 5.6;
      ctx.font = '700 ' + (compact ? 10 : 11) + 'px ' + FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (var mi = 0; mi < n; mi += 1) {
        var mark = marks[mi];
        if (mark !== 'V' && mark !== 'B') continue;
        var level = values[mi];
        var markerX = xAt(mi + 0.5);
        var markerY = yAt(level);
        var labelY = level > 0 ? markerY - markerRadius - 10 : markerY + markerRadius + 11;

        ctx.save();
        if (mark === 'V') {
          ctx.beginPath();
          ctx.arc(markerX, markerY, markerRadius, 0, Math.PI * 2);
          ctx.fillStyle = '#dc2626';
          ctx.fill();
          ctx.lineWidth = 1.8;
          ctx.strokeStyle = '#ffffff';
          ctx.stroke();
          ctx.fillStyle = '#b91c1c';
        } else {
          var size = markerRadius + 1;
          ctx.beginPath();
          ctx.moveTo(markerX, markerY - size);
          ctx.lineTo(markerX - size, markerY + size * 0.82);
          ctx.lineTo(markerX + size, markerY + size * 0.82);
          ctx.closePath();
          ctx.fillStyle = '#d97706';
          ctx.fill();
          ctx.lineWidth = 1.8;
          ctx.strokeStyle = '#ffffff';
          ctx.stroke();
          ctx.fillStyle = '#b45309';
        }
        ctx.fillText(mark, markerX, labelY);
        ctx.restore();
      }
      ctx.restore();
    }
  };

  window.WaveChart = WaveChart;
})();
