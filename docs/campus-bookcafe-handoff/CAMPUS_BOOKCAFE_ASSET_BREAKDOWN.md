# 间奏 · 梧桐街角书咖
## 场景物品拆分与独立建模清单

本文用于把 `campus-bookcafe` 拆成可以单独建模、单独赋材质、单独检查，再在 Blender 中组合装配的资产。每件物品都应有独立对象或独立对象集合，便于后续替换材质、调整构图、加入深度网格和导出运行时资源。

---

## 1. 全局制作规则

### 1.1 坐标与单位

- Blender 使用 Z-up 坐标，单位为米。
- 地面完成面固定为 `z = 0.0000`。
- Blender 到 Three.js 的转换为 `Three = (Blender.x, Blender.z, -Blender.y)`。
- 所有带有运行时锚点的物品必须在 Blender 中以世界坐标校验，不能只依赖父级对象的局部坐标。
- 需要进入 `room.geometry` 的室内物件必须是实体网格，应用缩放和旋转后再导出。

### 1.2 对象和集合命名

建议使用以下层级：

```text
CB_<类别>_<物品>                 # 独立资产对象或资产根集合
CB_ROOM_<部件>                  # 室内硬装
CB_FURN_<部件>                  # 家具
CB_PROP_<物件>                  # 固定摆件和自习痕迹
CB_LIGHT_<部件>                 # 吊灯和灯具外壳
CB_OUTDOOR_<部件>               # 窗外街景
CB_RUNTIME_<部件>               # 运行时角色或动态物件
```

需要被脚本正则提取的键帽必须严格命名为：

```text
Laptop key <行号> <列号>
```

行号范围为 `0..4`，列号范围为 `0..12`。

### 1.3 几何分类

每个资产在 Blender 中增加一个自定义属性 `cb_geometry_class`：

| 值 | 用途 |
|---|---|
| `room_depth` | 进入 `room.geometry`，参与遮挡、阴影和碰撞 |
| `room_render_only` | 只参与 Cycles 底图，不进入深度网格 |
| `runtime_asset` | 由网页或角色系统单独加载、移动或隐藏 |
| `outdoor_render_only` | 窗外街景、树木和气氛层，只参与底图与风动合成 |

透明玻璃、窗外物体和动态鲸鱼杯不得标记为 `room_depth`。

---

## 2. 场景资产总表

