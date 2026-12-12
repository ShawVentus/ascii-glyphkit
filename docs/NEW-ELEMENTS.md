# 如何构建新的元素

这份文档讲的是：游戏里需要一种 glyphkit 还没有的东西（一种新怪物、一种地面、一种天气、一个技能特效、一盏会闪的灯、一块写字的招牌），怎么把它也做成字符，并确认它做对了。

它是 [`WORKFLOW.md`](WORKFLOW.md) 第 3 步“给每类东西选字符做法”的展开。API 细节见 [`glyphkit/README.md`](../glyphkit/README.md)。所有预设可以在 [`cases/showcase`](../cases/showcase/README.md)（预设展示台）里组合着看。

## 1. 先判断它属于哪一类

| 要做的东西 | 用什么 | 典型例子 | 预设放在哪 |
| --- | --- | --- | --- |
| **物体**：有形状、会动或被打 | 普通网格 → `kit.glyphify(mesh, …)` | 角色、怪、箱子、树干、墙 | 不需要预设，写在案例里 |
| **地表覆盖**：铺满地面的一层小东西 | `kit.coverField(预设 \| 选项)` | 草、雪、沙、碎石、苔藓、发光线缆 | `glyphkit/presets.js` 的 `COVER_PRESETS` |
| **天气**：充满空气、跟着镜头走 | `kit.weatherField(预设 \| 选项)` + `kit.setWeather` | 雨、雪、余烬、花瓣、扬尘、数字雨 | `presets.js` 的 `WEATHER_PRESETS` |
| **粒子特效**：一次性或持续喷出的一团 | `makeFx(kit, pool)` 的 `burst` / `emitter`；底层是 `kit.particles().emit` | 火、爆炸、水花、闪电、治疗 | `glyphkit/fx.js` 的 `PRESETS` |
| **场 / 地形**：哪里是水、路、实心、草多草少 | `makeFields({ water, river, paths, solids, grass })` | 池塘、河、石路、房基 | 写在案例里（一份描述，JS 和 GLSL 共用） |
| **灯 / 开关**：自己发光、能点亮熄灭 | `emissive` 材质 + `kit.setPointLights`；开关用 `switchable` + `kit.setSwitch` | 灯笼、窗户、刷怪门、火盆 | 写在案例里 |
| **世界里的文字**：要显示特定的字 | 每个字母注册一个单字字符集，再用 `kit.layer` 摆；纯界面就用 HTML | 招牌、伤害数字、头顶名字 | 写在案例里 |

拿不准时这样判断：

- 它有体积，会被看到侧面吗？是物体。
- 它是地上的一层，数量上万，没有个体身份吗？是地表覆盖。
- 它在空中，跟着镜头走，没有边界吗？是天气。
- 它有起点，有寿命，会消失吗？是粒子特效。

## 2. 所有元素都适用的规则

### 2.1 字符集

- **每套最多 16 个字**（`SET_LEN`）。字符集是 `createGlyphKit({ charsets: { 名字: '字符串' } })` 里的一个字符串。会追加到默认字符集，也可以按名字覆盖默认的那一套。
- **实心表面用实心字**：`# @ % N S Z x z = +` 这类。身体、墙、箱子上不要放 `. , : ;`，否则看起来像一层灰点。单元测试 `charsets.test` 会检查默认字符集。
- **细东西用细字**：草、芦苇、麦秆用 `i ! l |`，一个字拉长成一根。雨用 `|`。
- **用了 `lightPick` 就要从轻到重排**。暗面取前面的字，亮面取后面的字。例如 `BODY: '=+xzsSZ#%@N'`，前面笔画少，后面笔画多。
- **字是按种子随机挑的**。一套里有几个字，每个字就会出现。想要每次都是同一个字，就注册一套只有这一个字的字符集（见 §5）。
- **名字不能撞**。例如特效的扬尘叫 `PUFF`，因为 `DUST` 已经是天气扬尘的字符集。

### 2.2 光照：受光 vs 自发光

| | 受光 | 自发光 |
| --- | --- | --- |
| 材质 | `material({ lightPick, gain, tint, minB })`，`emissive: 0` | `material({ emissive: 1.5 })`，或粒子颜色大于 1 |
| 亮度来源 | 主光、环境光、点光源，有阴影 | 自己，不受光影响 |
| 泛光 | **永远不会**（夹到 0.95，阈值 1.0） | 颜色乘以亮度 > 1 就会泛光 |
| 用在 | 身体、墙、地面、草、雪、骨头 | 灯、火、魔法、刷怪门、线缆、蘑菇、数字雨 |

规则：只有“本身是光源”的东西才发光。一大片地表如果用了自发光，就会把整个画面糊成一团光。

