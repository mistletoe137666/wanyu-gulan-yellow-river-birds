from pathlib import Path

from docx import Document
from docx.enum.section import WD_ORIENT
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.shared import Cm, Pt, RGBColor
from docx.oxml import OxmlElement
from docx.oxml.ns import qn


OUT = Path(r"C:\Users\rzj\Desktop\候鸟地图cg\千翎汇川_作品说明附录_数据来源表.docx")

TEAL = '1F4B4D'
RUST = 'B85D43'
INK = '263D3E'
MUTED = '5D706E'
PAPER = 'FBF9F2'
PALE = 'E7EFEC'
LINE = 'C7D2CD'


ROWS = [
    ['01', '地形底图', 'Copernicus DEM 90 m\nCopernicus Data Space\ndataspace.copernicus.eu', '研究区整体高程与地形起伏', '作为黄河全流域地形背景；经裁剪、重采样、分层设色和晕渲后生成地形图层。', '制图综合后的地形背景，不表示候鸟适生地或生态区划。'],
    ['02', '地形判据', 'SRTM 1 Arc-Second Global\nNASA / NGA\nearthdata.nasa.gov/data/instruments/srtm', '宁夏平原、河套平原、现代黄河三角洲的高程与坡度判据', '辅助提取低海拔、低坡度和沿黄地貌单元，并与河流、海陆地形突变进行综合判断。', '项目构建的研究性地貌显示范围，不等同于行政边界或法定地貌边界。'],
    ['03', '东亚背景', 'Natural Earth 5.1.2\n1:50m cultural and physical vectors\nnaturalearthdata.com', '个体迁徙模拟中的东亚陆地、国界、海岸线、湖泊和河流', '裁剪至东亚范围，简化并合并为网页背景和迁徙舞台。', '用于区域定位和叙事背景，不替代黄河研究区正式图层。'],
    ['04', '行政参照', 'GADM 4.1 China ADM2\ngadm.org', '市级空间单元与城市筛选', '与黄河流域范围相交筛选城市，并结合项目城市表进行制图定位。', '城市点为制图参照，不是鸟类观测证据或湿地边界。'],
    ['05', '地理单元', 'DBATP 青藏高原边界；王正兴《黄土高原地区》数据集（2015）；宁夏平原、河套平原、现代黄河三角洲本地研究性边界', '青藏高原、黄土高原、宁夏平原、河套平原、黄河三角洲五类空间提示', '统一投影至 EPSG:4326，进行几何修复、尺度简化和流域内外分段显示。', '属于地貌 / 地理单元的制图表达，不是行政边界、保护区边界或法定管理范围。'],
    ['06', '河流网络', '黄河一级至四级河流本地 Shapefile\n原始数据主要为 CGCS2000 / EPSG:4490', '黄河干流、主要支流和分级水系', '统一转换并渲染为 EPSG:4326；按河流等级设置线宽、透明度和缩放显示层级。', '经过总览尺度概化；不包含完整二级以下河网和全部人工水渠。'],
    ['07', '湖泊水体', '本地 HYDA 派生湖泊面与主要河流导出\npublic/data/lakes-major.geojson\npublic/data/water-bodies.geojson', '主要湖泊、水库、河流水面和永久水体', '用于水体背景、湿地近景和节点位置核对。', '是主要水面表达，不是完整湿地清单；季节性水面和小型无名水体存在缺口。'],
    ['08', '基础地理核验', '天地图公众版基础地理数据\nBOUL / HYDA / RESA\ntianditu.gov.cn', '行政边界、湖泊水面、居民地等基础要素参照', '用于筛选、核对和制图参照，不直接作为候鸟专题结论。', '网页中仅保留经过整理的轻量派生结果。'],
    ['09', '湿地分类栅格', '2015 China 30 meter resolution marsh wetland spatial distribution dataset\n毛德华 · Science Data Bank · V1（2023）', '黄河流域沼泽湿地分类背景', '与湖泊水面、流域边界叠置，形成湿地分类和水体背景表达。', '土地覆盖分类不能替代 Ramsar、保护区或国家重要湿地的正式边界。'],
    ['10', '湿地专题节点', '项目组湿地坐标、候鸟记录与保护级别专题表格\n2026-08-25 更新', '34 处代表性湿地与迁飞关联节点', '统一名称、经纬度、水体类型、流域段、保护属性和关联鸟类，生成 wetlands.json。', '节点为代表性点位，不等同于湿地 / 保护区完整面积、法定边界或单个观测点。'],
    ['11', '位置辅助核验', '高德开放平台 Web 服务\n地点检索、逆地理编码、AOI 查询\nlbs.amap.com/api/webservice/guide/api/search', '湿地名称、地址和近邻水体的位置比对', '仅作为发现和核对工具；原始结果保留 GCJ-02，单独归档和人工复核。', '不作为法定水体边界、鸟类分布证据或湿地数量统计。'],
    ['12', '候鸟名录', '项目组 62 种候鸟专题表格与湿地关联资料\n2026-08-22 更新', '中文名、拉丁名、类群、保护等级、IUCN、居留型、物种介绍和湿地关联', '标准化生成 birds.json；其中 24 种标记为 primary，进入重点叙事。', '表格关联需结合来源理解，不直接等同于同期数量或实时分布。'],
    ['13', '物种与声音资料', 'Birds of the World / Macaulay Library\nCornell Lab of Ornithology\nbirdsoftheworld.org；macaulaylibrary.org', '物种账户、栖息地、季节活动、图像和鸟鸣资料', '用于物种信息核对和网页图像 / 音频展陈；素材保留来源与授权状态。', '图像和音频用于识别与展陈，不单独作为空间分布证据。'],
    ['14', '分布记录', 'GBIF\nGlobal Biodiversity Information Facility\ngbif.org', '东方白鹳等物种的公开观测分布范围', '用于东方白鹳分区和物种分布的空间核对，并与参考图和路线资料综合。', '公开观测记录存在采样偏差；分区为概略叙事范围，不是法定边界。'],
    ['15', '湿地与迁飞区背景', 'Ramsar Sites Information Service；East Asian-Australasian Flyway Partnership；BirdLife DataZone；IUCN Red List；Wetlands International WPE；eBird；国家林业和草原局公开资料', '重要湿地网络、迁飞区、保护等级、种群和观测背景', '用于交叉核对候鸟保护状态、重要停歇地和区域迁徙背景。', '不同平台的时间、尺度和统计口径不同，不把单条公开记录直接解释为种群估计。'],
    ['16', '东方白鹳追踪研究', 'Fan et al. 2020, Avian Research\nDOI: 10.1186/s40657-020-00196-8；Shimazaki et al. 2004\nDOI: 10.1111/j.1440-1703.2004.00684.x；Li et al. 2022\nDOI: 10.1016/j.ecolind.2022.109760', '东方白鹳春秋迁徙时间窗、繁殖地、停歇网络和季节差异', '约束 24 节气年度旅程、R1 / R2 / R3 代表性路线和黄河三角洲等关键节点。', '网页位置是文献锚定后的代表性转换，不是单只个体的连续 GPS 轨迹。'],
    ['17', '大鸨追踪与生境研究', 'Kessler et al. 2013\nDOI: 10.1111/j.1600-048x.2013.00072.x；Wang et al. 2022\nDOI: 10.1007/s10336-022-02030-y；Lu et al. 2021\nDOI: 10.1016/j.gecco.2021.e01817', '东部亚种雌鸟长距离迁徙、春秋时间窗、农田型越冬生境', '约束大鸨从东蒙古经内蒙古、华北至河南新乡的代表性年度旅程。', '路线代表东部亚种雌鸟长程策略，不能概括所有性别和个体。'],
    ['18', '群像节气状态', '项目派生数据：migration-ensemble.json、migration-ensemble-points.json\n基础为物种分布、季节窗口、迁飞区和黄河湿地资料', '24 种重点迁徙物种在 24 个节气下的到达、停留、离开和流域外状态', '将月份 / 季节窗口映射到相邻节气，生成群像地图、鸟种列表、状态计数和 24×24 图谱。', '用于表达群体迁徙节律；不表示逐湿地精确到达日期或个体 GPS 位置。'],
    ['19', '迁徙路线与分区', '东方白鹳：本地迁徙 GeoJSON / CSV、GBIF 范围资料和用户提供参考图；大鸨：本地迁徙路线、站点和分区资料', '两种物种的路线、繁殖地、停歇地、迁徙通道和越冬地', '清理、平滑、缓冲和投影后用于东亚迁徙舞台；东方白鹳和大鸨分别加载自己的文件。', '路线和分区为代表性 / 概略叙事表达，不是单只 GPS 航迹或法定边界。'],
]


