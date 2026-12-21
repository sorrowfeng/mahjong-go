# 麻将消消乐 · Mahjong Go

一款以江南湖景为背景的 macOS 单机消除游戏。点消一对麻将，或移动一整排紧挨的牌，创造新的配对和连锁。`main` 使用 Cocos Creator 3.8.8 和 TypeScript。Web 版独立维护在 `codex/web` 分支，两个版本使用独立存档。

## 在 Mac 上运行

已有本机构建时，双击 `build/mac/proj/Release/mahjong-go-desktop.app` 即可游玩。默认窗口为 1100 × 700，支持鼠标左键和触控板。第一次游玩可以先在「玩法」中试试点消、整组拖动和连锁，再进入「关卡挑战」第一关。三节练习均可看演示，练习不会修改正式对局或背包。

从源码构建需要 Node.js 22 或 24、[Cocos Creator 3.8.8](https://docs.cocos.com/creator/3.8/manual/zh/getting-started/install/) 和完整的 Xcode。首次构建会导入资源、生成 Xcode 工程并编译引擎，耗时较长。请在项目根目录运行以下命令。

```sh
npm ci
npm run build:mac
open build/mac/proj/Release/mahjong-go-desktop.app
```

脚本默认在 `/Applications/Cocos/Creator` 或 `/Applications/CocosCreator/Creator` 下查找对应版本。自定义安装位置时，将 `COCOS_CREATOR` 设为 `CocosCreator.app/Contents/MacOS/CocosCreator` 的完整路径。生成的 Release 应用面向本机架构，使用本地临时签名。对外分发需要另行配置开发者签名和公证。

使用编辑器开发时，在 Cocos Dashboard 中将仓库根目录添加为已有项目，打开 `assets/Game.scene`。Canvas 上的 `MahjongGame` 会创建大厅、牌桌和结算界面。

## 玩法

- 点击同行或同列的一对相同牌中的任一张，中间不能有牌遮挡。普通点击一次只消一对。
- 横向或纵向拖动一张牌，拖动方向紧挨着它的牌会一起移动。松手只消除新出现的配对，并继续判断连锁。未形成新配对时回弹。
- 提示会点亮可直接消除的一对牌，或点亮将一起移动的整组牌。按住带箭头的牌沿指示方向拖动，让整组最前面的牌进入金色空框。绿色连线表示松手时会消除的配对。
- 每对牌基础分为 100 分，10 秒内继续消除可保持连击。同时消除多对、触发多段连锁、通关时剩余步数或时间均有额外加分。各关详情页可查看二星和三星目标。
- 「玩法 → 道具与计分」显示背包和用法。关卡首通依次奖励提示、撤销、洗牌或锤子，每日首胜送一次洗牌。原有星级和记录保留，重复获胜不会重复发放首通奖励。无路可走时免费重排，主动洗牌消耗库存。锤子在选中有效配对后扣除并触发全桌连消。
- 经典、每日、限时 60 / 120 秒、步数 30 / 50 步均使用 136 张牌。桌面横屏显示 17 列 8 行，竖屏显示 8 列 17 行。另有 12 个关卡。窗口方向变化时，牌桌、提示和拖动方向同步调整，存档坐标保持不变。
- 通过暂停菜单保存并返回大厅。大厅里的「每日挑战」直接续玩当天未完成的挑战。开新局会询问是否替换已有存档。最多保留 20 步撤销，撤销恢复棋盘、步数与分数，不返还道具或时间。
- 遇到死局时，点「撤销上一步」或按 U 键可以退回上一步换个走法。关卡免费撤销次数用完后，使用撤销卡前会先询问。没有历史记录或撤销卡不足时，仍可免费洗牌。

### Mac 快捷键

| 按键 | 操作 |
| --- | --- |
| Return | 在大厅开始经典局或继续存档 |
| 空格 | 暂停或继续对局 |
| Esc | 优先取消拖动或锤子，空闲时暂停，菜单中逐级返回 |
| H / U | 提示 / 撤销 |
| R / B | 洗牌确认 / 切换锤子 |

设置支持四种牌桌配色、大字牌面、左右手工具顺序、三档动画速度和独立的音乐与音效音量。

## 工程结构

| 路径 | 职责 |
| --- | --- |
| `assets/Game.scene`、`assets/scripts/MahjongGame.ts` | 启动、屏幕适配、界面切换、前后台处理 |
| `assets/scripts/core` | 不依赖引擎的棋盘、移动、配对、连锁、提示 |
| `assets/scripts/game` | 对局、拖动坐标、存档校验与结算 |
| `assets/scripts/systems` | 模式、关卡、分数、道具、统计、成就、偏好与存储接口 |
| `assets/scripts/views` | Cocos 节点、鼠标及触控操作、牌面与 Tween 动画 |
| `assets/scripts/platform` | 背景音乐与音效 |
| `assets/resources` | 水墨湖景、宋体标题、素瓷牌身、34 张牌面、9 首配乐与 15 个音效 |
| `branding/ink-icon.png` | Mac 应用图标源文件 |
| [美术与声音](docs/artwork.md) | 原画路径、提示词、皮肤和音效制作方式 |
| `native/engine/common/Classes/Game.cpp` | 原生游戏入口和 Mac 窗口设置 |
| `tools/build-native.mjs`、`tools/mac-app.mjs` | 生成原生工程、制作图标、编译和验证本地签名 |

## 自动检查

使用 Node.js 22 或 24，在项目根目录运行以下命令。

```sh
npm ci
npm run check
```

- `npm run typecheck` 通过官方 3.8.8 类型声明检查所有游戏脚本，无须预先启动编辑器。根目录的 `tsconfig.json` 则继承 Creator 首次导入生成的配置。
- `node tools/creator-meta.mjs --check` 检查资源元数据及场景绑定。移动资源时同步移动对应的 `.meta`。新增资源优先交给 Creator 导入。
- `npm test` 运行 Jest。用 `npm run coverage` 检查 `core`、`game`、`systems` 的覆盖率。引擎渲染和音频需另做设备测试。
- `tests/levelPaths.test.js` 按三种连击节奏分别回放全部 12 关，验证一至三星和首通奖励。每轮使用同一个背包，第 11、12 关各主动洗牌一次、使用一把锤子。洗牌随机源固定以便复现，测试只证明存在特定通关路径。
- `tests/tableHint.test.js`、`tests/practice.test.js` 和 `tests/navigation.test.js` 用模拟的引擎节点验证横竖屏操作、落点、教学、续局、暂停和存档保护。

## 发版前待验证

- 在不同缩放比例的 Mac 显示器上检查中文字形、牌面、窗口缩放、鼠标和触控板拖动、音乐轮播与静音。
- 在实际设备上回归切后台暂停、重启续局、计时结束、结算去重。重点试玩最后两关的道具消耗和步数压力，结合真人通关记录调整星级目标。
- 桌面版尚未接入读屏播报、分享卡片、第三方登录、广告、支付或云存档。
