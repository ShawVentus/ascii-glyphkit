# glyphkit：把任意 Three.js 场景画成 ASCII 字符

glyphkit 是和游戏无关的渲染层。游戏照常用 Three.js 搭网格、摆镜头、写玩法，交给 glyphkit 之后，画面里每一样可见的东西都由字符组成。它不知道地图、角色或镜头的具体样子，第三人称、俯视、第一人称、横版都能用。

```js
import * as THREE from 'three';
import { createGlyphKit, makeFields, startLoop, keyboard } from '../../glyphkit/index.js';
import { installDebug } from '../../glyphkit/debug.js';

const fields = makeFields({ water: [[5, 3, 3, 2]], paths: [{ seg: [-12, 0, 12, 0], w: 0.7 }] });
const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 150);
const kit = await createGlyphKit({ canvas, camera, fields, style: { nearCull: 2.2 } });
kit.scene.add(kit.groundLattice(), kit.coverField('moss'));   // 地被可选，见「地被和天气」
const box = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2));
kit.glyphify(box, { set: 'WALL', size: [0.11, 0.155], lightPick: true });
kit.scene.add(box);
// 每帧：摆好 camera → kit.setPointLights(...) → kit.frame({ focus }) → kit.render()
```

完整可运行的例子见 `cases/_template/main.js`。

## 文件

| 文件 | 内容 |
| --- | --- |
| `index.js` | `createGlyphKit`：字形图集、共享 uniform、材质、字符壳、平铺场、粒子、光照、阴影、泛光、渲染 |
| `shader.js` | 唯一的字符 shader（顶点着色器负责摆放和打光，片元着色器负责采样图集） |
| `charsets.js` | 默认字符集和 `buildCharsets` |
| `presets.js` | 地被（`coverField`）和天气（`weatherField`）的预设表，不依赖 DOM |
| `fields.js` | `makeFields`：一份地面描述同时生成 JS 函数和 GLSL 函数 |
| `lattice.js` | `uvLattice`：沿网格 UV 排字符 |
| `sim.js` | 确定性模拟工具：`crossed`、`makeScript`、`makeRng`、`keyboard`、`startLoop` |
| `debug.js` | `installDebug`：给测试用的 `window.__*` 接口 |
| `limits.js` | shader 里定长数组的大小：`NPL=12` 点光源、`NRIP=16` 涟漪、`NCUT=16` 割草、`NPUSH=8` 推草者、`NSW=32` 开关槽 |
| `assets/` | 内嵌字体 JetBrains Mono Bold（SIL Open Font License 1.1，见 `FONT-LICENSE.txt`） |

## createGlyphKit(options) → kit（异步）

| 参数 | 默认 | 说明 |
| --- | --- | --- |
| `canvas` 或 `renderer` | — | 二选一；给 canvas 时内部新建 `WebGLRenderer` |
| `camera` | 必填 | 透视或正交相机；泛光的 RenderPass 用它 |
| `scene` | 新建 | 也可以传入已有场景 |
| `fields` | `DEFAULT_FIELDS` | `makeFields(...)` 的结果。默认没有水、路、实体，也没有草 |
| `charsets` | `{}` | 增加或按名字覆盖字符集，例如 `{ BODY: '#@', CARGO: '[]=' }` |
| `style` | `DEFAULT_STYLE` | 见下表，浅合并（`key`、`bloom`、`shadow` 分别合并） |
| `seed` | 777 | `kit.rnd` 的种子 |

它会先加载内嵌字体，再画图集。字体加载失败时 `kit.fontOk` 为 false，并退回系统字体（契约测试会报错）。

### style