def set_cell_shading(cell, fill):
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = tc_pr.find(qn('w:shd'))
    if shd is None:
        shd = OxmlElement('w:shd')
        tc_pr.append(shd)
    shd.set(qn('w:fill'), fill)


def set_cell_margins(cell, top=80, start=90, bottom=80, end=90):
    tc = cell._tc
    tc_pr = tc.get_or_add_tcPr()
    tc_mar = tc_pr.first_child_found_in('w:tcMar')
    if tc_mar is None:
        tc_mar = OxmlElement('w:tcMar')
        tc_pr.append(tc_mar)
    for m, v in [('top', top), ('start', start), ('bottom', bottom), ('end', end)]:
        node = tc_mar.find(qn(f'w:{m}'))
        if node is None:
            node = OxmlElement(f'w:{m}')
            tc_mar.append(node)
        node.set(qn('w:w'), str(v))
        node.set(qn('w:type'), 'dxa')


def set_cell_text(cell, text, color=INK, bold=False, size=8.3):
    cell.text = ''
    for idx, line in enumerate(text.split('\n')):
        p = cell.paragraphs[0] if idx == 0 else cell.add_paragraph()
        p.paragraph_format.space_after = Pt(0)
        p.paragraph_format.line_spacing = 1.0
        r = p.add_run(line)
        r.font.name = 'Microsoft YaHei'
        r.font.size = Pt(size)
        r.font.color.rgb = RGBColor.from_string(color)
        r.bold = bold
    cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER


