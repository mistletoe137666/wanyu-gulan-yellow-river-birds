from pathlib import Path
from textwrap import wrap

from PIL import Image, ImageDraw, ImageFont
from docx import Document


ROOT = Path(r"C:\Users\rzj\Desktop\候鸟地图cg")
DOCX = ROOT / "千翎汇川_作品说明附录_数据来源表.docx"
OUT_1 = ROOT / "千翎汇川_数据来源附录_黑白长图_01_基础地理与湿地.png"
OUT_2 = ROOT / "千翎汇川_数据来源附录_黑白长图_02_候鸟与迁徙.png"

BLACK = (0, 0, 0)
WHITE = (255, 255, 255)


def font_path(*names):
    for name in names:
        path = Path(r"C:\Windows\Fonts") / name
        if path.exists():
            return path
    raise FileNotFoundError(names)


FONT_REGULAR = font_path("msyh.ttc", "simsun.ttc")
FONT_BOLD = font_path("msyhbd.ttc", "simhei.ttf", "simsunb.ttf")


def font(size, bold=False):
    return ImageFont.truetype(str(FONT_BOLD if bold else FONT_REGULAR), size)


def text_width(draw, value, fnt):
    box = draw.textbbox((0, 0), value, font=fnt)
    return box[2] - box[0]


def wrap_text(draw, text, fnt, max_width):
    text = str(text).replace("\r", "")
    lines = []
    for paragraph in text.split("\n"):
        if paragraph == "":
            lines.append("")
            continue
        current = ""
        for char in paragraph:
            candidate = current + char
            if current and text_width(draw, candidate, fnt) > max_width:
                lines.append(current)
                current = char
            else:
                current = candidate
        if current:
            lines.append(current)
    return lines or [""]


def cell_lines(draw, text, width, fnt):
    return wrap_text(draw, text, fnt, width)


def row_height(draw, row, widths, body_font, padding=22, line_gap=10):
    line_counts = [len(cell_lines(draw, value, widths[i] - padding * 2, body_font)) for i, value in enumerate(row)]
    return max(2, max(line_counts)) * (body_font.size + line_gap) + padding * 2


def draw_cell(draw, box, text, fnt, fill=WHITE, color=BLACK, align="left", bold=False, padding=22, line_gap=10):
    x0, y0, x1, y1 = box
    draw.rectangle(box, fill=fill, outline=BLACK, width=2)
    lines = cell_lines(draw, text, x1 - x0 - padding * 2, fnt)
    line_height = fnt.size + line_gap
    content_height = len(lines) * line_height - line_gap
    y = y0 + max(padding, (y1 - y0 - content_height) // 2)
    for line in lines:
        if align == "center":
            x = x0 + (x1 - x0 - text_width(draw, line, fnt)) // 2
        else:
            x = x0 + padding
        draw.text((x, y), line, font=fnt, fill=color)
        y += line_height


def render_part(rows, part_index, title, output):
    width = 2400
    margin = 38
    table_width = width - margin * 2
    col_widths = [110, 220, 505, 390, 650, 449]
    assert sum(col_widths) == table_width
    title_font = font(50, bold=True)
    subtitle_font = font(27)
    header_font = font(25, bold=True)
    body_font = font(25)
    foot_font = font(22)
    draw_probe = ImageDraw.Draw(Image.new("RGB", (10, 10), WHITE))

    header = ['序号', '数据类别', '来源 / 数据产品', '主要内容', '在作品中的用途与处理', '表达边界 / 备注']
    header_height = 82
    row_heights = [row_height(draw_probe, row, col_widths, body_font) for row in rows]
    title_h = 115
    subtitle_h = 76
    top_gap = 28
    bottom_h = 160
    height = margin + title_h + subtitle_h + top_gap + header_height + sum(row_heights) + bottom_h + margin

    image = Image.new("RGB", (width, height), WHITE)
    draw = ImageDraw.Draw(image)
    y = margin
    draw.text((margin, y), f"《千翎汇川·黄河流域候鸟生息图景》", font=title_font, fill=BLACK)
    y += title_h - 10
    draw.text((margin, y), f"作品说明附录｜数据来源与处理说明｜{part_index}/2  {title}", font=subtitle_font, fill=BLACK)
    y += subtitle_h + top_gap

    x = margin
    for idx, value in enumerate(header):
        draw_cell(draw, (x, y, x + col_widths[idx], y + header_height), value, header_font, fill=BLACK, color=WHITE, align="center", padding=12, line_gap=5)
        x += col_widths[idx]
    y += header_height

    for row_index, row in enumerate(rows):
        h = row_heights[row_index]
        x = margin
        for idx, value in enumerate(row):
            draw_cell(draw, (x, y, x + col_widths[idx], y + h), value, body_font, fill=WHITE, color=BLACK, align="center" if idx == 0 else "left", padding=20, line_gap=9)
            x += col_widths[idx]
        y += h

    y += 38
    draw.line((margin, y, width - margin, y), fill=BLACK, width=3)
    y += 22
    foot = (
        "说明：网页地图统一以 WGS 84 / EPSG:4326 展示，黄河研究范围约为 90–120°E、32–44°N。"
        "项目派生数据经过裁剪、重投影、概化、平滑或节气映射；代表性节点 / 路线不等同于法定边界或单只个体 GPS 轨迹。"
    )
    for line in wrap_text(draw, foot, foot_font, table_width):
        draw.text((margin, y), line, font=foot_font, fill=BLACK)
        y += foot_font.size + 8

    image.save(output, format="PNG", dpi=(150, 150))
    print(f"{output} {image.width}x{image.height}")


def main():
    document = Document(DOCX)
    table = document.tables[0]
    values = [[cell.text.replace("\n\n", "\n") for cell in row.cells] for row in table.rows]
    rows = values[1:]
    # Keep the two images semantically coherent for appendix use.
    first = rows[:11]
    second = rows[11:]
    render_part(first, 1, "基础地理、水体与湿地", OUT_1)
    render_part(second, 2, "候鸟、迁徙与项目派生数据", OUT_2)


if __name__ == "__main__":
    main()
