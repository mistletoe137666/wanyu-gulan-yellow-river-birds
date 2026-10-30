import docx from 'file:///C:/Users/rzj/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/docx/dist/index.cjs'
const {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} = docx
import { writeFile } from 'node:fs/promises'

const out = 'C:/Users/rzj/Desktop/候鸟地图cg/千翎汇川_10分钟展示文稿.docx'
const navy = '1F3B3D'
const rust = 'B65F43'
const paper = 'F4F1E8'

const para = (text = '', options = {}) => new Paragraph({
  style: options.style,
  alignment: options.alignment,
  spacing: { after: options.after ?? 120, line: 300 },
  children: [new TextRun({ text, bold: options.bold, color: options.color, size: options.size ?? 22, font: 'Microsoft YaHei' })],
})
const heading = (text, level = HeadingLevel.HEADING_1) => new Paragraph({
  heading: level,
  spacing: { before: 220, after: 100 },
  children: [new TextRun({ text, bold: true, color: navy, font: 'Microsoft YaHei' })],
})
const cell = (text, header = false) => new TableCell({
  width: { size: header ? 1900 : 7800, type: WidthType.DXA },
  shading: header ? { fill: navy, type: ShadingType.CLEAR } : { fill: 'FBF9F2', type: ShadingType.CLEAR },
  margins: { top: 100, bottom: 100, left: 130, right: 130 },
  children: [new Paragraph({ spacing: { after: 0, line: 260 }, children: [new TextRun({ text, bold: header, color: header ? 'FFFFFF' : '263D3E', size: 20, font: 'Microsoft YaHei' })] })],
})
const row = (time, action, script) => new TableRow({ children: [cell(time, true), cell(`${action}\n\n口播：${script}`)] })

