from pathlib import Path
from shutil import copy2

from docx import Document
from docx.enum.text import WD_COLOR_INDEX, WD_LINE_SPACING
from docx.oxml.ns import qn
from docx.shared import Pt, RGBColor


SOURCE = Path(r"C:\Users\rzj\Desktop\初(2).docx")
OUTPUT = Path(r"C:\Users\rzj\Desktop\候鸟地图cg\初(2)_红字修订版.docx")
RED = RGBColor(255, 0, 0)


REPLACEMENTS = {
    1: "画面：东亚迁飞背景与黄河流域全景叠合，候鸟迁徙线由山地、平原和海岸落向黄河湿地；主标题《千翎汇川・黄河流域候鸟生息图景》，副标题“随候鸟跨越山海，在黄河湿地遇见中国”。",
    2: "定位——这是一张以黄河全流域为地理骨架、以湿地为生态节点、以候鸟为叙事主体、以二十四节气为时间坐标的交互式数字地图。",
    4: "第 2 页・设计背景（50 秒）—— 黄河湿地承接跨越山海的迁徙",
    6: "画面：不直接放成品主界面。建议用“东亚迁飞背景—黄河流域—沿线湿地节点”的空间关系图，突出候鸟跨越山地、河流与海岸后在中国湿地停歇。",
    7: "逻辑：",
    8: "1. 许多候鸟沿跨境迁飞通道往返于中国与周边地区。黄河从源区高原延伸至河口三角洲，沿线湿地分别承担繁殖、停歇、补给和越冬等生态角色，是我国北方候鸟迁徙网络中的重要节点。",
    9: "2. 许多公开产品侧重观测点查询、物种分布或单条轨迹展示，地点、物种和季节往往需要分别阅读，较难从黄河流域尺度理解多个湿地节点与多种候鸟之间的年度时空关系。不要使用“已有迁徙地图都是静态的”这一绝对判断。",
    10: "3. 候鸟迁徙依赖一条由繁殖地、停歇地和越冬地共同维系的生境链。作品的主要目的不是直接进行保护决策，而是让公众看见这条生境链及其时间变化，为候鸟保护认知和科学传播提供可视化载体。",
    11: "落点：我们试图回答——如何让观众在一张地图上看见候鸟何时到达、在哪里停歇，以及不同湿地如何共同承接一次跨越山海的迁徙？",
    13: "第 3 页・核心设计理念（35 秒）—— 建立空间 × 物种 × 时间的关系框架",
    15: "画面：建议采用三层关系图或三条相交坐标轴，不使用泛化的三维立方体。三个维度分别为：空间（湿地与迁飞节点）× 物种（鸟种）× 时间（二十四节气）。",
    16: "数据骨架：空间维度整理 34 个代表性栖息地与迁飞关联节点，其中 18 个位于流域内或与流域直接关联，16 个用于外围迁飞背景；物种维度收录 62 种候鸟档案，其中 24 种进入节气群像统计；时间维度采用二十四节气，并为东方白鹳和大鸨建立 2 种完整个体年度旅程。",
    17: "三个维度不是彼此独立的菜单。观众选择鸟种，可以看到关联湿地；切换节气，可以看到群像状态和迁徙阶段同步变化；进入个体旅程后，同一时间轴继续驱动东亚尺度的路线叙事。",
    18: "这页是全 PPT 的关系总图，后面第 5、6、7 页分别展开空间层、物种层和时间层。",
    20: "第 4 页・整体设计方法（50 秒）—— 从 GIS 空间建模到节气交互叙事",
    22: "画面：五步流程图——地理问题界定 → 多源数据汇集 → ArcGIS 空间处理与专题制图 → 物种—湿地—节气关系建模 → 交互地图表达与证据校核。",
    23: "地理研究与制图层：在 ArcMap 中组织黄河流域边界、DEM、水系、湿地栅格和节点数据，完成坐标系统统一、流域裁剪、河网分级、DEM 重采样、地形晕渲、等高线生成、湿地叠置和图层核查。",
    24: "话术：我们先利用 ArcMap 建立黄河流域的空间图层体系，再将鸟种、湿地、保护等级和季节字段标准化，并把月份与物候窗口映射到二十四节气；最后将 GIS 成果轻量化为 GeoJSON 和栅格图层，接入网页实现多视角查询、时间轴和迁徙动画。脚本主要承担批量转换与交互实现，核心地理关系仍以 GIS 处理、文献资料和人工核验为基础。",
    26: "第 5 页・空间层：黄河地理骨架与湿地节点（45 秒）",
    27: "画面：黄河全流域地形、水系和地理单元作为空间骨架，叠加 34 个代表性栖息地与迁飞关联节点；用不同符号或标签区分流域内节点与外围迁飞背景节点，不使用“点位大小对应观测数量”的表述。",
    28: "页面内容：项目共整理 34 个代表性栖息地与迁飞关联节点，其中 18 个位于流域内或与流域直接关联，16 个用于解释流域外迁飞联系。观众可以从源区、上游、河套、中下游一直阅读到河口，并点击节点查看湿地类型、保护属性、生态角色和关联候鸟。",
    29: "这一页展开空间维度，说明黄河不是迁徙路线的背景线，而是一条连接不同地貌、生境和停歇节点的生态轴线。",
    32: "第 6 页・物种层：62 种候鸟图鉴与湿地关联（40 秒）",
    33: "画面：候鸟图鉴、代表性物种卡片与地图关联状态。点击鸟种后，高亮项目资料中与该物种关联的湿地节点和连接关系；不要将关联节点表述为完整活动范围或法定分布边界。",
    34: "页面内容：项目收录 62 种候鸟档案，统一整理中文名、拉丁学名、类群、保护等级、居留型、物种介绍和湿地关联字段。其中 24 种迁徙鸟类进入群像统计。物种图鉴用于回答“谁在使用这些湿地”，并支持从鸟种反向进入对应的空间节点。",
    35: "这一页展开物种维度，使观众从识别一只鸟进一步理解它与黄河湿地网络之间的联系。",
    36: "第 7 页・时间层：二十四节气驱动的群像与个体迁徙（100 秒）",
    37: "画面：二十四节气时间轴贯穿两个尺度——黄河流域的群像迁徙与东亚尺度的个体年度旅程。\n页面内容：群像模块纳入 24 种迁徙鸟类，按节气显示到达、停留、离开及流域外状态，并可展开 24 × 24 节气图谱；个体模块完整接入东方白鹳和大鸨两种代表性年度旅程，显示繁殖地、停歇地、迁徙通道和越冬地。不能暗示 24 种鸟都具有完整 GPS 轨迹。",
    38: "这一页展开时间维度。二十四节气既是文化物候语言，也是群像与个体模式共用的可计算时间索引，使鸟种状态、湿地节点、路线进度和叙事内容同步更新。",
    40: "第 8 页・创新与设计价值（45 秒）—— 突出可被验证的核心方法",
    42: "画面：以二十四节气时间轴为中心，上方连接黄河流域的 24 种候鸟群像，下方连接东方白鹳与大鸨的东亚个体旅程，形成“同一时间轴、两个空间尺度”的视觉结构。",
    43: "暂定核心创新：",
    44: "• 节气索引：把二十四节气从文化装饰转化为可计算的地理时间索引，驱动候鸟状态、湿地节点和迁徙阶段同步变化。",
    45: "• 同轴双尺度：同一条时间轴连接黄河流域群像和东亚个体旅程，使观众可以在整体生态网络与一只鸟的年度故事之间切换。",
    46: "• 群像与个体双层叙事：24 种迁徙鸟类解释系统关系，东方白鹳和大鸨提供具体的迁徙视角；同时通过来源台账区分正式数据、代表性节点、派生路线和叙事表达。",
    47: "设计价值：① 生态认知——让观众理解迁徙依赖完整的生境链；② 科学传播——把分散的空间、物种与物候资料组织成可探索的地图；③ 扩展基础——为后续接入长期监测、真实追踪或保护评估数据保留接口。当前作品不应表述为直接的湿地管护决策工具。",
    48: "对比表达：不要说“现有迁徙地图都是静态的”。建议表述为“本作品的差异在于以黄河湿地网络为对象，用二十四节气统一组织多物种群像和个体年度旅程，并让两个尺度共享同一套时间逻辑”。",
    50: "第 9 页・总结收束（25 秒）—— 回到跨越山海与完整生境链",
    52: "画面：东亚迁徙路径从山地、平原和海岸逐渐汇向黄河流域，最后停在作品全景与赛事主题“跨越山海，遇见中国”。不建议播放内容过多的完整宣传片，以免结尾失去口播焦点。",
    53: "话术：候鸟跨越山海，沿着季节抵达中国；黄河沿线湿地，以一处处可以停落的生境承接它们的旅程。《千翎汇川》以黄河为轴，把分散的节点、物种和节气重新连成一幅时空图景。我们希望观众由一次迁徙，看见中国湿地之间的联系，也理解一条完整生境链对候鸟生存的意义。谢谢各位老师。",
}