| 键 | 默认 | 说明 |
| --- | --- | --- |
| `background` | `0x000000` | 清屏色 |
| `fog` | `[12, 34]` | 字符在这段距离内淡出（米） |
| `nearCull` | 2.2 | 离镜头比这更近的字符不画。第三人称用 2.2，第一人称用 0.25–0.3 |
| `groundY` | 0 | 地面字符阵的高度 |
| `ground` / `path` / `water` | 蓝灰 / 浅灰 / 蓝 | 地面字符阵三种格子的颜色 |
| `grass` | `[[0.25,0.55,0.52],[0.7,0.78,0.4]]` | 草色在两色之间随机 |
| `key` | `{ dir, col }` | 主光（月光、日光）方向和颜色，带阴影 |
| `ambient` | `[0.12,0.13,0.2]` | 环境光 |
| `bloom` | `{ strength: 0.7, radius: 0.4, threshold: 1.0 }` | UnrealBloom 参数 |
| `shadow` | `{ size: 2048, span: 48, depth: 80 }` | 阴影贴图分辨率、覆盖宽度（米）、深度范围 |
| `flickerSet` | `'SPARK'` | 这个字符集的字符无论在哪个材质里都会闪 |
| `atlas` | `{ tile: [40, 64] }` | 图集里每个字的格子。40×64 保持字形原本的宽高比 |

### kit 上的东西

**数据**：`S`（字符集名 → 编号）、`SETS`、`U`（共享 uniform，需要时可以直接改）、`style`、`fields`、`rnd`、`renderer`、`scene`、`camera`、`atlasCanvas`、`fontOk`、`composer`、`bloom`。

**材质和字符**

- `material(opts)` 新建字符材质。所有选项：
  - `tint` `[1,1,1]`：颜色。
  - `gain` 1：受光亮度倍数。
  - `emissive` 0：大于 0 时自发光，忽略光照。只有自发光字符会超过泛光阈值。
  - `lightPick` false：按受光亮度从字符集里挑字（暗处取前面的字，亮处取后面的字）。
  - `minB` 0.06：最低亮度，背光面不会全黑。
  - `tile` 32：平铺场的周期，平铺场构造函数会自己设。
  - `flat` false：字符平躺在地上（裂纹、网格）。
  - `stripe` `[belowY, 每米条数]`：低于 belowY 的部分明暗条纹（长袍下摆）。
  - `flicker` false：整个材质闪烁。
  - `switchable` false：亮度取 `uSwitch[iParam]`，用 `setSwitch` 开关，比如灯笼。
  - `cycle` false：字符随时间换字，带一条往下走的亮带（字符雨墙）。
  - `transparent` false。

  每个材质还有可以按帧改的 uniform：`uFade`（0–1 按字符随机消散）、`uReveal` / `uTail`（按 `iParam` 逐段显示）、`uClipY`（高于此高度的字符不画）、`uEmissive`（受击闪白）。
- `geometry(points)` / `layer(points, mat)`：手摆的字符，返回实例化几何体 / 网格。每个点的字段：
  - `pos`：位置。
  - `size: [宽, 高]`：单位米。
  - `set`：字符集名或编号。
  - `mode`：0 立牌，面向镜头、始终正立；1 贴面，躺在表面上。
  - `nrm`：mode 1 时的表面法线。
  - `seed`、`param`、`col`。
- `glyphify(mesh, { set='BODY', size=[0.042,0.058], mat, cast=true, ghost=false, ...材质选项 })`：就地改造一个普通网格。
  - 网格材质换成只写深度（遮挡、投影，但不出颜色）。
  - 按 UV 网格在表面铺一层字符，作为子物体挂上。
  - `ghost: true` 时网格连深度也不写（残影用）。
  - 返回字符层。动画层级照常转动网格即可。
- `shell(geometry, size, set, mode=1)`：只生成字符壳几何体，有缓存。
- `proxy(geometry, { cast=true, shadowOnly=false, occlude=true })`：只写深度的替身。
  - `shadowOnly`：只在阴影里出现，用于树冠这种遮挡物。
  - `occlude: false`：连深度也不写。

**平铺场**：围着视野平铺，需要 y=groundY 的地面。

