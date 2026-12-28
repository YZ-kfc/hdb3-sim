# HDB3 Lab · 课程设计网站

通信原理课程设计选题 10：**基于 Python 的 HDB3 编码及解码仿真**。网站包含交互仿真台、编码/解码规则、Python/JavaScript/MATLAB 参考代码、测试验证和源码下载。

## 打开方式

直接双击 `index.html`，或在 `hdb3_site` 目录启动静态服务器：

```bash
python -m http.server 8765
```

然后访问 `http://localhost:8765/`。

## 目录说明

| 路径 | 说明 |
|---|---|
| `index.html` | 首页：交互仿真、原理、代码与测试 |
| `css/style.css` | 页面样式 |
| `js/hdb3.js` | 浏览器端 HDB3/AMI 编解码算法 |
| `js/waveform.js` | SVG 波形绘制与鼠标查看 |
| `js/app.js` | 交互逻辑、代码切换和测试面板 |
| `tests/test_hdb3.js` | Node 算法回归测试 |
| `assets/figures/` | 仿真图 |
| `assets/code/` | Python、JavaScript、MATLAB 参考源码 |
| `assets/downloads/hdb3_sim_source.zip` | 可下载完整仿真源码包 |

## 测试

```bash
# 运行算法回归测试（需要 Node.js）
node tests/test_hdb3.js
```

网页本身为纯静态页面，不需要后端或联网。