def first_run_properties(paragraph):
    for run in paragraph.runs:
        if run.text:
            return {
                "name": run.font.name,
                "size": run.font.size,
                "bold": run.bold,
                "italic": run.italic,
                "highlight": run.font.highlight_color,
            }
    return {"name": None, "size": None, "bold": None, "italic": None, "highlight": None}


def clear_runs(paragraph):
    for run in list(paragraph.runs):
        paragraph._p.remove(run._r)


def format_red_run(run, props=None, *, bold=None, size=None, highlight=None):
    props = props or {}
    run.font.color.rgb = RED
    run.font.name = props.get("name") or "SimSun"
    run._element.get_or_add_rPr().rFonts.set(qn("w:eastAsia"), "宋体")
    if props.get("size") is not None:
        run.font.size = props["size"]
    if size is not None:
        run.font.size = Pt(size)
    if bold is not None:
        run.bold = bold
    elif props.get("bold") is not None:
        run.bold = props["bold"]
    if props.get("italic") is not None:
        run.italic = props["italic"]
    selected_highlight = highlight if highlight is not None else props.get("highlight")
    if selected_highlight is not None:
        run.font.highlight_color = selected_highlight


def replace_paragraph(paragraph, text):
    props = first_run_properties(paragraph)
    clear_runs(paragraph)
    parts = text.split("\n")
    for index, part in enumerate(parts):
        if index:
            paragraph.add_run().add_break()
        run = paragraph.add_run(part)
        format_red_run(run, props)


