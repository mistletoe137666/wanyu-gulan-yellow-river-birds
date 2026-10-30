"""Render the derived cartographic background used by the web map.

The outputs deliberately separate measured/observed inputs from visual
interpretation:

* terrain-relief.png: DEM hypsometric tint + multi-direction hillshade.
* surface-texture-v4.png: local proportions of CLCD functional groups. This is not
  an ecological-region or habitat-suitability map.
* riparian-influence.png: cartographic distance fade around mapped rivers and
  lakes. This is not a hydrological buffer or a bird-migration corridor.

All rasters share the DEM extent and size so Leaflet can stack them without
resampling in the browser.
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import rasterio
from PIL import Image
from rasterio.features import rasterize
from scipy.ndimage import distance_transform_edt, gaussian_filter, uniform_filter


PROJECT_ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = PROJECT_ROOT / "public" / "data"
DEM_PATH = (
    PROJECT_ROOT
    / "地图基本底图数据"
    / "DEM"
    / "黄河流域输出"
    / "DEM_黄河流域_1.5km_WGS84.tif"
)
LANDCOVER_GRID_PATH = (
    PROJECT_ROOT
    / "地图基本底图数据"
    / "土地利用数据"
    / "流域clcd"
)
RIVERS_PATH = DATA_DIR / "rivers-major.geojson"
LAKES_PATH = DATA_DIR / "lakes-major.geojson"

TERRAIN_OUTPUT = DATA_DIR / "terrain-relief.png"
SURFACE_OUTPUT = DATA_DIR / "surface-texture-v4.png"
RIPARIAN_OUTPUT = DATA_DIR / "riparian-influence.png"
METADATA_OUTPUT = DATA_DIR / "background-layers.json"


def hillshade(elevation: np.ndarray, xres_m: float, yres_m: float, azimuth: float, altitude: float) -> np.ndarray:
    """Return a normalized Horn-style hillshade."""
    dz_dx = np.gradient(elevation, axis=1) / xres_m
    dz_dy = -np.gradient(elevation, axis=0) / yres_m
    slope = np.arctan(np.hypot(dz_dx, dz_dy))
    aspect = np.arctan2(-dz_dx, -dz_dy)
    azimuth_rad = np.deg2rad(azimuth)
    altitude_rad = np.deg2rad(altitude)
    shade = (
        np.sin(altitude_rad) * np.cos(slope)
        + np.cos(altitude_rad) * np.sin(slope) * np.cos(azimuth_rad - aspect)
    )
    return np.clip(shade, 0, 1)


def interpolate_palette(values: np.ndarray, stops: list[tuple[float, tuple[int, int, int]]]) -> np.ndarray:
    positions = np.asarray([stop[0] for stop in stops], dtype=np.float32)
    colors = np.asarray([stop[1] for stop in stops], dtype=np.float32)
    channels = [np.interp(values, positions, colors[:, channel]) for channel in range(3)]
    return np.stack(channels, axis=-1)


def load_geojson_geometries(path: Path) -> list[dict]:
    with path.open("r", encoding="utf-8") as stream:
        data = json.load(stream)
    return [feature["geometry"] for feature in data.get("features", []) if feature.get("geometry")]


def save_rgba(path: Path, rgb: np.ndarray, alpha: np.ndarray) -> None:
    rgba = np.dstack([np.clip(rgb, 0, 255), np.clip(alpha, 0, 255)]).astype(np.uint8)
    Image.fromarray(rgba, mode="RGBA").save(path, optimize=True)


DATA_DIR.mkdir(parents=True, exist_ok=True)

with rasterio.open(DEM_PATH) as source:
    dem = source.read(1, masked=True).astype(np.float32)
    transform = source.transform
    bounds = source.bounds
    crs = source.crs.to_string()

mask = np.ma.getmaskarray(dem)
elevation = dem.filled(np.nan)
valid_values = elevation[~mask]
fill_value = float(np.nanmedian(valid_values))
filled_elevation = np.where(mask, fill_value, elevation)

mean_latitude = (bounds.top + bounds.bottom) / 2
xres_m = transform.a * 111_320 * np.cos(np.deg2rad(mean_latitude))
yres_m = abs(transform.e) * 111_320

# A restrained tint keeps the thematic bird and wetland colors in front. The
# two light directions reduce harsh black slopes while retaining clear relief.
terrain_stops = [
    (-10, (211, 218, 203)),
    (350, (202, 207, 183)),
    (900, (191, 194, 158)),
    (1_500, (181, 181, 143)),
    (2_300, (165, 164, 133)),
    (3_200, (139, 151, 137)),
    (4_200, (109, 132, 127)),
    (5_200, (91, 113, 113)),
    (6_000, (224, 229, 223)),
]
terrain_rgb = interpolate_palette(filled_elevation, terrain_stops)
primary_light = hillshade(filled_elevation, xres_m, yres_m, azimuth=315, altitude=38)
fill_light = hillshade(filled_elevation, xres_m, yres_m, azimuth=45, altitude=52)
combined_light = 0.72 * primary_light + 0.28 * fill_light

# Multi-scale local relief adds readable valleys without inventing geometry.
local_relief = filled_elevation - gaussian_filter(filled_elevation, sigma=7)
relief_scale = np.nanpercentile(np.abs(local_relief[~mask]), 94)
local_relief = np.clip(local_relief / max(relief_scale, 1), -1, 1)
light_factor = 0.73 + 0.42 * combined_light + 0.06 * local_relief
terrain_rgb *= light_factor[..., None]
terrain_alpha = np.where(mask, 0, 232)
save_rgba(TERRAIN_OUTPUT, terrain_rgb, terrain_alpha)

# Read the original CLCD ArcInfo Grid rather than the pre-colored PNG. The
# source is categorical, so mode resampling is used when reducing it to the
# common DEM output size; no bilinear interpolation is applied to class IDs.
with rasterio.open(LANDCOVER_GRID_PATH, driver="AIG") as source:
    landcover = source.read(
        1,
        out_shape=elevation.shape,
        resampling=rasterio.enums.Resampling.mode,
        masked=True,
    )

landcover_values = np.asarray(landcover.filled(0), dtype=np.uint8)
valid_cover = (~np.ma.getmaskarray(landcover)) & (~mask)
# CLCD 2025 functional grouping for the exhibition texture. Grouping is done
# before color mixing so nine source classes cannot average into muddy colors.
functional_groups = {
    "waterWetland": {5, 9},
    "naturalVegetation": {2, 3, 4},
    "agriculture": {1},
    "lowCoverArtificial": {6, 7, 8},
}
group_palette = {
    "waterWetland": (103, 163, 169),       # clean blue-teal
    "naturalVegetation": (151, 177, 129),  # soft sage
    "agriculture": (211, 178, 108),        # pale wheat
    "lowCoverArtificial": (173, 161, 171), # cool mauve-grey
}
observed_classes = set(np.unique(landcover_values[valid_cover]).tolist())
known_classes = set().union(*functional_groups.values())
unknown_classes = sorted(observed_classes - known_classes)
if unknown_classes:
    raise ValueError(f"Unmapped CLCD classes: {unknown_classes}")

local_valid = uniform_filter(valid_cover.astype(np.float32), size=11, mode="constant")
surface_rgb = np.zeros((*valid_cover.shape, 3), dtype=np.float32)
dominance = np.zeros(valid_cover.shape, dtype=np.float32)
for group_name, classes in functional_groups.items():
    category = np.isin(landcover_values, list(classes))
    proportion = uniform_filter(category.astype(np.float32), size=11, mode="constant")
    proportion = np.divide(proportion, local_valid, out=np.zeros_like(proportion), where=local_valid > 0)
    surface_rgb += proportion[..., None] * np.asarray(group_palette[group_name], dtype=np.float32)
    dominance = np.maximum(dominance, proportion)

# Mixed cells remain softer; dominant areas receive slightly more color.
surface_alpha = np.where(valid_cover, 50 + 42 * dominance, 0)
save_rgba(SURFACE_OUTPUT, surface_rgb, surface_alpha)

# Rasterize existing mapped waters and turn pixel distance into a subtle
# cartographic fade. Its width is deliberately not published as a legal or
# ecological buffer distance.
river_geometries = load_geojson_geometries(RIVERS_PATH)
lake_geometries = load_geojson_geometries(LAKES_PATH)
water_mask = rasterize(
    [(geometry, 1) for geometry in river_geometries + lake_geometries],
    out_shape=elevation.shape,
    transform=transform,
    fill=0,
    all_touched=True,
    dtype=np.uint8,
).astype(bool)
distance_pixels = distance_transform_edt(~water_mask)
near_water = np.exp(-distance_pixels / 10.0)
mid_water = np.exp(-distance_pixels / 28.0)
riparian_strength = np.clip(0.72 * near_water + 0.28 * mid_water, 0, 1)
riparian_strength[mask] = 0
riparian_rgb = np.empty((*mask.shape, 3), dtype=np.float32)
riparian_rgb[:] = (66, 131, 143)
riparian_alpha = 62 * riparian_strength
save_rgba(RIPARIAN_OUTPUT, riparian_rgb, riparian_alpha)

metadata = {
    "crs": crs,
    "bounds": [bounds.left, bounds.bottom, bounds.right, bounds.top],
    "size": [elevation.shape[1], elevation.shape[0]],
    "layers": {
        "terrain-relief.png": {
            "inputs": [str(DEM_PATH.relative_to(PROJECT_ROOT))],
            "method": "hypsometric tint, multidirectional hillshade, multiscale local relief",
            "cartographic_parameters": {
                "primary_light": {"azimuth": 315, "altitude": 38, "weight": 0.72},
                "fill_light": {"azimuth": 45, "altitude": 52, "weight": 0.28},
                "local_relief_sigma_pixels": 7,
            },
        },
        "surface-texture-v4.png": {
            "inputs": [str(LANDCOVER_GRID_PATH.relative_to(PROJECT_ROOT))],
            "method": "CLCD 1-9 classes read from ArcInfo Grid, mode-resampled to DEM size, grouped into four functions, then 11 x 11 local group proportions",
            "functional_groups": {
                "waterWetland": "CLCD 5 water + 9 wetland",
                "naturalVegetation": "CLCD 2 forest + 3 shrubland + 4 grassland",
                "agriculture": "CLCD 1 cropland",
                "lowCoverArtificial": "CLCD 6 snow/ice + 7 bare land + 8 impervious surface",
            },
            "meaning": "four functional surface-cover groups; not an ecological region or habitat boundary",
        },
        "riparian-influence.png": {
            "inputs": [
                str(RIVERS_PATH.relative_to(PROJECT_ROOT)),
                str(LAKES_PATH.relative_to(PROJECT_ROOT)),
            ],
            "method": "distance fade from rasterized mapped rivers and lakes",
            "meaning": "cartographic river-near emphasis; not a regulatory buffer or migration corridor",
        },
        "terrain-context.png": {
            "inputs": [
                str((PROJECT_ROOT / "地图基本底图数据" / "DEM" / "DEM_90m_Copernicus_32-44N_90-120E.tif").relative_to(PROJECT_ROOT)),
            ],
            "method": "percentile-scaled regional relief, multidirectional hillshade, warm-stone neutral palette",
            "meaning": "visual terrain context; high relief is not encoded as water-blue",
        },
    },
}
with METADATA_OUTPUT.open("w", encoding="utf-8") as stream:
    json.dump(metadata, stream, ensure_ascii=False, indent=2)

for output in [TERRAIN_OUTPUT, SURFACE_OUTPUT, RIPARIAN_OUTPUT, METADATA_OUTPUT]:
    print(f"wrote {output.relative_to(PROJECT_ROOT)}")