- `groundLattice({ tile=50, step=[0.17,0.27], size=[0.15,0.22], tint, gain=1 })`：地面字符阵。每格是地面、石路、水还是隐藏，由 fields 决定。草密的地方地面字隐藏。
- `coverField(预设 | 选项)`、`weatherField(预设 | 选项)`：地被和天气，见下面「地被和天气」一节。
- `grassField(选项)` = `coverField({ preset: 'grass', ...选项 })`，`rainField(选项)` = `weatherField({ preset: 'rain', ...选项 })`，旧写法照常可用。

**粒子**：`particles(n=3000, { floor=0.05 })` → `{ mesh, emit, step, kill, clear, count }`。
- `emit(x,y,z, vx,vy,vz, life, col, set='SPARK', size=0.08, grav=0, drag=0)` → 槽位号：`col` 分量大于 1 时会泛光。
- `step(dt)`：每个模拟步调用一次。
- `kill(i)`：删掉一个（比如打中东西的子弹）；`clear()`：全部清空。

**光和互动**

- `setKeyLight(dir, col)`、`setAmbient(col)`。
- `setPointLights([[x,y,z, 范围, r,g,b], ...], near)`：取离 `near` 最近的 12 个。
- `ripple(x,z,强度)`：水面涟漪。
- `cut(x,z,半径)`：割草，9 秒长回。
- `setPushers([[x,z], ...])`：最多 8 个推草的位置。
- `setSwitch(槽, on)`：开关 0–31 号槽。
- `setRain(0..1)`。
- `setTime(t)`：每个模拟步开头调用。涟漪和割草用它盖时间戳。

**每帧**

- `frame({ focus, center, time })`：读取相机位置。
  - `focus`：阴影贴图围绕的点。
  - `center`：平铺场的中心。省略时取镜头前方。
- `render()`：先画阴影贴图，再画主画面和泛光。
- `resize(w, h)`：默认窗口大小。必须在第一帧之前调用。
- `add(...objs)`：等于 `scene.add`。

URL 参数 `?noshadow=1` 关阴影，`?noshadow=2` 把阴影值直接画成黑白（调试用）。

## makeFields(desc) → { waterMask, pathMask, solidMask, grassDensity, GLSL }

```js
makeFields({
  water:  [[cx, cz, rx, rz], ...],              // 椭圆水面
  river:  { z0, amp, k, half } | null,          // z = z0 + amp*sin(k*x)，半宽 half
  paths:  [{ seg: [x1,z1,x2,z2], w }, { circle: [x,z,r] }],
  solids: [[cx, cz, w, d], ...],                // 盒子：没有地面字，也没有草
  grass:  false | {} | { base: 0.55, wave: 1, reeds: true },   // 默认 false；cover: 是同一个参数的别名
})
```

- JS 函数都接收世界坐标 `(x, z)`，`solidMask` 还可以带 `pad`。
- `waterMask` 大于 0 是水。远离水的地方是 -9，不是 0（0 表示正好在岸线上）。
- `GLSL` 字符串定义了同名的 GLSL 函数。shader 用它，`__probe` / `__parity` 用它和 JS 对照。
- **fields 在 `createGlyphKit` 时编进 shader，之后不能改。** 会被打碎或移动的东西（木箱、门）不要放进 `solids`，用 JS 自己做碰撞。

## 地被和天气（coverField / weatherField）

草不再是默认就有的东西。`makeFields` 默认不生成草的密度场，`createGlyphKit` 也不会自动铺任何地被。需要地被就自己调 `coverField`，需要天气就调 `weatherField`。每调一次是一个独立图层、一份独立材质，所以可以叠着用（苔藓上再撒一片花，雪地上再下雪）。

