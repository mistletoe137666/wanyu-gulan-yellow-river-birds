from copy import deepcopy
from pathlib import Path

from docx import Document
from docx.enum.text import WD_COLOR_INDEX
from docx.oxml.ns import qn
from docx.shared import Pt, RGBColor


SOURCE = Path(r"C:\Users\rzj\Desktop\初(2).docx")
OUTPUT = Path(r"C:\Users\rzj\Desktop\候鸟地图cg\初(2)_红字修订版.docx")
RED = RGBColor(255, 0, 0)


def black(text):
    return text, False


def red(text):
    return text, True


REVISIONS = {
    1: [
        black("画面："),
        red(
            "东亚迁飞背景与黄河流域全景叠合，候鸟迁徙线跨越山地、平原与海岸后落向黄河湿地；"
            "主标题《千翎汇川・黄河流域候鸟生息图景》，副标题“随候鸟跨越山海，在黄河湿地遇见中国”"
        ),
    ],
    2: [
        black("定位 ——"),
        red(
            '"以黄河全流域为地理骨架、以湿地为生态节点、以候鸟为叙事主体、'
            '以二十四节气为时间坐标的交互式数字地图"'
        ),
    ],
    4: [
        black("第 2 页・设计背景"),
        red("（50 秒）—— 黄河湿地承接跨越山海的迁徙"),
    ],
    6: [
        black("画面："),
        red(
            "用“东亚迁飞背景—黄河流域—沿线湿地节点”的空间关系图，不直接放成品主界面；"
            "突出候鸟跨越山地、河流与海岸后在中国湿地停歇。"
        ),
    ],
    8: [
        black("  1. 黄河流域是东亚 - 澳大利西亚候鸟迁徙通道的重要驿站，"),
        red(
            "黄河沿线湿地分别承担繁殖、停歇、补给和越冬等生态功能，"
            "共同组成相互衔接的生境链。"
        ),
    ],
    9: [
        red(
            "  2. 许多公开产品侧重观测点查询、物种分布或单条轨迹展示，时间、地点与物种常需分别查看，"
            "较难从黄河流域尺度理解多个湿地节点和候鸟群体的年度时空关系。"
        ),
    ],
    10: [
        red(
            "  3. 作品不直接承担保护决策，而是让观众看见候鸟在不同节气如何利用不同湿地，"
            "从而理解完整生境链对迁徙的重要性，为保护认知和科普传播提供可视化载体。"
        ),
    ],
    11: [
        black('- 落点：所以我们要做一张 "可交互、可按时间拖动、可多视角切换" 的地图'),
        red(
            "，让观众看见候鸟何时到达、在哪里停歇，以及不同湿地如何共同承接一次跨越山海的迁徙。"
        ),
    ],
    16: [
        black("-把候鸟迁徙拆成三个维度："),
        red(
            "空间上整理 34 个代表性栖息地与迁飞关联节点，其中 18 个位于流域内或与流域直接关联，"
            "16 个用于外围迁飞背景；物种上收录 62 种候鸟档案，其中 24 种进入节气群像统计；"
            "时间上采用二十四节气，并为东方白鹳和大鸨建立 2 种完整个体年度旅程。"
        ),
    ],
    18: [
        black('- 这页是全 PPT 的 "地图"，后面第 5、6'),
        red("、7"),
        black(" 页都是在展开这个立方体的不同面"),
    ],
    20: [
        black(" 第 4 页・整体设计方法"),
        red("（50 秒）—— 从 GIS 空间处理到节气交互叙事"),
    ],
    22: [
        black("-画面："),
        red(
            "五步流程图：地理问题界定 → 多源数据汇集 → ArcGIS 空间处理与专题制图 → "
            "物种—湿地—节气关系建模 → 交互地图表达与证据校核"
        ),
    ],
    23: [red("地理研究与制图层")],
    24: [
        black("-话术："),
        red(
            '“我们先在 ArcMap 中组织黄河流域边界、DEM、水系、湿地栅格和节点数据，完成坐标系统统一、'
            '流域裁剪、河网分级、DEM 重采样、地形晕渲、等高线生成、湿地叠置和图层核查；再将鸟种、湿地、'
            '保护等级和季节字段标准化，把月份与物候窗口映射到二十四节气。最后把 GIS 成果轻量化为 GeoJSON '
            '和栅格图层，接入网页实现查询、时间轴和迁徙动画。脚本主要承担批量转换与交互实现，核心地理关系以 '
            'GIS 处理、资料整理和人工核验为基础。”'
        ),
    ],
    26: [
        black(" 第 5 页・"),
        red("物种层：62 种候鸟图鉴与湿地关联"),
        black("（50 秒）"),
    ],
    27: [
        black("画面："),
        red(
            "候鸟图鉴、代表性物种卡片与地图关联状态；点击鸟种后，高亮项目资料中与该物种关联的湿地节点和连接关系。"
        ),
    ],
    28: [
        black("页面内容：本项目收录"),
        red(
            " 62 种候鸟档案，统一整理中文名、拉丁学名、类群、保护等级、居留型、物种介绍和湿地关联字段。"
            "其中 24 种迁徙鸟类进入节气群像统计"
        ),
        black("。点击对应鸟类卡片，地图将高亮"),
        red("项目资料中与该物种关联的湿地节点；这些关联不等同于完整活动范围或法定分布边界。"),
    ],
    33: [
        black("- 画面：黄河流域底图，"),
        red(
            "叠加 34 个代表性栖息地与迁飞关联节点，用不同符号区分流域内节点和外围迁飞背景节点"
        ),
        black("，支持点击湿地弹出信息面板 - "),
    ],
    34: [
        black("页面内容：空间维度"),
        red(
            "整理 34 个代表性栖息地与迁飞关联节点，其中 18 个位于流域内或与流域直接关联，"
            "16 个用于说明外围迁飞联系。"
        ),
        black("点击湿地点位，可查看该湿地的基础概况、"),
        red("项目资料中记录的候鸟种类"),
        black("以及重点鸟类的栖息信息。"),
    ],
    37: [
        black("- 画面："),
        red(
            "二十四节气时间轴贯穿两个尺度——黄河流域的群像迁徙与东亚尺度的个体年度旅程。"
            "页面内容：群像模块纳入 24 种迁徙鸟类，按节气显示到达、停留、离开及流域外状态；"
            "个体模块完整接入东方白鹳和大鸨两种代表性年度旅程，显示繁殖地、停歇地、迁徙通道和越冬地。"
            "不能暗示 24 种鸟都具有完整 GPS 轨迹。"
        ),
    ],
    40: [
        black(" 第 8页・创新与设计价值"),
        red("（45 秒）—— 突出可验证的核心方法"),
    ],
    43: [
        black('左栏 "创新"'),
        red("（暂定，答辩前继续打磨）"),
        black("："),
    ],
    44: [
        red(
            "节气索引：把二十四节气从文化装饰转化为可计算的地理时间索引，驱动候鸟状态、湿地节点和迁徙阶段同步变化。"
        )
    ],
    45: [
        red(
            "同轴双尺度：同一条时间轴连接黄河流域群像和东亚个体旅程，使观众可以在整体生态网络与一只鸟的年度故事之间切换。"
        )
    ],
    46: [
        red(
            "群像与个体双层叙事：24 种迁徙鸟类解释系统关系，东方白鹳和大鸨提供具体的迁徙视角。"
        )
    ],
    47: [
        black('  - 右栏 "价值"：'),
        red(
            "① 生态认知——让观众理解迁徙依赖完整的生境链 "
            "② 科学传播——把分散的空间、物种与物候资料组织成可探索的地图 "
            "③ 扩展基础——为后续接入长期监测或真实追踪数据保留接口"
        ),
    ],
    48: [
        black("- **提醒**："),
        red(
            '对比时不要说“已有迁徙地图都是静态的”。建议表述为：“本作品以黄河湿地网络为对象，'
            '用二十四节气统一组织多物种群像和个体年度旅程，并让两个空间尺度共享同一套时间逻辑。”'
        ),
    ],
    52: [
        black("- 画面："),
        red(
            "东亚迁徙路径从山地、平原和海岸逐渐汇向黄河流域，最后停在作品全景与赛事主题“跨越山海，遇见中国”；"
            "不建议完整播放宣传片，以免结尾失去口播焦点。"
        ),
    ],
    53: [
        black("- 话术："),
        red(
            '“候鸟跨越山海，沿着季节抵达中国；黄河沿线湿地，以一处处可以停落的生境承接它们的旅程。'
            '《千翎汇川》以黄河为轴，把分散的节点、物种和节气重新连成一幅时空图景。'
            '我们希望观众由一次迁徙，看见中国湿地之间的联系，也理解完整生境链对候鸟生存的意义。谢谢各位老师。”'
        ),
    ],
}


