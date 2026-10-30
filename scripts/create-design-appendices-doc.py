from __future__ import annotations

import importlib.util
import json
from collections import Counter
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
from docx import Document
from docx.enum.section import WD_ORIENT
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK, WD_LINE_SPACING
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor


ROOT = Path(r"C:\Users\rzj\Desktop\候鸟地图cg")
OUT = ROOT / "artifacts" / "千翎汇川_设计说明附录_提交版.docx"
DIAGRAM = ROOT / "artifacts" / "千翎汇川_整体设计方法体系.png"

TEAL = "222222"
TEAL_DARK = "222222"
RUST = "222222"
GOLD = "222222"
INK = "222222"
MUTED = "555555"
PAPER = "FFFFFF"
PALE = "FFFFFF"
PALE_GOLD = "FFFFFF"
LINE = "222222"
WHITE = "FFFFFF"

TERMS = [
    "立春", "雨水", "惊蛰", "春分", "清明", "谷雨",
    "立夏", "小满", "芒种", "夏至", "小暑", "大暑",
    "立秋", "处暑", "白露", "秋分", "寒露", "霜降",
    "立冬", "小雪", "大雪", "冬至", "小寒", "大寒",
]

STATE_LABELS = {
    "arrival": "到达",
    "stay": "停留",
    "departure": "离开",
    "absent": "流域外",
}

WATER_LABELS = {
    "lake": "湖泊",
    "river": "河流",
    "reservoir": "水库/坑塘",
    "marsh": "沼泽湿地",
    "coastal": "滨海湿地",
    "other": "其他水体",
}


def load_json(relative_path: str):
    return json.loads((ROOT / relative_path).read_text(encoding="utf-8"))


def load_source_rows():
    path = ROOT / "scripts" / "create-source-appendix-doc.py"
    spec = importlib.util.spec_from_file_location("source_appendix", path)
    module = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(module)
    return module.ROWS


def set_cell_shading(cell, fill: str):
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = tc_pr.find(qn("w:shd"))
    if shd is None:
        shd = OxmlElement("w:shd")
        tc_pr.append(shd)
    shd.set(qn("w:fill"), fill)


def set_cell_margins(cell, top=70, start=75, bottom=70, end=75):
    tc_pr = cell._tc.get_or_add_tcPr()
    tc_mar = tc_pr.first_child_found_in("w:tcMar")
    if tc_mar is None:
        tc_mar = OxmlElement("w:tcMar")
        tc_pr.append(tc_mar)
    for name, value in (("top", top), ("start", start), ("bottom", bottom), ("end", end)):
        node = tc_mar.find(qn(f"w:{name}"))
        if node is None:
            node = OxmlElement(f"w:{name}")
            tc_mar.append(node)
        node.set(qn("w:w"), str(value))
        node.set(qn("w:type"), "dxa")


def set_repeat_table_header(row):
    tr_pr = row._tr.get_or_add_trPr()
    tbl_header = OxmlElement("w:tblHeader")
    tbl_header.set(qn("w:val"), "true")
    tr_pr.append(tbl_header)


def prevent_row_split(row):
    tr_pr = row._tr.get_or_add_trPr()
    cant_split = OxmlElement("w:cantSplit")
    tr_pr.append(cant_split)


def set_cell_text(cell, text, *, size=8.0, bold=False, color=INK, align=None, italic=False):
    cell.text = ""
    lines = str(text if text is not None else "").split("\n")
    for idx, line in enumerate(lines):
        p = cell.paragraphs[0] if idx == 0 else cell.add_paragraph()
        p.paragraph_format.space_before = Pt(0)
        p.paragraph_format.space_after = Pt(0)
        p.paragraph_format.line_spacing = 1.0
        if align is not None:
            p.alignment = align
        run = p.add_run(line)
        run.font.name = "SimSun"
        run._element.rPr.rFonts.set(qn("w:eastAsia"), "SimSun")
        run.font.size = Pt(size)
        run.font.bold = bold
        run.font.italic = italic
        run.font.color.rgb = RGBColor.from_string(color)
    cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER


def set_table_borders(table, color=LINE, size="4"):
    tbl_pr = table._tbl.tblPr
    borders = tbl_pr.first_child_found_in("w:tblBorders")
    if borders is None:
        borders = OxmlElement("w:tblBorders")
        tbl_pr.append(borders)
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        node = borders.find(qn(f"w:{edge}"))
        if node is None:
            node = OxmlElement(f"w:{edge}")
            borders.append(node)
        node.set(qn("w:val"), "single")
        node.set(qn("w:sz"), size)
        node.set(qn("w:space"), "0")
        node.set(qn("w:color"), color)