| 编号 | 资产组 | 独立物品 | 数量 | 几何分类 | 运行时用途 |
|---|---|---|---:|---|---|
| A01 | 地面 | 直拼木地板、踢脚线 | 1 组 | `room_depth` | 地面碰撞、阴影承接 |
| A02 | 墙体 | 左窗墙、后墙、右侧书架墙、墙面收口 | 1 组 | `room_depth` | 室内遮挡和空间边界 |
| A03 | 吊顶 | 木质吊顶板、主梁、次梁、收边 | 1 组 | `room_depth` | 夜间空间包裹感和遮挡 |
| A04 | 窗户 | 原木窗框、竖横窗格、窗台、窗下墙体 | 3 扇左右 | `room_depth` | 窗框遮挡，玻璃区域保持镂空 |
| A05 | 窗帘 | 黄铜杆、短纱帘、帘头和褶皱 | 3 组 | `room_depth` | 窗下三分之一遮挡街景 |
| A06 | 窗贴 | `QUIET STUDY` 小字贴 | 1 组 | `room_render_only` | 贴在中上部玻璃上 |
| A07 | 窗外 | 梧桐树冠、树干、红砖矮墙、湿街面、复古路灯 | 多件 | `outdoor_render_only` | 日夜底图和可选风动 |
| B01 | 座位 A | 高靠背燕麦色布艺卡座 | 1 | `room_depth` | 小深阅读座位 |
| B02 | 座位 A | 卡座坐垫、靠背分缝、侧翼和底座 | 1 组 | `room_depth` | 裙摆和身体接触参考 |
| B03 | 座位 A | 圆木边桌、桌腿、桌面收边 | 1 | `room_depth` | 鲸鱼杯和摆件承载面 |
| B04 | 座位 B | 实木长吧台、桌腿、墙侧固定件 | 1 | `room_depth` | 小深电脑座位和远景座位 |
| B05 | 座位 B | 吧台木椅、坐垫、低靠背 | 3 | `room_depth` | 电脑位和陪伴痕迹座位 |
| B06 | 中景家具 | 杂志陈列矮柜、隔板、杂志槽 | 1 | `room_depth` | 连接两个机位的中景层次 |
| B07 | 右墙家具 | 多格落地书架、层板、侧板、踢脚 | 1 组 | `room_depth` | 右侧纵深和遮挡 |
| B08 | 墙面家具 | 木框小黑板、墙面挂件、木搁板 | 1 组 | `room_depth` | 学习目标显示区 |
| C01 | 吊灯 A | 百褶奶白玻璃灯罩、磨砂黄铜灯座、吊线 | 1 | `room_depth` | 沙发座位桌面光池 |
| C02 | 吊灯 B | 百褶奶白玻璃灯罩、磨砂黄铜灯座、吊线 | 3 | `room_depth` | 长吧台三个学习位光池 |
| C03 | 墙灯 | 书架侧壁小壁灯及灯罩 | 1~2 | `room_depth` | 右侧书架层次光 |
| D01 | 运行时角色 | `companion.glb` 小深 | 1 | `runtime_asset` | 两个固定座位切换 |
| D02 | 运行时杯子 | `whale-cup.glb` 鲸鱼杯 | 1 个模型，两处落位 | `runtime_asset` | 拿杯、喝水和近看 |
| D03 | 电脑 | 笔记本电脑机身、屏幕、转轴 | 1 | `room_depth` | 电脑位固定道具 |
| D04 | 键盘 | 独立键帽阵列 | 65 | `room_depth` | 手指打字动作接触点 |
| D05 | 固定摆件 | 书本、台灯小物、笔筒、文件夹 | 多件 | `room_render_only` | 组成学习桌面 |
| D06 | 学习痕迹 | 牛仔外套、针织衫、扣放书本、咖啡杯 | 多件 | `room_render_only` | 表现有人一起学习 |
| D07 | 互动摆件 | 手账本、绿植、闹钟 | 运行时按槽位 | `runtime_asset` | 前端布置系统 |
| D08 | 纪念物 | 牛皮纸集章卡、贴纸笔记本、折叠小立牌 | 多件 | `room_render_only` | 小深座位旁的陪伴细节 |
| E01 | 材质辅助 | 玻璃、黄铜、木材、布料、纸张材质库 | 多个 | 不单独导出 | 统一风格和烘焙 |

---

## 3. 硬装资产详细规格

### A01 直拼木地板

- `asset_id`: `CB_ROOM_Floor_WoodPlanks`
- 覆盖整个室内地面，完成面为 `z = 0.0000`。
- 采用浅原木直拼板，板缝方向沿房间纵深延伸，避免明显鱼骨拼造成视觉噪声。
- 每块木板保留轻微长度、色差和纹理变化，板缝不能形成过深凹槽。
- 必须是实体网格并进入 `room.geometry`。
- 地面应承接角色、家具和吊灯阴影，不能使用大面积厚地毯。

### A02 墙体和收口

拆为以下独立对象：

```text
CB_ROOM_Wall_LeftWindow
CB_ROOM_Wall_Back
CB_ROOM_Wall_Right
CB_ROOM_Baseboard_Left
CB_ROOM_Baseboard_Back
CB_ROOM_Baseboard_Right
```

- 墙面为哑光奶油暖白灰泥。
- 后墙必须退到 `y <= -1.1m`，避免挡住沙发机位。
- 右墙或书架外表面必须退到 `x >= 1.75m`，避免挡住相机。
- 墙体实体部分进入 `room.geometry`。
- 灰泥材质要有微细粗糙度和低幅度颜色变化，避免纯白平面。

### A03 木梁木吊顶

拆为：

```text
CB_ROOM_Ceiling_Panel
CB_ROOM_Ceiling_Beam_Main_01
CB_ROOM_Ceiling_Beam_Main_02
CB_ROOM_Ceiling_Beam_Cross_01
CB_ROOM_Ceiling_Trim
```

- 参考夜间图的深浅木板吊顶。
- 主梁形成清晰横向框架，次梁与墙面木收边连接。
- 不能只用平面贴图模拟梁体，梁体必须有真实厚度。
- 所有吊顶和梁体进入 `room.geometry`。
- 吊灯吊线从吊顶真实表面垂落，不能悬空穿过梁体。

### A04 原木格落地窗

每扇窗拆为：

```text
CB_ROOM_Window_Frame_<编号>
CB_ROOM_Window_Muntin_<编号>_<行>_<列>
CB_ROOM_Window_Sill_<编号>
CB_ROOM_Window_Glazing_<编号>
```

