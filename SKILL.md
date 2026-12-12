---
name: ascii-glyph-game
description: Make a web game of any genre/camera where every visible thing is an ASCII glyph, using the glyphkit renderer, sub-agents, screenshot loop and renderer contract tests.
---

# ASCII 字符风格游戏（任意类型）

目标：用 `glyphkit` 把任意 3D 游戏画成满屏 ASCII 字符。镜头可以是第三人称、俯视、第一人称或横版。

工作包就是这个仓库：`git clone https://github.com/ShawVentus/ascii-glyphkit.git`，进入目录后 `npm install`，先跑 `npm test` 和 `npm run test:contract` 确认基线全绿。下文提到的文件都在仓库里。

不要复刻某个具体的游戏。方法见 `docs/WORKFLOW.md`，API 见 `glyphkit/README.md`。要做包里没有的新元素（新地表、天气、粒子特效、灯、世界里的文字），按 `docs/NEW-ELEMENTS.md` 的配方做并验证；现成的预设先在 `cases/showcase` 里挑。

## 分工：用子代理

用户要求：主线程只拆任务、汇总、交付，能并行的部分交给子代理。

- **并行的部分**：
  - 场景和道具；
  - 角色和动作；
  - 玩法；
  - 这个游戏自己的测试；
  - 文档。
  
  每个子代理只拥有自己的文件，避免互相覆盖。
- **独立验证**：开一个全新的子代理，不给它主线程的上下文，只给压缩包和文档，让它从零做一个别的类型的小游戏，或者评审截图。它卡住的地方，就是文档缺的步骤。不要让同一个上下文自己验证自己。

## 步骤

1. **拆解参考**：抽帧做缩略总表。逐类写清楚由什么字组成、贴面还是正立、动不动、发不发光、什么颜色。没有参考时，先和用户确认风格要点。
2. **建案例**：`node tools/new-case.mjs <name> --camera third|top|first|side`，得到一个能跑的骨架和 `case.json`，首页自动加上链接。`case.json` 的字段（`title`、`genre`、`page`、`shots`、`area`）见 `docs/WORKFLOW.md` 第 6 步。
3. **选做法**：按 `docs/WORKFLOW.md` 的对照表，给每类东西选字符做法。
   - 物体用 `kit.glyphify`（贴面成行的字符壳）；
   - 地面、草、水、雨用平铺场和 `makeFields`；
   - 特效用 `kit.particles` 或 `kit.layer`；
   - 会发光的东西用 `emissive`，只有它们会泛光。
4. **确定性**：随机数只用 `kit.rnd`，固定步长；每个模拟步开头调用 `kit.setTime`；演示脚本要能在固定时间展示每个玩法。必须在 `startLoop` 之前调用 `kit.resize()`。脚本里瞄准、开火这类持续输入写成保持字段（`{aim: 1.57}`、`{fire: 1}`），不要编码成按键字符串。规则尽量放进不碰 DOM 的 `logic.js`，用 node 单测（模板里有例子）。
5. **截图看图**：每改一处，就用 `?t=秒` 截图，真的打开看，并和参考并排比较。数字合格但画面不对的情况很常见。不要用 `?demo=1` 截图（无头渲染下时间不准）。画面调对后，`npm run style:ref -- <name>` 存下这个游戏的风格指纹。
6. **测试**：
   - `npm test` 和 `npm run test:contract` 必须全过。契约检查的是字符化、正立、远近、泛光、阴影、近处剔除、JS 与 GLSL 一致、确定性、性能、风格家族。
   - 这个游戏的玩法写进 `cases/<name>/tests/browser.mjs`，不需要浏览器的规则写进 `cases/<name>/tests/*.test.mjs`。
7. **坑变成测试**：每遇到一个 bug，先补一条能抓住它的测试，再修。然后在 `cases/<name>/tests/mutants.mjs` 加一个"故意改坏"的版本（渲染层的放 `tests/mutations.mjs`），`npm run test:mutations` 确认测试会报错。
8. **交付**：`CASE=<name> npm run build:single` 得到单文件网页。说明里写清楚：
   - 改了什么；
   - 测试结果（失败的原样报告）；
   - 哪些只靠人眼判断。

## 常见调整

- **第一人称**：`style.nearCull` 设为 0.25–0.3。
- **室内**：压低 `key` 和 `ambient`，用点光源撑画面；`setPointLights` 只会取最近的 12 个。
- **横版或侧视**：用 fields 把镜头和游戏线之间铺成路，否则草会挡住主角。
- **俯视**：斜着看，不要垂直往下（高约 12.5 米、往后 6.5 米）；`fog` [17, 42]；角色身上的字放大约 1.5 倍、角色放大约 1.35 倍；草矮一点、地面字阵粗一点；球体转 90° 让两极朝侧面，否则从上面看是靶心。
- **会被打碎或移动的东西**：不要放进 fields 的 `solids`（它在建 kit 时编进 shader，之后不能改），用 JS 碰撞。
- **大面墙**：先合并成一个网格（每面一个分组）再 `glyphify`，控制 draw call。
- **能开关的灯**：`switchable` 材质 + `kit.setSwitch(槽, on)`，最多 32 个槽。
- **不要往 glyphkit 里写游戏专用逻辑**。需要新效果时，做成材质选项或 style 参数，并给测试卡加一条检查。
