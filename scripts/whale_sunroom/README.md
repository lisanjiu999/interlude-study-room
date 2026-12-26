# 鲸歌花房的模型、材质与出图

在项目根目录运行 Blender 4.5 LTS。当前脚本使用 NVIDIA OptiX。完整烘焙会重新生成日景母版，手工编辑前请另存副本。

```powershell
& 'D:/tools/jianmo/blender/blender.exe' --background --factory-startup --python-exit-code 1 --python scripts/whale_sunroom/build_and_bake.py -- bake
```

| 最后一项参数 | 结果 |
| --- | --- |
| `lookdev` | 生成两张半尺寸日景预览和预览工程 |
| `bake` | 生成日景母版、日夜底图、深度网格、座位配置和昼夜光照数据 |
| `night-draft` | 基于已保存的日景母版快速预览夜景 |
| `night` | 从日景母版重打灯，更新夜间底图、反射和环境光 |
| `night-probes` | 仅重新采样夜间反射和环境光 |

母版位于 `output/whale-sunroom/whale_sunroom.blend`，场景贴图打包在文件里。夜景灯光由 `evening.py` 生成。母版不包含实时人物和鲸鱼杯。生成的资源位于 `output/whale-sunroom/runtime/`，核对无误后将对应文件同步至 `public/scene/`，再运行 `npm.cmd run build`。

## 如何保持材质差异

扫描纹理来自 [Poly Haven 的 CC0 素材库](https://polyhaven.com/license)。各部位的来源见下表。木材的色彩图和粗糙度图配套使用，软装由高度图控制表面起伏。重复构件沿长边铺展木纹并错开起点，圆桌封边沿圆周展开。换材质时同步修改 `palette.py` 和 `textures/` 下的源文件。

| 表面 | 素材 |
| --- | --- |
| 地板 | [橡木 01](https://polyhaven.com/a/oak_veneer_01) |
| 圆桌 | [白橡木](https://polyhaven.com/a/white_oak_veneer) |
| 书桌 | [白蜡木](https://polyhaven.com/a/ash_veneer) |
| 木椅 | [樱桃木](https://polyhaven.com/a/cherry_veneer) |
| 窗台 | [白枫木](https://polyhaven.com/a/white_maple_veneer) |
| 书架 | [橡木 02](https://polyhaven.com/a/oak_veneer_02) |
| 阅读椅 | [圈绒](https://polyhaven.com/a/wool_boucle) |
| 蓝毯 | [针织绒](https://polyhaven.com/a/knitted_fleece) |
| 地毯 | [粗织麻](https://polyhaven.com/a/hessian_380) |
| 木椅坐垫 | [亚麻](https://polyhaven.com/a/rough_linen) |
| 天空 | [Kloofendal 48d](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) |

## 实机检查

两张日景的 `-empty.webp` 和两张夜景的 `-night.webp` 都留出了动态杯位。常规日景图包含静态杯，供加载和回退使用。环境反射由座位和时段分别采集，文件名以 `-cup.hdr` 结尾。海面和花木采用静态渲染。

变更家具尺寸后，需要复查 `src/seat-contact.js` 的裙摆、鞋底和坐垫贴合，以及 `src/room-light.js` 的接触阴影。可在房间内按 H 隐藏界面，按 C 切换座位，检查日夜各两张画面，再通过杯子面板测试拿起和放回。
