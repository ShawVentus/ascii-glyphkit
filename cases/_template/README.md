# 模板：__TITLE__

最小的完整游戏骨架，用来开新游戏。不要直接改这个目录，用工具复制一份：

```bash
node tools/new-case.mjs mygame --camera third   # third | top | first | side
npm run dev                                      # 打开 /cases/mygame/index.html
```

## 里面有什么（`main.js` 按顺序）

1. **地面布局和规则**：在 `logic.js` 里（不引入 three、不碰 window），`tests/logic.test.mjs` 在 node 里直接测它，`npm test` 会跑到。`makeFields` 描述池塘、石路、房子占地，同一份描述同时生成 JS 遮罩（玩法、碰撞）和 GLSL 遮罩（渲染）。fields 建 kit 时编进 shader，之后不能改，会被打碎的东西用 JS 碰撞。
2. **kit**：`createGlyphKit`。第一人称把 `nearCull` 设成 0.3，否则贴脸的墙会被剔掉。
3. **环境**：只写深度的地面挡板 + 地面字符阵 + 草。
4. **道具**：普通网格调 `kit.glyphify` 变成字符壳；灯是自发光字符，只有它会泛光。
5. **角色**：几个基本体拼成的 Group，每块都字符化。
6. **模拟**：固定步长，随机数只用 `kit.rnd`，每步开头 `kit.setTime`。
7. **同步**：把模拟状态放到网格上，摆镜头，设点光源和推草的位置，最后 `kit.frame`。
8. **输入和演示脚本**：`startLoop` 处理 `?t=`（定格）、`?demo=1`（实时演示）和实时键盘。`kit.resize()` 必须在 `startLoop` 之前调用。
9. **调试钩子**：`__dbg()` 返回状态，`installDebug` 提供契约测试要用的接口。

## 测试

- `case.json`：契约测试靠它找到这个游戏。字段：`title`、`genre`（给人看）、`page`（页面路径）、`shots`（`wide` 和 `hero` 两张截图的地址参数，通常是演示脚本里的两个时刻）、`area`（`[cx, cz, r]`，遮罩对照撒点范围）。
- 画面调对后：`npm run style:ref -- <name>` 存下风格指纹，以后契约会检查画面不漂移。
- `tests/logic.test.mjs`：不需要浏览器的规则测试。
- `tests/mutants.mjs`（自己建，格式见 `cases/arena/tests/mutants.mjs`）：这个游戏的"故意改坏"版本，`npm run test:mutations` 会读到。
- `tests/browser.mjs`：这个游戏自己的检查。踩到一个坑，就在这里加一条。