def first_run_properties(paragraph):
    for run in paragraph.runs:
        if run.text.strip():
            return deepcopy(run._r.rPr) if run._r.rPr is not None else None
    for run in paragraph.runs:
        if run.text:
            return deepcopy(run._r.rPr) if run._r.rPr is not None else None
    return None


def clear_runs(paragraph):
    for run in list(paragraph.runs):
        paragraph._p.remove(run._r)


def add_segment(paragraph, text, is_red, base_rpr):
    run = paragraph.add_run(text)
    if base_rpr is not None:
        if run._r.rPr is not None:
            run._r.remove(run._r.rPr)
        run._r.insert(0, deepcopy(base_rpr))
    if is_red:
        run.font.color.rgb = RED
    return run


def replace_with_segments(paragraph, segments):
    base_rpr = first_run_properties(paragraph)
    clear_runs(paragraph)
    for text, is_red in segments:
        add_segment(paragraph, text, is_red, base_rpr)


def add_red_paragraph(document, text, *, bold=False, size=10, highlight=None):
    paragraph = document.add_paragraph()
    paragraph.paragraph_format.space_before = Pt(0)
    paragraph.paragraph_format.space_after = Pt(0)
    run = paragraph.add_run(text)
    run.font.color.rgb = RED
    run.bold = bold
    run.font.size = Pt(size)
    run.font.name = "SimSun"
    run._element.get_or_add_rPr().rFonts.set(qn("w:eastAsia"), "宋体")
    if highlight is not None:
        run.font.highlight_color = highlight
    return paragraph


def main():
    if not SOURCE.exists():
        raise FileNotFoundError(SOURCE)

    document = Document(SOURCE)
    for index, segments in REVISIONS.items():
        if index >= len(document.paragraphs):
            raise IndexError(f"Paragraph {index} is missing")
        replace_with_segments(document.paragraphs[index], segments)

    add_red_paragraph(
        document,
        "附：答辩数字口径（新增，不作为第 10 页）",
        bold=True,
        size=11,
        highlight=WD_COLOR_INDEX.YELLOW,
    )
    add_red_paragraph(
        document,
        "候鸟图鉴 62 种；重点迁徙群像 24 种（源资料共 28 种，其中 4 种留居型不进入迁徙统计）；"
        "栖息地与迁飞关联节点 34 个（流域内或直接关联 18 个，外围背景 16 个）；"
        "完整个体年度旅程 2 种（东方白鹳、大鸨）；时间维度为 24 个节气。",
        size=9.5,
    )
    add_red_paragraph(
        document,
        "口径提醒：代表性节点不等于法定湿地边界；群像位置、个体叙事路线不等于单鸟连续 GPS 轨迹。",
        size=9.5,
    )

    document.save(OUTPUT)
    print(OUTPUT)


if __name__ == "__main__":
    main()