def set_repeat_table_header(row):
    tr_pr = row._tr.get_or_add_trPr()
    tbl_header = OxmlElement('w:tblHeader')
    tbl_header.set(qn('w:val'), 'true')
    tr_pr.append(tbl_header)


def main():
    doc = Document()
    section = doc.sections[0]
    section.orientation = WD_ORIENT.LANDSCAPE
    section.page_width, section.page_height = section.page_height, section.page_width
    section.top_margin = Cm(1.25)
    section.bottom_margin = Cm(1.2)
    section.left_margin = Cm(1.15)
    section.right_margin = Cm(1.15)

    styles = doc.styles
    styles['Normal'].font.name = 'Microsoft YaHei'
    styles['Normal'].font.size = Pt(9.5)
    styles['Normal'].font.color.rgb = RGBColor.from_string(INK)

    title = doc.add_paragraph()
    title.alignment = WD_ALIGN_PARAGRAPH.CENTER
    title.paragraph_format.space_after = Pt(2)
    r = title.add_run('《千翎汇川·黄河流域候鸟生息图景》')
    r.font.name = 'STSong'
    r.font.size = Pt(21)
    r.font.bold = True
    r.font.color.rgb = RGBColor.from_string(TEAL)

    subtitle = doc.add_paragraph()
    subtitle.alignment = WD_ALIGN_PARAGRAPH.CENTER
    subtitle.paragraph_format.space_after = Pt(8)
    r = subtitle.add_run('作品说明附录：数据来源与处理说明')
    r.font.name = 'STSong'
    r.font.size = Pt(15)
    r.font.bold = True
    r.font.color.rgb = RGBColor.from_string(RUST)

    intro = doc.add_paragraph()
    intro.paragraph_format.space_after = Pt(5)
    intro.paragraph_format.line_spacing = 1.05
    intro.add_run('说明：').bold = True
    intro.add_run('本表汇总本作品网页中使用的主要底图、湿地、候鸟、迁徙研究和项目派生数据。网页地图统一以 WGS 84 / EPSG:4326 展示，黄河研究范围约为 90–120°E、32–44°N。表中“项目派生”表示在公开数据或项目组资料基础上进行裁剪、重投影、概化、平滑或节气映射后的制图结果；“代表性路线 / 节点”不等同于单只个体 GPS 轨迹或法定边界。')
    for run in intro.runs:
        run.font.name = 'Microsoft YaHei'
        run.font.size = Pt(9.5)
        run.font.color.rgb = RGBColor.from_string(INK)

    table = doc.add_table(rows=1, cols=6)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False
    table.style = 'Table Grid'
    widths = [Cm(0.9), Cm(2.25), Cm(6.0), Cm(4.5), Cm(7.4), Cm(6.0)]
    headers = ['序号', '数据类别', '来源 / 数据产品', '主要内容', '在作品中的用途与处理', '表达边界 / 备注']
    header = table.rows[0]
    set_repeat_table_header(header)
    for i, cell in enumerate(header.cells):
        cell.width = widths[i]
        set_cell_shading(cell, TEAL)
        set_cell_margins(cell, top=100, start=80, bottom=100, end=80)
        set_cell_text(cell, headers[i], color='FFFFFF', bold=True, size=8.6)
        cell.paragraphs[0].alignment = WD_ALIGN_PARAGRAPH.CENTER

    for row_data in ROWS:
        row = table.add_row()
        for i, cell in enumerate(row.cells):
            cell.width = widths[i]
            set_cell_shading(cell, PALE if len(table.rows) % 2 == 0 else PAPER)
            set_cell_margins(cell)
            set_cell_text(cell, row_data[i], size=8.1 if i != 0 else 8.4, bold=(i == 0), color=TEAL if i == 0 else INK)
            if i == 0:
                cell.paragraphs[0].alignment = WD_ALIGN_PARAGRAPH.CENTER

    doc.add_paragraph()
    note = doc.add_paragraph()
    note.paragraph_format.space_before = Pt(2)
    note.paragraph_format.space_after = Pt(0)
    note.paragraph_format.line_spacing = 1.0
    r = note.add_run('坐标与数据政策：')
    r.bold = True
    r.font.color.rgb = RGBColor.from_string(RUST)
    note.add_run('Leaflet 主地图使用 EPSG:4326；原始 CGCS2000 / EPSG:4490 数据先统一到网页坐标；高德发现结果保留 GCJ-02 并单独标记为辅助核验。所有新增数据应同步记录来源机构、版本 / 日期、CRS、处理方法、许可证和已知限制。')
    for run in note.runs:
        run.font.name = 'Microsoft YaHei'
        run.font.size = Pt(8.8)
        if not run.bold:
            run.font.color.rgb = RGBColor.from_string(MUTED)

    footer = section.footer.paragraphs[0]
    footer.alignment = WD_ALIGN_PARAGRAPH.CENTER
    footer_run = footer.add_run('千翎汇川 · 数据来源附录 · 2026')
    footer_run.font.name = 'Microsoft YaHei'
    footer_run.font.size = Pt(8)
    footer_run.font.color.rgb = RGBColor.from_string(MUTED)

    doc.core_properties.title = '《千翎汇川》作品说明附录：数据来源与处理说明'
    doc.core_properties.subject = '黄河流域候鸟生息图景数据来源表'
    doc.core_properties.author = '千翎汇川项目组'
    doc.save(OUT)
    print(OUT)


if __name__ == '__main__':
    main()
