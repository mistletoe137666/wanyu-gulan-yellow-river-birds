"""Build the web-ready 2015 wetland/water classification raster.

The source is a national 30 m thematic GeoTIFF in a Krasovsky Albers CRS.
This script keeps only the Yellow River basin, reprojects to WGS84, and
downsamples with nearest-neighbour resampling for a compact map overview.
"""

from __future__ import annotations

import json
import hashlib
import re
import subprocess
from pathlib import Path

import numpy as np
import rasterio
from PIL import Image
from rasterio.enums import Resampling
from rasterio.features import geometry_mask, rasterize
from rasterio.windows import Window, from_bounds
from rasterio.warp import reproject, transform_bounds, transform_geom
from shapely.geometry import mapping, shape
from shapely.ops import unary_union


ROOT = Path(__file__).resolve().parents[1]
SOURCE = (
    ROOT
    / "地图基本底图数据"
    / "研究区湿地"
    / "2015年中国30m分辨率沼泽湿地空间分布数据集-数据实体"
    / "2015年中国30 m分辨率沼泽湿地空间分布数据集-数据实体"
    / "2015年中国30 m分辨率沼泽湿地空间分布数据集-数据实体.tif"
)
BASIN = ROOT / "public" / "data" / "basin.geojson"
LAKES = ROOT / "public" / "data" / "lakes-named.geojson"
OUTPUT = ROOT / "public" / "data" / "wetland-water-2015.png"
OUTSIDE_OUTPUT = ROOT / "public" / "data" / "wetland-water-2015-outside-lakes.png"
METADATA = ROOT / "public" / "data" / "wetland-water-2015.json"
CLASSIFIED_LAKES = ROOT / "public" / "data" / "lakes-classified-2015.geojson"
RESOLUTION = 0.01
MINIMUM_LAKE_COVERAGE = 0.10
CLASSIFICATION_ALGORITHM_VERSION = "1.0.0"
FALLBACK_RULE_VERSION = "name-semantic-v1"

# VALUE values and names are validated against the source raster's VAT table.
# Display colors are intentionally tuned for this project's warm paper/terrain
# basemap: blue-teal hues describe open water, sage hues describe marshes, and
# restrained ochre/rose hues distinguish artificial or coastal surfaces.
CATEGORIES = [
    (1, "草本沼泽", "#7FA889"),
    (2, "河流", "#4F8FA3"),
    (3, "湖泊", "#315F87"),
    (4, "木本沼泽", "#5F876F"),
    (5, "水库/坑塘", "#A98B5F"),
    (6, "运河/水渠", "#B3945E"),
    (7, "滨海草本沼泽", "#559A89"),
    (8, "滨海木本沼泽", "#70AAA1"),
    (9, "海水养殖池", "#A9819A"),
    (10, "海滩", "#B1A387"),
    (11, "河口水域", "#4B9785"),
    (12, "浅海水域", "#5B7F9F"),
    (13, "潟湖", "#73A4B9"),
    (14, "盐田", "#99985F"),
]


def read_basin_geometry() -> dict:
    collection = json.loads(BASIN.read_text(encoding="utf-8"))
    features = collection.get("features", [])
    if not features:
        raise RuntimeError(f"No basin geometry found in {BASIN}")
    geometries = [feature["geometry"] for feature in features if feature.get("geometry")]
    return {"type": "GeometryCollection", "geometries": geometries}


def polygonal_part(geometry):
    """Return only polygonal pieces from an intersection result."""
    if geometry.geom_type in {"Polygon", "MultiPolygon"}:
        return geometry
    polygons = [part for part in getattr(geometry, "geoms", []) if part.geom_type in {"Polygon", "MultiPolygon"}]
    return unary_union(polygons) if polygons else None


def stable_lake_id(feature: dict) -> str:
    geometry = shape(feature["geometry"]).normalize()
    properties = feature.get("properties", {})
    identity = "\0".join(
        str(properties.get(key) or "").strip() for key in ("name", "period", "source")
    ).encode("utf-8")
    digest = hashlib.sha1(geometry.wkb + b"\0" + identity).hexdigest()[:12]
    return f"hyda-{digest}"


def hex_rgb(value: str) -> tuple[int, int, int]:
    value = value.lstrip("#")
    return tuple(int(value[offset : offset + 2], 16) for offset in (0, 2, 4))