- 左侧 `-X` 墙布置临街高落地窗。
- 木框使用温润浅原木，不使用黑铁窗框。
- 木窗框、窗格木条和窗台进入 `room.geometry`。
- `CB_ROOM_Window_Glazing_*` 只用于渲染玻璃，不得进入 `room.geometry`。
- 玻璃区域在深度网格中必须保持镂空，让 `atmosphere.js` 能识别窗外深度。

### A05 短纱帘与黄铜杆

拆为：

```text
CB_ROOM_Curtain_Rod_<编号>
CB_ROOM_Curtain_Left_<编号>
CB_ROOM_Curtain_Right_<编号>
CB_ROOM_Curtain_Hem_<编号>
```

- 细黄铜杆高度约在 `z = 1.18m` 附近，纱帘覆盖窗户下三分之一，范围约 `z = 0.75m ~ 1.18m`。
- 纱帘为半透亚麻，底部有自然下垂和轻微褶皱。
- 纱帘下方不能出现厚重布料堆积。
- 纱帘实体轮廓进入 `room.geometry`，纯透明区域仍需避免封住窗户深度开口。
- 纱帘不能伸入小深手臂活动包络。

### A06 `QUIET STUDY` 窗贴

- `asset_id`: `CB_PROP_WindowSticker_QuietStudy`
- 使用淡金色小字，贴在中上部玻璃窗。
- 字体细、字距略松，不能做成大型广告牌。
- 作为玻璃上的渲染贴花处理，不加入 `room.geometry`。
- 两个机位都要能看到其中至少一处字样。

### A07 窗外校园街景

拆为：

```text
CB_OUTDOOR_Tree_Trunk_<编号>
CB_OUTDOOR_Tree_Canopy_<编号>
CB_OUTDOOR_Brick_LowWall
CB_OUTDOOR_WetStreet
CB_OUTDOOR_VintageStreetLamp_<编号>
CB_OUTDOOR_CampusBuilding_Silhouette
CB_OUTDOOR_RainAtmosphere
```

- 树冠、街面、校园建筑和大气体积都不得进入 `room.geometry`。
- 树冠需要保留静止姿态和受风姿态，供 `pack_tree_wind.py` 使用。
- 树根位移应小，外缘细枝的风动幅度更明显。
- 夜间街景偏深蓝，室内桌面光池保持视觉中心。

---

## 4. 家具资产详细规格

### B01/B02 窗边高靠背卡座

拆为：

```text
CB_FURN_Sofa_Frame
CB_FURN_Sofa_Base
CB_FURN_Sofa_SeatCushion
CB_FURN_Sofa_Backrest
CB_FURN_Sofa_Backrest_Channel_<编号>
CB_FURN_Sofa_SideWing_Left
CB_FURN_Sofa_SideWing_Right
CB_FURN_Sofa_Legs
```

固定锚点：

- 小深臀部中心：Blender `(-0.480, 1.634, 0.655)`。
- 坐垫承重顶面：约 `z = 0.455m ~ 0.470m`。
- 高靠背立面：`y ≈ 1.88m ~ 1.96m`，最高约 `z = 1.28m`。
- 卡座中心约在 `x = -0.48m`，侧翼外扩后不得侵入角色的手臂活动区域。
- 捧书空间锚点：`(-0.480, 1.389, 0.916)`，半径 `0.25m` 内保持无遮挡。

建模要求：

- 靠背做成高靠背、竖向软包分缝和轻微顶部圆角。
- 坐垫与靠背之间不能出现硬直角缝。
- 坐垫边缘不能穿入裙摆和大腿区域。
- 布料颜色为燕麦色或浅暖灰，粗糙度高于木材。
- 坐垫和靠背进入 `room.geometry`，高模导出深度前允许使用低比例 `DECIMATE` 代理。

### B03 圆木边桌

拆为：

```text
CB_FURN_SofaSideTable_Top
CB_FURN_SofaSideTable_Leg_01
CB_FURN_SofaSideTable_Leg_02
CB_FURN_SofaSideTable_Leg_03
CB_FURN_SofaSideTable_Apron
```

固定锚点：

- 桌面高度严格为 `z = 0.5680m`。
- 桌面中心建议 `(-0.52, 1.20)`。
- 桌面半径建议 `0.27m ~ 0.30m`。
- 鲸鱼杯落位：`(-0.620, 1.250, 0.5680)`，绕 Z 轴旋转 `π`。
- `sofa-table` 摆件槽：`(-0.420, 1.160, 0.5690)`。

建模要求：

