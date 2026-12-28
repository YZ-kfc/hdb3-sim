"""HDB3 编码/解码仿真：生成波形图、测试报告，并验证算法正确性。

运行：
    python run_simulation.py
输出：
    figures/fig0_hdb3_system.png     编码/解码仿真系统框图
    figures/fig1_hdb3_encoding.png   HDB3 编码波形（含 AMI 对比）
    figures/fig2_hdb3_rules.png      000V / B00V 两种替换规则
    figures/fig3_hdb3_decoding.png   HDB3 解码与恢复验证
    figures/fig4_long_zeros.png      长连 0 下 AMI 与 HDB3 对比
    demo_results.csv                 演示序列的逐位编码表
    test_results.md                  多组测试用例的验证结果
"""
from __future__ import annotations

import csv
import random
import sys
from pathlib import Path

BASE = Path(__file__).resolve().parent
# 本机把 matplotlib 安装在了工作区的 work/pylibs 中；
# 如果换一台电脑运行，只需 pip install matplotlib 即可。
LOCAL_LIBS = BASE.parent / "work" / "pylibs"
if LOCAL_LIBS.exists():
    sys.path.insert(0, str(LOCAL_LIBS))

import numpy as np
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.lines import Line2D
from matplotlib.patches import FancyBboxPatch

from hdb3 import (
    ami_encode,
    hdb3_decode,
    hdb3_encode,
    max_zero_run,
    v_polarities,
)

FIG_DIR = BASE / "figures"
FIG_DIR.mkdir(exist_ok=True)

# 中文字体：Windows 常见字体，缺失时自动回退
plt.rcParams["font.sans-serif"] = [
    "Microsoft YaHei",
    "SimHei",
    "SimSun",
    "DejaVu Sans",
]
plt.rcParams["axes.unicode_minus"] = False