```js
scene.add(kit.coverField('snow'));                                    // 用预设
scene.add(kit.coverField({ preset: 'flowers', density: 'all', count: 8000 }));   // 预设 + 覆盖参数
const snow = kit.weatherField('snow');
scene.add(snow);
kit.setWeather(snow, 0.5);        // 每帧都可以调：0 = 没有，1 = 全量。也可以传预设名：kit.setWeather('snow', 0.5)
kit.setRain(0.8);                 // 'rain' 预设仍跟着 setRain 走（同时影响水面雨点和风）
```

返回值是图层（Mesh），`layer.userData.cover` / `layer.userData.weather` 里是解析后的完整参数。预设表在 `presets.js`，导出为 `COVER_PRESETS`、`WEATHER_PRESETS`，`coverOptions(x)` / `weatherOptions(x)` 返回合并后的参数。

### 地被预设

| 预设 | 样子 | 动态 | 密度 |
| --- | --- | --- | --- |
| `grass` | 原来的草：拉长的 i ! l，颜色取 `style.grass` | 摆动 | `field` |
| `reeds` | 高而硬的芦苇，只长在水边 | 摆动（弱） | `shore` |
| `wheat` | 金色麦秆，Y 是麦穗 | 摆动（整片一起） | `open` |
| `flowers` | 浮在地面上方的彩色花头 * o @ % & | 轻微摆动 | `open`，成簇 |
| `snow` | 低矮的白色积雪笔画，偶尔闪光 | 静止 + 闪光 | `all` |
| `sand` | 沙纹 ~ - _ =，风纹缓慢移动 | 漂移 | `all` |
| `rubble` | 碎石，粗重的 # % @ & 8 B | 静止 | `open`，成堆 |
| `bones` | 骨头、十字、墓桩 = x + T Y ( ) | 静止 | `open`，成簇 |
| `cables` | 霓虹线缆段，自发光（会泛光） | 脉动 | `open` |
| `mushrooms` | 发光蘑菇 T t f Y n，自发光 | 脉动 | `open`，成簇 |
| `moss` | 很低很密的苔藓斑点 | 静止 | `all` |

### 地被选项（都可以在预设上覆盖）

- `set`：字符集名。只给 `set` 不给 `preset` 就是完全自定义的地被。
- `colors: [[r,g,b],[r,g,b]]`：每个字在两色之间随机取（偏向第一色）。
- `width`、`height`：`[最小, 最大]`，单位米。又高又窄的字读作茎秆，小而方的字读作碎点。
- `count`、`tile`：`tile × tile` 米的方块里放多少个字，方块围着视野循环平铺。
- `motion`：
  - `'sway'`：风吹摆动，被 `setPushers` 推开，被 `cut` 压矮。
  - `'drift'`：风纹在地面上移动，经过时字会换。
  - `'static'`：不动。
  - `'pulse'`：亮度呼吸，一般配合自发光。
- `density`（选哪个密度场）：
  - `'field'`：`makeFields({ grass: {...} })` 生成的草地噪声（芦苇贴水边）。**fields 里没开 grass 时这里处处为 0，什么都不显示，控制台会警告。**
  - `'open'`：除了水、实体和路，处处都有。
  - `'all'`：除了水和实体，处处都有（路上也有，比如积雪）。
  - `'shore'`：只在水岸一圈。
- `densityScale`、`densityOffset`：密度 = clamp(密度 × scale + offset)，用来整体变稀或变密。
- `patch`（0–1）：把地被聚成一簇一簇。
- `heightK`（0–1）：稀的地方字更矮。
- `sway`、`lean`：风的强度、每个字的随机倾斜。
- `twinkle`（0–1）：同一时刻闪光的比例（雪）。
- `emissive`：0 = 受光照（永远不泛光）；大于 0 = 自发光亮度，大于 1 会泛光。
- `drift`：`'drift'` 的速度。
- `lift: [最小, 最大]`：字离地多高（花头浮在看不见的茎上）。

### 天气预设