### 2.3 颜色

- 地表用两个颜色 `colors: [[r,g,b], [r,g,b]]`，每个字随机取中间的一个，偏向第一个。
- 天气用 `color`，或者 `colors: [...]` 每个字挑一个。
- 粒子在 `emit` 时给 `col`，并随寿命线性变暗。火的典型配色：白黄的芯 `[3, 2.4, 1]`、橙色的身体 `[2.6, 1, 0.25]`、红色的尖 `[1.5, 0.3, 0.1]`。
- 夜景要克制：颜色分量大于 1 的东西越少越好。

### 2.4 密度：由场决定

地表覆盖的 `density` 决定它长在哪里：

- `'field'`：读 `makeFields({ grass })` 的噪声草场。如果没开草场，这一层就是空的（控制台会警告）。
- `'open'`：除了水、实心、路，到处都有。
- `'all'`：连路上也有（雪、沙、苔藓）。
- `'shore'`：只在水边一圈（芦苇）。

再用 `densityScale` / `densityOffset` 调整，用 `patch`（0..1）让它成簇。

### 2.5 运动：shader 运动 vs JS 粒子

- **地表**在 shader 里动，不花 CPU：
  - `motion: 'sway'`：风吹，角色推开，`kit.cut` 割倒；
  - `'drift'`：沙子随风换字；
  - `'pulse'`：亮度呼吸；
  - `'static'`：不动。
- **天气**也在 shader 里，参数有 `fall`、`slant`、`swirl`、`wander`、`blink`、`cycle`、`head`、`columns`。
- **粒子**是 JS 逐个积分的：速度、重力 `grav`（负数往上飘）、阻力 `drag`、寿命。粒子池在 `particles(n)` 时一次分配好。

## 3. 分类配方

### 3.1 物体（例：一只字符蜘蛛）

```js
const body = new THREE.Mesh(mergeGeometries([
  new THREE.SphereGeometry(0.35, 16, 12),
  ...[-1, 1].flatMap((s) => [0.6, 0, -0.6].map((a) => new THREE.CylinderGeometry(0.03, 0.03, 0.7, 6).rotateZ(s * 1.1).rotateY(a).translate(s * 0.4, -0.1, 0))),
].map((g) => g.toNonIndexed())));
kit.glyphify(body, { set: 'BODY', size: [0.045, 0.06], lightPick: true, gain: 1.6, minB: 0.2, tint: [0.8, 0.9, 1] });
scene.add(body);
// 眼睛要发光：单独做一个小 layer，用 emissive
const eyes = kit.layer([{ pos: [0.12, 0.1, 0.3], size: [0.05, 0.06], set: 'GLOW', seed: 1 }, { pos: [-0.12, 0.1, 0.3], size: [0.05, 0.06], set: 'GLOW', seed: 2 }], kit.material({ tint: [1, 0.2, 0.2], emissive: 2 }));
body.add(eyes);
```

- 用基本体拼，合并成一个网格（每面一个分组），控制 draw call。
- 挂到 `Group` 上做动画，字符壳跟着网格动。
- 字的大小 `size` 决定看起来有多“细”。角色一般用 0.04–0.06，墙用 0.08–0.12。俯视镜头要放大约 1.5 倍。
- 投影默认开启。只要影子不要字：`kit.proxy(geo, { shadowOnly: true })`。

### 3.2 地表覆盖（例：落叶地）

1. 在 `charsets.js` 里加一套字符：`LEAFLITTER: '~v^~-'`（矮、横向，读起来像叶片）。
2. 在 `presets.js` 的 `COVER_PRESETS` 里加一项：

```js
leaflitter: { set: 'LEAFLITTER', colors: [[0.55, 0.3, 0.12], [0.9, 0.62, 0.2]], width: [0.12, 0.17], height: [0.09, 0.12],
  count: 50000, tile: 40, motion: 'drift', drift: 0.05, density: 'open', patch: 0.5 },
```

3. 使用：`scene.add(kit.coverField('leaflitter'))`；单次覆盖参数：`kit.coverField({ preset: 'leaflitter', density: 'all' })`。

注意以下几点：

- **矮的地表在镜头近处容易看不见**：字的高度只有 0.1 米，近处被 `nearCull` 剔掉，远处又太小。要么把 `width` / `height` 放大到 0.15 以上，要么增加 `count`。
- **不同的地表可以叠加**（例如苔藓上面再铺花），每层是自己的材质。
- 加了预设之后，`cases/showcase/labels.js` 也要加中文名，否则 `labels.test` 会失败。这是故意设计的：新预设必须出现在展示台里。

### 3.3 天气（例：酸雨）

