% hdb3_demo.m
% HDB3 编码 / 解码 MATLAB 参考实现（算法与网站 Python、JavaScript 版本一致）
% 运行环境：MATLAB R2016b 或更高版本

clear; clc;
bits = [1 0 0 0 0 1 0 0 0 0 0 0 0 1 1 0 0 0 0 1 0 0 0 0 1 1 0 0 0 0 0 0];

ami = ami_encode(bits);
[levels, marks] = hdb3_encode(bits);
[decoded, vPos] = hdb3_decode(levels);

fprintf('输入比特 : %s\n', sprintf('%d', bits));
fprintf('AMI 编码 : %s\n', levels_text(ami));
fprintf('HDB3 编码: %s\n', levels_text(levels));
fprintf('B/V 标记 : %s\n', marks);
fprintf('V 位置   : %s\n', mat2str(vPos));
fprintf('解码结果 : %s\n', sprintf('%d', decoded));
fprintf('误码数   : %d\n', sum(decoded ~= bits));
fprintf('最大连0  : AMI=%d, HDB3=%d\n', max_zero_run(ami), max_zero_run(levels));

t = 1:numel(bits);
figure('Name', 'HDB3 编码与解码仿真', 'Color', 'w');

subplot(3, 1, 1);
stairs(t, bits, 'LineWidth', 1.6);
ylim([-0.2 1.2]); grid on;
title('原始二进制序列');
ylabel('比特');

subplot(3, 1, 2);
stairs(t, ami, 'LineWidth', 1.6);
ylim([-1.2 1.2]); grid on;
title('AMI 码');
ylabel('电平');

subplot(3, 1, 3);
stairs(t, levels, 'LineWidth', 1.6); hold on;
plot(t(marks == 'V'), levels(marks == 'V'), 'ro', 'MarkerFaceColor', 'r');
plot(t(marks == 'B'), levels(marks == 'B'), '^', ...
    'Color', [0.85 0.5 0], 'MarkerFaceColor', [0.95 0.65 0.1]);
ylim([-1.2 1.2]); grid on;
title('HDB3 码');
ylabel('电平'); xlabel('码元序号');
legend('HDB3 电平', 'V 脉冲', 'B 脉冲', 'Location', 'northeast');
hold off;

function levels = ami_encode(bits)
    levels = zeros(size(bits));
    last = -1;
    for k = 1:numel(bits)
        if bits(k) == 1
            last = -last;
            levels(k) = last;
        end
    end
end

function [levels, marks] = hdb3_encode(bits)
    n = numel(bits);
    levels = zeros(1, n);
    marks = repmat('0', 1, n);
    last = -1;
    onesSinceV = 0;
    i = 1;
    while i <= n
        if bits(i) == 1
            last = -last;
            levels(i) = last;
            marks(i) = '1';
            onesSinceV = onesSinceV + 1;
            i = i + 1;
            continue;
        end
        runLen = 0;
        while i + runLen <= n && bits(i + runLen) == 0
            runLen = runLen + 1;
        end
        if runLen >= 4
            if mod(onesSinceV, 2) == 1
                levels(i + 3) = last;
                marks(i + 3) = 'V';
            else
                b = -last;
                levels(i) = b;
                levels(i + 3) = b;
                marks(i) = 'B';
                marks(i + 3) = 'V';
                last = b;
            end
            onesSinceV = 0;
            i = i + 4;
        else
            i = i + runLen;
        end
    end
end

function [bits, vPos] = hdb3_decode(levels)
    n = numel(levels);
    bits = zeros(1, n);
    vPos = zeros(1, 0);
    last = 0;
    for i = 1:n
        a = levels(i);
        if a == 0
            continue;
        end
        if last ~= 0 && a == last
            vPos(end + 1) = i; %#ok<AGROW>
            for j = max(1, i - 3):i
                bits(j) = 0;
            end
        else
            bits(i) = 1;
        end
        last = a;
    end
end

function best = max_zero_run(levels)
    best = 0;
    cur = 0;
    for k = 1:numel(levels)
        if levels(k) == 0
            cur = cur + 1;
            best = max(best, cur);
        else
            cur = 0;
        end
    end
end

function text = levels_text(levels)
    text = strtrim(sprintf('%+d ', levels));
end
