import docx from 'file:///C:/Users/rzj/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/docx/dist/index.cjs'
import { readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'

const {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  HeadingLevel,
  ImageRun,
  PageBreak,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} = docx

const ROOT = 'C:/Users/rzj/Desktop/候鸟地图cg'
const OUT = `${ROOT}/千翎汇川_项目搭建过程与内容交付说明.docx`
const COLORS = {
  ink: '263D3E',
  muted: '5D706E',
  teal: '1F4B4D',
  tealSoft: 'E7EFEC',
  rust: 'B85D43',
  rustSoft: 'F4E5DD',
  gold: 'A77A35',
  paper: 'FBF9F2',
  paperDeep: 'F1EEE3',
  line: 'C7D2CD',
  white: 'FFFFFF',
}

const FONT = 'Microsoft YaHei'
const SERIF = 'STSong'

const run = (text, options = {}) => new TextRun({
  text,
  font: options.font || FONT,
  size: options.size || 21,
  color: options.color || COLORS.ink,
  bold: options.bold,
  italics: options.italics,
})

const para = (text = '', options = {}) => new Paragraph({
  alignment: options.alignment,
  keepNext: options.keepNext,
  spacing: {
    before: options.before ?? 0,
    after: options.after ?? 120,
    line: options.line || 310,
  },
  indent: options.indent,
  children: [run(text, options)],
})

const richPara = (children, options = {}) => new Paragraph({
  alignment: options.alignment,
  keepNext: options.keepNext,
  spacing: {
    before: options.before ?? 0,
    after: options.after ?? 120,
    line: options.line || 310,
  },
  children,
})

const heading = (text, level = HeadingLevel.HEADING_1) => new Paragraph({
  heading: level,
  keepNext: true,
  spacing: { before: level === HeadingLevel.HEADING_1 ? 280 : 180, after: 100 },
  children: [run(text, { font: SERIF, size: level === HeadingLevel.HEADING_1 ? 29 : 24, color: COLORS.teal, bold: true })],
})

const smallLabel = (text) => richPara([run(text.toUpperCase(), { size: 16, color: COLORS.rust, bold: true })], { after: 70 })

const bullet = (text, options = {}) => new Paragraph({
  style: options.style,
  spacing: { after: options.after ?? 65, line: 290 },
  indent: { left: 380, hanging: 210 },
  children: [run(`• ${text}`, { size: options.size || 20, color: options.color || COLORS.ink })],
})

const numbered = (items, options = {}) => items.map((item, index) => new Paragraph({
  spacing: { after: options.after ?? 65, line: 290 },
  indent: { left: 430, hanging: 260 },
  children: [run(`${index + 1}. ${item}`, { size: options.size || 20, color: options.color || COLORS.ink })],
}))

const noteBox = (title, text, options = {}) => new Table({
  width: { size: 9800, type: WidthType.DXA },
  borders: {
    top: { style: BorderStyle.SINGLE, size: 6, color: options.border || COLORS.rust },
    bottom: { style: BorderStyle.SINGLE, size: 6, color: options.border || COLORS.rust },
    left: { style: BorderStyle.SINGLE, size: 14, color: options.border || COLORS.rust },
    right: { style: BorderStyle.SINGLE, size: 2, color: options.border || COLORS.line },
  },
  rows: [new TableRow({ children: [new TableCell({
    shading: { fill: options.fill || COLORS.rustSoft, type: ShadingType.CLEAR },
    margins: { top: 130, bottom: 130, left: 190, right: 180 },
    children: [
      richPara([run(title, { size: 19, color: options.border || COLORS.rust, bold: true })], { after: 55 }),
      para(text, { size: 19, color: COLORS.ink, after: 0, line: 290 }),
    ],
  })] })],
})

const tableCell = (text, header = false, width = 2400) => new TableCell({
  width: { size: width, type: WidthType.DXA },
  shading: { fill: header ? COLORS.teal : COLORS.paper, type: ShadingType.CLEAR },
  margins: { top: 110, bottom: 110, left: 130, right: 130 },
  children: [para(text, { size: header ? 18 : 18, color: header ? COLORS.white : COLORS.ink, bold: header, after: 0, line: 270 })],
})

const dataTable = (headers, rows, widths = []) => new Table({
  width: { size: 9800, type: WidthType.DXA },
  borders: {
    top: { style: BorderStyle.SINGLE, size: 5, color: COLORS.line },
    bottom: { style: BorderStyle.SINGLE, size: 5, color: COLORS.line },
    left: { style: BorderStyle.SINGLE, size: 5, color: COLORS.line },
    right: { style: BorderStyle.SINGLE, size: 5, color: COLORS.line },
    insideHorizontal: { style: BorderStyle.SINGLE, size: 2, color: 'DDE3DE' },
    insideVertical: { style: BorderStyle.SINGLE, size: 2, color: 'DDE3DE' },
  },
  rows: [
    new TableRow({ children: headers.map((item, index) => tableCell(item, true, widths[index] || 2400)) }),
    ...rows.map((row) => new TableRow({ children: row.map((item, index) => tableCell(String(item), false, widths[index] || 2400)) })),
  ],
})

const imageFigure = async (relativePath, caption, width = 650) => {
  const path = `${ROOT}/${relativePath}`
  if (!existsSync(path)) return [para(`【配图缺失：${relativePath}】`, { color: COLORS.rust, size: 18 })]
  const data = await readFile(path)
  const height = Math.round(width * 0.694)
  return [
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 120, after: 60 }, children: [new ImageRun({ data, transformation: { width, height }, type: 'png' })] }),
    para(caption, { alignment: AlignmentType.CENTER, color: COLORS.muted, size: 17, after: 170 }),
  ]
}

const code = (text) => run(text, { font: 'Consolas', size: 18, color: COLORS.teal })

const children = []