def add_table(doc, headers, rows, widths, *, font_size=7.8, first_col_accent=False):
    table = doc.add_table(rows=1, cols=len(headers))
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False
    set_table_borders(table)
    header = table.rows[0]
    set_repeat_table_header(header)
    prevent_row_split(header)
    for i, (cell, label) in enumerate(zip(header.cells, headers)):
        cell.width = widths[i]
        set_cell_shading(cell, WHITE)
        set_cell_margins(cell, top=95, start=70, bottom=95, end=70)
        set_cell_text(
            cell,
            label,
            size=font_size + 0.3,
            bold=True,
            color=INK,
            align=WD_ALIGN_PARAGRAPH.CENTER,
        )
    for row_index, row_data in enumerate(rows):
        row = table.add_row()
        prevent_row_split(row)
        fill = WHITE
        for i, (cell, value) in enumerate(zip(row.cells, row_data)):
            cell.width = widths[i]
            set_cell_shading(cell, fill)
            set_cell_margins(cell)
            accent = first_col_accent and i == 0
            set_cell_text(
                cell,
                value,
                size=font_size,
                bold=accent,
                color=RUST if accent else INK,
                align=WD_ALIGN_PARAGRAPH.CENTER if i == 0 else WD_ALIGN_PARAGRAPH.LEFT,
            )
    return table


def add_page_number(paragraph):
    paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = paragraph.add_run("第 ")
    run.font.name = "SimSun"
    run.font.size = Pt(8)
    fld_char_1 = OxmlElement("w:fldChar")
    fld_char_1.set(qn("w:fldCharType"), "begin")
    instr_text = OxmlElement("w:instrText")
    instr_text.set(qn("xml:space"), "preserve")
    instr_text.text = " PAGE "
    fld_char_2 = OxmlElement("w:fldChar")
    fld_char_2.set(qn("w:fldCharType"), "end")
    run._r.append(fld_char_1)
    run._r.append(instr_text)
    run._r.append(fld_char_2)
    tail = paragraph.add_run(" 页")
    tail.font.name = "SimSun"
    tail.font.size = Pt(8)
    for item in paragraph.runs:
        item.font.color.rgb = RGBColor.from_string(MUTED)


def add_heading(doc, title: str, subtitle: str | None = None):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(3)
    p.paragraph_format.keep_with_next = True
    r = p.add_run(title)
    r.font.name = "STSong"
    r._element.rPr.rFonts.set(qn("w:eastAsia"), "STSong")
    r.font.size = Pt(18)
    r.font.bold = True
    r.font.color.rgb = RGBColor.from_string(TEAL)
    if subtitle:
        s = doc.add_paragraph()
        s.paragraph_format.space_after = Pt(8)
        s.paragraph_format.keep_with_next = True
        rr = s.add_run(subtitle)
        rr.font.name = "SimSun"
        rr._element.rPr.rFonts.set(qn("w:eastAsia"), "SimSun")
        rr.font.size = Pt(8.5)
        rr.font.color.rgb = RGBColor.from_string(RUST)
        rr.font.bold = True


def add_note(doc, label: str, text: str):
    p = doc.add_paragraph()
    p.paragraph_format.space_after = Pt(7)
    p.paragraph_format.line_spacing = 1.05
    r = p.add_run(label)
    r.font.bold = True
    r.font.color.rgb = RGBColor.from_string(RUST)
    p.add_run(text)
    for run in p.runs:
        run.font.name = "SimSun"
        run._element.rPr.rFonts.set(qn("w:eastAsia"), "SimSun")
        run.font.size = Pt(8.8)
        if not run.font.bold:
            run.font.color.rgb = RGBColor.from_string(INK)


def add_figure_page(doc, number: int, path: Path, title: str, note: str):
    doc.add_page_break()
    add_heading(doc, f"附录图 {number}  {title}", "PROJECT INTERFACE EVIDENCE · DESKTOP")
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_after = Pt(7)
    run = p.add_run()
    run.add_picture(str(path), width=Cm(25.8))
    caption = doc.add_paragraph()
    caption.alignment = WD_ALIGN_PARAGRAPH.CENTER
    caption.paragraph_format.space_after = Pt(0)
    rr = caption.add_run(note)
    rr.font.name = "Microsoft YaHei"
    rr._element.rPr.rFonts.set(qn("w:eastAsia"), "Microsoft YaHei")
    rr.font.size = Pt(8.5)
    rr.font.color.rgb = RGBColor.from_string(MUTED)


