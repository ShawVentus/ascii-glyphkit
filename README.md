# ascii-glyphkit

**把任意 Three.js 3D 场景渲染成全屏正立 ASCII 字符的通用渲染层 `glyphkit`，外加 5 个案例。**

角色、建筑、地面、草、水、雨、技能特效，屏幕上看到的每样东西都由一个个正立的字符组成。渲染层和具体游戏无关：第三人称、第一人称、横版、俯视都能用。

![四种镜头：俯视、第三人称、第一人称、横版](docs/images/cameras.jpg)

<details>
<summary>全部预设缩略图：11 种地表、7 种天气、21 种粒子特效</summary>

![全部预设缩略总表](docs/images/presets.jpg)

</details>

## 快速开始

需要 Node.js 20.19+ 或 22.12+（Vite 8 的要求）。

```bash
git clone https://github.com/ShawVentus/ascii-glyphkit.git
cd ascii-glyphkit
npm install
npm run dev        # 打开 http://127.0.0.1:5173 ，首页列出所有案例
npm test           # 单元测试（几秒，不需要浏览器）
npm run test:all   # 单元 + 渲染契约 + 各案例 + 粒子特效（无头 Chrome，较慢）
```

浏览器测试（`test:contract`、`test:cases`、`test:fx`、`test:mutations`、`check:single`、`tools/shots.mjs`）通过 `playwright-core` 驱动本机已安装的 Chrome，不会自动下载浏览器。默认路径是 `/usr/bin/google-chrome`，可以用环境变量 `CHROME` 指定别的路径，例如：

```bash
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" npm run test:contract
CHROME=/usr/bin/chromium npm run test:all
```

## 文档

- [`docs/WORKFLOW.md`](docs/WORKFLOW.md)：方法、做新游戏的完整流程、各案例的差别、坑 → 测试对照表。
- [`docs/NEW-ELEMENTS.md`](docs/NEW-ELEMENTS.md)：如何构建新的元素（物体、地表、天气、粒子特效、场、灯、世界里的文字）。
- [`glyphkit/README.md`](glyphkit/README.md)：渲染层 API。
- [`SKILL.md`](SKILL.md)：给 Claude 用的流程，可以存成 Skill。

## 测试一览

| 套件 | 命令 | 内容 | 结果 |
| --- | --- | --- | --- |
| 单元测试 | `npm test` | glyphkit 底层 + 各案例的逻辑 | 69 项通过 |
| 粒子特效 | `npm run test:fx` | 21 个粒子特效预设逐个截图检查 | 63 项通过 |
| 渲染契约 | `npm run test:contract` | 测试卡 + 每个案例自动受约束（字符正立、阴影、天气、风格指纹不漂移…） | 120 项通过 |
| 案例套件 | `npm run test:cases` | 每个案例自己的玩法和画面检查（`cases/*/tests/browser.mjs`） | 全部通过 |
| 变异测试 | `npm run test:mutations` | 把功能逐个改坏，确认测试真的会报错 | 31/31 个变异被抓到 |

## 许可

- 代码：[MIT](LICENSE)，Copyright (c) 2026 ShawVentus。代码全部是新写的，运行时只依赖 three.js（MIT）。
- 内嵌字体 `glyphkit/assets/JetBrainsMono-Bold.ttf`（JetBrains Mono Bold，未修改）：[SIL Open Font License 1.1](glyphkit/assets/FONT-LICENSE.txt)，Copyright 2020 The JetBrains Mono Project Authors。字体不受上面的 MIT 许可约束。
- 风格参考了 ztryfu 的 ASCII 字符视频作品。仓库里没有收录对方的角色、视频或任何画面，所有截图都是本仓库的代码渲染出来的。

---

## 详细说明

这个仓库提供一套通用方法：把任意 Three.js 3D 场景画成满屏的 ASCII 字符。角色、建筑、地面、草、水、雨、技能特效全部由字符组成。

它不绑定某一个游戏。第三人称、俯视、第一人称、横版都能用，仓库里的四个游戏案例（第三人称、第一人称、横版、俯视）证明这一点，其中俯视那个是独立子代理只看文档做出来的。

- **`glyphkit/`**：和游戏无关的渲染层。
  - 普通网格调一次 `kit.glyphify(mesh)`，就变成贴在表面上一行行的字母；
  - 地面、水和各种地表、天气是可选的平铺场。**草现在需要显式打开**（`kit.coverField('grass')` 加 `makeFields({ grass: {} })`），不再默认铺满；
  - 三族预设：**地表** 11 种（草、芦苇、麦田、花丛、积雪、沙地、碎石、骸骨、发光线缆、荧光蘑菇、苔藓）、**天气** 7 种（雨、雪、余烬、花瓣、萤火虫、扬尘、数字雨）、**粒子特效** 21 种（火、烟、火花、爆炸、水花、闪电、电弧、治疗、冲击波、传送门、彩纸、蒸汽、毒泡等），在 `cases/showcase`（预设展示台）里可以自由组合；
  - 光照、阴影、泛光、字体、确定性循环都已备好。
  - API 见 [`glyphkit/README.md`](glyphkit/README.md)。