| 预设 | 样子 |
| --- | --- |
| `rain` | 原来的雨丝。强度 = `setRain`，初始 0 |
| `snow` | 飘落的 * . +，左右晃 |
| `embers`（别名 `ash`） | 向上飘的橙色余烬，闪烁，自发光 |
| `petals`（别名 `leaves`） | 多色花瓣 / 叶子，打着旋落下 |
| `fireflies` | 贴地 0.3–2.5 米游走的萤火虫，闪烁，自发光 |
| `dust` | 慢慢飘的暖色尘埃 |
| `digital`（别名 `matrix`） | 绿色字符成列下落，字不断变换，列头更亮 |

### 天气选项

- `set`、`color: [r,g,b]`（或 `colors: [[r,g,b], ...]`，每个字轮流取一种）、`size: [宽, 高]`、`count`、`tile`、`height`（空中多高一层）。
- `fall`：每秒下落多少米，负数是上升（余烬）。
- `slant`：每下落一米横移多少。
- `swirl: [速度, 半径]`：左右打旋。
- `pick`：`'first'` 只用字符集第一个字，`'random'` 随机。
- `cycle`：每秒换字次数；`head: 1`：列头高亮下行；`columns`：把字排成列，列距（米）。
- `wander`：贴地游走的范围（米）；`blink`：闪烁频率。
- `gain`：亮度，`颜色 × gain` 大于 1 会泛光。
- `fog`：1 = 和场景一样随距离淡出。
- `near`：离镜头比这更近的字不画（防止镜头前出现巨大字符）。
- `strength`：初始强度 0–1，之后用 `setWeather` 改。

### 新加一种地被或天气

1. 在 `charsets.js` 加一个字符集（最多 16 个可打印 ASCII 字），或者在 `createGlyphKit({ charsets })` 里传。
2. 直接 `coverField({ set: '你的字符集', colors, width, height, motion, density, ... })` 试；满意了再加进 `presets.js` 的 `COVER_PRESETS` / `WEATHER_PRESETS`。
3. `npm test` 会检查每个预设的字符集存在、可打印、不超长、颜色是有限数；`npm run test:contract -- covers weather` 会把每个预设在测试卡上画一遍，检查无报错、看得见、不过曝、该动的会动、强度能关掉。

## sim.js

- `crossed(st, dt, x)`：只在 `(st-dt, st]` 包含 x 的那一步返回 true，能扛住浮点累加误差。
- `makeScript([[t, 动作], ...])`：脚本输入。
  - `{move:[右,前]}` 保持到下一个 move；`{press:'j'}` 恰好触发一次，`press: 'shift'` 锁定奔跑。
  - 其他任何字段（如 `{aim: 1.57}`、`{fire: 1}`）是保持状态：每一步都原样出现在 `step` 收到的输入里，直到被改。双摇杆、油门等用它。
  - 条目先按时间排序（稳定排序，不改原数组），乱序也不会被推迟。
- `makeRng(seed)`：带种子的随机数。
- `keyboard(target, { move })`：返回 `{ keys, pressed, read() }`。`read()` 给出 `{ move, run, press }`。`move` 默认 `{ up:['w','arrowup'], down:['s','arrowdown'], left:['a','arrowleft'], right:['d','arrowright'] }`，可以换掉，把方向键留给瞄准。所有按下的键都会进 `press`，不想要的自己过滤。
- `startLoop({ step, sync, draw, hud, script, live, DT=1/60 })`：固定步长循环。
  - `?t=6`：跑 6 秒脚本后定格，设置 `window.__ready`。
  - `?demo=1`：实时播放脚本。无头 Chrome（软件渲染）下每帧最多推进 0.1 秒，比真实时间慢，截图一律用 `?t=`。
  - 否则读实时输入。
  - 返回 `{ freeze, demo, input(t) }`。
  - 每一步都会调用 `sync`，所以实时和定格完全一致。

## debug.js：installDebug(kit, { step, input })

装好以后，测试可以调用：