def add_red_paragraph(document, text, *, bold=False, size=None, highlight=None):
    paragraph = document.add_paragraph()
    paragraph.paragraph_format.space_before = Pt(0)
    paragraph.paragraph_format.space_after = Pt(0)
    paragraph.paragraph_format.line_spacing = 1.0
    run = paragraph.add_run(text)
    format_red_run(run, bold=bold, size=size, highlight=highlight)
    return paragraph


def main():
    if not SOURCE.exists():
        raise FileNotFoundError(SOURCE)

    copy2(SOURCE, OUTPUT)
    document = Document(OUTPUT)

    for index, replacement in REPLACEMENTS.items():
        if index >= len(document.paragraphs):
            raise IndexError(f"Paragraph {index} is missing")
        replace_paragraph(document.paragraphs[index], replacement)

    # Keep the source's visual separators, but prevent empty paragraphs from
    # pushing the short Q&A appendix onto an otherwise blank fourth page.
    for paragraph in document.paragraphs:
        if not paragraph.text.strip():
            paragraph.paragraph_format.space_before = Pt(0)
            paragraph.paragraph_format.space_after = Pt(0)
            paragraph.paragraph_format.line_spacing_rule = WD_LINE_SPACING.EXACTLY
            paragraph.paragraph_format.line_spacing = Pt(6)

    add_red_paragraph(
        document,
        "附：统一数字口径（答辩备忘，不作为第 10 页）",
        bold=True,
        size=12,
        highlight=WD_COLOR_INDEX.YELLOW,
    )
    notes = [
        "• 候鸟图鉴：62 种。",
        "• 重点迁徙群像：24 种；源资料共 28 种，其中 4 种留居型不进入迁徙统计。",
        "• 栖息地与迁飞关联节点：34 个，其中 18 个位于流域内或与流域直接关联，16 个作为外围迁飞背景。",
        "• 完整个体年度旅程：2 种，即东方白鹳和大鸨；东方白鹳包含 R1、R2、R3 三种代表性路线情景，大鸨使用自己的代表性路线。",
        "• 时间维度：24 个节气。",
        "• 口径风险：代表性节点≠法定湿地边界；群像位置、个体叙事路线≠单鸟连续 GPS 轨迹。",
    ]
    for note in notes:
        add_red_paragraph(document, note, size=9.5)

    document.save(OUTPUT)
    print(OUTPUT)


if __name__ == "__main__":
    main()
