from copy import deepcopy
from pathlib import Path

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.shared import Pt, RGBColor


INPUT = Path(r"C:\Users\rzj\xwechat_files\wxid_qjqzqfwarup622_20a2\msg\file\2026-08\千钧汇川(6).docx")
OUTPUT_EXTERNAL = INPUT.with_name("千钧汇川(6)_插入演示步骤版.docx")
OUTPUT_WORKSPACE = Path(r"C:\Users\rzj\Desktop\候鸟地图cg\千钧汇川(6)_插入演示步骤版.docx")


STEPS = [
    (11, "（操作：点击欢迎页“进入”按钮，等待欢迎页淡出后进入主地图。）"),
    (20, "（操作：先停留在默认“全流域总览”，依次指向顶部标题、左侧三视角、中央黄河流域、指北针和比例尺。）"),
    (25, "（操作：点击左侧“候鸟”视角，等待侧栏切换为候鸟名录。）"),
    (29, "（操作：滚动候鸟名录，点击“东方白鹳”物种卡片，观察地图上关联湿地高亮和连接线。）"),
    (43, "（操作：点击左侧“栖息地”视角，等待湿地节点和栖息地面板出现。）"),
    (49, "（操作：在地图上点击红碱淖的湿地水纹标记，展开左侧节点详情。）"),
    (54, "（操作：关闭当前详情或点击返回全流域，再点击黄河三角洲湿地节点，展示其鸟类关联和保护信息。）"),
    (64, "（操作：点击左侧“迁徙”视角，确认默认进入“群像”模式，底部时间轴停在“立春”。）"),
    (75, "（操作：点击底部“演示迁徙节律”，从“立春”开始播放群像。）"),
    (80, "（操作：播放到“小雪”后暂停；如果需要加快，可直接拖动时间轴到“小雪”或“冬至”。）"),
    (81, "（操作：点击左侧“24节气图谱”入口，等待图谱抽屉展开。）"),
    (82, "（操作：先指向图谱横轴的24个节气，再指向纵轴的候鸟名称，说明横向看单鸟全年节律、纵向看同一节气的群体状态。）"),
    (83, "（操作：点击一个彩色格点，例如“东方白鹳 × 清明”；观察时间轴跳转，地图聚焦该候鸟，侧栏同步更新。）"),
    (85, "（操作：收起24节气图谱，点击“迁徙模拟”标签，在物种选择器中选择“东方白鹳”。）"),
    (87, "（操作：将时间轴拖回“立春”，等待地图切换到东亚舞台；保持“跟随”视角。）"),
    (88, "（操作：依次将时间轴拖到“春分”和“清明”，观察鸟标记沿路线北返、已飞路线增加。）"),
    (89, "（操作：拖到“谷雨”或“小满”，指向繁殖地节点，再看左侧阶段卡中的筑巢、孵卵和育雏信息。）"),
    (90, "（操作：依次拖到“寒露”“霜降”“立冬”，观察秋季南迁、黄河三角洲补给和路线回到越冬地的过程。）"),
    (91, "（操作：在迁徙模拟的物种选择器中切换为“大鸨”，确认地图路线和四类分区随物种重新加载。）"),
    (92, "（操作：将时间轴依次拖到“立春”“春分”“小满”“寒露”“小雪”，用五个节点快速展示大鸨越冬、北返、繁殖和南迁。）"),
    (96, "（操作：点击迁徙模拟右上角“退出”按钮，恢复黄河主地图；再点击“回到全流域”建立收束画面。）"),
    (105, "（操作：保持全流域总览，展开地图图例或左侧“地图数据来源”，为结尾保留空间参照和来源入口。）"),
]


def make_step_paragraph(text, reference):
    paragraph = deepcopy(reference._element)
    for child in list(paragraph):
        paragraph.remove(child)
    new_para = reference._parent.add_paragraph()
    new_para._p.getparent().remove(new_para._p)
    reference._p.addprevious(new_para._p)
    new_para.alignment = WD_ALIGN_PARAGRAPH.LEFT
    new_para.paragraph_format.space_before = Pt(2)
    new_para.paragraph_format.space_after = Pt(4)
    new_para.paragraph_format.line_spacing = 1.05
    run = new_para.add_run(text)
    run.font.name = 'Microsoft YaHei'
    run.font.size = Pt(10.5)
    run.font.bold = True
    run.font.italic = True
    run.font.color.rgb = RGBColor(184, 93, 67)
    return new_para


def insert_steps(document):
    inserted = 0
    # Insert from the bottom upward so paragraph indices stay stable.
    for index, text in sorted(STEPS, reverse=True):
        if index >= len(document.paragraphs):
            raise IndexError(f'Paragraph index out of range: {index}')
        make_step_paragraph(text, document.paragraphs[index])
        inserted += 1
    return inserted


def main():
    if not INPUT.exists():
        raise FileNotFoundError(INPUT)
    document = Document(INPUT)
    inserted = insert_steps(document)
    document.core_properties.title = '《千钧汇川》最终展示稿（含演示步骤）'
    document.core_properties.subject = '黄河流域候鸟生息图景现场讲解与网页操作说明'
    document.save(OUTPUT_EXTERNAL)
    document.save(OUTPUT_WORKSPACE)
    print(f'inserted={inserted}')
    print(OUTPUT_EXTERNAL)
    print(OUTPUT_WORKSPACE)


if __name__ == '__main__':
    main()