| 接口 | 用途 |
| --- | --- |
| `__kit` | kit 本身 |
| `__fontOk()` | 内嵌字体已加载 |
| `__atlasInk()` | 每个字符集里每个字的墨水像素数，没墨水说明字体里没有这个字 |
| `__info()` | 一整帧（阴影 + 主画面 + 泛光）的 draw call、三角形、字符数 |
| `__audit()` | 列出所有写颜色但不是字符材质的网格，应该为空 |
| `__bench(n)` | 每个模拟步平均多少毫秒 |
| `__probe(pts)` | 在 GPU 上算 GLSL 遮罩 |
| `__parity(cx, cz, r, n)` | 用 n 个随机点对照 GLSL 和 JS 遮罩 |

游戏自己还应该提供 `window.__dbg()`，返回它的状态。

## shader 强制执行的规则（每条都来自踩过的坑）

| 规则 | 为什么 |
| --- | --- |
| 真实网格只写深度，颜色全部来自字符 | 画面里出现一块普通着色的面，风格就破了。`__audit` 会检查 |
| 环境字符是正立的立牌，近大远小 | 屏幕空间的 ASCII 滤镜每格一样大，被评价"一点都不像"。字符贴地会随透视变形，被否掉 |
| 物体字符按 UV 成行贴在表面 | 随机撒点很乱。参考作品里角色身上的字母是一行行环绕的。副作用：球体两极收成同心圆，从上面看像靶心，俯视镜头里把球转 90°（`mesh.rotation.z = Math.PI / 2`） |
| UV 比例按几何体分组计算 | 盒子各面尺寸不同，用一个比例时，4 米宽的墙面上字被拉宽 4 倍 |
| 受光字符钳在 0.95，只有自发光能超过泛光阈值 1.0 | 强光下整个人物发白 |
| 每个字符在顶点着色器里算光和阴影 | 一个字只有一个颜色，像真的字而不是贴图 |
| 离镜头 `nearCull` 以内的字符不画 | 镜头钻进道具时满屏大字。第一人称要调小，否则贴脸的墙会消失 |
| 遮罩由 fields 同时生成 JS 和 GLSL | 手抄的 GLSL 遮罩和 JS 对不上，会出现路上长草、踩在画出来的水上 |
| 字体内嵌并先加载 | 系统字体因机器而异，画面会变样 |

## 粒子特效预设（fx.js）

`fx.js` 是建在 `kit.particles()` 上的一套现成特效，只调用 `pool.emit`，不改 shader。所有随机数来自 `kit.rnd`，所以 `?t=` 冻结帧和测试每次都一样。

```js
import { makeFx } from '../../glyphkit/fx.js';
const kit = await createGlyphKit({ canvas, camera, fields });   // 首选特效字符集已在默认字符集里
const pool = kit.particles(4000); scene.add(pool.mesh);
const fx = makeFx(kit, pool);

fx.burst('explosion', x, y, z, { scale: 1.5 });         // 一次性
const fire = fx.emitter('fire', { x, y, z });           // 持续
// 每个模拟步：fire.update(dt); pool.step(dt);   移动：fire.setPosition(x, y, z)   停止：fire.stop()
```

通用选项：`scale`（大小、范围、速度一起缩放）、`count`（数量倍数）、`color`（[r,g,b] 替换配色，大于 1 才会泛光）。只有 burst 的预设也能当 emitter 用，每 `every` 秒（默认 0.8）重放一次；只有 emitter 的预设调用 `burst()` 时，会一次放出约 1 秒的量。`fxCatalogue()` 不需要 kit，返回 `名字 → { kind, glow, about, opts }`，可以用来做文档或预览页。

