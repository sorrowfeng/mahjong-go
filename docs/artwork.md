# 麻将消消乐 · 美术与声音

## 画面

大厅用墨绿色宋体排印游戏名，配一枚朱砂小印。远山、松枝和渔舟集中在下半幅，留出上方和右侧纸面。菜单用浅纸色，牌桌用较深的底色，方便看清可移动的整组牌、方向和落点。

| 内容 | 最终文件 | 制作方式 |
| --- | --- | --- |
| 水墨湖景 | [lake.png](../assets/resources/art/lake.png) | 内置 `imagegen` 生成，提示词见下文 |
| 大厅标题 | [title.png](../assets/resources/art/title.png) | Core Text 排印宋体与 Avenir Next，手绘朱砂小印 |
| 常态与提示牌身 | [ivory.png](../assets/resources/art/ivory.png)、[honey.png](../assets/resources/art/honey.png) | Core Graphics 绘制瓷白和浅金色块 |
| Mac 应用图标 | [ink-icon.png](../branding/ink-icon.png) | Core Graphics 路径绘制松石底、瓷牌和红中 |

[大厅](../assets/scripts/views/Menu.ts) 复用对局的一条、红中和一筒。[kit.ts](../assets/scripts/views/kit.ts) 绘制按钮、图标和提示箭头。[Scenery.ts](../assets/scripts/views/Scenery.ts) 处理画纸裁切、底色与界面切换。[TableEffects.ts](../assets/scripts/views/TableEffects.ts) 负责牌桌上的交互反馈。

直接构建游戏即可使用已有 PNG。要重建标题、牌身和图标，在装有上述系统字体的 Mac 上运行以下命令。

```sh
swift tools/draw-skins.swift
swift tools/draw-icon.swift
```

## 声音

- [音频目录](../assets/resources/audio/)新增 `deal.mp3`、`tile.mp3`、`slide.mp3`、`hint.mp3`、`undo.mp3`、`shuffle.mp3`、`hammer.mp3` 和 `tick.mp3`。这些音效由 [离线合成脚本](../tools/synthesize-fx.mjs) 生成，保存为 44.1 kHz 单声道 MP3。音乐和原来的音效继续使用项目内文件。
- 正常运行和编译直接读取图片及音频。仅在需要重新制作上述八个音效时运行以下命令。

```sh
npm install --no-save --package-lock=false @breezystack/lamejs@1.2.7
node tools/synthesize-fx.mjs
```

## 水墨湖景提示词

A quiet horizontal Chinese ink wash on warm unbleached xuan paper, landscape aspect 16:10, full bleed edge to edge scan of the paper. Great restraint, a classical literati album leaf. It should feel like a human painted it with a few economical uneven brush strokes, a very limited palette of diluted smoke grey, a touch of muted celadon ink, soft charcoal. Delicate traces of natural pigment blooming into paper. CLOSE TO MONOCHROME. Large areas of softly textured original warm off-white paper left untouched. A wide quiet lake in mist, low in the composition. A few overlapping low hills drift faintly across the middle-lower distance fading into untouched blank paper. Steepest ridge far left. On the left edge in the lower third only: a small rocky bank and one elegant sparse bent pine, its irregular calligraphic branches protrude a short way over the water. Soft reflections. Away from the shore a TINY lone wooden skiff with a single figure in two or three deft marks of dark ink, near 39 percent of the frame width and 73 percent down, a few fine horizontal ripples trailing behind. Very large breath of emptiness over the lake. Most of the image, particularly the entire upper 45 percent and the far right third, must be empty, quiet warm ivory paper for typography that will be placed separately. Minimal, serene, beautiful asymmetry, subtle and low contrast, 空灵、疏淡、计白当黑. A physical painting, no legible marks or characters, no calligraphy text, no seals, no border. No buildings, no pagodas, no sun or moon, no dramatic light, no flowers, no vivid colors, no gold, no clouds, no decorative ornaments, no gradients, no scenic fantasy concept art, no cinematic photorealistic render or UI.