def read_source_categories() -> list[dict]:
    """Read and validate the thematic class names/codes from the source VAT."""
    info = json.loads(
        subprocess.check_output(
            ["gdalinfo", "-json", str(SOURCE)], text=True, encoding="utf-8", errors="replace"
        )
    )
    rows = info["bands"][0]["rat"]["row"]
    by_value = {int(row["f"][0]): row["f"] for row in rows}
    categories = []
    for value, expected_name, color in CATEGORIES:
        fields = by_value.get(value)
        if not fields or str(fields[3]) != expected_name:
            raise RuntimeError(
                f"Unexpected VAT class for VALUE={value}: "
                f"{fields[3] if fields else 'missing'}"
            )
        categories.append(
            {"value": value, "code": str(fields[2]), "name": expected_name, "color": color}
        )
    return categories


def lake_attribute_fallback(name: str, category_by_value: dict[int, dict]) -> tuple[dict, str]:
    """Choose a stable display class when the older raster has insufficient coverage."""
    label = str(name or "").strip()
    if re.search(r"水库|库$", label):
        return category_by_value[5], "reservoir_name"
    if re.search(r"盐湖|盐池|盐田", label):
        return category_by_value[14], "saltwater_name"
    return category_by_value[3], "default_lake"


def classify_lakes(source, basin_shape, source_categories: list[dict]) -> tuple[list[dict], dict]:
    collection = json.loads(LAKES.read_text(encoding="utf-8"))
    category_by_value = {category["value"]: category for category in source_categories}
    features = []
    seen_ids = set()
    class_counts = {category["value"]: 0 for category in source_categories}
    raster_reason_counts = {
        "no_valid_pixels": 0,
        "coverage_below_10pct": 0,
        "dominant_tie": 0,
    }
    fallback_rule_counts = {"reservoir_name": 0, "saltwater_name": 0, "default_lake": 0}
    raster_dominant_count = 0

    for source_index, feature in enumerate(collection.get("features", [])):
        source_geometry = shape(feature["geometry"])
        if source_geometry.is_empty or not basin_shape.intersects(source_geometry):
            continue
        clipped_geometry = polygonal_part(source_geometry.intersection(basin_shape))
        if clipped_geometry is None or clipped_geometry.is_empty or clipped_geometry.area <= 0:
            continue

        lake_id = stable_lake_id(feature)
        if lake_id in seen_ids:
            raise RuntimeError(f"Duplicate stable lake ID: {lake_id}")
        seen_ids.add(lake_id)

        projected_geometry = transform_geom(
            "EPSG:4326",
            source.crs,
            mapping(clipped_geometry),
            precision=2,
        )
        projected_bounds = shape(projected_geometry).bounds
        window = from_bounds(*projected_bounds, transform=source.transform).round_offsets().round_lengths()
        window = window.intersection(Window(0, 0, source.width, source.height))
        values = source.read(1, window=window)
        inside = geometry_mask(
            [projected_geometry],
            out_shape=values.shape,
            transform=source.window_transform(window),
            invert=True,
            all_touched=False,
        )
        inside_pixel_count = int(inside.sum())
        valid_values = values[inside & (values >= 1) & (values <= 14)]
        valid_pixel_count = int(valid_values.size)
        coverage_ratio = valid_pixel_count / inside_pixel_count if inside_pixel_count else 0.0

        class_shares = []
        dominant_category = None
        dominant_share = None
        raster_insufficient_reason = None
        if valid_pixel_count:
            unique_values, pixel_counts = np.unique(valid_values, return_counts=True)
            class_shares = [
                {
                    "value": int(value),
                    "pixel_count": int(count),
                    "share": round(float(count / valid_pixel_count), 6),
                }
                for value, count in zip(unique_values, pixel_counts)
            ]
            highest_count = int(pixel_counts.max())
            dominant_indexes = np.flatnonzero(pixel_counts == highest_count)
            if coverage_ratio < MINIMUM_LAKE_COVERAGE:
                raster_insufficient_reason = "coverage_below_10pct"
            elif len(dominant_indexes) > 1:
                raster_insufficient_reason = "dominant_tie"
            else:
                dominant_value = int(unique_values[dominant_indexes[0]])
                dominant_category = category_by_value[dominant_value]
                dominant_share = highest_count / valid_pixel_count
        else:
            raster_insufficient_reason = "no_valid_pixels"

        if dominant_category:
            classification_status = "classified"
            classification_basis = "raster_dominant"
            fallback_rule = None
            raster_dominant_count += 1
        else:
            dominant_category, fallback_rule = lake_attribute_fallback(
                feature.get("properties", {}).get("name"), category_by_value
            )
            classification_status = "fallback"
            classification_basis = "lake_attribute_fallback"
            fallback_rule_counts[fallback_rule] += 1
            raster_reason_counts[raster_insufficient_reason] += 1
        class_counts[dominant_category["value"]] += 1

        source_properties = feature.get("properties", {})
        properties = {
            "lake_id": lake_id,
            "source_index": source_index,
            "name": source_properties.get("name") or "",
            "period": source_properties.get("period"),
            "source": source_properties.get("source") or "HYDA",
            "classification_status": classification_status,
            "raster_status": "classified" if classification_basis == "raster_dominant" else "insufficient",
            "classification_basis": classification_basis,
            "fallback_rule": fallback_rule,
            "raster_insufficient_reason": raster_insufficient_reason,
            "dominant_value": dominant_category["value"],
            "dominant_code": dominant_category["code"],
            "dominant_name": dominant_category["name"],
            "dominant_color": dominant_category["color"],
            "dominant_share": round(float(dominant_share), 6) if dominant_share is not None else None,
            "inside_pixel_count": inside_pixel_count,
            "valid_pixel_count": valid_pixel_count,
            "coverage_ratio": round(float(coverage_ratio), 6),
            "class_shares": class_shares,
        }
        features.append(
            {
                "type": "Feature",
                "id": lake_id,
                "properties": properties,
                "geometry": mapping(clipped_geometry),
            }
        )

    summary = {
        "total": len(features),
        "raster_dominant": raster_dominant_count,
        "attribute_fallback": len(features) - raster_dominant_count,
        "class_counts": class_counts,
        "fallback_rule_counts": fallback_rule_counts,
        "raster_insufficient_reason_counts": raster_reason_counts,
    }
    if summary["raster_dominant"] + summary["attribute_fallback"] != summary["total"]:
        raise RuntimeError("Lake classification totals do not balance")
    return features, summary