- 桌面是浅原木圆桌，边缘有小倒角。
- 三条或四条桌腿要避开小深小腿和裙摆。
- 桌面上固定留出杯子落位和运行时摆件槽，不能放固定杂物覆盖。
- 桌面实体进入 `room.geometry`，鲸鱼杯单独导出。

### B04 实木长吧台

拆为：

```text
CB_FURN_BarDesk_Top
CB_FURN_BarDesk_FrontApron
CB_FURN_BarDesk_Leg_Left
CB_FURN_BarDesk_Leg_Center
CB_FURN_BarDesk_Leg_Right
CB_FURN_BarDesk_WallBracket_<编号>
```

固定规格：

- 桌面高度严格为 `z = 0.7834m`。
- 横向范围约 `x ∈ [-1.45, +1.25]`。
- 前沿约 `y = 4.92m`，靠后墙约 `y = 5.55m`。
- 座位 B 小深臀部中心：`(-0.200, 4.704, 0.668)`，面向 `+Y`。
- `desk-corner` 摆件槽：`(0.340, 5.100, 0.7840)`，半径 `0.16m` 内留空。

建模要求：

- 桌面使用浅原木，前沿厚度清晰但不能笨重。
- 桌下保持膝部空间，不能放横向隔板或低位装饰箱。
- 吧台桌面进入 `room.geometry`。

### B05 吧台木椅

拆为：

```text
CB_FURN_BarChair_<编号>_Frame
CB_FURN_BarChair_<编号>_Seat
CB_FURN_BarChair_<编号>_Back
CB_FURN_BarChair_<编号>_Legs
```

- 电脑位椅子坐垫顶面约 `z = 0.472m ~ 0.484m`。
- 座位 B 靠背位于 `y ≈ 4.46m ~ 4.50m`。
- 建议无扶手或使用低扶手，扶手退在 `y < 4.80m`、`z < 0.62m`。
- 靠背不能遮挡小深手臂和键盘。
- 远端座位可以放置牛仔外套或针织衫，但衣物必须独立建模。

### B06 杂志陈列矮柜

拆为：

```text
CB_FURN_MagazineCabinet_Case
CB_FURN_MagazineCabinet_Top
CB_FURN_MagazineCabinet_Shelf_<编号>
CB_FURN_MagazineCabinet_Magazine_<编号>
CB_FURN_MagazineCabinet_Leg_<编号>
```

- 中景位置约在 Blender `y = 3.48m`。
- 顶面高度严格为 `z = 0.8920m`。
- `shelf-top` 摆件槽 Three 坐标为 `(0.200, 0.892, -3.480)`，对应 Blender `(0.200, 3.480, 0.892)`。
- 槽位周围半径 `0.18m` 留空。
- 柜体进入 `room.geometry`，杂志可以作为低面数独立摆件。

### B07 右墙多格书架

拆为：

```text
CB_FURN_Bookcase_LeftSide
CB_FURN_Bookcase_RightSide
CB_FURN_Bookcase_Top
CB_FURN_Bookcase_Shelf_<层号>
CB_FURN_Bookcase_BackPanel
CB_PROP_Book_<书架编号>_<书号>
```

- 书架沿右墙纵深布置，形成画面右侧的竖向框景。
- 书架外表面必须退到 `x >= 1.75m`。
- 层板、侧板和背板进入 `room.geometry`。
- 书本可按批次独立建模，书脊色彩控制在棕、米、灰绿、暗红范围内。
- 书架不能堵住电脑机位朝向小黑板的视线。

### B08 木框小黑板和木搁板

拆为：

```text
CB_FURN_Blackboard_Frame
CB_FURN_Blackboard_Surface
CB_FURN_WallShelf_Board
CB_FURN_WallShelf_Bracket_<编号>
CB_PROP_Blackboard_TitleFrame
```

- 黑板面为微哑光深灰黑色，保持大部分区域干净。
- 可以只保留标题框，学习清单文字由前端动态叠加。
- 黑板和搁板必须放在两个机位都能看到的墙面范围内。
- 电脑机位方案下建议放在后墙可视区 `x ∈ [-1.10, +0.45]`。
- 黑板框、搁板和支架进入 `room.geometry`，动态文字不进入模型。

---

## 5. 灯具资产详细规格

### C01 沙发位吊灯

拆为：

```text
CB_LIGHT_SofaPendant_Cord
CB_LIGHT_SofaPendant_Canopy
CB_LIGHT_SofaPendant_BrassSocket
CB_LIGHT_SofaPendant_GlassShade
CB_LIGHT_SofaPendant_Bulb
```

