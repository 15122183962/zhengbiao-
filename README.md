# zhengbiao-

来安麻将 · 原生 HTML 单机网页版

## 运行

直接打开根目录的 `index.html`，或使用任意静态服务器：

```bash
python3 -m server 4173
```

然后访问 `http://localhost:4173/`。

## 文件

- `index.html`：牌桌入口
- `style.css`：桌面与牌面视觉
- `game.js`：对局流程
- `rules.js`：胡牌拆解与胡子结算
- `ai.js`：三家 AI
- `sound.js`：合成音效与语音
- `rules-v6.html`：规则说明
- `howtoplay.html`：玩法说明

## 测试

```bash
node test-score.js
node test-sim.js
node test-dom.js
node test-result.js
node test-double.js
```