const doc = new Document({
  creator: '千翎汇川项目组',
  title: '《千翎汇川》10分钟展示文稿',
  description: '黄河流域候鸟生息图景交互地图展示提纲与口播稿',
  styles: { default: { document: { run: { font: 'Microsoft YaHei', size: 22, color: '263D3E' }, paragraph: { spacing: { line: 300 } } } } },
  sections: [{
    properties: { page: { margin: { top: 900, right: 950, bottom: 900, left: 950 } } },
    children: [
      new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 80 }, children: [new TextRun({ text: '《千翎汇川》', bold: true, color: rust, size: 38, font: 'Microsoft YaHei' })] }),
      new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 260 }, children: [new TextRun({ text: '10 分钟现场展示文稿 · 黄河流域候鸟生息图景', color: navy, size: 25, font: 'Microsoft YaHei' })] }),
      para('展示网址： http://127.0.0.1:4173/　｜　建议视窗：桌面端 1440 × 1000　｜　总时长：约 10 分钟', { color: rust, size: 19, after: 180 }),
      para('使用说明：现场先进入首页，点击欢迎页的“进入”按钮。以下时间为建议节奏，可根据评委提问在“栖息地”和“迁徙模拟”之间增减 30–60 秒。', { color: '5B6C6C', size: 19, after: 220 }),
      heading('开场引入（可直接口播，约 1 分钟）', HeadingLevel.HEADING_1),
      para('一条河流，如何被一群鸟记住？它们记住的不是地图上的一条蓝线，而是源区的高原、河套的浅水、三角洲的潮滩，以及每年在这些地方准时发生的停歇、补给和繁殖。候鸟迁徙看似发生在天空，实际上始终与地面相连：水体决定能否停下来，湿地决定能否获得食物，季节决定何时出发。我们希望把这种“空中的移动”和“地上的生境”放在同一个观看框架里，于是做了《千翎汇川》。', { after: 120 }),
      para('今天我不会把它当作一张需要逐层解释的数据库来展示，而是带大家走一遍候鸟的阅读路径：先从黄河流域的整体关系出发，再进入一个个湿地节点，接着观察多个物种如何共享这条生态廊道，最后沿着二十四节气，跟随一只候鸟完成一次年度迁徙。', { after: 220 }),
      heading('一、展示主线', HeadingLevel.HEADING_1),
      para('本次展示不逐项介绍按钮，而是围绕一条清晰的观看路径展开：先看黄河流域整体，再看栖息地节点，随后进入候鸟物种与群像迁徙，最后用东方白鹳或大鸨的迁徙模拟说明“空间—物种—时间”如何联动。核心句是：这不是一张静态分布图，而是一条可以沿着黄河、跟随候鸟和节气共同阅读的生态地图。', { after: 180 }),
      heading('二、分段操作与口播', HeadingLevel.HEADING_1),
      new Table({
        width: { size: 9700, type: WidthType.DXA },
        columnWidths: [1900, 7800],
        borders: { top: { style: BorderStyle.SINGLE, size: 4, color: 'C8D1C8' }, bottom: { style: BorderStyle.SINGLE, size: 4, color: 'C8D1C8' }, insideHorizontal: { style: BorderStyle.SINGLE, size: 2, color: 'D9DED7' }, insideVertical: { style: BorderStyle.SINGLE, size: 2, color: 'D9DED7' }, left: { style: BorderStyle.SINGLE, size: 4, color: 'C8D1C8' }, right: { style: BorderStyle.SINGLE, size: 4, color: 'C8D1C8' } },
        rows: [
          new TableRow({ children: [cell('时间', true), cell('展示动作与口播', true)] }),
          row('0:00–1:00\n开场', '停留在首页全流域视图。指向标题、一河·三视角·二十四节气、比例尺和指北针。', '大家好，我展示的是《千翎汇川》。我们以黄河作为生态廊道，把候鸟、栖息地和季节变化放进同一张可探索的地图。这里的“一河”，是黄河流域；“三视角”，对应候鸟、栖息地和迁徙；“二十四节气”，是贯穿全年叙事的时间坐标。地图保持北向上，并配有比例尺和指北针，使每一次观察都回到真实的地理关系中。'),
          row('1:00–2:30\n读图', '从地图中央扫过五个自然地理单元、黄河干流和主要城市；展开或收起图例。', '底图不是装饰，而是阅读的第一层。青藏高原、黄土高原、宁夏平原、河套平原和黄河三角洲构成了流域内部不同的地貌背景；纹理和边界帮助我们快速区分空间单元，水系则把这些单元串成一条连续的生命廊道。图例只保留地图阅读所需要的内容，比例尺、指北针和边界共同保证空间判断的专业性。'),
          row('2:30–4:00\n栖息地', '点击左侧“栖息地”，选择一个地图上的湿地标记；展示名称注记和详情面板。', '第二步从范围进入节点。这里收录的是代表性栖息地数据，呈现候鸟迁徙链条中的停歇、补给和繁殖空间。点击一个点位，可以看到它的名称、水体分类和关联鸟类；地图上的注记经过分级显示，重点地点先被看见，放大后再展开更多信息。我们关注的不是孤立的湿地清单，而是节点之间形成的网络。'),
          row('4:00–5:30\n候鸟图鉴', '切换“候鸟”，滚动或点击一只鸟，展示物种卡片、拉丁名、保护信息和关联节点。', '第三步把空间节点交给物种来解释。项目以 62 种收录候鸟物种构成名录，并从中整理重点物种的迁徙档案。物种卡片同时保留中文名、拉丁名、类群和黄河关联节点，让“这是什么鸟”和“它在何处出现”可以在同一界面中互相验证。'),
          row('5:30–7:00\n群像迁徙', '进入“迁徙”，打开群像视角；拖动底部二十四节气时间轴，展示鸟群点位、路线生长和状态变化。', '群像视角把单个物种放回整体迁徙网络。二十四节气是共同时间源：拖动时间轴，鸟群的到达、停留和离开状态同步变化，沿黄节点也随之被重新组织。这里表达的是基于公开分布、物候和迁徙资料的概括性迁徙关系，不把它误说成每一只鸟的 GPS 航迹。'),
          row('7:00–9:00\n迁徙模拟', '进入“迁徙模拟”，默认东方白鹳；等待镜头从黄河流域平滑转入东亚，拖动节气轴，切换跟随/全景视角。', '最后进入个体叙事。以东方白鹳为例，地图从黄河研究区转向东亚迁徙舞台，默认定位到立春时的越冬区域。跟随视角让镜头随鸟移动，全景视角则允许观察完整路线。路线、节点、方向和第一人称叙述由同一条二十四节气时间轴驱动。这里的路线是代表性迁徙情景：它帮助我们理解迁徙过程与生境风险，但不冒充单只个体的连续追踪。'),
          row('9:00–10:00\n收束', '回到全流域或停在迁徙模拟的关键节点，指向图例、数据来源和时间轴。', '《千翎汇川》试图建立的是一种地图阅读方式：空间告诉我们候鸟经过哪里，物种告诉我们谁在使用这些空间，节气告诉我们这种关系何时发生。黄河因此不只是被描绘的一条河，而是一条连接地貌、水体、湿地和生命节律的生态轴线。谢谢大家。'),
        ],
      }),
      heading('三、设计解读补充（时间充裕时使用）', HeadingLevel.HEADING_1),
      para('从设计方法看，作品采用“底图—节点—物种—时间”四层结构。底图层提供地形、水系、自然地理单元、城市和空间参照；节点层把 34 处代表性栖息地放到黄河沿线；物种层连接 62 种收录候鸟与 24 种重点物种迁徙档案；时间层则用二十四节气把静态记录转化为可拖动、可比较的年度过程。四层并不是彼此独立的菜单，而是同一问题的四种观察尺度。', { after: 100 }),
      para('版式上，我们让地图承担主要视觉叙事，侧栏承担解释和筛选，底部时间轴承担节奏控制。地图采用低饱和的灰绿、青蓝和暖赭色，避免鲜艳色块抢走地理关系；五个自然地理单元加入轻量纹理，是为了让远距离观看仍能辨别区域，而不是增加装饰。宋体标题强调地域与文化气质，无衬线正文负责信息读取，形成“典藏地图 + 当代界面”的平衡。', { after: 100 }),
      para('交互设计遵循渐进展开原则。第一次进入时，评委可以只看流域全貌；点击候鸟或栖息地后，信息才逐步靠近；进入迁徙模拟后，镜头才从黄河研究区移动到东亚舞台。这样既保留整体地图的秩序，也让每一次点击都成为叙事上的“走近一步”，避免把所有信息同时压在屏幕上。', { after: 100 }),
      para('在数据表达上，我们有意区分“记录”“概括”和“推演”。正式底图用于空间参照，栖息地以代表性节点呈现，迁徙路线依据公开分布、物候和保护区资料进行概括；因此路线可以帮助观众理解迁徙方向和生境关系，但不被表述为某一只真实个体的连续 GPS 航迹。这种边界让作品既有叙事感染力，也保持地图作品应有的证据意识。', { after: 180 }),
      heading('四、完整收束稿（约 45 秒）', HeadingLevel.HEADING_1),
      para('如果把整件作品压缩成一句话，它讲的是：一条河流如何成为许多生命共同使用的时间空间。黄河从源区到三角洲，不只是地理上的上游和下游，也对应着不同的地貌、水体和候鸟行为。我们用三种视角把它拆开，用二十四节气把它重新连起来，让观众可以在同一张地图上完成“看见流域、找到节点、认识物种、理解迁徙”的连续体验。希望《千翎汇川》最终留下的，不只是某个点位或某条路线，而是对黄河生态廊道整体性的认识：保护候鸟，保护的也是它们在全年旅程中反复依赖的生境网络。', { after: 180 }),
      heading('五、现场备用话术', HeadingLevel.HEADING_1),
      para('被问到数据真实性：本项目区分正式底图、公开资料和项目派生表达；迁徙路线用于叙事和空间关系理解，不表述为单只个体 GPS 航迹。', { after: 90 }),
      para('被问到栖息地范围：栖息地以代表性节点呈现，不等同于完整湿地面积或法定边界；地图上的范围提示与节点信息分别承担不同阅读任务。', { after: 90 }),
      para('被问到为什么用二十四节气：节气是中国经验中的时间坐标，既能连接传统季候知识，也能让迁徙状态以连续、可操作的方式被观看。', { after: 90 }),
      para('被问到其他鸟类：群像页面提供 24 种重点物种的统一入口；当前完整的路线模拟以已接入物种为主，后续可按同一数据接口扩展。', { after: 180 }),
      heading('六、现场操作备忘', HeadingLevel.HEADING_1),
      para('1. 提前打开 http://127.0.0.1:4173/，确认服务正常；进入欢迎页后点击“进入”。\n2. 讲解地图时避免连续快速拖动，停留 2–3 秒让镜头和标签完成过渡。\n3. 迁徙模拟建议先展示默认立春，再拖到春分、立夏、霜降等节点，形成季节对照。\n4. 若评委追问来源，可展开左侧“地图数据来源”；若时间不足，优先保留开场、栖息地、群像和迁徙模拟四段。\n5. 本稿按桌面端界面编写，演示时使用鼠标和桌面宽屏。', { size: 19, after: 160 }),
      new Paragraph({ alignment: AlignmentType.RIGHT, spacing: { before: 220 }, children: [new TextRun({ text: '千翎汇川 · 黄河流域候鸟生息图景', italic: true, color: '71817C', size: 18, font: 'Microsoft YaHei' })] }),
    ],
  }],
})

await writeFile(out, await Packer.toBuffer(doc))
console.log(out)
