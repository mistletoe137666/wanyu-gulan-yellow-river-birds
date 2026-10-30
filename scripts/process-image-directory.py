from pathlib import Path
from PIL import Image, ImageOps
from rembg import remove

SOURCE = Path('image')
TRANSPARENT = Path('project-data/birds/images/transparent-specimen')
WEB = Path('public/assets/birds/catalog')
TRANSPARENT.mkdir(parents=True, exist_ok=True)
WEB.mkdir(parents=True, exist_ok=True)

MAPPING = {
    '白鹤.jpg': ('YR-C003', 'male'),
    '白尾海雕.webp': ('YR-C045', 'male'),
    '白枕鹤.jpg': ('YR-C004', 'male'),
    '斑头雁.webp': ('YR-C015', 'male'),
    '大白鹫.webp': ('YR-C040', 'male'),
    '大鸨-雌.webp': ('YR-C008', 'female'),
    '大鸨.webp': ('YR-C008', 'male'),
    '丹顶鹤.webp': ('YR-C002', 'male'),
    '黑颈鹤.webp': ('YR-C001', 'male'),
    '黑嘴鸥.jpg': ('YR-C029', 'male'),
    '金雕.webp': ('YR-C044', 'male'),
    '卷羽鹈鹕.jpg': ('YR-C057', 'male'),
    '普通秋沙鸭-雌.webp': ('YR-C022', 'female'),
    '普通秋沙鸭.webp': ('YR-C022', 'male'),
    '蓑羽鹤.webp': ('YR-C007', 'male'),
    '小天鹅.jpg': ('YR-C014', 'male'),
    '遗鸥.jpg': ('YR-C025', 'male'),
    '玉带海雕.webp': ('YR-C046', 'male'),
    '朱鹮.jpg': ('YR-C056', 'male'),
}

def normalize(source: Path) -> Image.Image:
    image = ImageOps.exif_transpose(Image.open(source).convert('RGBA'))
    image = remove(image).convert('RGBA')
    alpha = image.getchannel('A').point(lambda value: 0 if value < 10 else value)
    image.putalpha(alpha)
    bbox = alpha.getbbox()
    if not bbox:
        raise RuntimeError(f'No foreground detected: {source.name}')
    image = image.crop(bbox)
    image.thumbnail((1370, 1370), Image.Resampling.LANCZOS)
    canvas = Image.new('RGBA', (1536, 1536), (0, 0, 0, 0))
    canvas.alpha_composite(image, ((1536 - image.width) // 2, (1536 - image.height) // 2))
    return canvas

for filename, (catalog_id, sex) in MAPPING.items():
    source = SOURCE / filename
    if not source.exists():
        raise FileNotFoundError(source)
    output_name = f'{catalog_id}-{sex}-directory-v1.png'
    output = normalize(source)
    output.save(TRANSPARENT / output_name, optimize=True)
    output.save(WEB / output_name, optimize=True)
    print(f'{filename} -> {catalog_id}/{sex} -> {output_name}')