- 吊灯中心位于沙发阅读桌上方，灯罩为复古百褶奶白玻璃。
- 灯座和吊线使用磨砂黄铜。
- 玻璃灯罩和灯座外壳进入 `room.geometry`，发光体可以作为灯光对象独立存在。
- 白天色温目标约 `3400K ~ 3600K`，夜间由前端叠加强琥珀光晕。
- 灯光中心和桌面光池必须记录到 `room-pack.json` 的 `lampPools`。

### C02 吧台吊灯

- 建议拆成三个完全独立的吊灯资产，分别对应三个吧台位置。
- 每个吊灯都有独立吊线长度，灯罩底部高度保持统一或仅有轻微变化。
- 每个灯的桌面光池必须能在 `computer` 机位中清楚分辨。
- 灯罩不能与木梁相交，吊线不能穿过吊顶实体。

### C03 书架侧壁灯

- 采用小型暖白壁灯，灯罩可以是奶白玻璃或浅色布罩。
- 灯具本体进入 `room.geometry`，发光点由灯光对象控制。
- 亮度低于桌面吊灯，作用是增加书架层次。

---

## 6. 电脑、键盘和运行时物品

### D03 笔记本电脑

拆为：

```text
CB_PROP_Laptop_Base
CB_PROP_Laptop_ScreenFrame
CB_PROP_Laptop_Screen
CB_PROP_Laptop_Hinge_Left
CB_PROP_Laptop_Hinge_Right
```

- 电脑机身位于吧台桌面上，键盘朝向小深。
- 屏幕在 `y ≈ 5.17m ~ 5.24m`，向后微仰。
- 电脑机身进入 `room.geometry`。
- 屏幕内容使用可替换材质，避免把静态文字烘焙进模型。

### D04 独立键帽阵列

- 必须创建 5 行 × 13 列，共 65 个独立对象。
- 对象命名严格为 `Laptop key <r> <c>`。
- 键帽中心范围：
  - `x ∈ [-0.349, -0.0514]`
  - `y ∈ [5.048, 5.148]`
  - 键帽顶面 `z = 0.8055`
- 每个键帽作为独立网格，顶部有轻微圆角，不能只使用贴图。
- 键帽进入 `room.geometry`，脚本从包围盒提取中心和顶部高度。

### D02 鲸鱼杯

- 使用现有 `public/scene/whale-cup.glb`，不要在房间深度网格中复制杯子。
- 沙发位落点：Blender `(-0.620, 1.250, 0.5680)`，Z 旋转 `π`。
- 电脑位落点：Blender `(0.085, 5.005, 0.7834)`，Z 旋转 `0`。
- 杯子需要独立的桌面阴影、反射探针和运行时抓取轨迹。
- 导出时保留 `Whale cup | seat prop` 作为可识别根对象。

### D07 运行时摆件

当前前端目录已有三类可布置物：

| 类型 | 资产 | 适合槽位 |
|---|---|---|
| `book` | `binder_notebook` 手账本 | `sofa-table`、`shelf-top`、`desk-corner` |
| `plant` | `potted_plant_04` 桌面绿植 | `shelf-top`、`desk-corner` |
| `clock` | `alarm_clock_01` 书桌时钟 | `sofa-table`、`desk-corner` |

这些物件由网页按 `decorSlots` 放置，建模时要保证底面平整，原点位于底部中心，缩放后能稳定贴合桌面。

### D08 学习痕迹

每个物件单独建模：

```text
CB_PROP_DenimJacket
CB_PROP_KnitCardigan
CB_PROP_ClosedBook_01
CB_PROP_StickerLaptop
CB_PROP_HalfFinishedLatte
CB_PROP_StudySign_StudyingBackSoon
CB_PROP_StampCard
CB_PROP_Notebook
CB_PROP_PenCup
```

- 牛仔外套或针织衫搭在远端椅背上，不要制作静态路人模型。
- 扣放的书和贴纸笔记本电脑应有轻微使用痕迹，但不要放置大面积醒目文字。
- `STUDYING · BACK SOON` 小立牌尺寸克制，面向相机。
- 书咖集章卡放在沙发位边桌或吧台小深座位旁，预留空白圆圈网格。
- 所有固定痕迹物件都要避开三个运行时摆件槽。

---

## 7. 装配顺序

按以下顺序组合场景，避免家具和道具互相锁死：

