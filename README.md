# 万羽归澜 · 黄河候鸟迁徙图谱

面向 **平板横屏** 的黄河候鸟迁徙交互地图应用，包含候鸟档案、迁飞过程、生境质量分析、物候与节气联动等模块。
应用以网页技术构建，并封装为 Android 平板 App（横屏锁定、内嵌离线站点、按需联网加载底图）。

![应用图标](brand-assets/app-icon-512.png)

## 下载安装（平板端）

1. 打开 [Releases](../../releases/latest) 页面；
2. 下载 `wanyu-gulan-tablet-landscape-v1.0.3.apk`；
3. 在平板上允许「安装未知来源应用」后安装；
4. 首次打开请横屏使用（应用已锁定横屏，无需手动旋转）。

> 安装包约 339 MB，内含全部地图数据与影像资源，安装后无需额外下载即可浏览主体内容。

### 当前版本

| 项目 | 内容 |
| --- | --- |
| 版本 | 1.0.3（versionCode 4） |
| 包名 | `cn.wanyugulanlan.atlas` |
| 文件大小 | 355,127,009 字节（约 338.7 MB） |
| SHA-256 | `921A1F6D338BC91EFA04A2309BA792504A89EA64AC31BCF643F8838A5E0871A3` |
| 签名证书 SHA-256 | `cc32eedcf9cba79e651c07eb2a966915b9fc3c182971e4c47ce290017a4c7cb8` |

- 与 v1.0.2 使用同一签名证书，可直接覆盖升级，不影响已有数据。
- 本版更新：全新高清应用图标（含 Android 自适应图标与单色主题图标）、横屏布局优化、生境模块闪烁问题修复。

校验安装包完整性（Windows PowerShell）：

```powershell
Get-FileHash .\wanyu-gulan-tablet-landscape-v1.0.3.apk -Algorithm SHA256
```

## 功能模块

- **封面与序章**：候鸟主题动态封面，横屏构图适配。
- **候鸟档案**：物种卡片、分布与受威胁因素说明。
- **迁飞过程**：东方白鹳等物种的迁飞路径、停歇地与关键节点。
- **生境质量**：生境适宜性分级、湿地单元质量与鸟种角色关联。
- **物候与节气**：节气时间轴与迁徙节律联动。

## 技术架构

```
浏览器层   Vite + 原生 JS/CSS 单页应用（src/）
运行时     数据驱动的地图渲染与场景动画
平板壳     Android WebView + 本地 HTTP 服务（android-build/app/src）
打包链     aapt2 → d8 → zipalign → apksigner（android-build/build）
```

- 站点资源直接打包进 APK，由应用内置的 `LocalHttpServer` 提供本地服务，避免 `file://` 协议限制；
- 高德地图等在线底图按需联网加载，断网时主体数据与影像仍可浏览；
- 横屏锁定为 `sensorLandscape`，支持左右两个横屏方向。

## 本地开发

```bash
npm install
npm run dev      # 本地开发预览
npm run build    # 产出 dist/
npm test         # Playwright 端到端测试
```

环境变量（高德地图 Key 等）放在 `.env`，请勿提交到仓库：

```
VITE_AMAP_KEY=你的Key
```

## 目录说明

| 路径 | 说明 |
| --- | --- |
| `src/` | 前端源码：地图主逻辑、候鸟场景、样式 |
| `src/data/` | 结构化数据：鸟种、湿地、迁飞集合、节气等 |
| `public/data/` | 运行时地理数据（GeoJSON 等） |
| `brand-assets/` | 应用图标高清母版（1024 / 512 / 圆形） |
| `android-build/app/` | Android 壳工程源码与全密度图标资源 |
| `scripts/` | 数据处理与校验脚本 |
| `tests/` | Playwright 测试用例 |

> 说明：本仓库收录代码、结构化数据与图标母版；大体量影像与视频素材未纳入版本库，完整体验请使用 Release 中的安装包。

## 数据与素材

地图与生态数据整理自公开资料与项目自有制图成果，引用出处见 `public/data/source-ledger.json` 及各数据文件内的来源字段。
应用图标为项目自有设计（"YELLOW RIVER BIRDS" 绿色徽标）的高清重制版本。

## 反馈

欢迎通过 [Issues](../../issues) 反馈安装或使用问题，请注明平板型号、Android 版本与屏幕分辨率。