- **`cases/`**：用 glyphkit 做的游戏，外加一个新游戏模板。
- **`tests/`**：渲染契约测试（每个案例自动跑）和底层单元测试。
- **`docs/WORKFLOW.md`**：方法、做新游戏的完整流程、各案例的差别、坑 → 测试对照表。
- **`docs/NEW-ELEMENTS.md`**：如何构建新的元素（物体、地表、天气、粒子特效、场、灯、世界里的文字），每类的配方、验证方法和常见失败。
- **`SKILL.md`**：给 Claude 用的流程，可以存成 Skill。

## 全部命令

```bash
npm install
npm run dev                         # 打开 http://127.0.0.1:5173 ，首页列出所有案例
npm test                            # 单元测试：glyphkit 底层 + 各案例的逻辑（几秒）
npm run test:contract               # 渲染契约：测试卡 + 每个案例（无头 Chrome，几分钟）
npm run test:cases                  # 各案例自己的玩法和画面检查
npm run test:fx                     # 21 个粒子特效预设逐个截图检查
npm run test:mutations              # 把功能逐个改坏，确认测试真的会报错
CASE=corridor npm run build:single  # 打成一个独立 HTML，可双击打开或直接发布
npm run check:single                # 确认单文件版能直接从磁盘打开
```

浏览器测试需要 Chrome，默认路径是 `/usr/bin/google-chrome`，可以用环境变量 `CHROME=...` 改。

## 案例

| 案例 | 类型 | 一句话 |
| --- | --- | --- |
| [`cases/dokkaebi`](cases/dokkaebi/README.md) | 第三人称动作 | 夜晚庭院：草海、池塘、瓦房、灯笼，挥砍、冲刺残影、字符墙、光束、下雨 |
| [`cases/corridor`](cases/corridor/README.md) | 第一人称 | 火把照明的字符地牢：射击字符弹、蹚水、收集钥匙 |
| [`cases/sidescroll`](cases/sidescroll/README.md) | 横版平台（2.5D） | 侧视：跳平台、踩怪、收金币、蹚河，远山和月亮也是字符 |
| [`cases/arena`](cases/arena/README.md) | 俯视双摇杆射击 | 石板广场：刷怪门、木箱、油桶连锁爆炸、水池。由一个不带上下文的子代理只看文档做成 |
| [`cases/showcase`](cases/showcase/README.md) | 预设展示台（不是游戏） | 一个小舞台，自由组合 11 种地表、7 种天气、21 种粒子特效，拖动旋转视角 |

所有案例用同一个 glyphkit，各自只写自己的场景和玩法。

## 做一个新游戏

```bash
node tools/new-case.mjs mygame --camera side     # third | top | first | side，可加 --title "名字"
npm run dev                                      # 打开 /cases/mygame/index.html
node cases/mygame/tests/browser.mjs              # 模板自带的检查
npm run test:contract -- mygame                  # 新游戏自动受渲染契约约束
npm run style:ref -- mygame                      # 画面调对后，存下这个游戏的风格指纹
```

模板（`cases/_template`）已经包含：

- 字符化的地面、草、池塘、石路；
- 一座房子、一块石头、一盏灯；
- 一个能走能放火花的字符角色；
- 演示脚本、`?t=` 定格截图、测试钩子。

之后按 `docs/WORKFLOW.md` 的步骤，替换成你的场景和玩法。

## 目录

```
glyphkit/            渲染层（和游戏无关）
  index.js           createGlyphKit：图集、材质、字符壳、平铺场、粒子、光、阴影、泛光
  shader.js          唯一的字符 shader
  fields.js          地面遮罩：一份描述 → JS + GLSL
  charsets.js        默认字符集
  lattice.js         沿 UV 排字符
  presets.js         地表和天气预设
  fx.js              粒子特效预设（makeFx）
  sim.js             确定性循环、脚本输入、随机数、键盘
  debug.js           测试接口（__audit / __parity / __info …）
cases/
  _template/         新游戏模板（tools/new-case.mjs 复制它）
  dokkaebi/ corridor/ sidescroll/ arena/ showcase/   案例：main.js、case.json、tests/（browser.mjs、mutants.mjs）、README
tests/
  kit/               glyphkit 单元测试
  contract/          渲染契约：测试卡 card.html + 每个案例
  fx/                粒子特效预览页 fx.html + 逐个预设检查 run.mjs（npm run test:fx）
  lib/               浏览器测试工具、风格指纹
  mutations.mjs      变异测试（渲染层；各案例自己的在 cases/*/tests/mutants.mjs）
tools/               new-case.mjs、style-ref.mjs、shots.mjs、check-single.mjs、test-cases.mjs
docs/WORKFLOW.md     工作流
docs/NEW-ELEMENTS.md 如何构建新的元素
docs/images/         README 用的截图
SKILL.md             Claude 用的流程
```