def set_bit_axis(ax, n, show_index=True):
    """把 x 轴设成按码元居中的序号刻度。"""
    ax.set_xlim(0, n)
    if show_index:
        if n <= 64:
            ticks = np.arange(n) + 0.5
            labels = [str(i + 1) for i in range(n)]
            ax.set_xticks(ticks)
            ax.set_xticklabels(labels, fontsize=7)
        else:
            step = max(1, n // 16)
            ticks = np.arange(0, n, step) + 0.5
            ax.set_xticks(ticks)
            ax.set_xticklabels([str(int(t + 0.5)) for t in ticks], fontsize=8)
        ax.set_xlabel("码元序号")
    else:
        ax.tick_params(labelbottom=False)


def figure0_system():
    """绘制 HDB3 编译码仿真系统框图。"""
    fig, ax = plt.subplots(figsize=(13, 3.0))
    ax.set_xlim(0, 10)
    ax.set_ylim(0, 3)
    ax.axis("off")

    boxes = [
        (0.25, "输入\n二进制序列", "#e8f1fb"),
        (2.25, "HDB3\n编码", "#dbeafe"),
        (4.25, "信道传输\n（仿真无误码）", "#f3f4f6"),
        (6.25, "HDB3\n解码", "#dbeafe"),
        (8.25, "恢复\n二进制序列", "#e8f1fb"),
    ]
    bw, bh, by = 1.5, 0.95, 1.35
    centers = []
    for x, text, color in boxes:
        patch = FancyBboxPatch(
            (x, by),
            bw,
            bh,
            boxstyle="round,pad=0.02,rounding_size=0.12",
            linewidth=1.4,
            edgecolor="#4b5563",
            facecolor=color,
        )
        ax.add_patch(patch)
        ax.text(
            x + bw / 2,
            by + bh / 2,
            text,
            ha="center",
            va="center",
            fontsize=11,
        )
        centers.append((x, x + bw))

    for k in range(len(boxes) - 1):
        x0 = centers[k][1]
        x1 = centers[k + 1][0]
        ax.annotate(
            "",
            xy=(x1, by + bh / 2),
            xytext=(x0, by + bh / 2),
            arrowprops=dict(arrowstyle="->", lw=1.5, color="#374151"),
        )

    ax.text(
        3.0,
        0.95,
        "观测点：编码波形、B/V 标记、连续 0 统计",
        ha="center",
        fontsize=9,
        color="#1f2937",
    )
    ax.text(
        7.0,
        0.95,
        "检测 V 脉冲 → 还原 000V / B00V → 输出比特",
        ha="center",
        fontsize=9,
        color="#1f2937",
    )
    ax.set_title("HDB3 编码 / 解码仿真系统框图", fontsize=14, pad=12)
    fig.tight_layout()
    out = FIG_DIR / "fig0_hdb3_system.png"
    fig.savefig(out, dpi=200, bbox_inches="tight")
    plt.close(fig)


def plot_bits(ax, bits, title, color="#1f77b4", show_index=True):
    bits = [int(b) for b in bits]
    n = len(bits)
    x = np.arange(n + 1)
    y = bits + [bits[-1] if bits else 0]
    ax.step(x, y, where="post", color=color, linewidth=1.8)
    ax.plot(np.arange(n) + 0.5, bits, "o", color=color, markersize=3.5)
    ax.set_ylim(-0.25, 1.3)
    ax.set_yticks([0, 1])
    ax.set_ylabel("比特")
    ax.set_title(title, loc="left", fontsize=11)
    ax.grid(axis="y", linestyle="--", alpha=0.25)
    set_bit_axis(ax, n, show_index)


def plot_ternary(
    ax,
    levels,
    title,
    marks=None,
    color="#1f77b4",
    show_index=True,
    legend=False,
    shade_v=False,
):
    levels = [int(v) for v in levels]
    n = len(levels)
    x = np.arange(n + 1)
    y = levels + [levels[-1] if levels else 0]
    ax.step(x, y, where="post", color=color, linewidth=1.8)
    ax.axhline(0, color="gray", linewidth=0.7, linestyle=":")
    ax.set_ylim(-1.8, 1.8)
    ax.set_yticks([-1, 0, 1])
    ax.set_ylabel("电平")
    ax.set_title(title, loc="left", fontsize=11)
    ax.grid(axis="y", linestyle="--", alpha=0.25)
    set_bit_axis(ax, n, show_index)

    if marks is not None:
        v_pos = [i for i, m in enumerate(marks) if m == "V"]
        if shade_v:
            for v in v_pos:
                ax.axvspan(v - 3, v + 1, color="#d62728", alpha=0.08, linewidth=0)
        for i, m in enumerate(marks):
            if m == "V":
                ax.scatter(
                    i + 0.5,
                    levels[i],
                    marker="o",
                    s=55,
                    color="#d62728",
                    zorder=5,
                )
                ax.annotate(
                    "V",
                    (i + 0.5, levels[i]),
                    xytext=(0, 9 if levels[i] > 0 else -15),
                    textcoords="offset points",
                    ha="center",
                    fontsize=8,
                    fontweight="bold",
                    color="#d62728",
                )
            elif m == "B":
                ax.scatter(
                    i + 0.5,
                    levels[i],
                    marker="^",
                    s=55,
                    color="#ff7f0e",
                    zorder=5,
                )
                ax.annotate(
                    "B",
                    (i + 0.5, levels[i]),
                    xytext=(0, 9 if levels[i] > 0 else -15),
                    textcoords="offset points",
                    ha="center",
                    fontsize=8,
                    fontweight="bold",
                    color="#c55a00",
                )
        if legend:
            handles = [
                Line2D(
                    [0],
                    [0],
                    marker="o",
                    linestyle="none",
                    markerfacecolor="#d62728",
                    markeredgecolor="#d62728",
                    markersize=7,
                    label="V（破坏脉冲）",
                ),
                Line2D(
                    [0],
                    [0],
                    marker="^",
                    linestyle="none",
                    markerfacecolor="#ff7f0e",
                    markeredgecolor="#ff7f0e",
                    markersize=7,
                    label="B（平衡脉冲）",
                ),
            ]
            ax.legend(
                handles=handles,
                loc="upper right",
                ncol=2,
                fontsize=8,
                framealpha=0.9,
            )


def figure1_encoding(bits):
    fig, axes = plt.subplots(3, 1, figsize=(13, 8), sharex=True)
    plot_bits(axes[0], bits, "① 原始二进制序列（NRZ）")
    ami = ami_encode(bits)
    plot_ternary(
        axes[1],
        ami,
        "② AMI 码（数据 1 极性交替，连 0 仍为 0）",
        show_index=False,
    )
    levels, marks = hdb3_encode(bits)
    plot_ternary(
        axes[2],
        levels,
        "③ HDB3 码（连续 4 个 0 用 000V 或 B00V 替换）",
        marks=marks,
        legend=True,
    )
    fig.suptitle("HDB3 编码波形仿真", fontsize=15)
    fig.tight_layout(rect=[0, 0, 1, 0.96])
    out = FIG_DIR / "fig1_hdb3_encoding.png"
    fig.savefig(out, dpi=200)
    plt.close(fig)
    return levels, marks


def figure2_rules():
    # 情况一：自上一个 V 以来有奇数个 1 -> 000V
    bits_a = [1, 0, 0, 0, 0, 1]
    levels_a, marks_a = hdb3_encode(bits_a)
    # 情况二：自上一个 V 以来有偶数个 1 -> B00V
    bits_b = [1, 1, 0, 0, 0, 0, 1]
    levels_b, marks_b = hdb3_encode(bits_b)

    fig, axes = plt.subplots(2, 2, figsize=(13, 6.2))

    plot_bits(
        axes[0, 0],
        bits_a,
        "情况一：V 之前有奇数个 1（示例：1 0000 1）",
    )
    plot_ternary(
        axes[0, 1],
        levels_a,
        "按 000V 替换：V 与前一个 +1 同极性",
        marks=marks_a,
        shade_v=True,
    )

    plot_bits(
        axes[1, 0],
        bits_b,
        "情况二：V 之前有偶数个 1（示例：1 1 0000 1）",
    )
    plot_ternary(
        axes[1, 1],
        levels_b,
        "按 B00V 替换：B 与前一个 -1 反极性，V 与 B 同极性",
        marks=marks_b,
        shade_v=True,
    )

    fig.suptitle("HDB3 两种连 0 替换规则示意（红色阴影为被替换的 4 位）", fontsize=14)
    fig.tight_layout(rect=[0, 0, 1, 0.94])
    out = FIG_DIR / "fig2_hdb3_rules.png"
    fig.savefig(out, dpi=200)
    plt.close(fig)
    return bits_a, levels_a, marks_a, bits_b, levels_b, marks_b


def figure3_decoding(bits, levels, marks):
    decoded, v_positions = hdb3_decode(levels)
    errors = sum(int(a != b) for a, b in zip(bits, decoded))

    fig, axes = plt.subplots(2, 1, figsize=(13, 6.8), sharex=True)
    plot_ternary(
        axes[0],
        levels,
        "① HDB3 码流（红色阴影为 000V/B00V 替换区间，圆点为 V）",
        marks=marks,
        shade_v=True,
        show_index=False,
        legend=True,
    )

    n = len(bits)
    x = np.arange(n + 1)
    axes[1].step(
        x,
        bits + [bits[-1]],
        where="post",
        color="#1f77b4",
        linewidth=2.0,
        label="原始二进制序列",
    )
    axes[1].step(
        x,
        decoded + [decoded[-1]],
        where="post",
        color="#d62728",
        linewidth=1.4,
        linestyle="--",
        label="HDB3 解码结果",
    )
    axes[1].plot(np.arange(n) + 0.5, bits, "s", color="#1f77b4", markersize=3.5)
    axes[1].plot(
        np.arange(n) + 0.5, decoded, "o", color="#d62728", markersize=3.0
    )
    axes[1].set_ylim(-0.25, 1.3)
    axes[1].set_yticks([0, 1])
    axes[1].set_ylabel("比特")
    axes[1].set_title(
        f"② 解码结果与原序列对比：误码数 = {errors} bit，完全恢复",
        loc="left",
        fontsize=11,
    )
    axes[1].grid(axis="y", linestyle="--", alpha=0.25)
    axes[1].legend(loc="upper right", ncol=2, fontsize=8, framealpha=0.9)
    set_bit_axis(axes[1], n, True)

    fig.suptitle("HDB3 解码与正确性验证", fontsize=15)
    fig.tight_layout(rect=[0, 0, 1, 0.96])
    out = FIG_DIR / "fig3_hdb3_decoding.png"
    fig.savefig(out, dpi=200)
    plt.close(fig)
    return decoded, v_positions, errors


def figure4_long_zeros():
    bits = [1] + [0] * 14 + [1]
    ami = ami_encode(bits)
    levels, marks = hdb3_encode(bits)

    fig, axes = plt.subplots(2, 1, figsize=(13, 5.8), sharex=True)
    plot_ternary(
        axes[0],
        ami,
        f"AMI 码：最大连续 0 长度 = {max_zero_run(ami)}",
        color="#7f7f7f",
    )
    plot_ternary(
        axes[1],
        levels,
        f"HDB3 码：最大连续 0 长度 = {max_zero_run(levels)}（不超过 3 个）",
        marks=marks,
        legend=True,
    )
    fig.suptitle("长连 0 序列下 AMI 与 HDB3 的对比", fontsize=15)
    fig.tight_layout(rect=[0, 0, 1, 0.95])
    out = FIG_DIR / "fig4_long_zeros.png"
    fig.savefig(out, dpi=200)
    plt.close(fig)
    return bits, ami, levels, marks


def write_demo_csv(bits, levels, marks, path):
    with open(path, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow(["码元序号", "输入比特", "HDB3标记", "HDB3电平"])
        for i, (b, m, lv) in enumerate(zip(bits, marks, levels), start=1):
            w.writerow([i, b, m, lv])


def run_tests():
    rng_fixed = random.Random(2024)
    cases = [
        ("全 0（16 位）", [0] * 16),
        ("全 1（16 位）", [1] * 16),
        ("交替 1/0（16 位）", [i % 2 for i in range(16)]),
        ("随机序列（64 位，固定种子）", [rng_fixed.randint(0, 1) for _ in range(64)]),
        ("长连 0（1+14 个 0+1）", [1] + [0] * 14 + [1]),
        ("演示序列（32 位）", DEMO_BITS),
    ]
    rows = []
    for name, bits in cases:
        levels, _ = hdb3_encode(bits)
        decoded, vpos = hdb3_decode(levels)
        polarities = v_polarities(levels, vpos)
        alternating = all(
            polarities[k] * polarities[k - 1] < 0
            for k in range(1, len(polarities))
        )
        ok = decoded == bits
        assert ok, f"round-trip failed: {name}"
        assert max_zero_run(levels) <= 3, f"max zero run > 3: {name}"
        assert alternating, f"V polarities not alternating: {name}"
        rows.append(
            {
                "name": name,
                "bits": "".join(map(str, bits)),
                "n": len(bits),
                "max_zero": max_zero_run(levels),
                "v_pos": ",".join(str(p + 1) for p in vpos),
                "v_alt": "是" if alternating else "否",
                "ok": "是" if ok else "否",
            }
        )

    # 随机回归测试：2000 组随机长度序列，验证编码/解码可逆、连 0 不超过 3
    rng = random.Random(2025)
    for _ in range(2000):
        n = rng.randint(0, 80)
        bits = [rng.randint(0, 1) for _ in range(n)]
        levels, _ = hdb3_encode(bits)
        decoded, _ = hdb3_decode(levels)
        assert decoded == bits
        assert max_zero_run(levels) <= 3

    md = BASE / "test_results.md"
    with open(md, "w", encoding="utf-8") as f:
        f.write("# HDB3 测试结果\n\n")
        f.write("| 测试序列 | 输入比特数 | 编码后最大连 0 | V 位置（从 1 起） | V 极性交替 | 解码正确 |\n")
        f.write("|---|---:|---:|---|---|---|\n")
        for r in rows:
            f.write(
                f"| {r['name']} | {r['n']} | {r['max_zero']} | "
                f"{r['v_pos']} | {r['v_alt']} | {r['ok']} |\n"
            )
        f.write(
            "\n另外执行了 2000 组随机长度（0～80 bit）序列的编码/解码回归测试，"
            "全部满足：解码结果等于原始序列，且编码后不存在 4 个连续 0。\n"
        )
    return rows


# 演示序列：同时覆盖 000V、B00V、长连 0 和尾部不足 4 个的连 0
DEMO_BITS = [
    1,
    0, 0, 0, 0,
    1,
    0, 0, 0, 0, 0, 0, 0,
    1,
    1,
    0, 0, 0, 0,
    1,
    0, 0, 0, 0,
    1,
    1,
    0, 0, 0, 0, 0, 0,
]


def main():
    print("=" * 72)
    print("HDB3 编码 / 解码仿真")
    print("=" * 72)

    figure0_system()
    levels, marks = figure1_encoding(DEMO_BITS)
    figure2_rules()
    decoded, vpos, errors = figure3_decoding(DEMO_BITS, levels, marks)
    figure4_long_zeros()

    write_demo_csv(DEMO_BITS, levels, marks, BASE / "demo_results.csv")
    rows = run_tests()

    print(f"演示序列长度 : {len(DEMO_BITS)} bit")
    print("输入比特     :", "".join(map(str, DEMO_BITS)))
    print("HDB3 标记    :", "".join(marks))
    print("HDB3 电平    :", "".join("+" if v == 1 else "-" if v == -1 else "0" for v in levels))
    print("V 位置(1起)  :", [p + 1 for p in vpos])
    print("解码误码数   :", errors)
    print("解码是否一致 :", decoded == DEMO_BITS)
    print("-" * 72)
    for r in rows:
        print(
            f"{r['name']:<20} 最大连0={r['max_zero']}  "
            f"V位置={r['v_pos']:<20} V交替={r['v_alt']}  解码={r['ok']}"
        )
    print("-" * 72)
    print("随机回归测试 : 2000 组全部通过")
    print("输出图片     :", FIG_DIR)
    print("逐位编码表   :", BASE / "demo_results.csv")
    print("测试结果表   :", BASE / "test_results.md")
    print("=" * 72)


if __name__ == "__main__":
    main()