| 预设 | 类型 | 发光 | 说明（专用选项） |
| --- | --- | --- | --- |
| fire | emitter | 是 | 持续的火：白黄芯、橙色火身、红色火尖，带少量火星和烟 |
| smoke | 两者 | 否 | 灰色烟团上升、减速、飘散（`wind`） |
| sparks | burst | 是 | 撞击火花，速度快，会在地面弹跳（`dir`） |
| embers | 两者 | 是 | 漂浮上升的余烬 |
| explosion | burst | 是 | 闪光核心、橙色火球、飞溅碎石、烟环，并在水面产生波纹（`shock:false` 关掉波纹） |
| dust | burst | 否 | 脚步或落地时扬起的低矮尘土 |
| splash | burst | 是 | 水花冠向上溅起再落下，并在水面产生波纹（`ripple:false`） |
| fireflies | emitter | 是 | 一片区域里缓慢游走的黄绿光点（`radius`） |
| leaves | emitter | 否 | 从树冠飘落的叶子（`radius`、`height`、`wind`） |
| sparkle | burst | 是 | 紫色和青色的魔法闪光 |
| portal | emitter | 是 | 竖直光环，字符沿环流动并向内收（`radius`） |
| lightning | burst | 是 | 两点之间带分叉的锯齿闪电，落点溅火花（`to`） |
| zap | burst | 是 | 从一点向外噼啪的短电弧（`radius`） |
| heal | 两者 | 是 | 绿白色十字绕目标上升 |
| shockwave | burst | 是 | 贴地向外扩散的双层光环，同时产生水面波纹 |
| splatter | burst | 否 | 沿 `dir` 喷出的暗红色液滴，落到地面（改 `color` 就变成墨水） |
| muzzle | burst | 是 | 枪口闪光：沿 `dir` 的短锥形，加一点烟 |
| trail | 两者 | 是 | 移动物体的拖尾：每步调用 `setPosition`，字符铺满走过的路径（`spacing`、`life`）；作为 burst 时画一条到 `to` 的线 |
| confetti | burst | 否 | 彩色纸屑向上喷出再飘落 |
| steam | emitter | 否 | 蒸汽：喷得快，随后减速散开（`dir`） |
| poison | emitter | 是 | 毒池里冒出的绿色气泡（`radius`） |

**字符集。** 特效的首选字符集（FLAME `^A^v^`、SMOKE `oO0@o`、HEAL `+`、BUBBLE、CONFETTI、ZAP、INK、PUFF `.:.,:`）现在已经在 `DEFAULT_CHARSETS` 里，任何 kit 都直接用它们。只有自己传了一套不含这些名字的字符表时才会退回备选：FLAME→WISP、SMOKE→HALO、HEAL→GRID、BUBBLE→HALO、CONFETTI→SLASH、ZAP→CRACK、INK→EMBER、PUFF→ROCK。（扬尘用 PUFF，不叫 DUST，因为 DUST 是天气“扬尘”的字符集。）`FX_CHARSETS` 仍然导出，旧代码不用改。

**做新特效的规则**（来自调这些预设时的截图）：

- 颜色大于 1 才会泛光，烟、尘、墨、叶、纸屑要保持在 1 以下，否则会像火一样发亮。
- 不要在同一点叠很多颜色大于 1 的字符：60 个白色 GLOW 叠在一起会泛光成一团看不出字的白斑。
- 粒子尺寸在 4 米外小于约 0.05 时只有几个像素，读不出来。火花、光点用 0.06 到 0.1。
- 贴地的粒子会被地面字符阵（高约 0.22）挡住，起始高度要高于 0.1。
- 粒子大小在生命周期里不变，颜色随年龄线性变暗，所以"变大的烟团"只能靠后发的粒子更大、更慢来模拟。
- 同一字符集里不能指定某一个字；要固定形状，就注册一个只有那个字的字符集。
- 测试页：`tests/fx/fx.html?fx=<名字>`（加 `&t=1.2` 冻结一帧）。检查：`node --test tests/kit/fx.test.mjs` 和 `npm run test:fx [-- 名字…]`。三类预设放在一起交互看：`cases/showcase/`（预设展示台）。
