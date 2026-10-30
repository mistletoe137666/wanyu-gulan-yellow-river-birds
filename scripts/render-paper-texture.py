from pathlib import Path
import random

from PIL import Image, ImageDraw


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "public" / "assets" / "background" / "paper-fiber.png"
WIDTH, HEIGHT = 900, 600

rng = random.Random(20260821)
image = Image.new("RGBA", (WIDTH, HEIGHT), (239, 239, 231, 255))
pixels = image.load()
for y in range(HEIGHT):
    for x in range(WIDTH):
        base = 239 + rng.choice([-2, -1, 0, 0, 0, 1, 2])
        pixels[x, y] = (base, base + 1, max(0, base - 6), 255)

fiber = Image.new("RGBA", image.size, (0, 0, 0, 0))
draw = ImageDraw.Draw(fiber)
for _ in range(950):
    x = rng.randrange(WIDTH)
    y = rng.randrange(HEIGHT)
    length = rng.randrange(8, 45)
    color = rng.choice([(105, 117, 104, 12), (255, 255, 249, 18), (143, 130, 103, 9)])
    draw.line((x, y, x + length, y + rng.choice([-1, 0, 1])), fill=color, width=1)

image = Image.alpha_composite(image, fiber)
image.save(OUTPUT, format="PNG", optimize=True)
print(f"saved {OUTPUT} ({WIDTH}x{HEIGHT})")
