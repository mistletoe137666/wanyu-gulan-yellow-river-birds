"""Create a restrained relief context from the full 32-44N, 90-120E DEM.

The output is a visual context layer for the full study rectangle. It uses a
quiet warm-stone palette so terrain relief does not compete with blue water
and wetland features.
"""

from pathlib import Path

import numpy as np
import rasterio
from PIL import Image
from scipy.ndimage import gaussian_filter


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "地图基本底图数据" / "DEM" / "DEM_90m_Copernicus_32-44N_90-120E.tif"
OUTPUT = ROOT / "public" / "data" / "terrain-context.png"
WIDTH, HEIGHT = 1500, 600


def hillshade(elevation: np.ndarray, xres_m: float, yres_m: float) -> np.ndarray:
    dz_dx = np.gradient(elevation, axis=1) / xres_m
    dz_dy = -np.gradient(elevation, axis=0) / yres_m
    slope = np.arctan(np.hypot(dz_dx, dz_dy))
    aspect = np.arctan2(-dz_dx, -dz_dy)
    shades = []
    for azimuth, altitude in [(315, 42), (45, 50)]:
        azimuth_rad = np.deg2rad(azimuth)
        altitude_rad = np.deg2rad(altitude)
        shade = (
            np.sin(altitude_rad) * np.cos(slope)
            + np.cos(altitude_rad) * np.sin(slope) * np.cos(azimuth_rad - aspect)
        )
        shades.append(np.clip(shade, 0, 1))
    return 0.7 * shades[0] + 0.3 * shades[1]


def quantile_scale(values: np.ndarray, mask: np.ndarray) -> np.ndarray:
    """Map a continuous surface to a robust percentile scale.

    Percentile scaling prevents the Tibetan Plateau's extreme elevations from
    consuming the entire visual range, so medium relief remains legible.
    """
    valid = values[~mask]
    quantiles = np.linspace(0, 100, 21)
    breaks = np.percentile(valid, quantiles)
    breaks = np.maximum.accumulate(breaks)
    unique_breaks, unique_indices = np.unique(breaks, return_index=True)
    unique_quantiles = quantiles[unique_indices] / 100
    return np.interp(values, unique_breaks, unique_quantiles)


with rasterio.open(SOURCE) as source:
    dem = source.read(
        1,
        out_shape=(1, HEIGHT, WIDTH),
        resampling=rasterio.enums.Resampling.average,
        masked=True,
    ).astype(np.float32)
    bounds = source.bounds

mask = np.ma.getmaskarray(dem)
elevation = dem.filled(float(np.ma.median(dem)))
shade = hillshade(elevation, 90 * 111320 * np.cos(np.deg2rad(38)), 90 * 111320)
normalized = np.clip(quantile_scale(elevation, mask) ** 0.72, 0, 1)

# Separate broad and meso-scale relief. The residuals are scaled by their own
# percentiles, so medium terrain remains legible even though the Tibetan
# Plateau contains the absolute elevation maximum.
broad_relief = elevation - gaussian_filter(elevation, sigma=28)
meso_relief = elevation - gaussian_filter(elevation, sigma=9)
broad_scaled = quantile_scale(np.abs(broad_relief), mask) * np.sign(broad_relief)
meso_scaled = quantile_scale(np.abs(meso_relief), mask) * np.sign(meso_relief)
local_relief = np.clip(0.55 * broad_scaled + 0.45 * meso_scaled, -1, 1)

# A percentile-scaled slope texture gives mountain fronts and loess tablelands
# a quiet directional grain without turning the context layer into a second
# analytical terrain map.
xres_m = (bounds.right - bounds.left) / WIDTH * 111320 * np.cos(np.deg2rad(38))
yres_m = (bounds.top - bounds.bottom) / HEIGHT * 111320
gradient = np.hypot(np.gradient(elevation, axis=1) / xres_m, np.gradient(elevation, axis=0) / yres_m)
slope_texture = quantile_scale(gradient, mask)

# Quiet warm-stone tint: blue is reserved for mapped water and wetland
# surfaces, while the terrain channel remains readable through value and
# warm mineral hue.
base = np.stack(
    [
        241 - 37 * normalized,
        237 - 43 * normalized,
        226 - 45 * normalized,
    ],
    axis=-1,
)
shade_center = np.clip(shade - 0.5, -0.5, 0.5)
# A restrained directional light/shadow model makes ridges read as 2.5D. The
# colour remains pale; the visible depth comes from the opposing highlight and
# shadow values rather than a saturated elevation ramp.
light = 0.98 + 0.34 * shade_center + 0.14 * local_relief + 0.055 * (slope_texture - 0.5)
rgb = base * light[..., None]
rgb[..., 0] += 4.5 * shade_center
rgb[..., 1] += 1.5 * shade_center
rgb[..., 2] -= 2.5 * shade_center
rgb = np.clip(rgb, 0, 255).astype(np.uint8)
alpha = np.where(mask, 0, 154).astype(np.uint8)
rgba = np.dstack([rgb, alpha])
Image.fromarray(rgba, mode="RGBA").save(OUTPUT, optimize=True)
print(f"saved {OUTPUT} ({WIDTH}x{HEIGHT}) from {SOURCE}")