```js
// presets.js -> WEATHER_PRESETS
acid: { set: 'RAIN', color: [0.5, 1.0, 0.3], size: [0.03, 0.38], count: 12000, fall: 8, slant: 0.1, pick: 'first', gain: 1.2 },
```

```js
const acid = kit.weatherField('acid'); scene.add(acid);
kit.setWeather(acid, 0.6);            // 0..1，每帧都可以改（渐强、渐弱）
```

- 雨的线条用 `pick: 'first'` 加细长的 `size`，只取第一个字。
- 雪、花瓣用 `swirl` 横向摆动。萤火虫用 `wander` 加 `blink`，`fall: 0`。
- 镜头前的大字要用 `near`（单位米）剔掉，否则镜头前会糊满巨大的字符。
- `gain` 大于 1 会泛光，只给余烬、萤火虫、数字雨这类本身发光的天气用。

### 3.4 粒子特效（例：冰霜爆裂）

在 `fx.js` 的 `PRESETS` 里加一项。`e(...)` 等于 `pool.emit`，`R()` / `rr()` 是 kit 的种子随机数，`pick(首选, 备选)` 选字符集：

```js
frost: {
  kind: 'burst', glow: true, about: 'ice shards bursting out and falling, cold blue-white',
  burst(e, x, y, z, o) {
    for (let i = 0; i < n(40, o); i++) {
      const a = R() * TAU, up = rr(0.5, 2.5), sp = rr(1, 3);
      //  x  y  z  vx                vy  vz                life          颜色(>1 泛光)       字符集                   大小            重力 阻力
      e(x, y, z, Math.cos(a) * sp, up, Math.sin(a) * sp, rr(0.5, 0.9), [1.2, 1.8, 2.6], pick('SHARD', 'SPARK'), rr(0.06, 0.1), 6, 0.8);
    }
  },
},
```

```js
const pool = kit.particles(6000, { floor: 0.02 }); scene.add(pool.mesh);
const fx = makeFx(kit, pool);
fx.burst('frost', x, 1, z, { scale: 1.5 });                              // 一次性
const fire = fx.emitter('fire', { x, y: 0, z }); /* 每步 */ fire.update(dt);   // 持续；fire.setPosition / fire.stop()
pool.step(dt);                                                              // 每个模拟步一次
```

- `kind` 取 `'burst'`、`'emitter'`（需要 `tick(e, x, y, z, o, dt, state)`）或 `'both'`。
- 数量用 `n(基数, o)`，这样 `count` 选项才生效。
- 新字符集同时加进 `charsets.js` 的 `DEFAULT_CHARSETS`，并在 `pick` 里给一个现有的备选。
- 发光的特效颜色大于 1，烟、尘、血用小于 1 的颜色，不泛光。
- 先测确定性：特效只能用 `R()`，不能用 `Math.random`。

### 3.5 场 / 地形（例：一条沼泽小路）

```js
const fields = makeFields({
  water: [[4, 2, 3, 1.6]],                                  // 椭圆池塘 [cx, cz, rx, rz]
  river: { z0: -6, amp: 1.5, k: 0.25, half: 1.2 },
  paths: [{ seg: [-10, 0, 10, 0], w: 0.6 }, { circle: [0, 0, 2] }],
  solids: [[-3, 3, 2, 2]],                                  // 房基 [cx, cz, w, d]：不长草，不铺地面字
  grass: { base: 0.5, wave: 1.1, reeds: true },             // 只有 density:'field' 的地表读它；默认关闭
});
const kit = await createGlyphKit({ canvas, camera, fields });
if (fields.waterMask(px, pz) > 0) speed *= 0.5;              // 玩法读同一份描述
```

- 一份描述同时生成 JS 和 GLSL，所以画出来的水和玩法里的水永远一致。契约里的 `__parity` 会检查这一点。
- **场是在创建 kit 时写进 shader 的**，之后不能改。会被打碎或移动的东西不要放进 `solids`，用 JS 碰撞。

### 3.6 灯 / 开关（例：一排可以点亮的路灯）

```js
const lampMat = kit.material({ tint: [1, 0.75, 0.4], emissive: 2.2, switchable: true });
LAMPS.forEach(([x, z], i) => scene.add(kit.layer([{ pos: [x, 2.1, z], size: [0.12, 0.16], set: 'GLOW', seed: i, param: i }], lampMat)));
// 每帧
kit.setSwitch(i, lit[i]);                                              // 最多 32 个开关
kit.setPointLights(LAMPS.filter((_, i) => lit[i]).map(([x, z]) => [x, 2.1, z, 6, 1.5, 1.0, 0.55]), playerPos);   // 只取最近的 12 个
```

