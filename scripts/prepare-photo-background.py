from pathlib import Path

from PIL import Image, ImageEnhance, ImageFilter


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "图集" / "0f5f62c506b1f3464b899f4433c5a7f4.jpg"
OUTPUT = ROOT / "public" / "assets" / "background" / "yellow-river-source-muted.png"


def cover_resize(image, size):
    ratio = max(size[0] / image.width, size[1] / image.height)
    resized = image.resize((round(image.width * ratio), round(image.height * ratio)), Image.Resampling.LANCZOS)
    left = (resized.width - size[0]) // 2
    top = (resized.height - size[1]) // 2
    return resized.crop((left, top, left + size[0], top + size[1]))


image = Image.open(SOURCE).convert("RGB")
image = cover_resize(image, (1600, 900))
image = ImageEnhance.Color(image).enhance(0.42)
image = ImageEnhance.Contrast(image).enhance(0.78)
image = ImageEnhance.Brightness(image).enhance(1.04)
image = image.filter(ImageFilter.GaussianBlur(0.35))

paper = Image.new("RGB", image.size, (232, 235, 226))
image = Image.blend(image, paper, 0.48)

# Keep the source photo recognizable while giving it a quiet map-board finish.
image.save(OUTPUT, format="PNG", optimize=True)
print(f"saved {OUTPUT} ({image.width}x{image.height})")
