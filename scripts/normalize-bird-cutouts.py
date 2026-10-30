from pathlib import Path
from PIL import Image

ROOT = Path('project-data/birds/images/generated-plate')
OUT = Path('public/assets/birds/catalog')
OUT.mkdir(parents=True, exist_ok=True)

jobs = {
    'YR-C003': 'YR-C003-rembg-test.png',
    'YR-C011': 'YR-C011-rembg-test.png',
    'YR-C022': 'YR-C022-rembg-test.png',
}

def remove_plate_base(image, code):
    pixels = image.load()
    start_y = 0
    if code == 'YR-C003':
        start_y = int(image.height * 0.86)
    elif code == 'YR-C022':
        start_y = int(image.height * 0.78)
    else:
        return image
    for y in range(start_y, image.height):
        for x in range(image.width):
            r, g, b, a = pixels[x, y]
            if not a:
                continue
            # Remove pale paper/water base while retaining the red or dark feet.
            if g > 88 and b > 42 and r > 80 and not (r > g * 1.35 and r > b * 1.35):
                pixels[x, y] = (r, g, b, 0)
    return image

for code, filename in jobs.items():
    image = Image.open(ROOT / filename).convert('RGBA')
    alpha = image.getchannel('A')
    bbox = alpha.getbbox()
    if not bbox:
        raise RuntimeError(f'No foreground alpha for {code}')
    image = image.crop(bbox)
    image = remove_plate_base(image, code)
    bbox = image.getchannel('A').getbbox()
    if bbox:
        image = image.crop(bbox)
    image.thumbnail((1370, 1370), Image.Resampling.LANCZOS)
    canvas = Image.new('RGBA', (1536, 1536), (0, 0, 0, 0))
    canvas.alpha_composite(image, ((1536 - image.width) // 2, (1536 - image.height) // 2))
    canvas.save(OUT / f'{code}-commons-plate-v2.png', optimize=True)