- 灯本身用自发光（会泛光），它照亮的东西用点光源。只发光不加点光源，周围的东西不会被照亮。
- 一闪一闪的灯用 `flicker`，换字的屏幕或符文用 `cycle`。

### 3.7 世界里的文字（例：招牌“酒”字、伤害数字）

字符是按种子随机挑的，所以要显示特定的字，就给每个字母注册一套**单字字符集**：

```js
const TXT = '0123456789+-';
const kit = await createGlyphKit({ canvas, camera, fields, charsets: Object.fromEntries([...TXT].map((c) => ['T' + c, c])) });
const word = (s, [x, y, z], h = 0.3) => kit.layer([...s].map((c, i) => ({ pos: [x + (i - s.length / 2) * h * 0.62, y, z], size: [h * 0.6, h], set: 'T' + c, seed: i })), kit.material({ tint: [1, 0.9, 0.5], emissive: 1.4 }));
scene.add(word('+25', [0, 2.2, 0]));
```

- 只是界面（分数、菜单）就用 HTML 叠在画布上，不要放进 3D 场景。
- 每个字母一套字符集，开销很小（字符集存在一张数据纹理里，一行一套）。

## 4. 怎么验证

1. **放到展示台或测试卡上看。** 新的地表、天气、特效在 `cases/showcase/?cover=…&weather=…&fx=…&t=秒` 上组合看。单个特效用 `tests/fx/fx.html?fx=名字&t=1.2`，单个地表或天气用 `tests/contract/card.html?scene=cover|weather&preset=名字`。
2. **截图，真的打开看。** 用 `node tools/shots.mjs <页面> <t1,t2> 900 600 "&cover=…"`，或者跑测试时看 `out/` 里的 PNG。数字合格但画面不对的情况很常见：花瓣看起来像标点，骨头看起来像字母。
3. **跑测试：**
   - 新地表、新天气自动进 `npm run test:contract -- covers | weather`：能渲染、看得见、不过曝，该动的会动。
   - 新特效自动进 `npm run test:fx`：每个预设能出粒子、亮度合理，发光的会泛光。`tests/kit/fx.test.mjs` 检查确定性和备选字符集。
   - 展示台 `node cases/showcase/tests/browser.mjs` 检查每个特效在台上都能喷出来，每个预设都能现场切换。
   - 案例自己的玩法写进 `cases/<名字>/tests/browser.mjs`。
4. **写一个变异体。** 把新元素的关键一行改坏（不发光、不动、不进密度场），加进 `tests/mutations.mjs` 或 `cases/<名字>/tests/mutants.mjs`，然后跑 `npm run test:mutations`，确认会报错。没有变异体能抓住的测试只是摆设。

## 5. 常见失败

| 现象 | 原因 | 怎么办 |
| --- | --- | --- |
| 一团字符汤，看不出形状 | 太多发光字重叠，泛光把它们连成一片 | 减少数量（例如爆炸核心只留 22 个），缩短寿命，把颜色压到 1.5–2.5，外圈用不发光的烟 |
| 花瓣、骨头读起来像文字或标点 | `& % * o v` 这类字太像排版符号 | 换形状更像物体的字，例如花瓣用 `o`、`*` 并且尺寸更扁；骨头用 `=`、`x`。成簇（`patch`）比均匀撒更像实物 |
| 低矮的地表在镜头前消失 | 字太矮，近处被 `nearCull` 剔掉，远处又小得看不见 | `height` 0.15 以上，加大 `count`，或者让它们抬离地面（`lift`） |
| 想要某个固定的字，却出来一堆随机字 | 一套字符集里的字是按种子随机挑的 | 注册一套只有一个字的字符集（`{ TPLUS: '+' }`），或者让这套几乎都是同一个字（`HEAL: '++++*'`） |
| 运行时改了水或实心区域，画面没变 | 场在创建 kit 时就写进 shader 了 | 会变的东西不要进 fields，用 JS 碰撞，加上 `kit.cut` 或 `ripple` 做视觉反馈 |
| 想让粒子越长越大（烟团膨胀） | 粒子池不支持按寿命改变大小，只会变暗 | 在 `tick` 里补发更大、更暗的粒子；或者每隔一段时间重新 `emit` 一个更大的 |
| 地表 `density: 'field'` 什么都不显示 | `makeFields` 没开草场（默认关闭） | `makeFields({ grass: {} })`，或者改用 `density: 'open'` |
| 新特效的名字和天气撞了 | 两边都往 `DEFAULT_CHARSETS` 里加了同一个名字 | 换名字（特效扬尘叫 `PUFF`）。`charsets.test` 会检查重名 |
| 截图每次都不一样 | 用了 `Math.random` 或墙钟时间 | 只用 `kit.rnd` / `R()`，固定步长。契约会检查确定性 |