// Cover
children.push(
  para('千翎汇川', { alignment: AlignmentType.CENTER, font: SERIF, size: 46, color: COLORS.rust, bold: true, after: 55 }),
  para('黄河流域候鸟生息图景', { alignment: AlignmentType.CENTER, font: SERIF, size: 32, color: COLORS.teal, bold: true, after: 120 }),
  para('项目搭建过程与内容交付说明', { alignment: AlignmentType.CENTER, size: 25, color: COLORS.ink, after: 260 }),
  para('队友交接版 · 桌面端数字 / 动态地图赛道', { alignment: AlignmentType.CENTER, size: 19, color: COLORS.rust, after: 80 }),
  para('版本：2026-08-31　｜　运行地址：http://127.0.0.1:5173/　｜　目标视窗：桌面端 1440 × 1000', { alignment: AlignmentType.CENTER, size: 18, color: COLORS.muted, after: 260 }),
  noteBox('这份文档解决什么问题', '把当前网页已经完成的内容、制作逻辑和交互规则完整交给队友。阅读后，队友应能知道作品讲什么、每个板块展示什么、评委如何操作、数据从哪里来、哪些内容可以继续扩展，以及哪些科学表述不能越界。', { fill: COLORS.tealSoft, border: COLORS.teal }),
  para('', { after: 80 }),
  dataTable(['当前成果', '数量 / 状态', '说明'], [
    ['研究范围', '黄河全流域', '主地图范围约 90–120°E、32–44°N，统一以 EPSG:4326 展示'],
    ['湿地节点', '34 处', '代表性节点，不等同于完整湿地面积或法定边界'],
    ['鸟类档案', '62 种', '可检索名录，含中文名、拉丁名、保护等级、介绍和关联字段'],
    ['重点迁徙物种', '24 种', '进入群像迁徙和节气状态统计；资料层另有 28 条记录'],
    ['时间坐标', '24 个节气', '群像与个体迁徙共用的唯一时间轴'],
    ['个体旅程', '东方白鹳、大鸨', '代表性年度叙事，不冒充单只个体连续 GPS 轨迹'],
  ], [1800, 1900, 6100]),
  para('', { after: 60 }),
  para('阅读建议：先看第 1–5 章理解作品，再看第 6–10 章掌握操作、技术与维护。录屏或现场展示时，直接参考第 9 章的演示顺序。', { alignment: AlignmentType.CENTER, size: 18, color: COLORS.muted, after: 180 }),
  new Paragraph({ children: [new PageBreak()] }),
)

// 1. Project positioning
children.push(
  heading('一、项目定位与一句话理解'),
  para('《千翎汇川》是一张以黄河全流域为地理骨架、以湿地为生态节点、以候鸟为叙事主体、以二十四节气为时间坐标的交互式数字地图。它不是游戏，也不是把数据堆在地图上的数据库，而是一条可以被观众主动走完的生态阅读路径。'),
  para('作品围绕一个核心问题展开：一条河流如何被一群鸟共同使用？地图回答“它们经过哪里”，物种档案回答“谁在使用这些地方”，节气时间轴回答“这种关系何时发生”，迁徙模拟进一步回答“在全年旅程中，生境为什么必须保持连通”。'),
  dataTable(['关键词', '作品中的具体落点', '对外讲解时的重点'], [
    ['一河', '黄河全流域、干支流水系、地形与地理单元', '黄河不是背景线，而是连接各类生境的生态轴线'],
    ['三视角', '候鸟、栖息地、迁徙', '同一张地图切换三种观察尺度'],
    ['二十四节气', '底部时间轴、状态更新、节气总谱', '把传统季候知识转成可操作的地理时间坐标'],
    ['千翎', '62 种档案、24 种重点群像、透明标本图像', '从一只鸟的识别进入群鸟网络'],
    ['汇川', '湿地节点、迁徙路线、东亚背景', '展示节点之间的连通关系而非孤立地点'],
  ], [1500, 4600, 3700]),
  noteBox('对外统一表述', '这不是一张静态分布图，而是一条可以沿着黄河、跟随候鸟和节气共同阅读的生态地图。', { fill: COLORS.rustSoft, border: COLORS.rust }),
  para('', { after: 70 }),
)

// 2. Construction process
children.push(
  heading('二、项目搭建过程'),
  para('项目搭建遵循“先确定地图问题，再组织数据，再搭建交互，最后统一视觉”的顺序。每一步都服务于同一个目标：让观众在桌面宽屏上看懂黄河生境网络，并愿意继续探索。'),
  dataTable(['阶段', '完成内容', '关键决策 / 原因', '形成的成果'], [
    ['0. 选题与定位', '确定黄河候鸟、湿地与迁徙主题', '选择数字 / 动态地图赛道；明确不做游戏化任务', '作品题名、受众、叙事主线'],
    ['1. 数据汇编', '整理候鸟表格、湿地表格、保护级别、物种介绍', '把“物种—湿地—季节”作为最小内容单元', 'birds.json、wetlands.json 等结构化数据'],
    ['2. 底图建设', '处理 DEM、晕渲、河流、湖泊、流域边界、城市', '全流域需要地形骨架，90 m 分辨率满足总览表达', 'terrain-relief、water、basin 等轻量 Web 图层'],
    ['3. 核心交互', '三视角、点击查询、筛选、关联线、节气轴', '地图优先，信息渐进展开', 'Leaflet 地图与侧栏状态系统'],
    ['4. 迁徙叙事', '群像状态、东方白鹳 / 大鸨旅程、东亚舞台', '“群鸟系统”与“一只鸟故事”并行', 'migration-ensemble、migration-journeys、路线与分区'],
    ['5. 视觉升级', '暖纸地图册、朱砂强调、青绿水系、深墨时间轴', '传统地域气质与当代数字界面平衡', '统一 CSS 设计令牌、卡片、图例和动效'],
    ['6. 桌面验收', '四种视角截图、地图层级、动效、构建检查', '以桌面端录屏和评委观看距离为验收标准', 'final-*-1440.png、可运行版本'],
  ], [1450, 2800, 3400, 2150]),
  heading('2.1 为什么选择黄河全流域', HeadingLevel.HEADING_2),
  para('全流域范围让作品不局限于某一个保护区或单个湿地，而能展示从源区高原、河套平原、黄土高原到河口三角洲的连续地理过程。全流域的地形差异为迁徙通道和湿地节点提供了宏观解释，也使“上游—中游—下游—流域外迁飞关联”的关系能在一张图上成立。'),
  heading('2.2 为什么采用二十四节气', HeadingLevel.HEADING_2),
  para('公历月份适合记录日期，但难以表达物候节律的文化语境。二十四节气既是中国传统时间知识，也是黄河流域季候变化的高度凝练表达。项目将 24 个节气映射为统一索引，群像模式和个体模式共用同一时间控制器，避免出现两套互相冲突的时间系统。'),
  heading('2.3 为什么采用“群像 + 个体”双层叙事', HeadingLevel.HEADING_2),
  para('单一物种故事容易建立情感，但难以代表复杂生态网络；只展示群体数据又容易缺乏记忆点。因此，群像模式负责展示 24 种重点迁徙物种在同一节气下的到达、停留、离开和流域外状态，个体模式则让观众跟随东方白鹳或大鸨理解一年中的空间转换、生境任务和风险提示。两种模式共享地图与时间轴，叙事连贯而不重复。'),
  new Paragraph({ children: [new PageBreak()] }),
)

