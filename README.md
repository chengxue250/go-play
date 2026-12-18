# 小棋童围棋乐园 (Kids Go Adventure)

专为儿童设计的纯前端围棋学习与对弈工具，无需服务器、离线可玩：

1. **围棋闯关大冒险（5 章 24 关）**：从「气」与提子入门，到双打吃、征吃、门吃、枷吃、倒扑，再到真假眼做活、直三/曲三/丁四/方四/直四/刀把五/梅花五死活判断与综合手筋。
2. **双人对弈 & 本地 KataGo 神经网络人机对战**：支持 9/13/19 路棋盘、标准围地赛与吃子大赛，内置浏览器本地运行的开源 KataGo `b10c128` ONNX 引擎（WebGPU / WASM），提供三档棋力、实时胜率条与一键局势分析。

## 本地运行与构建

```bash
npm install
npm test        # 运行全部规则、关卡与 KataGo 单元测试
npm run dev     # 启动本地开发服务器 (http://127.0.0.1:4173)
npm run build   # 生成静态发布目录 dist/
```

## 开源致谢

- 神经网络权重基于开源 [KataGo](https://github.com/lightvector/KataGo)（MIT License）官方训练网络 `kata1-b10c128-s1141046784-d204142634` 与 ONNX 转换权重（MIT License）。
