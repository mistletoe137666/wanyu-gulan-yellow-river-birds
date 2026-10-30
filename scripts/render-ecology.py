from pathlib import Path

import numpy as np
import rasterio
from PIL import Image, ImageFilter

PROJECT_ROOT = Path(__file__).resolve().parents[1]
CLCD_PATH = PROJECT_ROOT / "地图基本底图数据" / "土地利用数据" / "流域clcd"
OUTPUT_PATH = PROJECT_ROOT / "public" / "data" / "ecology-regions.png"

# The five overlays are cartographic cues derived from CLCD classes plus broad
# location gates. They are not official ecological-region boundaries.
WIDTH, HEIGHT = 1546, 647
WEST, SOUTH, EAST, NORTH = 95.87703717901591, 32.160770655545, 119.065643290917, 41.86027947891739

COLORS = {
    "plateau": (99, 139, 118, 112),
    "desert": (191, 151, 91, 104),
    "loess": (174, 126, 91, 100),
    "farmland": (163, 157, 79, 106),
    "estuary": (69, 139, 150, 126),
}

with rasterio.open(CLCD_PATH) as src:
    # Nearest-neighbour is mandatory for categorical CLCD data.
    data = src.read(
        1,
        out_shape=(HEIGHT, WIDTH),
        resampling=rasterio.enums.Resampling.nearest,
    ).astype(np.uint8)
    bounds = src.bounds

rows, cols = np.indices(data.shape)
lon = bounds.left + (cols + 0.5) * (bounds.right - bounds.left) / WIDTH
lat = bounds.top - (rows + 0.5) * (bounds.top - bounds.bottom) / HEIGHT

# Broad masks keep the visual language regional while CLCD classes supply the
# environmental evidence for each cue. Smooth geographic gates make the
# overlays read as gradual regional tendencies rather than hard boundaries.
def smooth_gate(values, start, end, feather):
    left = np.clip((values - (start - feather)) / feather, 0, 1)
    right = np.clip(((end + feather) - values) / feather, 0, 1)
    return np.minimum(left, right)


def smooth_region(evidence, gate, radius=11):
    evidence_image = Image.fromarray((evidence.astype(np.uint8) * 255), mode="L")
    softened = np.asarray(evidence_image.filter(ImageFilter.GaussianBlur(radius=radius)), dtype=np.float32) / 255
    return softened * gate

plateau_evidence = np.isin(data, [4, 5, 9])
desert_evidence = np.isin(data, [4, 7])
loess_evidence = np.isin(data, [1, 4, 7, 8])
farmland_evidence = np.isin(data, [1, 5, 8])
estuary_evidence = np.isin(data, [5, 9, 4])

masks = {
    "plateau": smooth_region(plateau_evidence, smooth_gate(lon, 95.7, 103.8, 0.75) * smooth_gate(lat, 33.7, 40.9, 0.75)),
    "desert": smooth_region(desert_evidence, smooth_gate(lon, 95.7, 105.8, 0.9) * smooth_gate(lat, 35.6, 41.1, 0.75)),
    "loess": smooth_region(loess_evidence, smooth_gate(lon, 102.4, 111.8, 0.9) * smooth_gate(lat, 34.8, 40.0, 0.9)),
    "farmland": smooth_region(farmland_evidence, smooth_gate(lon, 107.4, 117.6, 1.0) * smooth_gate(lat, 32.7, 37.7, 0.75)),
    "estuary": smooth_region(estuary_evidence, smooth_gate(lon, 114.9, 119.2, 0.55) * smooth_gate(lat, 35.5, 39.4, 0.7), radius=7),
}

# Blend each cue into the canvas instead of selecting one hard-edged winner.
# Alpha is also reduced where evidence is weak, creating natural transitions.
rgba = np.zeros((HEIGHT, WIDTH, 4), dtype=np.float32)
priority = ["plateau", "desert", "loess", "farmland", "estuary"]
for name in priority:
    strength = np.clip(masks[name], 0, 1)[..., None]
    color = np.asarray(COLORS[name], dtype=np.float32)
    alpha = strength * (color[3] / 255)
    rgba[..., :3] = rgba[..., :3] * (1 - alpha) + color[:3] * alpha
    rgba[..., 3] = np.maximum(rgba[..., 3], alpha[..., 0] * 255)

rgba = np.clip(rgba, 0, 255).astype(np.uint8)

OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
Image.fromarray(rgba, mode="RGBA").save(OUTPUT_PATH, optimize=True)
print(f"wrote {OUTPUT_PATH} ({WIDTH}x{HEIGHT})")
for name in COLORS:
    print(f"{name}: {int((masks[name] > 0.15).sum())} pixels")
