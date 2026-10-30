"""Create transparent, consistently sized bird specimen assets.

Source illustrations are retained under public/assets/birds/source. This
script removes their paper/background, crops to the detected subject, and
places the result on a transparent square canvas for the web interface.

Requires: rembg, onnxruntime, Pillow.
"""

from pathlib import Path

from PIL import Image
from rembg import new_session, remove


PROJECT_ROOT = Path(__file__).resolve().parents[1]
SOURCE_DIR = PROJECT_ROOT / "public" / "assets" / "birds" / "source"
OUTPUT_DIR = PROJECT_ROOT / "public" / "assets" / "birds"

SOURCES = {
    "oriental-stork": "oriental-stork.jpg",
    "swan": "swan.jpg",
    "crane": "crane.jpg",
    "black-stork": "black-stork.jpg",
    "spoonbill": "spoonbill-illustration.jpg",
    "avocet": "avocet.jpg",
}

CANVAS_SIZE = 900
SUBJECT_SIZE = 820
ALPHA_THRESHOLD = 10


def normalize_asset(image: Image.Image) -> Image.Image:
    rgba = image.convert("RGBA")
    alpha = rgba.getchannel("A")
    bbox = alpha.point(lambda value: 255 if value > ALPHA_THRESHOLD else 0).getbbox()
    if bbox is None:
        raise ValueError("Background removal produced an empty image")

    subject = rgba.crop(bbox)
    subject.thumbnail((SUBJECT_SIZE, SUBJECT_SIZE), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (CANVAS_SIZE, CANVAS_SIZE), (0, 0, 0, 0))
    x = (CANVAS_SIZE - subject.width) // 2
    y = (CANVAS_SIZE - subject.height) // 2
    canvas.alpha_composite(subject, (x, y))
    return canvas


OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
session = new_session("bria-rmbg")

for bird_id, filename in SOURCES.items():
    source_path = SOURCE_DIR / filename
    output_path = OUTPUT_DIR / f"{bird_id}.png"
    with Image.open(source_path) as source:
        cutout = remove(source.convert("RGB"), session=session)
    normalize_asset(cutout).save(output_path, optimize=True)
    print(f"wrote {output_path.relative_to(PROJECT_ROOT)}")
