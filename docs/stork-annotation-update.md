# 东方白鹳分区文字与镜头布局

日期：2026-10-07。范围仅为东方白鹳的桌面迁徙模拟。

## 分区文字

分区名称原本已在首次抵达时置为可见，但原有淡入与碰撞隐藏会导致迟显；繁殖地名称与候鸟附近注记冲突时尤其明显。

现在沿用既有分区标签，不创建重复文字图层：首次显现就显示完整文字，并优先在原地理锚点附近寻找无遮挡的位置。文字避开当前可见的候鸟姿态、故事卡和节点名称。四类分区原有文字颜色、泥金描边、青蓝路线与迁徙播放时钟保持不变。

## 太平洋注记

东方白鹳迁徙模拟中不再显示太平洋注记，避免海域文字随跟随镜头移动造成视觉漂移。

## 验证

构建成功；下列19项测试全部通过，耗时约2分钟。保留原有打包体积提示。

~~~powershell
npm run build
npx playwright test tests/stork-annotations.spec.js tests/stork-map-repair.spec.js tests/stork-map-repair-model.spec.js tests/stork-journey-model.spec.js --workers=2 --reporter=line --output=artifacts/stork-annotation-update/test-results
~~~

- 1366×768、1600×1000、1920×1080：逐一检查四类分区首次触发，名称在描线开始时可见，不被候鸟或故事卡遮挡。
- 全景、跟随、切换大鸨、切回东方白鹳、退出：没有太平洋图层残留，未记录浏览器脚本错误。

- 既有地图边缘覆盖、分区描线色彩、暂停与回拖、减少动态效果、驻留与迁徙节奏回归通过。

截图与结果位于artifacts/stork-annotation-update/。主要接入为src/main.js与src/stork-journey.css；未改动移动端、宣传片或原始迁徙与分区数据。

## 撤销固定题签（2026-10-07）

按用户要求取消太平洋注记。保留分区文字同步显现、避让与泥金描边；白鹳跟随镜头改为以地图中心为基准，仅向远离故事卡的一侧小幅偏移，避免路径被卡片遮挡。