// 3. Information architecture
children.push(
  heading('三、当前页面结构与版式'),
  para('当前网页是单页应用。打开后先显示欢迎层，进入后保持“中央地图为主、侧栏解释与控制、底部时间轴控节奏”的稳定结构。地图始终是视觉主体，面板的任务是帮助观众理解地图，而不是替代地图。'),
  dataTable(['区域', '位置 / 作用', '包含内容'], [
    ['欢迎层', '首次进入时覆盖全屏', '作品名、黄河源背景图、东方白鹳标本、34 / 62 / 24 三项摘要、进入按钮'],
    ['顶部品牌区', '页面顶部固定', '品牌印记、项目副标题、当前探索模式状态'],
    ['左侧侧栏', '桌面端左侧固定滚动区', '当前视角说明、三视角导航、数据来源、图鉴、湿地详情、迁徙叙事'],
    ['中央地图舞台', '页面最大区域', '黄河底图、湿地节点、河流、水体、鸟种关联线、迁徙路线与东亚背景'],
    ['地图浮层', '地图内部固定位置', '图例、图层控制、比例尺、指北针、当前节点 / 鸟群摘要、四分区图例'],
    ['底部节气时间轴', '桌面端底部横向固定', '当前节气、农历日期、24 个刻度、前后切换、播放 / 暂停'],
  ], [1600, 3000, 5200]),
  ...await imageFigure('artifacts/welcome-final-1440.png', '图 1　欢迎页：以黄河源背景和东方白鹳标本建立作品的第一印象', 650),
  heading('3.1 顶部品牌区', HeadingLevel.HEADING_2),
  para('顶部品牌区使用“千翎汇川”朱砂印章式标记，旁边是英文项目名、中文主标题和副标题“沿黄栖息地，连接候鸟物种、空间节点与四时节律”。右上角状态徽章提示当前处于全流域探索模式。它的作用是建立项目识别、说明当前系统状态，同时不占用地图主要空间。'),
  heading('3.2 左侧侧栏', HeadingLevel.HEADING_2),
  para('侧栏是叙事与控制中心。顶部先说明当前视角，再提供“候鸟 / 栖息地 / 迁徙”三个入口。不同视角下，侧栏内容替换为对应的筛选、详情或迁徙叙事模块。侧栏支持自身滚动，地图与底部节气轴保持稳定，避免内容变长时推动地图位置。'),
  heading('3.3 中央地图舞台', HeadingLevel.HEADING_2),
  para('地图舞台承担作品的主要空间叙事。黄河主干流、流域边界和地理单元作为低对比参照，湿地节点、鸟类图像、关联线和迁徙路线按优先级逐层突出。地图保持北向上，并动态更新坐标网格、比例尺、指北针和当前范围标记，使视觉表达始终回到可判断的地理关系。'),
  heading('3.4 底部二十四节气时间轴', HeadingLevel.HEADING_2),
  para('底部时间轴是群像与个体迁徙共用的时间控制器。当前节气以朱砂光晕和金色文字突出，四季刻度使用不同色相。拖动滑块、点击前后按钮或按播放键都会改变同一个 termIndex，地图状态、侧栏文字、节点高亮和迁徙进度同步更新。'),
  new Paragraph({ children: [new PageBreak()] }),
)

// 4. Module detail
children.push(
  heading('四、各板块内容说明'),
  heading('4.1 欢迎页 / 项目入口', HeadingLevel.HEADING_2),
  para('欢迎页是作品的第一叙事场景，不是普通登录页。背景使用黄河源区的低对比图像，右侧放置东方白鹳透明标本和抽象迁徙轨迹，左侧显示作品名、项目定位和三项内容摘要。数据摘要目前为 34 个湿地节点、62 个鸟类档案和 24 个节气。点击按钮、点击欢迎层或按任意键均可进入地图；进入后欢迎层隐藏，焦点回到第一个视角按钮。'),
  heading('4.2 候鸟视角 / 物种图鉴', HeadingLevel.HEADING_2),
  para('候鸟视角把“谁在使用黄河湿地”作为主问题。侧栏显示可搜索的候鸟名录，支持中文名 / 拉丁学名搜索，并可按类群、保护级别、居留型筛选。当前目录包含 62 条标准化记录，记录字段包括物种编号、中文名、拉丁名、类群、保护等级、IUCN 等级、居留型、湿地文字、物种介绍、图像状态和来源状态。'),
  bullet('点击一张物种卡片后，地图切换到该物种关联模式：关联湿地高亮，非关联节点弱化，关联湿地之间出现连接线。'),
  bullet('物种详情保留透明标本图、中文名、拉丁名、保护标签、物种介绍、关联湿地和音频入口；部分物种支持雌雄素材切换。'),
  bullet('点击关联湿地可继续进入湿地详情，实现“物种 → 空间节点”的反向阅读。'),
  bullet('外围标本环用于识别和展陈，不直接作为物种分布证据；正式分布信息仍以结构化数据和来源台账为准。'),
  ...await imageFigure('final-wetland-detail-1440.png', '图 2　湿地视角示例：左侧为节点详情，中央为黄河流域地形、水系与湿地网络', 650),
  heading('4.3 栖息地视角 / 湿地节点', HeadingLevel.HEADING_2),
  para('栖息地视角把地图阅读从“范围”推进到“节点”。当前收录 34 处代表性湿地与迁飞关联节点，覆盖黄河源区、上游、河套、中游、下游和流域外背景节点。地图上的水纹标记可以点击，打开节点详情。'),
  bullet('节点详情：名称、所在省份 / 城市、流域段、水体类型、保护属性、鸟类记录和代表物种。'),
  bullet('候鸟关联：显示该湿地承担的繁殖、停歇、越冬或留居角色，以及关联物种。'),
  bullet('湿地体检：对已配置的物种与湿地关系显示指标、代表性压力提示和保护情景切换。'),
  bullet('栖息地近景：部分重点节点可进入近景舞台，叠加水体分类、河流、草本 / 滨海沼泽和 3D 楼块等可视化要素。近景是展陈和理解工具，不替代法定湿地边界。'),
  bullet('高德查询：仅用于选定节点的名称、地址或近邻水体辅助核对，查询结果不作为正式水体边界。'),
  noteBox('节点表达原则', '地图节点是代表性点位，用于讲述迁徙网络；它们不等同于湿地或保护区的完整面积、法定边界或单个观测点。', { fill: COLORS.tealSoft, border: COLORS.teal }),
  heading('4.4 迁徙视角 / 群像迁徙', HeadingLevel.HEADING_2),
  para('迁徙视角默认进入“群像”模式。它把不同物种放在同一节气下观察，回答“此刻哪些鸟到达黄河、哪些鸟停留、哪些鸟正在离开”。群像资料文件共整理 28 条物种记录，其中 24 种进入重点迁徙统计，常驻鸟仅保留资料而不进入迁徙统计。'),
  bullet('阶段计数：显示当前节气的到达、停留、离开数量。'),
  bullet('地图状态：鸟群图像、数量徽标、迁徙生长线、到达 / 停留 / 离开色彩和流域外关联同步变化。'),
  bullet('筛选标签：全部、地图内、迁徙中、停留中，帮助评委快速聚焦。'),
  bullet('24 节气图谱：打开 24 × 24 总谱，横轴为节气、纵轴为鸟种，点击格点可定位对应鸟种与节气。'),
  bullet('全屏迁徙群像：打开已有亚洲迁徙动画视频，用于大屏或现场展示的情绪强化。'),
  bullet('数据来源：折叠面板显示物种资料、迁徙研究和威胁证据，并明确点位是代表性锚点。'),
  ...await imageFigure('final-solar-1440.png', '图 3　群像迁徙：侧栏显示当前节气和鸟群状态，底部时间轴驱动地图变化', 650),
  heading('4.5 迁徙视角 / 个体迁徙模拟', HeadingLevel.HEADING_2),
  para('群像模式旁边的“迁徙模拟”用于个体叙事。目前完整接入东方白鹳（YR-C009）和大鸨（YR-C008），二者分别使用自己的路线、四类分区和节气旅程数据。其它重点物种保留选择入口，但没有实际路线时不生成伪造位置、风险或生境评分。'),
  bullet('鸟种选择：从 24 种主叙事物种中选择；当前有完整动画路线的物种为东方白鹳和大鸨。'),
  bullet('路线选择：东方白鹳包含 R1 沿海主通道、R2 韩国跨海通道、R3 渤海湾短途通道等代表性情景；大鸨使用自己的代表性路线文件。'),
  bullet('四类分区：繁殖地、停歇地、迁徙通道、越冬地，使用低透明度填色与独立图例。分区只服务于叙事范围表达，不是法定边界。'),
  bullet('年度阶段：侧栏依次显示繁殖、南迁、黄河停歇、越冬、北返等阶段，配合地点、任务、第一人称叙述和代表性风险。'),
  bullet('东亚舞台：进入后从黄河研究区切换到 Natural Earth 东亚背景，显示国家 / 省份 / 城市、山脉、海域、重点湿地和黄河研究区轮廓。'),
  bullet('跟随 / 全景：跟随视角让镜头随鸟的位置平滑移动；全景视角显示完整路线并允许自由缩放和平移。用户手动拖动后，自动跟随会暂时停止。'),
  bullet('退出恢复：退出模拟时恢复进入前的黄河地图中心、缩放和图层状态。'),
  ...await imageFigure('final-journey-1440.png', '图 4　个体迁徙模拟：东亚舞台、代表性路线、四类分区与侧栏叙事卡', 650),
  heading('4.6 地图图层、图例与工具', HeadingLevel.HEADING_2),
  para('地图工具位于右上角，以紧凑按钮组保持地图主视野。图层菜单可以开关地形纹理、湿地分类、水体与水系、地理单元和底图图例。图例会根据当前视角更新，确保颜色、线型、符号和文字与地图保持一致。'),
  dataTable(['工具 / 图例', '功能', '使用时机'], [
    ['回到全流域', '恢复黄河研究区中心和最小合适缩放', '迷失位置或切换视角后重新建立整体感'],
    ['图层控制', '显示 / 隐藏地形、湿地、水系、地理单元、底图图例', '需要强调某一制图层或解释底图时'],
    ['图例', '解释水体分类、河流等级、节点、关联线、迁徙符号', '录屏时保持展开；评委追问时展开详细内容'],
    ['指北针 / 比例尺', '提供方向和距离判断', '所有正式展示画面均保留'],
    ['跟随 / 全景 / 分区开关', '迁徙模拟专用', '进入个体旅程后使用，退出时自动隐藏'],
    ['栖息地引导', '提示点击水纹标识进入节点详情', '首次进入栖息地视角时使用，可跳过'],
  ], [1800, 4800, 3200]),
  new Paragraph({ children: [new PageBreak()] }),
)