1. 创建地面、墙体、吊顶和木梁，确认 `z = 0` 地面和相机不被挡住。
2. 装配窗框、窗格、窗台、纱帘杆和短纱帘，确认玻璃开口保持镂空。
3. 装配窗外街景，并单独设置为 `outdoor_render_only`。
4. 放置卡座、边桌、长吧台、吧台椅、矮柜和书架。
5. 用坐标表校验两个角色臀部中心、桌面高度和手臂活动包络。
6. 放置吊灯、墙灯和真实灯光对象，先用低强度白天环境检查遮挡，再检查夜间光池。
7. 放置电脑机身和 5×13 键盘，运行键盘提取脚本检查对象命名。
8. 放置固定学习痕迹和黑板，确保不覆盖摆件槽。
9. 导入小深和鲸鱼杯，仅用于比例、接触和相机检查，不把动态杯子并入深度网格。
10. 最后生成两套底图、`room.geometry`、`seats.json`、`seat-light.json` 和 `room-pack.json`。

---

## 8. 深度网格和导出注意事项

### 必须进入 `room.geometry`

- 地板、墙体、踢脚线、吊顶和木梁。
- 窗框、窗格、窗台和实体短纱帘轮廓。
- 卡座、边桌、矮柜、吧台、椅子和书架。
- 笔记本电脑机身、键帽、黑板框、墙搁板和吊灯灯罩。

### 严禁进入 `room.geometry`

- 透明玻璃。
- 窗外树木、道路、红砖墙、校园建筑和大气体积。
- 动态鲸鱼杯。
- 需要在网页中独立移动或缩放的运行时摆件。

### 导出前检查

- 所有室内物件应用 Scale 和 Rotation。
- 法线朝向正确，地面和桌面顶面法线朝上。
- 不使用未应用的镜像负缩放。
- 软包高模在深度导出前使用低面数代理，不改变可见轮廓。
- 玻璃开口处不能有隐藏平面、背板或重复三角面。

---

## 9. 运行时锚点和碰撞禁区

### 座位 A 沙发位

- 臀部中心：`(-0.480, 1.634, 0.655)`。
- 捧书空间：`(-0.480, 1.389, 0.916)`。
- 边桌高度：`z = 0.5680m`。
- 手臂活动包络：`x ∈ [-0.82, -0.14]`、`y ∈ [1.22, 1.82]`。
- 除边桌桌面外，不得在该范围放置 `z ∈ [0.45m, 0.84m]` 的水平扶手、窗台凸沿或隔板。

### 座位 B 电脑位

- 臀部中心：`(-0.200, 4.704, 0.668)`。
- 吧台高度：`z = 0.7834m`。
- 手臂活动包络：`x ∈ [-0.55, +0.20]`、`y ∈ [4.55, 4.92]`。
- 不得放置会触发手臂抬高的中低位横向障碍物。
- 键盘顶面固定为 `z = 0.8055m`。

---

## 10. 最终验收清单

### 几何和装配

- [ ] 每个主要家具都能单独隐藏、移动和替换材质。
- [ ] 沙发坐垫、靠背、边桌、吧台和矮柜高度符合锚点。
- [ ] 书架不遮挡两个相机的安全画幅。
- [ ] 玻璃开口没有深度网格封堵。
- [ ] 手臂活动包络内没有错误的水平障碍物。

### 命名和运行时

- [ ] 65 个键帽对象命名完整且连续。
- [ ] 鲸鱼杯保持独立根对象，不进入 `room.geometry`。
- [ ] 三个摆件槽周围留有足够空间。
- [ ] 运行时摆件底部原点和桌面接触正确。
- [ ] `seats.json` 中键盘为 5 行，每行 13 个坐标。

### 视觉和灯光

- [ ] 白天室内环境比窗外压暗一档。
- [ ] 桌面吊灯是两个机位的视觉亮点。
- [ ] 夜间每个学习位都有清晰但不刺眼的暖中性光池。
- [ ] 木材、布料、黄铜、玻璃和纸张的粗糙度有明显区分。
- [ ] 窗下短纱帘、`QUIET STUDY`、黑板和学习痕迹在相机中可见。

### 文件交付

- [ ] Blender 源文件单独保存。
- [ ] 参数化建模脚本单独保存。
- [ ] 资产集合和对象命名与本文一致。
- [ ] 四张底图、`room.geometry`、`seats.json`、`seat-light.json` 和 `room-pack.json` 均可重新生成。
- [ ] 当前项目默认路径仍是 `/scene/`，若采用文档要求的 `public/scenes/campus-bookcafe/`，需要同步更新资源加载路径。
