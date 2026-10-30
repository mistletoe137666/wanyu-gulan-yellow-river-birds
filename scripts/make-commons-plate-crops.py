from pathlib import Path
from PIL import Image, ImageEnhance, ImageOps

ROOT = Path('project-data/birds/images/reference-photo/commons')
OUT = ROOT / 'crops'
OUT.mkdir(parents=True, exist_ok=True)

jobs = {
    'YR-C003': ('YR-C003.jpg', (0, 0, 3748, 4600)),
    'YR-C011': ('YR-C011-1921.jpg', (180, 130, 1510, 1940)),
    'YR-C014': ('YR-C014.jpg', (0, 0, 956, 610)),
    'YR-C015': ('YR-C015.jpg', (0, 0, 2711, 1640)),
    'YR-C022': ('YR-C022-ned.jpg', (80, 150, 1460, 900)),
    'YR-C008': ('YR-C008.jpg', (0, 0, 2406, 1500)),
}

for code, (source, box) in jobs.items():
    image = Image.open(ROOT / source).convert('RGB').crop(box)
    image = ImageEnhance.Color(image).enhance(0.82)
    image = ImageEnhance.Contrast(image).enhance(0.94)
    image = ImageOps.contain(image, (1370, 1370), Image.Resampling.LANCZOS)
    canvas = Image.new('RGB', (1536, 1536), '#f2eee3')
    canvas.paste(image, ((1536 - image.width) // 2, (1536 - image.height) // 2))
    canvas.save(OUT / f'{code}-commons-crop-v1.jpg', quality=94, subsampling=0)