// 5. Interaction details
children.push(
  heading('五、交互说明与操作契约'),
  para('以下交互是当前成品的产品契约。队友后续补充内容时，应优先沿用这些状态和入口，不要新增第二套互相冲突的导航或时间系统。'),
  heading('5.1 全局操作', HeadingLevel.HEADING_2),
  ...numbered([
    '首次打开页面，欢迎层覆盖地图；点击“进入”或按任意键进入主地图。',
    '主地图默认处于黄河全流域总览，视角状态为 home。',
    '点击左侧“候鸟 / 栖息地 / 迁徙”切换视角；当前视角按钮以朱砂边线和高亮状态反馈。',
    '地图支持拖动、缩放；黄河研究区状态下限制在 studyBounds 内，防止地图拖出无关范围。',
    '点击“回到全流域”恢复整体视图；切换视角不会清空不相关的数据，但会按视角刷新显示层。',
    '底部时间轴仅在需要节气叙事的视角显示；所有节气操作都写入同一个 termIndex。',
  ]),
  heading('5.2 候鸟视角操作流程', HeadingLevel.HEADING_2),
  ...numbered([
    '点击“候鸟”进入物种名录。',
    '在搜索框输入中文名或拉丁名，或使用类群、保护级别、居留型下拉筛选。',
    '点击物种卡片，地图高亮该鸟关联的湿地，并绘制候鸟关联路径。',
    '在详情面板查看物种介绍、保护标签、湿地关联、图像和音频。',
    '点击详情中的湿地入口，可跳转到栖息地视角继续查看节点。',
  ]),
  heading('5.3 栖息地视角操作流程', HeadingLevel.HEADING_2),
  ...numbered([
    '点击“栖息地”进入节点网络；首次进入可能出现“从一处栖息地开始”的轻量引导。',
    '点击地图上的水纹湿地按钮或实色水体面，打开代表性节点详情。',
    '查看水体分类、位置、保护属性、鸟类记录、角色和代表物种。',
    '对已配置近景资源的节点，点击“近景 / 生境体检”进入局部展示；使用左上角返回按钮回到流域地图。',
    '点击关联候鸟可切换到物种视角，完成“节点 → 物种”的联动。',
  ]),
  heading('5.4 群像迁徙操作流程', HeadingLevel.HEADING_2),
  ...numbered([
    '点击“迁徙”，默认进入群像模式，时间轴从立春开始。',
    '拖动时间轴到春分、立夏、霜降、立冬等节点，观察到达 / 停留 / 离开状态变化。',
    '点击地图鸟群节点，打开当前节气下该节点关联物种摘要。',
    '使用“全部 / 地图内 / 迁徙中 / 停留中”筛选侧栏鸟种列表。',
    '打开“24 节气图谱”查看 24 × 24 状态总谱；关闭后回到群像视角。',
    '播放按钮按节气步进，不使用独立百分比时间系统。',
  ]),
  heading('5.5 个体迁徙模拟操作流程', HeadingLevel.HEADING_2),
  ...numbered([
    '在迁徙视角中展开模式选择器，切换到“迁徙模拟”。',
    '选择东方白鹳或大鸨，等待对应东亚背景、路线和分区资源加载。',
    '选择代表性路线（如东方白鹳 R1 / R2 / R3），读取侧栏年度阶段和路线说明。',
    '拖动节气轴或点击前后节气按钮，观察鸟标记、已飞路线、当前节点和侧栏叙事同步变化。',
    '跟随模式下镜头自动跟随鸟标记；点击全景模式查看完整路线。手动拖动地图后，自动跟随暂停。',
    '点击回到鸟位置可恢复跟随；点击退出迁徙模拟恢复黄河主地图。',
  ]),
  heading('5.6 开发者绘图模式（普通展示不要打开）', HeadingLevel.HEADING_2),
  para('开发者绘图是给项目组补充迁徙四分区的临时工具，只通过 URL 参数开启，普通展示页面不会出现。'),
  dataTable(['地址', '作用'], [
    ['http://127.0.0.1:5173/?dev=zones', '打开分区绘制工具，默认东方白鹳'],
    ['http://127.0.0.1:5173/?dev=zones&species=YR-C009', '绘制东方白鹳分区'],
    ['http://127.0.0.1:5173/?dev=zones&species=YR-C008', '绘制大鸨分区'],
  ], [5200, 4600]),
  bullet('点击描点；靠近已有国家边界或分区边界时可吸附。'),
  bullet('双击或点击起点闭合；支持撤销点、完成闭合、新增多边形、清空和导出 GeoJSON。'),
  bullet('草稿按物种保存在浏览器 localStorage 中；导出后需人工核对几何、来源和科学语义。'),
  bullet('绘制分区不应混入黄河正式湿地图层，也不应被讲解为法定边界或 GPS 轨迹。'),
  new Paragraph({ children: [new PageBreak()] }),
)

