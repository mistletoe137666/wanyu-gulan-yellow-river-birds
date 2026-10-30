"""Render branded local terrain/wetland close-ups for five showcase habitats.

The output is an RGBA atlas overlay, not satellite imagery. It combines the
project DEM, the 2015 wetland classification raster, and verified habitat
water polygons where those polygons actually exist.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
import rasterio
from PIL import Image
from rasterio.enums import Resampling
from rasterio.features import rasterize
from rasterio.transform import from_bounds
from rasterio.warp import reproject
from scipy.ndimage import binary_dilation, binary_erosion, gaussian_filter


ROOT = Path(__file__).resolve().parents[1]
DEM_SOURCE = ROOT / "地图基本底图数据" / "DEM" / "DEM_90m_Copernicus_32-44N_90-120E.tif"
WETLAND_SOURCE = (
    ROOT
    / "地图基本底图数据"
    / "研究区湿地"
    / "2015年中国30m分辨率沼泽湿地空间分布数据集-数据实体"
    / "2015年中国30 m分辨率沼泽湿地空间分布数据集-数据实体"
    / "2015年中国30 m分辨率沼泽湿地空间分布数据集-数据实体.tif"
)
WETLAND_DATA = ROOT / "src" / "data" / "wetlands.json"
HABITAT_SURFACES = ROOT / "public" / "data" / "habitat-water-surfaces.geojson"
OUTPUT_DIR = ROOT / "public" / "data" / "habitat-closeups"
MANIFEST = ROOT / "public" / "data" / "habitat-closeups.json"
WIDTH, HEIGHT = 1200, 800

PAPER = np.array([244, 241, 232], dtype=np.float32)
PAPER_DEEP = np.array([232, 227, 212], dtype=np.float32)
INK = np.array([31, 54, 58], dtype=np.float32)
CLASS_COLORS = {
    1: "#7FA889",  # herbaceous marsh
    2: "#4F8FA3",  # river
    3: "#315F87",  # lake
    4: "#5F876F",  # woody marsh
    5: "#A98B5F",  # reservoir / pond
    6: "#B3945E",  # canal
    7: "#559A89",  # coastal herbaceous marsh
    8: "#70AAA1",  # coastal woody marsh
    9: "#A9819A",  # marine aquaculture
    10: "#B1A387",  # beach
    11: "#4B9785",  # estuarine water
    12: "#5B7F9F",  # shallow sea
    13: "#73A4B9",  # lagoon
    14: "#99985F",  # salt pan
}

# Bounds are deliberately geographic rather than invented habitat outlines.
# Their linear span is 2.15 times the first close-up edition, giving each site
# enough rendered context for a pitched desktop camera without exposing the
# unrendered basemap around the atlas image.
CLOSEUPS = {
    "w09": {"bounds": [110.15775, 34.21375, 112.37225, 35.39625], "zoom": 8.45},
    "w13": {"bounds": [117.79000, 36.76525, 120.37000, 38.76475], "zoom": 8.05},
    "w15": {"bounds": [95.59700, 32.26000, 97.40300, 33.98000], "zoom": 8.45},
    "w16": {"bounds": [98.59325, 35.82075, 101.79675, 37.94925], "zoom": 7.95},
    "w19": {"bounds": [109.42850, 38.75600, 110.33150, 39.44400], "zoom": 9.05},
}
MATCHED_BOUNDARIES = {"w16", "w19"}


def hex_rgb(value: str) -> np.ndarray:
    value = value.lstrip("#")
    return np.array([int(value[offset : offset + 2], 16) for offset in (0, 2, 4)], dtype=np.uint8)


def read_projected(source, bounds: list[float], resampling: Resampling, dtype) -> np.ndarray:
    west, south, east, north = bounds
    floating = np.issubdtype(np.dtype(dtype), np.floating)
    destination_nodata = np.nan if floating else 0
    destination = np.full((HEIGHT, WIDTH), destination_nodata, dtype=dtype)
    reproject(
        source=rasterio.band(source, 1),
        destination=destination,
        src_transform=source.transform,
        src_crs=source.crs,
        src_nodata=source.nodata,
        dst_transform=from_bounds(west, south, east, north, WIDTH, HEIGHT),
        dst_crs="EPSG:4326",
        dst_nodata=destination_nodata,
        resampling=resampling,
        num_threads=4,
    )
    return destination


def robust_scale(values: np.ndarray, mask: np.ndarray) -> np.ndarray:
    valid = values[mask]
    if not valid.size:
        return np.zeros_like(values, dtype=np.float32)
    low, high = np.percentile(valid, [3, 97])
    if high <= low:
        return np.zeros_like(values, dtype=np.float32)
    return np.clip((values - low) / (high - low), 0, 1).astype(np.float32)


def terrain_rgba(dem: np.ndarray, bounds: list[float], wetland_id: str) -> np.ndarray:
    valid = np.isfinite(dem) & (dem > -500)
    fill_value = float(np.median(dem[valid])) if valid.any() else 0.0
    elevation = np.where(valid, dem, fill_value).astype(np.float32)
    west, south, east, north = bounds
    center_latitude = (south + north) / 2
    xres_m = ((east - west) / WIDTH) * 111320 * np.cos(np.deg2rad(center_latitude))
    yres_m = ((north - south) / HEIGHT) * 111320
    dz_dx = np.gradient(elevation, axis=1) / max(xres_m, 1)
    dz_dy = -np.gradient(elevation, axis=0) / max(yres_m, 1)
    slope = np.arctan(np.hypot(dz_dx, dz_dy))
    aspect = np.arctan2(-dz_dx, -dz_dy)
    azimuth = np.deg2rad(315)
    altitude = np.deg2rad(43)
    shade = np.clip(
        np.sin(altitude) * np.cos(slope)
        + np.cos(altitude) * np.sin(slope) * np.cos(azimuth - aspect),
        0,
        1,
    )
    elevation_scale = robust_scale(elevation, valid) ** 0.72
    local_relief = elevation - gaussian_filter(elevation, sigma=18)
    relief_scale = robust_scale(np.abs(local_relief), valid) * np.sign(local_relief)
    tone = np.clip(0.18 + 0.58 * elevation_scale, 0, 1)
    base = PAPER[None, None, :] * (1 - tone[..., None]) + PAPER_DEEP[None, None, :] * tone[..., None]
    light = 0.90 + 0.22 * shade + 0.055 * relief_scale
    rgb = base * light[..., None]
    shadow = np.clip((0.52 - shade) * 0.22, 0, 0.12)
    rgb = rgb * (1 - shadow[..., None]) + INK[None, None, :] * shadow[..., None]

    # Deterministic, near-imperceptible paper grain avoids a sterile flat wash.
    seed = sum(ord(character) for character in wetland_id)
    grain = np.random.default_rng(seed).normal(0, 1.15, (HEIGHT, WIDTH, 1))
    rgb = np.clip(rgb + grain, 0, 255).astype(np.uint8)
    alpha = np.where(valid, 158, 0).astype(np.uint8)
    return np.dstack([rgb, alpha])


def render_wetlands(rgba: np.ndarray, classes: np.ndarray) -> None:
    wet_mask = (classes >= 1) & (classes <= 14)
    if not wet_mask.any():
        return
    shore = binary_dilation(wet_mask, iterations=2) & ~wet_mask
    rgba[shore, :3] = np.array([44, 94, 100], dtype=np.uint8)
    rgba[shore, 3] = np.maximum(rgba[shore, 3], 126)
    for value, color in CLASS_COLORS.items():
        mask = classes == value
        rgba[mask, :3] = hex_rgb(color)
        rgba[mask, 3] = 232


def render_verified_boundary(rgba: np.ndarray, geometry: dict, bounds: list[float]) -> None:
    transform = from_bounds(*bounds, WIDTH, HEIGHT)
    water_mask = rasterize(
        [(geometry, 1)],
        out_shape=(HEIGHT, WIDTH),
        transform=transform,
        fill=0,
        dtype="uint8",
        all_touched=True,
    ).astype(bool)
    if not water_mask.any():
        raise RuntimeError("Verified habitat boundary does not intersect its close-up bounds")
    rgba[water_mask, :3] = hex_rgb("#315F87")
    rgba[water_mask, 3] = 234
    outline = binary_dilation(water_mask, iterations=2) & ~binary_erosion(water_mask, iterations=1)
    rgba[outline, :3] = hex_rgb("#244B69")
    rgba[outline, 3] = 244


def load_inputs() -> tuple[dict, dict]:
    wetland_collection = json.loads(WETLAND_DATA.read_text(encoding="utf-8"))
    wetlands = {item["id"]: item for item in wetland_collection.get("wetlands", [])}
    surface_collection = json.loads(HABITAT_SURFACES.read_text(encoding="utf-8"))
    surfaces = {
        feature.get("properties", {}).get("wetlandId"): feature
        for feature in surface_collection.get("features", [])
        if feature.get("properties", {}).get("wetlandId") in MATCHED_BOUNDARIES
    }
    missing_wetlands = sorted(set(CLOSEUPS) - set(wetlands))
    missing_surfaces = sorted(MATCHED_BOUNDARIES - set(surfaces))
    if missing_wetlands or missing_surfaces:
        raise RuntimeError(f"Missing close-up inputs: wetlands={missing_wetlands}, surfaces={missing_surfaces}")
    return wetlands, surfaces


def build_manifest_item(wetland: dict, config: dict, boundary_rendered: bool) -> dict:
    west, south, east, north = config["bounds"]
    focus_center = [(west + east) / 2, (south + north) / 2]
    return {
        "wetlandId": wetland["id"],
        "name": wetland["name"],
        "imageUrl": f"/data/habitat-closeups/{wetland['id']}.png",
        "bounds": {"west": west, "south": south, "east": east, "north": north},
        "focusCenter": [round(value, 6) for value in focus_center],
        "suggestedZoom": {"initial": config["zoom"], "minimum": round(max(7, config["zoom"] - 1.35), 2), "maximum": 18},
        "cameraMode": "viewport-cover",
        "coverageScale": 2.15,
        "realBoundary": boundary_rendered,
        "boundaryStatus": "matched" if boundary_rendered else "not-drawn",
    }


def render() -> None:
    wetlands, surfaces = load_inputs()
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    items = []
    with rasterio.open(DEM_SOURCE) as dem_source, rasterio.open(WETLAND_SOURCE) as wetland_source:
        for wetland_id, config in CLOSEUPS.items():
            bounds = config["bounds"]
            dem = read_projected(dem_source, bounds, Resampling.bilinear, np.float32)
            classes = read_projected(wetland_source, bounds, Resampling.nearest, np.uint8)
            rgba = terrain_rgba(dem, bounds, wetland_id)
            render_wetlands(rgba, classes)
            boundary_rendered = wetland_id in MATCHED_BOUNDARIES
            if boundary_rendered:
                render_verified_boundary(rgba, surfaces[wetland_id]["geometry"], bounds)
            Image.fromarray(rgba, mode="RGBA").save(OUTPUT_DIR / f"{wetland_id}.png", optimize=True)
            items.append(build_manifest_item(wetlands[wetland_id], config, boundary_rendered))

    manifest = {
        "version": "habitat-closeups-v2",
        "coordinateSystem": "WGS84",
        "rendering": "local-dem-wetland-atlas",
        "items": items,
    }
    MANIFEST.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    validate()
    print(f"Rendered {len(items)} branded habitat close-ups in {OUTPUT_DIR}")


def validate() -> None:
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    items = manifest.get("items", [])
    ids = [item.get("wetlandId") for item in items]
    if ids != list(CLOSEUPS):
        raise RuntimeError(f"Close-up manifest IDs are not exact or stable: {ids}")
    wetlands, _surfaces = load_inputs()
    for item in items:
        wetland_id = item["wetlandId"]
        image_path = ROOT / "public" / item["imageUrl"].lstrip("/")
        with Image.open(image_path) as image:
            if image.mode != "RGBA" or image.size != (WIDTH, HEIGHT):
                raise RuntimeError(f"Unexpected image format for {wetland_id}: {image.mode} {image.size}")
            alpha = np.asarray(image.getchannel("A"))
            if int(np.count_nonzero(alpha)) < WIDTH * HEIGHT * 0.6 or int(alpha.max()) == 0:
                raise RuntimeError(f"Close-up image is blank or mostly empty: {wetland_id}")
        bounds = item["bounds"]
        longitude = float(wetlands[wetland_id]["longitude"])
        latitude = float(wetlands[wetland_id]["latitude"])
        if not (bounds["west"] <= longitude <= bounds["east"] and bounds["south"] <= latitude <= bounds["north"]):
            raise RuntimeError(f"Habitat center lies outside close-up bounds: {wetland_id}")
        expected_boundary = wetland_id in MATCHED_BOUNDARIES
        if bool(item.get("realBoundary")) != expected_boundary:
            raise RuntimeError(f"Incorrect real-boundary flag: {wetland_id}")
    print(f"Validated {len(items)} close-ups at {WIDTH}x{HEIGHT}; boundary overlays={sorted(MATCHED_BOUNDARIES)}")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--validate-only", action="store_true")
    args = parser.parse_args()
    validate() if args.validate_only else render()


if __name__ == "__main__":
    main()