def create_method_diagram():
    width, height = 2400, 1700
    image = Image.new("RGB", (width, height), "white")
    draw = ImageDraw.Draw(image)
    font_path = Path(r"C:\Windows\Fonts\simfang.ttf")
    if not font_path.exists():
        font_path = Path(r"C:\Windows\Fonts\simsun.ttc")
    title_font = ImageFont.truetype(str(font_path), 58)
    mid_font = ImageFont.truetype(str(font_path), 40)
    item_font = ImageFont.truetype(str(font_path), 34)
    caption_font = ImageFont.truetype(str(font_path), 34)
    stroke = "#252525"

    def box(rect, text, font, radius=14, spacing=10):
        draw.rounded_rectangle(rect, radius=radius, outline=stroke, width=3, fill="white")
        x1, y1, x2, y2 = rect
        lines = text.split("\n")
        heights = [draw.textbbox((0, 0), line, font=font)[3] for line in lines]
        total = sum(heights) + spacing * (len(lines) - 1)
        y = y1 + (y2 - y1 - total) / 2
        for line, line_h in zip(lines, heights):
            bbox = draw.textbbox((0, 0), line, font=font)
            x = x1 + (x2 - x1 - (bbox[2] - bbox[0])) / 2
            draw.text((x, y), line, font=font, fill=stroke)
            y += line_h + spacing

    root = (80, 750, 370, 900)
    mids = [
        (600, 210, 1020, 355),
        (600, 695, 1020, 840),
        (600, 1180, 1020, 1325),
    ]
    leaves = [
        [(1180, 75, 2300, 190), (1180, 245, 2300, 360), (1180, 415, 2300, 530)],
        [(1180, 610, 2300, 725), (1180, 780, 2300, 895), (1180, 950, 2300, 1065)],
        [(1180, 1190, 2300, 1415)],
    ]
    box(root, "设计方法", title_font)
    mid_texts = ["地图与候鸟\n物种的结合", "地图与栖息地\n空间的结合", "地图、物种与\n时间节律的整合"]
    for rect, text in zip(mids, mid_texts):
        box(rect, text, mid_font)
    leaf_texts = [
        ["① 代表性候鸟与流域生态功能区的匹配", "② 候鸟生态习性与地图地理特征的匹配", "③ 物种图鉴切换与地图专题图层的联动"],
        ["① 栖息地内容与地图对应点位的匹配", "② 栖息地视觉风格与对应地形的匹配", "③ 栖息地显示层级与候鸟生态角色的匹配"],
        ["二十四节气同步候鸟点位、栖息地区域与迁徙路径，\n以迁徙活跃度及繁殖／越冬阶段控制视觉强调，\n并转化为年度迁徙节律统计"],
    ]
    for group_rects, group_texts in zip(leaves, leaf_texts):
        for rect, text in zip(group_rects, group_texts):
            box(rect, text, item_font)

    root_y = (root[1] + root[3]) // 2
    trunk_x = 470
    draw.line((root[2], root_y, trunk_x, root_y), fill=stroke, width=3)
    draw.line((trunk_x, (mids[0][1] + mids[0][3]) // 2, trunk_x, (mids[-1][1] + mids[-1][3]) // 2), fill=stroke, width=3)
    for mid_rect, group_rects in zip(mids, leaves):
        mid_y = (mid_rect[1] + mid_rect[3]) // 2
        draw.line((trunk_x, mid_y, mid_rect[0], mid_y), fill=stroke, width=3)
        branch_x = 1080
        draw.line((mid_rect[2], mid_y, branch_x, mid_y), fill=stroke, width=3)
        leaf_centers = [(rect[1] + rect[3]) // 2 for rect in group_rects]
        if len(leaf_centers) > 1:
            draw.line((branch_x, leaf_centers[0], branch_x, leaf_centers[-1]), fill=stroke, width=3)
        for rect, center_y in zip(group_rects, leaf_centers):
            draw.line((branch_x, center_y, rect[0], center_y), fill=stroke, width=3)

    caption = "图 1  整体设计方法体系"
    bbox = draw.textbbox((0, 0), caption, font=caption_font)
    draw.text(((width - (bbox[2] - bbox[0])) / 2, 1605), caption, font=caption_font, fill=stroke)
    DIAGRAM.parent.mkdir(parents=True, exist_ok=True)
    image.save(DIAGRAM, quality=95)


def compact_join(values, limit=5):
    values = [str(value) for value in values if value]
    if not values:
        return "—"
    if len(values) <= limit:
        return "、".join(values)
    return "、".join(values[:limit]) + f"等{len(values)}项"


def contiguous_phase_rows(species):
    terms = species["terms"]
    groups = []
    start = 0
    for i in range(1, len(terms) + 1):
        if i == len(terms) or terms[i]["phase"] != terms[start]["phase"]:
            chunk = terms[start:i]
            groups.append(
                [
                    species["name"],
                    f"{chunk[0]['term']}—{chunk[-1]['term']}" if len(chunk) > 1 else chunk[0]["term"],
                    chunk[0]["phaseLabel"],
                    compact_join([item["location"] for item in chunk], limit=4),
                    compact_join(sorted({item["direction"] for item in chunk}), limit=4),
                    compact_join([item["task"] for item in chunk], limit=3),
                    compact_join([item["risk"] for item in chunk], limit=3),
                ]
            )
            start = i
    return groups


def configure_document(doc):
    section = doc.sections[0]
    section.orientation = WD_ORIENT.LANDSCAPE
    section.page_width, section.page_height = section.page_height, section.page_width
    section.top_margin = Cm(1.25)
    section.bottom_margin = Cm(1.2)
    section.left_margin = Cm(1.25)
    section.right_margin = Cm(1.25)
    section.header_distance = Cm(0.55)
    section.footer_distance = Cm(0.55)

    normal = doc.styles["Normal"]
    normal.font.name = "SimSun"
    normal._element.rPr.rFonts.set(qn("w:eastAsia"), "SimSun")
    normal.font.size = Pt(9)
    normal.font.color.rgb = RGBColor.from_string(INK)

    header = section.header.paragraphs[0]
    header.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    hr = header.add_run("千翎汇川 · 设计说明附录 · 提交版")
    hr.font.name = "SimSun"
    hr._element.rPr.rFonts.set(qn("w:eastAsia"), "SimSun")
    hr.font.size = Pt(8)
    hr.font.color.rgb = RGBColor.from_string(MUTED)

    footer = section.footer.paragraphs[0]
    add_page_number(footer)


def build_title_page(doc):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(54)
    p.paragraph_format.space_after = Pt(10)
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = p.add_run("千 翎 汇 川")
    r.font.name = "STSong"
    r._element.rPr.rFonts.set(qn("w:eastAsia"), "STSong")
    r.font.size = Pt(31)
    r.font.bold = True
    r.font.color.rgb = RGBColor.from_string(TEAL_DARK)

    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_after = Pt(5)
    r = p.add_run("黄河流域候鸟生息图景")
    r.font.name = "STSong"
    r._element.rPr.rFonts.set(qn("w:eastAsia"), "STSong")
    r.font.size = Pt(21)
    r.font.bold = True
    r.font.color.rgb = RGBColor.from_string(RUST)

    line = doc.add_paragraph()
    line.alignment = WD_ALIGN_PARAGRAPH.CENTER
    line.paragraph_format.space_before = Pt(7)
    line.paragraph_format.space_after = Pt(12)
    rr = line.add_run("________________________________________")
    rr.font.size = Pt(9)
    rr.font.color.rgb = RGBColor.from_string(INK)

    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_after = Pt(22)
    r = p.add_run("设计说明附录")
    r.font.name = "STSong"
    r._element.rPr.rFonts.set(qn("w:eastAsia"), "STSong")
    r.font.size = Pt(24)
    r.font.bold = True
    r.font.color.rgb = RGBColor.from_string(INK)

    summary = doc.add_table(rows=1, cols=4)
    summary.alignment = WD_TABLE_ALIGNMENT.CENTER
    summary.autofit = False
    set_table_borders(summary, color=INK, size="6")
    values = [("34", "代表性湿地"), ("62", "鸟类档案"), ("24", "迁徙统计物种"), ("24", "节气时间点")]
    for idx, (value, label) in enumerate(values):
        cell = summary.rows[0].cells[idx]
        cell.width = Cm(5.2)
        set_cell_shading(cell, WHITE)
        set_cell_margins(cell, top=130, bottom=130)
        set_cell_text(cell, f"{value}\n{label}", size=10, bold=True, color=TEAL, align=WD_ALIGN_PARAGRAPH.CENTER)

    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_before = Pt(23)
    r = p.add_run("项目提交版 · 2026 年 8 月 31 日")
    r.font.name = "SimSun"
    r._element.rPr.rFonts.set(qn("w:eastAsia"), "SimSun")
    r.font.size = Pt(10)
    r.font.color.rgb = RGBColor.from_string(MUTED)


def build_overview(doc):
    doc.add_page_break()
    add_heading(doc, "附录编制说明", "APPENDIX GUIDE · SCOPE AND EVIDENCE")
    add_note(
        doc,
        "用途：",
        "本附录依据《千翎汇川》当前桌面端成品、项目内结构化数据和来源台账编制，用于补充设计说明中的数据、方法、视觉映射、交互和合规证据。参考文档仅用于学习附录的组织方式，未复制其项目内容。",
    )
    add_note(
        doc,
        "核心口径：",
        "网页地图统一以 WGS 84 / EPSG:4326 展示。34 个湿地为代表性节点，迁徙线路为公开研究约束下的概括性或代表性情景；两者均不等同于法定边界、实时监测结果或单只个体的连续 GPS 航迹。",
    )
    rows = [
        ["表 1", "数据来源与处理说明", "底图、专题数据、公开研究、处理方法与表达边界"],
        ["表 2", "代表性湿地与迁飞关联节点", "34 个节点的位置、水体类型、保护属性和鸟类信息"],
        ["表 3", "候鸟物种名录与素材状态", "62 条档案的分类、保护等级、关联节点和素材审核状态"],
        ["表 4", "重点迁徙物种与节气表达依据", "24 种迁徙鸟类的繁殖地、停歇地、越冬地和证据口径"],
        ["表 5", "二十四节气群像状态统计", "到达、停留、离开与流域外状态的逐节气汇总"],
        ["表 6", "个体迁徙模拟阶段", "东方白鹳与大鸨的年度阶段、代表位置、任务与风险"],
        ["表 7", "地理信息与视觉编码关系", "点、线、面、色彩、符号和时间轴的对应规则"],
        ["表 8", "主要交互与演示验证清单", "现场可操作功能及建议验证动作"],
        ["表 9", "原创、来源与科学表达边界", "提交时可直接用于答辩的合规说明"],
        ["图 1—6", "关键界面核验图", "欢迎页、栖息地、群像、图谱及两种个体迁徙场景"],
    ]
    add_table(doc, ["编号", "附录内容", "核验重点"], rows, [Cm(2.2), Cm(7.5), Cm(16.4)], font_size=9, first_col_accent=True)


def main():
    wetlands = load_json("src/data/wetlands.json")
    birds = load_json("src/data/birds.json")
    ensemble = load_json("src/data/migration-ensemble.json")
    research = load_json("src/data/migration-ensemble-research.json")
    journeys = load_json("src/data/migration-journeys.json")
    solar = load_json("src/data/solar-terms.json")

    doc = Document()
    configure_document(doc)
    create_method_diagram()
    build_title_page(doc)
    build_overview(doc)

    add_figure_page(doc, 1, DIAGRAM, "整体设计方法体系", "作品以候鸟物种、栖息地空间和二十四节气三条方法线索组织地图信息与交互。")

    doc.add_page_break()
    add_heading(doc, "附录表 1  数据来源与处理说明", "DATA PROVENANCE · PROCESSING · LIMITS")
    add_note(doc, "说明：", "数据按“来源—用途—处理—边界”记录。公开数据与项目派生结果分开表述，便于评审核查。")
    source_rows = load_source_rows()
    add_table(
        doc,
        ["序号", "数据类别", "来源 / 数据产品", "主要内容", "在作品中的用途与处理", "表达边界 / 备注"],
        source_rows,
        [Cm(1.0), Cm(2.2), Cm(5.0), Cm(4.1), Cm(7.2), Cm(6.5)],
        font_size=7.3,
        first_col_accent=True,
    )

    doc.add_page_break()
    add_heading(doc, "附录表 2  代表性湿地与迁飞关联节点", "34 HABITAT NODES · EPSG:4326")
    add_note(
        doc,
        "口径：",
        f"共 {wetlands['metadata']['counts']['total']} 个代表性点位，其中原始节点 {wetlands['metadata']['counts']['original']} 个、新增节点 {wetlands['metadata']['counts']['added']} 个；流域外节点只作为迁飞通道背景。",
    )
    wetland_rows = []
    for item in wetlands["wetlands"]:
        wetland_rows.append(
            [
                item["id"].upper(),
                item["name"],
                f"{item.get('province', '—')}\n{item.get('flowSegment', '—')}",
                f"{item['longitude']:.4f}\n{item['latitude']:.4f}",
                f"{WATER_LABELS.get(item.get('waterClass'), item.get('waterClass', '—'))}\n{item.get('type', '—')}",
                item.get("protection", "—"),
                item.get("totalBirds", "—"),
                compact_join(item.get("featuredSpecies", []), limit=5),
            ]
        )
    add_table(
        doc,
        ["编号", "节点名称", "省份 / 流域段", "经度 / 纬度", "水体与湿地类型", "保护属性", "鸟类记录", "代表物种"],
        wetland_rows,
        [Cm(1.2), Cm(4.2), Cm(2.4), Cm(2.6), Cm(4.1), Cm(4.2), Cm(3.8), Cm(3.7)],
        font_size=7.4,
        first_col_accent=True,
    )

    doc.add_page_break()
    add_heading(doc, "附录表 3  候鸟物种名录与素材状态", "62 SPECIES RECORDS · CATALOG AND ASSET REVIEW")
    add_note(
        doc,
        "说明：",
        "“重点叙事”表示进入项目主叙事物种集合；图像与音频状态来自项目数据字段。待复核素材在附录中如实保留状态，不将展陈素材单独用作空间分布证据。",
    )
    bird_rows = []
    for item in birds["catalog"]:
        audio = item.get("audio") or {}
        asset = item.get("imageReviewStatus", "—")
        asset_label = {
            "approved": "已审核",
            "needs-review": "待复核",
            "pending": "待补充",
        }.get(asset, asset)
        audio_label = "本地音频" if audio.get("status") == "local" else audio.get("status", "—")
        bird_rows.append(
            [
                item["id"],
                f"{item['name']}\n{item.get('latin', '—')}",
                item.get("group", "—"),
                f"{item.get('protection', '—')}\n{item.get('iucn', '—')}",
                item.get("residency", "—"),
                str(item.get("occurrenceCount", len(item.get("mappedWetlandIds", [])))),
                "重点叙事" if item.get("tier") == "primary" else "扩展档案",
                f"图像：{asset_label}\n声音：{audio_label}",
            ]
        )
    add_table(
        doc,
        ["物种编号", "中文名 / 拉丁名", "类群", "保护 / IUCN", "居留型", "关联节点数", "叙事层级", "素材状态"],
        bird_rows,
        [Cm(1.8), Cm(5.1), Cm(2.2), Cm(3.5), Cm(3.0), Cm(1.8), Cm(2.4), Cm(5.0)],
        font_size=7.35,
        first_col_accent=True,
    )

    doc.add_page_break()
    add_heading(doc, "附录表 4  重点迁徙物种与节气表达依据", "24 MIGRATORY SPECIES · PHENOLOGY EVIDENCE")
    add_note(
        doc,
        "选择规则：",
        "群像资料共 28 条，其中 4 种常驻鸟保留档案但不进入迁徙统计；本表列出其余 24 种。月份和季节窗口映射到相邻节气，仅用于叙事分期。",
    )
    research_by_id = {item["birdId"]: item for item in research["birds"]}
    migratory = [item for item in ensemble["birds"] if item.get("profile") != "resident"]
    migration_rows = []
    for item in migratory:
        detail = research_by_id[item["birdId"]]
        migration_rows.append(
            [
                item["birdId"],
                item["name"],
                detail.get("breedingArea", "—"),
                detail.get("stopoverArea", "—"),
                detail.get("winteringArea", "—"),
                detail.get("basinRole", "—"),
                detail.get("annualWindow", "—"),
                f"{detail.get('confidence', '—')}\n{detail.get('evidenceNote', '—')}",
            ]
        )
    add_table(
        doc,
        ["编号", "物种", "繁殖地", "黄河关联停歇地", "越冬地", "流域角色", "年度窗口", "证据说明"],
        migration_rows,
        [Cm(1.7), Cm(2.2), Cm(4.0), Cm(4.7), Cm(4.0), Cm(2.5), Cm(4.1), Cm(3.0)],
        font_size=7.2,
        first_col_accent=True,
    )

    doc.add_page_break()
    add_heading(doc, "附录表 5  二十四节气群像状态统计", "ARRIVAL · STAY · DEPARTURE · OUTSIDE BASIN")
    add_note(
        doc,
        "状态模型：",
        "到达、停留、离开和流域外四种状态由 24 种迁徙鸟类的季节窗口派生。统计用于驱动侧栏计数、地图节点和 24×24 图谱，不表示逐湿地精确日期。",
    )
    date_by_term = {item["term"]: item for item in solar["dates"]}
    term_rows = []
    for idx, term in enumerate(TERMS):
        counts = Counter(item["stateByTerm"][idx] for item in migratory)
        active_names = [item["name"] for item in migratory if item["stateByTerm"][idx] != "absent"]
        d = date_by_term.get(term, {})
        term_rows.append(
            [
                f"{idx + 1:02d}",
                term,
                f"{d.get('gregorian', '—')}\n{d.get('lunar', '—')}",
                str(counts.get("arrival", 0)),
                str(counts.get("stay", 0)),
                str(counts.get("departure", 0)),
                str(counts.get("absent", 0)),
                compact_join(active_names, limit=7),
            ]
        )
    add_table(
        doc,
        ["序号", "节气", "公历 / 农历", "到达", "停留", "离开", "流域外", "节气内代表物种"],
        term_rows,
        [Cm(1.2), Cm(2.0), Cm(3.3), Cm(1.5), Cm(1.5), Cm(1.5), Cm(1.8), Cm(13.3)],
        font_size=8.0,
        first_col_accent=True,
    )

    doc.add_page_break()
    add_heading(doc, "附录表 6  个体迁徙模拟阶段", "ORIENTAL STORK AND GREAT BUSTARD · REPRESENTATIVE JOURNEYS")
    add_note(doc, "说明：", journeys["metadata"]["disclaimer"])
    journey_rows = []
    for species in journeys["species"].values():
        journey_rows.extend(contiguous_phase_rows(species))
    add_table(
        doc,
        ["物种", "节气范围", "年度阶段", "代表位置", "方向", "主要生境任务", "代表性风险"],
        journey_rows,
        [Cm(2.4), Cm(2.7), Cm(3.0), Cm(5.3), Cm(2.3), Cm(5.0), Cm(5.5)],
        font_size=7.8,
        first_col_accent=True,
    )
    add_note(
        doc,
        "研究依据：",
        "东方白鹳参考 Shimazaki et al. (2004)、Fan et al. (2020)、Li et al. (2022)；大鸨参考 Kessler et al. (2013)、Wang et al. (2022)、Lu et al. (2021)。完整 DOI 见附录表 1。",
    )

    doc.add_page_break()
    add_heading(doc, "附录表 7  地理信息与视觉编码关系", "MAP VARIABLES · VISUAL VARIABLES · INTERACTION")
    encoding_rows = [
        ["黄河主干流", "线", "深青色连续线，较高层级", "建立全流域空间骨架，并与支流、水体区分"],
        ["流域边界", "线 / 面", "低对比虚线与淡色范围提示", "限定黄河研究区，不遮挡专题要素"],
        ["五类地理单元", "面 / 文字", "分区填色、纹理、大尺度地名", "解释青藏高原、黄土高原、宁夏平原、河套平原和黄河三角洲"],
        ["湿地分类", "栅格 / 面", "草本沼泽、河流、湖泊、水库、滨海湿地等分类色", "提供水体与生境背景；不替代法定湿地边界"],
        ["代表性湿地", "点", "水纹按钮、名称注记、选中描边", "从流域范围进入具体节点，打开节点详情"],
        ["候鸟物种", "图像 / 卡片", "透明标本图、中文名、拉丁名、保护标签", "承担识别与展陈；分布关系由结构化数据支持"],
        ["物种—湿地关系", "连接线", "选中物种后突出关联节点与连线", "表达物种共享栖息地网络，不表示飞行轨迹"],
        ["群像迁徙方向", "线 / 箭头", "锥形弧带、飞行标本和端点方向", "表达来向、去向和代表性迁徙关系"],
        ["群像节点数量", "点 / 数字", "节点鸟群与数字徽标", "显示当前节气关联到该节点的物种数量"],
        ["节气状态", "颜色 / 符号", "到达、停留、离开、流域外四状态编码", "同步驱动列表、地图、统计和 24×24 图谱"],
        ["个体年度旅程", "线 / 动画", "已飞路线、当前鸟标记、节气卡和跟随镜头", "说明代表性年度过程，不冒充连续 GPS 航迹"],
        ["空间参照", "比例尺 / 指北针 / 网格", "动态比例尺、北箭头、经纬网与范围标签", "确保地图始终可进行方向、距离和范围判断"],
    ]
    add_table(doc, ["信息对象", "几何 / 媒介", "视觉编码", "设计目的与表达边界"], encoding_rows, [Cm(4.0), Cm(3.5), Cm(7.7), Cm(11.2)], font_size=8.5, first_col_accent=True)

    doc.add_page_break()
    add_heading(doc, "附录表 8  主要交互与演示验证清单", "DESKTOP INTERACTION · DEMO CHECKLIST")
    interaction_rows = [
        ["01", "欢迎页", "点击任意键进入地图", "欢迎层关闭，焦点进入首个视角入口", "开场 10 秒"],
        ["02", "视角切换", "点击候鸟 / 栖息地 / 迁徙", "侧栏内容和地图专题层同步切换", "展示三视角"],
        ["03", "候鸟检索", "输入中文名或拉丁名", "物种卡列表实时缩小", "可选"],
        ["04", "候鸟筛选", "选择类群、保护级别或居留型", "筛选结果和数量同步更新", "可选"],
        ["05", "物种详情", "点击东方白鹳等物种卡", "关联湿地高亮、连接线出现、详情展开", "重点展示"],
        ["06", "物种与节点联动", "点击详情中的关联湿地", "跳转栖息地视角并打开节点详情", "体现双向阅读"],
        ["07", "湿地节点", "点击地图水纹标记或水体面", "显示位置、水体类型、保护属性和代表物种", "重点展示"],
        ["08", "湿地体检", "在已配置节点切换情景", "指标与代表性压力说明更新", "说明为情景表达"],
        ["09", "群像节气", "拖动底部 24 节气轴", "鸟群点位、迁徙线、列表和计数同步更新", "重点展示"],
        ["10", "迁徙总台", "打开 24 鸟迁徙总台", "同节气到达 / 离开 / 停留信息并列比较", "评委追问时"],
        ["11", "24×24 图谱", "展开迁徙图谱", "横向读取单鸟全年节律，纵向比较同节气群体状态", "方法亮点"],
        ["12", "个体迁徙", "切换为东方白鹳或大鸨", "路线、四类分区、叙事卡和节气位置重新加载", "重点展示"],
        ["13", "跟随 / 全景", "切换镜头模式或手动拖图", "自动跟随与完整路线总览之间切换", "展示空间尺度"],
        ["14", "地图工具", "开关地形、湿地、水系、地理单元和图例", "图层按既定层级显隐，不破坏专题关系", "按需展示"],
        ["15", "来源面板", "展开地图数据来源", "显示数据机构、文献、处理口径和限制", "答辩收束"],
    ]
    add_table(doc, ["序号", "功能", "操作", "预期反馈", "演示建议"], interaction_rows, [Cm(1.2), Cm(3.4), Cm(6.2), Cm(10.1), Cm(5.1)], font_size=8.6, first_col_accent=True)

    doc.add_page_break()
    add_heading(doc, "附录表 9  原创、来源与科学表达边界", "ORIGINALITY · ATTRIBUTION · SCIENTIFIC BOUNDARIES")
    compliance_rows = [
        ["作品结构", "项目组原创", "三视角、二十四节气时间轴、空间—物种—时间叙事结构及网页交互由项目组组织实现。"],
        ["底图与公开数据", "来源可核验", "使用 Copernicus DEM、SRTM、Natural Earth、GADM、天地图等公开或本地资料，来源和处理见表 1。"],
        ["湿地节点", "代表性点位", "34 个节点用于迁飞网络阅读，不等同于湿地或保护区完整面积、法定边界或单个观测点。"],
        ["迁徙群像", "季节窗口派生", "月份、物候和区域资料映射到节气，表达迁徙节律，不表示逐湿地精确到达日期。"],
        ["个体路线", "文献约束的情景", "东方白鹳与大鸨路线用于理解年度迁徙方向和生境联系，不表述为某一只个体的连续 GPS 航迹。"],
        ["威胁信息", "分级证据", "区分物种直接证据、类群证据和区域代理证据，不把空间共现改写成真实事故。"],
        ["鸟类图像", "来源与审核并列", "透明标本图用于识别和展陈；数据中保留来源、归属和审核状态，待复核素材不单独作为科学分布证据。"],
        ["鸟鸣音频", "来源可追溯", "物种音频记录 Birds of the World / Macaulay Library 页面、素材编号和项目授权状态。"],
        ["高德位置核验", "仅辅助发现", "GCJ-02 原始检索结果单独归档，经人工复核后用于位置比对，不作为法定边界和物种分布证据。"],
        ["AI 与派生表达", "过程公开", "如使用生成画像或自动化处理，均进入审核暂存区；审核通过前不替换正式图鉴素材。"],
        ["产品范围", "桌面端作品", "设计、交互和验收面向桌面宽屏浏览器，现场演示使用鼠标和桌面分辨率。"],
    ]
    add_table(doc, ["项目项", "性质 / 状态", "提交说明"], compliance_rows, [Cm(4.2), Cm(4.3), Cm(17.7)], font_size=9.0, first_col_accent=True)

    doc.core_properties.title = "《千翎汇川·黄河流域候鸟生息图景》设计说明附录"
    doc.core_properties.subject = "数据来源、湿地节点、鸟类档案、迁徙节气、交互与合规材料"
    doc.core_properties.author = "千翎汇川项目组"
    doc.core_properties.comments = "依据项目当前桌面端成品与结构化数据生成"

    OUT.parent.mkdir(parents=True, exist_ok=True)
    doc.save(OUT)
    print(OUT)


if __name__ == "__main__":
    main()