// 6. Data and tech
children.push(
  heading('六、数据与技术架构'),
  heading('6.1 技术栈', HeadingLevel.HEADING_2),
  dataTable(['层级', '技术 / 文件', '作用'], [
    ['应用框架', 'Vite + 原生 JavaScript 模块', '本地开发、构建和单页应用入口'],
    ['地图引擎', 'Leaflet 1.9', '主地图、路线、节点、图层组、地图事件与镜头控制'],
    ['可视化', 'D3 7.x', '节气总谱、状态图形和部分 SVG 制图'],
    ['空间计算', '@turf/turf', '点位、距离、路径和空间辅助计算'],
    ['栅格 / 文件处理', 'GeoTIFF、PNG、GeoJSON、Shapefile 派生脚本', 'DEM、土地覆盖、水系和轻量 Web 资源预处理'],
    ['动效', 'CSS transition + requestAnimationFrame', '入场、时间轴、鸟标记和迁徙镜头动画'],
    ['音视频', '本地 MP3、PNG / GIF、迁徙 MP4', '鸟鸣、标本、飞行动画和群像展示'],
  ], [1800, 3600, 4400]),
  heading('6.2 前端入口与状态', HeadingLevel.HEADING_2),
  para('整个界面主要由 src/main.js 生成，src/styles.css 负责设计系统与响应式规则。main.js 先导入本地 JSON 数据，再建立 Map 索引，随后创建页面模板、Leaflet 地图、图层组和事件监听。核心状态集中在 state 对象中，主要字段如下：'),
  dataTable(['状态字段', '含义', '会影响哪些内容'], [
    ['view', '当前视角：home / bird / wetland / solar', '侧栏内容、地图模式、图例和标题'],
    ['selectedWetland', '当前选中湿地 ID', '节点详情、近景、生境体检和标记高亮'],
    ['selectedBird', '当前选中鸟类 ID', '物种详情、关联湿地和连接线'],
    ['termIndex', '当前节气索引 0–23', '群像状态、时间轴、个体旅程和叙事文本'],
    ['migrationMode', '群像 / individual', '迁徙侧栏、路线、东亚舞台和时间轴行为'],
    ['experienceBirdId', '当前个体物种 ID', '东方白鹳 / 大鸨路线、分区、图像和风险资料'],
    ['experienceFollowMode', 'follow / panorama', '镜头是否随鸟移动'],
    ['showTerrain / showWater / showGeoUnits', '底图图层开关', '地图背景视觉层'],
  ], [2300, 2900, 4600]),
  heading('6.3 主要数据文件', HeadingLevel.HEADING_2),
  dataTable(['文件', '当前内容', '队友维护时注意'], [
    ['src/data/birds.json', '62 条候鸟目录、24 条 primary 主叙事、图像 / 音频字段', '不要只改显示名而不更新 ID、拉丁名和关联字段'],
    ['src/data/wetlands.json', '34 处湿地与迁飞关联节点', '代表点不是法定边界；更新时保留 sourceDate / crs / pointType'],
    ['src/data/solar-terms.json', '24 节气和农历 / 公历日期', '顺序从立春到大寒，不能另建第二套时间轴'],
    ['src/data/migration-ensemble.json', '群像鸟类、状态、方向和物种资料', 'metadata 已说明 28 条资料 / 24 种迁徙统计'],
    ['src/data/migration-ensemble-points.json', '24 节气下的鸟类位置、阶段和节点', '位置是代表性锚点，不等同于 GPS'],
    ['src/data/migration-journeys.json', '东方白鹳 / 大鸨年度旅程和来源', '每个节气位置为文献锚定后的叙事转换'],
    ['src/data/migration-threat-evidence.json', '风险与威胁证据卡', '区分直接证据、类群证据和区域代理证据'],
    ['public/data/source-ledger.json', '地图来源、方法、CRS、限制和展示分组', '新增图层必须同时补来源台账'],
  ], [3000, 4200, 2600]),
  heading('6.4 public/data 地图资源', HeadingLevel.HEADING_2),
  dataTable(['资源', '用途'], [
    ['basin.geojson', '黄河流域边界和研究范围'],
    ['rivers-major.geojson / rivers-2-3.geojson / rivers-4.geojson', '干流、主要支流和分级水系'],
    ['lakes-major.geojson / lakes-named.geojson / water-bodies.geojson', '湖泊、水库和水体面'],
    ['terrain-relief.png / surface-texture.png / riparian-influence.png', 'DEM 地形、地表覆盖综合纹理和水系邻近晕带'],
    ['geographic-unit-boundaries.geojson', '青藏高原、黄土高原、宁夏平原、河套平原、黄河三角洲等显示单元'],
    ['east-asia-context-merged.geojson / east-asia-migration-*.png', '个体迁徙东亚背景和地形舞台'],
    ['oriental-stork-*.geojson / otis-tarda-*.geojson', '两种物种各自的路线与四类分区'],
    ['habitat-closeups.json / habitat-water-surfaces.geojson', '湿地近景和局部水体表达'],
  ], [4300, 5500]),
  heading('6.5 Leaflet 图层顺序（不要破坏）', HeadingLevel.HEADING_2),
  para('背景图层必须绑定明确 pane，不能依赖 addTo(map) 的先后顺序。当前主要顺序如下，数值越大越靠上：'),
  dataTable(['Pane', 'z-index', '内容'], [
    ['paperPane', '200', '纸张底色'],
    ['terrainPane / contourPane / ecologyPane', '210 / 215 / 220', 'DEM、等高线、地表 / 生态纹理'],
    ['basinPane', '230', '流域边界与浅色填充'],
    ['waterPane / classifiedLakePane', '240 / 360', '水体和分类水面'],
    ['connectionPane', '约 400', '候鸟关联线'],
    ['habitatRoutePane / habitatPane', '420 / 430', '个体模式路线、节点和鸟标记'],
    ['journeyContextPane / journeyRoutePane / journeyBirdPane', '东亚舞台专用', '东亚背景、路线、当前鸟标记'],
    ['markerPane', '600', '正式湿地节点和交互标记'],
  ], [3000, 2200, 4600]),
  noteBox('常见背景遮挡 bug', '不透明 paperLayer 如果放回默认 overlayPane（z-index 400），会覆盖地形和生态背景。新增任何背景图层后，都要检查 pane、z-index、opacity 和桌面截图。', { fill: COLORS.rustSoft, border: COLORS.rust }),
  new Paragraph({ children: [new PageBreak()] }),
)