def main() -> None:
    source_categories = read_source_categories()
    basin_geometry = read_basin_geometry()
    basin_shape = unary_union([shape(geometry) for geometry in basin_geometry["geometries"]])

    with rasterio.open(SOURCE) as source:
        west, south, east, north = transform_bounds(
            source.crs,
            "EPSG:4326",
            *source.bounds,
            densify_pts=21,
        )
        # Use the basin's geographic bounds, not the national source bounds.
        coordinates = []
        for geometry in basin_geometry["geometries"]:
            def walk(value):
                if value and isinstance(value[0], (int, float)):
                    coordinates.append(value)
                else:
                    for child in value:
                        walk(child)

            walk(geometry["coordinates"])
        west = max(west, min(point[0] for point in coordinates))
        south = max(south, min(point[1] for point in coordinates))
        east = min(east, max(point[0] for point in coordinates))
        north = min(north, max(point[1] for point in coordinates))

        width = int(np.ceil((east - west) / RESOLUTION))
        height = int(np.ceil((north - south) / RESOLUTION))
        north = south + height * RESOLUTION
        transform = rasterio.transform.from_origin(west, north, RESOLUTION, RESOLUTION)

        classes = np.zeros((height, width), dtype=np.uint8)
        reproject(
            source=rasterio.band(source, 1),
            destination=classes,
            src_transform=source.transform,
            src_crs=source.crs,
            src_nodata=0,
            dst_transform=transform,
            dst_crs="EPSG:4326",
            dst_nodata=0,
            resampling=Resampling.nearest,
            num_threads=4,
        )
        classified_lake_features, lake_summary = classify_lakes(
            source,
            basin_shape,
            source_categories,
        )

    basin_mask = rasterize(
        [(basin_geometry, 1)],
        out_shape=classes.shape,
        transform=transform,
        fill=0,
        dtype="uint8",
        all_touched=False,
    )
    classes[basin_mask == 0] = 0

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    # Keep the complete basin raster as a reference asset. The map loads the
    # lake-excluded companion so current lake polygons remain the visual authority.
    lake_mask = rasterize(
        [(feature["geometry"], 1) for feature in classified_lake_features],
        out_shape=classes.shape,
        transform=transform,
        fill=0,
        dtype="uint8",
        all_touched=False,
    )
    outside_lake_classes = classes.copy()
    outside_lake_classes[lake_mask == 1] = 0

    def write_rgba(path: Path, values: np.ndarray) -> None:
        rgba = np.zeros((height, width, 4), dtype=np.uint8)
        for value, _name, color in CATEGORIES:
            rgba[values == value, :3] = hex_rgb(color)
        rgba[:, :, 3] = np.where(values > 0, 190, 0).astype(np.uint8)
        Image.fromarray(rgba, mode="RGBA").save(path, optimize=True)

    write_rgba(OUTPUT, classes)
    write_rgba(OUTSIDE_OUTPUT, outside_lake_classes)

    for category in source_categories:
        value = category["value"]
        category["pixel_count"] = int(np.count_nonzero(classes == value))
        category["outside_lake_pixel_count"] = int(np.count_nonzero(outside_lake_classes == value))
        category["lake_count"] = int(lake_summary["class_counts"][value])

    classified_lakes = {
        "type": "FeatureCollection",
        "metadata": {
            "title": "2015年黄河流域湖泊主导湿地/水体分类",
            "source_lakes": str(LAKES.relative_to(ROOT)),
            "source_raster": str(SOURCE.relative_to(ROOT)),
            "scope": "public/data/basin.geojson · 黄河流域交集",
            "crs": "EPSG:4326",
            "classification_algorithm_version": CLASSIFICATION_ALGORITHM_VERSION,
            "pixel_inclusion": "pixel center within basin-clipped lake geometry",
            "minimum_valid_coverage": MINIMUM_LAKE_COVERAGE,
            "fallback_rule_version": FALLBACK_RULE_VERSION,
            "summary": lake_summary,
            "categories": source_categories,
        },
        "features": classified_lake_features,
    }
    CLASSIFIED_LAKES.write_text(
        json.dumps(classified_lakes, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )

    metadata = {
        "title": "2015年中国30 m分辨率沼泽湿地空间分布数据集 · 黄河流域分类概览",
        "source": str(SOURCE.relative_to(ROOT)),
        "scope": "public/data/basin.geojson · 黄河流域",
        "crs": "EPSG:4326",
        "resolution_degrees": RESOLUTION,
        "bounds": [[south, west], [north, east]],
        "nodata": 0,
        "alpha": 190,
        "classification_algorithm_version": CLASSIFICATION_ALGORITHM_VERSION,
        "source_year_note": "湖泊面来自当前 HYDA 数据，分类栅格为 2015 年；湖泊边界优先，栅格只作为面内证据。",
        "lake_priority": "current lake geometry and attributes take precedence over the 2015 raster",
        "outside_lake_raster": {
            "asset": f"/data/{OUTSIDE_OUTPUT.name}",
            "scope": "basin pixels outside current lake polygons",
        },
        "lake_classification": {
            "asset": f"/data/{CLASSIFIED_LAKES.name}",
            "minimum_valid_coverage": MINIMUM_LAKE_COVERAGE,
            "pixel_inclusion": "pixel center within basin-clipped lake geometry",
            "fallback_rule_version": FALLBACK_RULE_VERSION,
            "fallback_rules": {
                "reservoir_name": "name matches 水库 or ends with 库",
                "saltwater_name": "name contains 盐湖, 盐池 or 盐田",
                "default_lake": "all other names use 湖泊",
            },
            "summary": lake_summary,
        },
        "categories": source_categories,
    }
    METADATA.write_text(json.dumps(metadata, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"saved {OUTPUT} ({width}x{height})")
    print(f"saved {METADATA}")
    print(f"saved {CLASSIFIED_LAKES} ({lake_summary['total']} lake features)")
    print(
        f"raster_dominant={lake_summary['raster_dominant']} "
        f"attribute_fallback={lake_summary['attribute_fallback']}"
    )
    print(f"bounds={metadata['bounds']}")


if __name__ == "__main__":
    main()
