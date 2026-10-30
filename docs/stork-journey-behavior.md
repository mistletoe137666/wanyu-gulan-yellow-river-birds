# 东方白鹳：驻留、停歇与迁徙节奏

更新日期：2026-10-07。

## 查看方式

迁徙 → 迁徙模拟 → 东方白鹳 → 演示迁徙节律。

- 立春、雨水、惊蛰：鄱阳湖区域驻留，使用“越冬与繁殖.gif”处理得到的站立动画。节气继续推进，候鸟、已走路线和镜头保持稳定。
- 清明、立冬：黄河三角洲浅滩停歇，使用“停歇.gif”处理得到的动画。每次停歇约3秒，随后自动启程，与已接入的河口生境场景共存。
- 谷雨至小暑：洪河—三江平原区域以统一代表锚点展示繁殖驻留；从小暑前往大暑的兴凯湖节点仍有明确飞行转场。不会把整个繁殖期误当作原地不动。
- 小雪至大寒：重新回到鄱阳湖区域驻留。

暂停与减少动态效果使用静态后备。全景可继续自由操作地图。切换大鸨、迁徙群像或退出时不保留东方白鹳的新状态图层。

## 表达边界

原始24节气记录及代表性路线数据没有修改。仅在东方白鹳桌面迁徙模拟的显示采样中合并区域内细小位移；驻留锚点不是巢址、实测栖息地边界或真实个体固定位置。站立动画不表示正在进行真实繁殖行为。

总播放时长约66.17秒；停歇、启程和抵达时间均为演示编排，不代表真实飞行速度、迁徙耗时或停留时长。说明并入原有叙事说明。

## 结构与接入

- src/stork-journey-model.js：纯函数年度编排，原有节气帧与演示秒数可双向换算；输出同一位置、已走路程、动作、速度与镜头目标。支持确定性回拖和快速跳转。
- src/stork-journey-bird.js：站立、停歇、飞行三种素材的预载、姿态切换、静帧后备及镜头缩放补偿。
- src/stork-journey.css：仅桌面规则，三种姿态统一70像素画布，站立图脚下对齐地理锚点。
- src/main.js：保留原迁徙时钟与交互入口；仅东方白鹳使用连续小数进度及新行为采样。鸟、路线、镜头同帧更新，没有第二套迁徙计时器。

普通经过节点不重复刹车；仅驻留与停歇端点安排缓起缓停。镜头飞行时适度前瞻、抵达时收近、驻留时固定。故事卡保留右侧，鸟位于其左侧可用地图区域。

分区边界和显隐功能保留。后续修复已恢复东方白鹳首次抵达分区时的边界波纹、双向描线和区域填色；触发位置按现有分区边界与新播放节奏重新对齐。特效跟随同一迁徙时间推进，不额外锁定播放或排队补播；手动跳转只同步当前分区状态。大鸨原有分区编排不变。详见 docs/stork-map-edge-and-zones.md。

## 素材

来源文件保持原样：候鸟迁徙/东方白鹳/越冬与繁殖.gif、停歇.gif；不调用生图服务、不使用凭据。

发布目录：public/assets/journey/stork/。

- resident.webp、resident-still.webp
- stopover.webp、stopover-still.webp
- flight-still.webp，取自既有飞行素材

逐帧抠绿、去溢色、清理孤立杂点；保留121帧及4.84秒循环时长，不逐帧裁切，避免锚点跳动。发布动画为256×256透明WebP；两件合计约3.31 MiB，未改动源GIF。

处理脚本：scripts/prepare-stork-behavior.py，使用本地 Python、Pillow、NumPy、SciPy。

双底色检查图：artifacts/stork-behavior/alpha-contact-sheet.png。
素材帧数、尺寸及色边记录：artifacts/stork-behavior/asset-manifest.json。

## 验证命令

已有4173端口运行的是构建预览，修改源码后需先构建。

~~~powershell
npm run build
npx playwright test tests/stork-journey-model.spec.js tests/stork-journey.spec.js tests/home-source-panel.spec.js tests/map-legend.spec.js tests/ensemble-score-flight.spec.js --workers=1 --reporter=line --output=artifacts/stork-behavior/test-results
~~~

主入口改动前备份：backups/stork-behavior-20261007/main.js。只用于局部对照，不应整文件覆盖恢复。

本次不修改移动端、宣传片目录或其他物种的播放行为。

## 2026-10-07 验收记录

- 最终生产构建成功；保留项目原有的大包体提醒，未作无关打包重构。
- 最终构建运行30项测试全部通过：14项新增行为测试及16项既有地理场景、首页、图例与群像回归。
- 覆盖1366×768、1600×1000、1920×1080；姿态脚下锚点、故事卡避让、地名尺寸、真实运镜缩放差异、连续小数进度、区域转场、暂停、回拖、快速跳转、全景、物种切换、退出、减少动态效果、后台及缺图后备均有验证。
- 额外实跑完整年度旅程：约66.34秒到达大寒，第719帧自动停止，无页面错误、无分区锁定。两次黄河三角洲停歇实测约3.001秒和2.993秒。
- 实跑镜头缩放由巡航约1.11倍到驻留约1.625倍；适配原有相机基准，避免小窗口所有镜头都被旧上限截成同一倍率。
- 桌面截图：artifacts/stork-behavior/delta-1366.png、delta-1600.png、delta-1920.png，以及同目录 breeding-* 图片。
- 完整实跑记录：artifacts/stork-behavior/full-year-audit.json。
- 验收录像：artifacts/stork-behavior/stork-annual-playback.webm，包含进入界面和年度播放，不是宣传片。