// 7. Visual system and method
children.push(
  heading('七、视觉系统与设计方法'),
  heading('7.1 色彩', HeadingLevel.HEADING_2),
  dataTable(['颜色角色', '视觉语义', '典型使用'], [
    ['宣纸米白', '典藏、留白、底图承载', '页面背景、侧栏纸面、欢迎层'],
    ['青绿 / 青蓝', '山水、水系、生态网络', '河流、水体、东亚背景、当前关联'],
    ['朱砂 / 珊瑚', '焦点、行动、物种主角', '选中状态、关键节点、当前节气、路线强调'],
    ['深墨蓝绿', '时间、秩序、收束', '底部节气时间轴、深色标题和对比面板'],
    ['柔和金色', '节令、珍稀、强调', '节气高亮、序号、重点提示'],
  ], [2200, 3600, 4000]),
  para('底图整体降饱和，让地理关系先被看见；专题要素使用更明确的颜色和透明标本图像，从背景中脱出。四类迁徙分区分别使用珊瑚红、暖金、青绿和蓝灰，确保在东亚舞台上可区分、不过度叠色。'),
  heading('7.2 字体与层级', HeadingLevel.HEADING_2),
  para('标题采用具有地域和典藏气质的宋体，英文小标题和数据标签使用无衬线字体。主标题、章节标题、当前节气和当前物种形成清晰的三级层级；辅助说明和来源信息折叠或弱化，避免首屏被长段文字占满。侧栏正文和图例字号已按桌面观看距离提升，重点信息同时用文字和颜色表达。'),
  heading('7.3 版式原则', HeadingLevel.HEADING_2),
  bullet('地图优先：地图承担空间叙事，侧栏只承担解释、筛选和状态控制。'),
  bullet('固定家具：图例、指北针、比例尺、地图工具和时间轴位置稳定，内容变化不应导致它们跳动。'),
  bullet('渐进展开：先全流域，后节点；先群像，后个体；先空间关系，后风险与来源。'),
  bullet('对比而不堆叠：同一屏只突出一个主焦点，其余图层降透明度或进入折叠面板。'),
  bullet('展陈感：透明鸟类标本、纸张纹理、地形晕渲和局部近景让网页具有数字博物馆 / 地图册气质。'),
  heading('7.4 动效与性能原则', HeadingLevel.HEADING_2),
  bullet('节气播放以节气步进，不使用高频全量刷新。'),
  bullet('群像节点、鸟标记、已飞路线和箭头采用增量更新，避免每次拖动重建整套 Leaflet 图层。'),
  bullet('镜头跟随使用 requestAnimationFrame 节流和死区，降低地图抖动。'),
  bullet('进入 / 退出个体旅程使用平滑 flyTo / surface camera 过渡；用户手动拖动后尊重其视角。'),
  bullet('prefers-reduced-motion 下关闭不必要动效，保证信息仍然完整。'),
  ...await imageFigure('final-solar-1440.png', '图 5　视觉系统示例：暖纸底图、深墨时间轴与朱砂焦点形成稳定对比', 650),
  new Paragraph({ children: [new PageBreak()] }),
)

// 8. Scientific semantics
children.push(
  heading('八、数据真实性与科学表达边界'),
  para('作品希望兼具叙事感染力和地图作品应有的证据意识。所有新增内容都要先判断它属于“正式数据”“项目整理”“制图派生”还是“叙事推演”，再决定在界面中如何命名。'),
  dataTable(['内容类型', '可以怎样说', '不能怎样说'], [
    ['正式 / 有来源底图', '黄河流域边界、主要河流、Natural Earth 东亚背景', '不能把制图简化后的背景说成高精度管理边界'],
    ['代表性湿地节点', '代表性湿地 / 迁飞关联节点 / 位置锚点', '不能说成完整湿地面积、保护区法定边界或精确观测点'],
    ['物种—湿地关联', '已整理的关联记录 / 公开资料汇编', '不能把表格关联直接说成同期数量或实时分布'],
    ['群像节气状态', '基于季节窗口换算的概括性迁徙关系', '不能说成每一只鸟在该节气的 GPS 位置'],
    ['东方白鹳 / 大鸨路线', '代表性路线、文献锚定的年度叙事', '不能说成单只个体完整 GPS 航迹'],
    ['风险图层', '潜在暴露、压力提示、空间共现证据', '不能说成碰撞数、死亡率或因果效应'],
    ['地形 / 纹理派生', '制图综合表达、地表覆盖纹理、水系邻近晕带', '不能说成候鸟适生地、正式生态区划或管理缓冲区'],
  ], [2300, 3900, 3600]),
  heading('8.1 迁徙路线的证据说明', HeadingLevel.HEADING_2),
  para('东方白鹳和大鸨的路线由公开追踪研究、季节窗口、繁殖地 / 越冬地和停歇网络资料共同约束。网页把这些证据转换为每个节气一个代表性位置，并在相邻锚点之间做制图性的季节转换。路线的作用是帮助观众理解迁徙方向、停歇链条和生境风险，而不是替代真实追踪数据。'),
  heading('8.2 威胁证据的使用方式', HeadingLevel.HEADING_2),
  para('威胁证据面板把物种直接证据、类群证据和区域代理证据分开。比如大鸨种群下降、电线暴露、东方白鹳设施巢址等可以作为证据卡单独说明，但不能将“空间共现”改写为“发生了事故”。风险文字统一使用“可能遭遇”“潜在暴露”“代表性风险提示”等表达。'),
  heading('8.3 来源台账', HeadingLevel.HEADING_2),
  para('public/data/source-ledger.json 是当前地图来源与方法台账。它记录每层数据的来源、输入文件、CRS、处理方法、展示范围、状态和已知限制。网页左侧“地图数据来源”和迁徙面板“数据来源”均从这类信息组织展示。以后增加数据时，必须同步更新文件索引、来源、日期、坐标系和许可证说明。'),
  new Paragraph({ children: [new PageBreak()] }),
)

