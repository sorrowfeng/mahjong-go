# 麻将消消乐 · Mahjong Go

移动端竖屏单机游戏。主分支使用 Cocos Creator 3.8.8 和 TypeScript。Web 版 1.2.0 保留在 `codex/web` 分支，基准提交为 `025ccd0`。两个版本使用独立存档。

## 打开工程

1. 使用 [Cocos Dashboard](https://docs.cocos.com/creator/3.8/manual/zh/getting-started/install/) 安装 Creator 3.8.8，将本仓库根目录添加为已有项目。
2. 打开 `assets/Game.scene` 并预览。Canvas 上的 `MahjongGame` 会创建大厅、牌桌和结算界面。首次导入需等待资源编译完成。
3. 选择竖屏设备。建议先进入「关卡挑战」第一关熟悉玩法，再开经典局检查 136 张牌的触控手感。

## 玩法

- 点击同行或同列的一对相同牌中的任一张，中间不能有牌遮挡。普通点击一次只消一对。
- 横向或纵向拖动一张牌，拖动方向紧挨着它的牌会一起移动。松手只消除新出现的配对，并继续判断连锁。未形成新配对时回弹。
- 提示会标出可点击的牌，或给出起点、方向和格数。死局可免费重排。主动洗牌消耗库存。锤子在选中有效配对后扣除并触发全局连消。
- 经典、每日、限时 60 / 120 秒、步数 30 / 50 步均使用 8 列 17 行。另有 12 个关卡，宽关卡在竖屏上转置显示，逻辑坐标不变。
- 通过暂停菜单保存并返回大厅。开新局会询问是否替换已有存档。最多保留 20 步撤销，撤销恢复棋盘、步数与分数，不返还道具或时间。

## 工程结构

| 路径 | 职责 |
| --- | --- |
| `assets/Game.scene`、`assets/scripts/MahjongGame.ts` | 启动、屏幕适配、界面切换、前后台处理 |
| `assets/scripts/core` | 不依赖引擎的棋盘、移动、配对、连锁、提示 |
| `assets/scripts/game` | 对局、拖动坐标、存档校验与结算 |
| `assets/scripts/systems` | 模式、关卡、分数、道具、统计、成就、偏好与存储接口 |
| `assets/scripts/views` | Cocos 节点、触控、牌面与 Tween 动画 |
| `assets/scripts/platform` | 背景音乐与音效 |
| `assets/resources` | 原版 34 张牌图、按原版曲谱离线合成的 9 首配乐与 7 个音效 |
| `branding/icon.png` | 原版应用图标源文件 |

## 自动检查

使用 Node.js 22 或 24，在项目根目录运行以下命令。

```sh
npm ci
npm run check
```

- `npm run typecheck` 通过官方 3.8.8 类型声明检查所有游戏脚本，无须预先启动编辑器。根目录的 `tsconfig.json` 则继承 Creator 首次导入生成的配置。
- `node tools/creator-meta.mjs --check` 检查资源元数据及场景绑定。移动资源时同步移动对应的 `.meta`。新增资源优先交给 Creator 导入。
- `npm test` 运行 Jest。用 `npm run coverage` 检查 `core`、`game`、`systems` 的覆盖率。引擎渲染和音频需另做设备测试。
- `tests/levelPaths.test.js` 用同一个初始背包连续回放 12 关。第 11、12 关各使用一次主动洗牌和一把锤子，固定洗牌随机源以便复现。该测试只证明存在特定通关路径。

## 原生构建

先在 Creator 的构建发布面板配置目标平台开发环境、竖屏方向、应用标识与签名，并选择 `Game.scene` 为首场景。可以在编辑器构建，也可以按[官方命令行构建说明](https://docs.cocos.com/creator/3.8/manual/zh/editor/publish/publish-in-command-line.html)使用脚本生成调试工程。

```sh
# 非默认安装路径时，将 COCOS_CREATOR 指向 Creator 可执行文件。
npm run build:android
npm run build:ios
```

脚本不安装编辑器、签名或上架。分别使用 Android Studio 和 Xcode 检查生成的原生工程。

## 发版前待验证

- 检查编辑器导入、真机中文字形、牌图、音乐轮播、静音、刘海屏安全区、低端机帧率和触控取消。
- 验证切后台暂停、重启续局、计时结束、结算去重。重点试玩最后两关的道具消耗和步数压力。沿用原版星级门槛，目前清空关卡的基础分就能达到三星。
- Web 版的键盘导航、读屏播报、互动教学与分享卡片仍保留在 Web 分支。当前移动版提供触控、玩法说明和文字牌面。尚未接入第三方登录、广告、支付或云存档。
