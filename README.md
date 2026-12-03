# Chess Analyze

[在线打开 Chess Analyze](https://3b4t.github.io/chess-anaylze/) · 收藏这个地址即可使用最新版。棋谱分析在浏览器本机完成。

浏览器内的国际象棋复盘工具。粘贴标准 PGN 或上传 `.pgn` 文件，选择棋局，再点击 **开始分析**。分析期间可回放已识别的棋步，也可随时取消。点击某一步查看引擎推荐、实战评估和胜率损失。

支持单局和多局标准国际象棋 PGN，以及标签、注释、数字评注、变着、升变和 FEN 自定义初始局面。分析沿主线进行。请在原软件中将其他棋谱格式先导出为标准 PGN。Chess960 等变体暂未实现。

## 下载离线版

在 [GitHub Releases](https://github.com/3B4T/chess-anaylze/releases/latest) 的 **Assets** 中下载文件名以 `-offline.zip` 结尾的压缩包。解压后，双击 `Chess-Analyze.html`，用桌面版 Chrome 或 Edge 打开。安装了浏览器的电脑可以从第一次启动起就断网使用，棋盘、棋谱解析器和 Stockfish 引擎都在文件内。

粘贴单局棋谱后直接点击 **开始分析**。如果一份 PGN 包含多局，可先导入并选择要复盘的对局。上传文件后也可直接选择棋局。修改输入时，应用会清除上一局的评级和准确率。分析结果显示双方棋手、棋谱记录的赛果和半回合数（白黑各走一次计两个半回合）。

## 本地开发

需要 Node.js 20.19+ 或 22.12+。依赖版本由 `package-lock.json` 锁定。

```sh
npm ci
npm run dev
npm test
npm run build
```

`npm run preview` 可检查生产构建。构建产物位于 `dist/`，可部署在静态站点上。Stockfish 17.1 Lite 的 JS 与 WASM 随构建提供。引擎在浏览器 Worker 中运行，棋谱无需上传到服务器。

## 构建离线发行包

在完成 `npm ci` 后运行以下命令。断网冒烟测试使用本机 Chrome 或 Chromium，必要时可通过 `CHROME_BIN` 指定可执行文件。打包命令使用 Python 3.8+ 标准库。

```sh
npm run build:offline
node scripts/check-offline.mjs release/Chess-Analyze.html
python3 scripts/package-offline.py
```

发行包位于 `release/Chess-Analyze-<版本>-offline.zip`，内含应用、使用说明和第三方许可。

## 分析规则

- Stockfish 在每步走前的相同局面上以深度 13 搜索，保留完整的对局历史。若实战着法与引擎首选不同，第二次搜索限制为实战着法。
- 引擎分数按走棋方视角换算为估计胜率 `100 / (1 + exp(-0.00368208 × cp))`。将杀评估取 0 或 100。胜率损失为最佳估计减去实战估计，最小为 0 个百分点。
- **Brilliant** 要求胜率损失不超过 2 个百分点、实战估计胜率至少 45%，且对方在引擎主变化中立即吃掉刚走的非兵棋子。主变化前五个半回合结束时，走棋方的净子力相较落子前须减少至少两个兵的价值。这条规则覆盖部分弃子战术。
- **Best** 是 Stockfish 推荐的着法。其余着法按胜率损失分为 **Excellent**（≤2）、**Good**（≤5）、**Inaccuracy**（≤10）、**Mistake**（≤20）和 **Blunder**（>20）。
- 单步准确率为 `103.1668 × exp(-0.04354 × 胜率损失) - 3.1668`，限制在 0%–100%。每方的全局准确率为该方各步准确率的平均值。评分取决于搜索深度和上述规则，可能与其他平台不同。

Stockfish 按 GPLv3 分发。构建包含许可文本和作者列表，对应实现见 [Stockfish.js v17.1.0 源码](https://github.com/nmrugg/stockfish.js/tree/602fd7e1a571a2be71f242942db90483731f2a1f)。