// 9. Run / demo
children.push(
  heading('九、运行、录屏与现场演示'),
  heading('9.1 本地运行', HeadingLevel.HEADING_2),
  para('项目为 Vite 本地 Web 应用，不部署公网。推荐使用 PowerShell 在项目根目录执行：'),
  richPara([code('npm install')], { indent: { left: 420 }, after: 55 }),
  richPara([code('npm run dev -- --host 127.0.0.1')], { indent: { left: 420 }, after: 55 }),
  para('浏览器打开 http://127.0.0.1:5173/。生产构建命令为：'),
  richPara([code('npm run build')], { indent: { left: 420 }, after: 100 }),
  noteBox('桌面端验收口径', '项目维护与展示以桌面浏览器为目标，建议使用 1440 × 1000 或 1920 × 1080 视窗。不要为了本次交付新增移动端布局、窄屏交互或移动端 QA。', { fill: COLORS.tealSoft, border: COLORS.teal }),
  heading('9.2 推荐 10 分钟演示顺序', HeadingLevel.HEADING_2),
  dataTable(['时间', '操作', '讲解重点'], [
    ['0:00–1:00', '停留欢迎页，进入地图', '作品题名、一河三视角二十四节气、34 / 62 / 24 内容规模'],
    ['1:00–2:30', '全流域总览，指向地形、水系、比例尺和指北针', '底图是空间骨架，不是装饰；黄河连接不同生境单元'],
    ['2:30–4:00', '切到栖息地，点击一个湿地节点', '代表性节点、候鸟关联、保护信息和近景表达'],
    ['4:00–5:30', '切到候鸟，搜索 / 点击物种', '62 种档案、中文名 + 拉丁名 + 保护信息 + 关联节点'],
    ['5:30–7:00', '进入迁徙群像，拖动节气轴', '24 种重点物种的到达、停留、离开状态同步变化'],
    ['7:00–9:00', '进入东方白鹳迁徙模拟，展示跟随 / 全景', '从黄河研究区进入东亚舞台，路线、节点、叙述由节气轴驱动'],
    ['9:00–10:00', '回到全流域或停在关键节点，展开来源', '空间、物种、时间三者联动；保护的是全年生境链'],
  ], [1800, 4000, 4000]),
  heading('9.3 推荐展示节点', HeadingLevel.HEADING_2),
  bullet('群像模式：立春（开场）、春分（北返）、立夏（繁殖）、霜降（南迁 / 到达）、立冬（越冬）。'),
  bullet('东方白鹳个体模式：立春鄱阳湖越冬、清明黄河三角洲停歇、谷雨回到繁殖地、霜降南迁经过环渤海。'),
  bullet('大鸨个体模式：优先展示其自身路线、四类分区和代表性风险，不复用东方白鹳的路线或分区。'),
  heading('9.4 现场故障处理', HeadingLevel.HEADING_2),
  dataTable(['现象', '先检查什么', '处理方式'], [
    ['页面空白', 'Vite 是否启动、终端是否有构建错误', '重新执行 npm run dev；检查浏览器控制台首条错误'],
    ['地图背景缺失', 'public/data 资源是否存在、pane 和 opacity', '确认资源路径；不要直接把纸张层放回默认 overlayPane'],
    ['东方白鹳路线未显示', '是否已进入迁徙模拟、数据是否加载完成', '等待资源加载；确认 experienceBirdId 为 YR-C009'],
    ['大鸨显示白鹳路线', '物种切换是否触发独立数据加载', '退出并重新进入个体模式；不要手工复用 stork 文件'],
    ['地图拖出研究区', '是否处于个体旅程或 studyBounds 限制', '主地图点击回到全流域；个体模式下使用全景工具'],
    ['录屏画面卡顿', '是否同时打开开发者工具或过多图层', '关闭开发者面板，减少快速拖动，按节气节点停留展示'],
  ], [2300, 3600, 3900]),
  new Paragraph({ children: [new PageBreak()] }),
)

// 10. Maintenance / handoff
children.push(
  heading('十、后续维护与队友分工建议'),
  heading('10.1 队友可以直接维护的内容', HeadingLevel.HEADING_2),
  dataTable(['任务', '优先文件 / 目录', '完成标准'], [
    ['补充候鸟资料', 'project-data/birds、src/data/birds.json', '有来源、日期、保护等级、物种介绍和图像状态'],
    ['补充湿地节点', 'project-data/wetlands、src/data/wetlands.json', '名称、坐标、类型、保护属性、来源和点位语义完整'],
    ['审核迁徙窗口', 'src/data/migration-ensemble*.json', '确认物种状态、节气映射、来源和是否进入迁徙统计'],
    ['补充威胁证据', 'docs/migration-threat-evidence.md、src/data/migration-threat-evidence.json', '标注证据层级，不把暴露改写成死亡率'],
    ['审核图片 / 音频', 'project-data/birds/audit、public/assets/birds', '保留来源与授权状态，审核通过后再替换正式素材'],
    ['补充正式边界', 'public/data、public/data/source-ledger.json', '记录来源、CRS、许可证和处理过程，不能只提供一张图'],
  ], [2400, 3900, 3500]),
  heading('10.2 代码改动的安全边界', HeadingLevel.HEADING_2),
  bullet('不要把 24 节气替换为独立百分比滑块；所有时间交互继续使用 termIndex 0–23。'),
  bullet('不要把东方白鹳路线复制给大鸨，也不要把个体路线加入群像正式生态图层。'),
  bullet('不要把 34 个代表性点位改写成完整湿地边界；边界数据必须另有来源。'),
  bullet('不要为没有数据的 22 种物种伪造路线、位置、风险或生境评分。'),
  bullet('不要删除原始 GIS 数据；轻量派生资源放 public/data，原始文件留在地图基本底图数据 / project-data。'),
  bullet('每次修改地图层级后都要运行 build，并使用桌面截图检查遮挡、标签和图例。'),
  bullet('新增资源时同步更新 source-ledger.json、README 或对应处理脚本。'),
  heading('10.3 现阶段待办优先级', HeadingLevel.HEADING_2),
  dataTable(['优先级', '事项', '原因'], [
    ['P0', '核对候鸟—湿地—节气关系和来源', '决定作品科学表达是否稳固，优先于继续堆叠视觉'],
    ['P0', '清洗队友新增城市 / 湖泊 / 山脉 / 地形 CSV', '补充 source、date、crs、point_type、confidence 字段'],
    ['P1', '补充 Ramsar / 国家重要湿地 / 保护区正式边界', '让代表性节点和正式边界各司其职'],
    ['P1', '继续审核背景图层的 CLCD 语义', '地表覆盖纹理不能直接称为生态区划或适生地'],
    ['P2', '补充更多有来源的候鸟路线和音频', '按已有数据接口扩展，不改现有交互契约'],
    ['P2', '录制最终参赛视频并整理来源页', '以桌面端 1440 / 1920 画面为验收基准'],
  ], [1500, 4700, 3600]),
  heading('10.4 推荐团队协作方式', HeadingLevel.HEADING_2),
  bullet('数据队友：只提交结构化数据、来源和审核备注；不直接在 main.js 中硬编码物种事实。'),
  bullet('制图 / GIS 队友：提交 GeoJSON、处理脚本、CRS 和制图参数；不把截图当成唯一交付物。'),
  bullet('前端维护者：负责状态、图层和交互接入；遇到科学语义缺口先保留“待核验”，不自行补写结论。'),
  bullet('展示 / 录屏队友：按第 9 章操作，记录稳定镜头、停留时间和评委可能追问的来源。'),
  new Paragraph({ children: [new PageBreak()] }),
)

