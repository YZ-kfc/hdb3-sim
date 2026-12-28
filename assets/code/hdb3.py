"""HDB3 编码与解码核心实现。

输入/输出约定：
- 比特序列用整数 0/1 表示；
- 线路电平用 -1/0/+1 表示；
- 编码结果会额外返回每个码元的标记：'1'、'0'、'B'、'V'。

编码规则：
1. 先按 AMI 规则处理：数据 1 交替取 +1/-1，数据 0 取 0；
2. 每遇到连续 4 个 0，用 000V 或 B00V 替换：
   - 自上一个 V 脉冲以来数据“1”的个数为奇数：用 000V，
     V 的极性与前一个非零脉冲相同（故意破坏交替规则）；
   - 为偶数：用 B00V，B 的极性与前一个非零脉冲相反，
     V 的极性与 B 相同；
3. 替换后把“自上一个 V 以来的 1 的个数”清零。
4. 不足 4 个的尾部连 0 保持为 0。

初始状态取“上一个 V 以来 1 的个数为 0（偶数）”，
并把“上一个非零脉冲极性”初始化为 -1，从而第一个非零脉冲为 +1。
"""
from __future__ import annotations


def ami_encode(bits):
    """返回 AMI 电平序列（用于对比）。"""
    bits = [int(b) for b in bits]
    levels = []
    last = -1
    for bit in bits:
        if bit == 1:
            last = -last
            levels.append(last)
        else:
            levels.append(0)
    return levels


def hdb3_encode(bits):
    """HDB3 编码。

    Returns
    -------
    levels : list[int]
        HDB3 电平序列（-1/0/+1），长度与输入相同。
    marks : list[str]
        每个位置的标记：'1' 表示数据 1，'0' 表示普通 0，
        'B' 表示平衡脉冲，'V' 表示破坏脉冲。
    """
    bits = [int(b) for b in bits]
    n = len(bits)
    levels = [0] * n
    marks = ["0"] * n

    last = -1          # 上一个非零脉冲的极性；-1 使第一个脉冲为 +1
    ones_since_v = 0   # 自上一个 V 脉冲以来数据 1 的个数

    i = 0
    while i < n:
        if bits[i] == 1:
            last = -last
            levels[i] = last
            marks[i] = "1"
            ones_since_v += 1
            i += 1
            continue

        # 统计从 i 开始的连续 0 的个数
        run = 0
        while i + run < n and bits[i + run] == 0:
            run += 1

        if run >= 4:
            if ones_since_v % 2 == 1:
                # 奇数个 1：000V，V 与前一个非零脉冲同极性
                levels[i:i + 4] = [0, 0, 0, last]
                marks[i:i + 4] = ["0", "0", "0", "V"]
                # last 保持不变，因为 V 与前一脉冲极性相同
            else:
                # 偶数个 1：B00V，B 与前一脉冲反极性，V 与 B 同极性
                b = -last
                levels[i:i + 4] = [b, 0, 0, b]
                marks[i:i + 4] = ["B", "0", "0", "V"]
                last = b
            ones_since_v = 0
            i += 4
        else:
            # 不足 4 个的连 0 保持为 0
            i += run

    return levels, marks


def hdb3_decode(levels):
    """HDB3 解码。

    同一个 V 脉冲与其前一个非零脉冲同极性；识别到 V 后，
    把 V 及其前 3 个码元（对应 000V 或 B00V）全部还原成 0。
    其余非零脉冲还原为数据 1。

    Returns
    -------
    bits : list[int]
        解码后的比特序列。
    v_positions : list[int]
        检测到的 V 脉冲位置（0 起始下标），便于绘图和验证。
    """
    levels = [int(x) for x in levels]
    n = len(levels)
    bits = [0] * n
    v_positions = []
    last = 0

    for i, a in enumerate(levels):
        if a == 0:
            continue
        if last != 0 and a == last:
            # 同极性，判定为 V（破坏点）
            v_positions.append(i)
            # 对应 4 个原始码元全为 0：清除 V 及其前 3 个位置
            for j in range(max(0, i - 3), i + 1):
                bits[j] = 0
        else:
            bits[i] = 1
        last = a

    return bits, v_positions


def max_zero_run(levels):
    """返回电平序列中连续 0 的最大长度。"""
    best = cur = 0
    for x in levels:
        if x == 0:
            cur += 1
            best = max(best, cur)
        else:
            cur = 0
    return best


def v_polarities(levels, v_positions):
    """返回每个 V 脉冲的极性，用于检查 V 是否交替。"""
    return [levels[i] for i in v_positions]