// Appendix
children.push(
  heading('附录 A：24 种重点迁徙物种顺序'),
  para('以下顺序与 src/data/migration-ensemble.json 的主叙事顺序保持一致。后续新增或调整时不要随意改变顺序，以免影响群像列表、节气总谱和演示脚本。'),
  dataTable(['编号', '物种', '编号', '物种', '编号', '物种'], [
    ['YR-C001', '黑颈鹤', 'YR-C002', '丹顶鹤', 'YR-C003', '白鹤'],
    ['YR-C004', '白枕鹤', 'YR-C005', '灰鹤', 'YR-C007', '蓑羽鹤'],
    ['YR-C008', '大鸨', 'YR-C009', '东方白鹳', 'YR-C010', '黑鹳'],
    ['YR-C011', '青头潜鸭', 'YR-C012', '大天鹅', 'YR-C014', '小天鹅'],
    ['YR-C015', '斑头雁', 'YR-C022', '普通秋沙鸭', 'YR-C025', '遗鸥'],
    ['YR-C029', '黑嘴鸥', 'YR-C040', '大白鹭', 'YR-C042', '白琵鹭'],
    ['YR-C044', '金雕', 'YR-C045', '白尾海雕', 'YR-C046', '玉带海雕'],
    ['YR-C056', '朱鹮', 'YR-C057', '卷羽鹈鹕', 'YR-C062', '中华秋沙鸭'],
  ], [1500, 1766, 1500, 1766, 1500, 1766]),
  heading('附录 B：关键目录与脚本索引', HeadingLevel.HEADING_2),
  dataTable(['路径', '说明'], [
    ['src/main.js', '应用状态、页面模板、Leaflet 地图、图层、事件、时间轴和所有主要渲染逻辑'],
    ['src/styles.css', '暖纸地图册视觉系统、桌面布局、地图标记、侧栏、时间轴和动效'],
    ['src/remotion/migration-timeline.js', '迁徙动画帧、节气与帧之间的映射、分区事件'],
    ['scripts/update-bird-database.py', '根据项目鸟类表格重新生成 birds.json'],
    ['scripts/prepare-wetland-anchors.mjs', '湿地节点锚点整理和坐标接入'],
    ['scripts/build-migration-ensemble-points.mjs', '生成群像鸟类节气点位'],
    ['scripts/build-east-asia-migration-relief.mjs', '生成东亚迁徙舞台地形资源'],
    ['scripts/render-background.py', '生成地形、地表覆盖纹理和水系邻近晕带'],
    ['scripts/render-habitat-closeups.py', '生成 / 检查湿地近景资源'],
    ['public/assets/birds/', '透明鸟类标本、飞行 GIF、音频和来源说明'],
    ['public/assets/migration/', '群像迁徙视频和相关展示资源'],
    ['docs/migration-threat-evidence.md', '东方白鹳、大鸨风险证据和可直接制图的量化证据'],
  ], [4300, 5500]),
  heading('附录 C：当前项目的最短交接结论', HeadingLevel.HEADING_2),
  para('请把这个项目理解为“以黄河为轴的候鸟生态数字地图”，而不是普通的鸟类图鉴。地图、节点、物种、节气和迁徙模拟是一套连续叙事：地图提供空间，湿地提供节点，物种提供使用者，节气提供时间，个体旅程提供情感入口。维护时最重要的三件事是：保持桌面端地图优先布局；保持 24 节气为唯一时间轴；保持代表性数据、公开证据和叙事推演之间的边界。'),
  para('本交接文档与当前代码、数据文件和 source-ledger 一起使用。若文档文字与运行页面出现差异，以当前代码和数据文件为准，并在下一次交付中同步更新本文件。', { color: COLORS.muted, size: 19, after: 260 }),
  richPara([run('千翎汇川项目组 · 2026', { font: SERIF, size: 19, color: COLORS.rust, italics: true })], { alignment: AlignmentType.RIGHT, after: 0 }),
)

const doc = new Document({
  creator: '千翎汇川项目组',
  title: '《千翎汇川》项目搭建过程与内容交付说明',
  subject: '黄河流域候鸟生息图景交互地图团队交接文档',
  description: '项目搭建过程、网页板块、交互契约、数据架构、运行与维护说明',
  styles: {
    default: { document: { run: { font: FONT, size: 21, color: COLORS.ink }, paragraph: { spacing: { line: 310 } } } },
    title: { run: { font: SERIF, color: COLORS.teal, bold: true } },
    heading1: { run: { font: SERIF, color: COLORS.teal, bold: true } },
    heading2: { run: { font: SERIF, color: COLORS.rust, bold: true } },
  },
  sections: [{
    properties: { page: { margin: { top: 780, right: 980, bottom: 780, left: 980 } } },
    footers: { default: new Footer({ children: [richPara([
      run('千翎汇川 · 项目搭建过程与内容交付说明　|　', { size: 16, color: COLORS.muted }),
      run('第 ', { size: 16, color: COLORS.muted }),
      PageNumber.CURRENT,
      run(' 页', { size: 16, color: COLORS.muted }),
    ], { alignment: AlignmentType.CENTER, after: 0 })] }) },
    children,
  }],
})

await writeFile(OUT, await docx.Packer.toBuffer(doc))
console.log(OUT)
