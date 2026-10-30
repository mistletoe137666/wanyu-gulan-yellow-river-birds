"""Prepare graded river layers with retained, subdued out-of-basin context."""

import json
from pathlib import Path

import geopandas as gpd
from pyproj import Geod
from shapely.geometry import box, mapping
from shapely.ops import unary_union


ROOT = Path(__file__).resolve().parents[1]
SOURCE_DIR = ROOT / "地图基本底图数据" / "研究区河流"
BASIN_SOURCE = ROOT / "public" / "data" / "basin.geojson"
OUTPUT_DIR = ROOT / "public" / "data"
STUDY_BOX = box(90, 32, 120, 44)
GEOD = Geod(ellps="WGS84")
MAJOR_TRIBUTARY_LENGTH_KM = 200
VISUAL_LEVEL_2_NAMES = {"渭河", "汾河"}


def read_dbf_names(dbf_path: Path) -> list[str]:
    # The DBFs declare code page 0 even though NAME bytes are UTF-8.
    raw_dbf = dbf_path.read_bytes()
    header_length = int.from_bytes(raw_dbf[8:10], "little")
    record_length = int.from_bytes(raw_dbf[10:12], "little")
    field_offset = 1
    name_offset = None
    name_length = None
    for offset in range(32, header_length - 1, 32):
        descriptor = raw_dbf[offset : offset + 32]
        field_name = descriptor[:11].split(b"\0", 1)[0].decode("ascii", errors="ignore")
        length = descriptor[16]
        if field_name == "NAME":
            name_offset, name_length = field_offset, length
            break
        field_offset += length
    if name_offset is None:
        raise RuntimeError(f"NAME field was not found in {dbf_path.name}")

    names = []
    for start in range(header_length, len(raw_dbf), record_length):
        record = raw_dbf[start : start + record_length]
        if not record or record[:1] == b"*":
            names.append("")
            continue
        value = record[name_offset : name_offset + name_length].strip()
        names.append(value.decode("utf-8", errors="replace"))
    return names


basin = gpd.read_file(BASIN_SOURCE).to_crs(4326)
basin_geometry = basin.geometry.union_all().intersection(STUDY_BOX)


def line_only(geometry):
    if geometry is None or geometry.is_empty:
        return None
    if geometry.geom_type in ("LineString", "MultiLineString"):
        return geometry
    if geometry.geom_type == "GeometryCollection":
        lines = [part for part in geometry.geoms if part.geom_type in ("LineString", "MultiLineString") and not part.is_empty]
        return unary_union(lines) if lines else None
    return None


def visual_level(source_level: int, name: str, total_length_km: float, primary_channel: bool) -> int:
    if not primary_channel:
        return 4
    if source_level == 2 or name in VISUAL_LEVEL_2_NAMES:
        return 2
    if source_level == 3 or total_length_km >= MAJOR_TRIBUTARY_LENGTH_KM:
        return 3
    return 4


def prepare_layer(source_name: str, output_name: str, levels: tuple[int, ...], level_field: str, simplify: float) -> None:
    source = SOURCE_DIR / source_name
    names = read_dbf_names(source.with_suffix(".dbf"))
    gdf = gpd.read_file(source, encoding="utf-8").to_crs(4326)
    gdf["_decoded_name"] = names[: len(gdf)]
    gdf = gdf[gdf.geometry.notna() & gdf[level_field].isin(levels) & gdf.geometry.intersects(STUDY_BOX)].copy()
    gdf["_study_geometry"] = gdf.geometry.intersection(STUDY_BOX)
    gdf["_inside_geometry"] = gdf["_study_geometry"].apply(lambda geometry: line_only(geometry.intersection(basin_geometry)))
    gdf["_outside_geometry"] = gdf["_study_geometry"].apply(lambda geometry: line_only(geometry.difference(basin_geometry)))
    gdf["_primary_channel"] = gdf["GBCODE"].eq(21011)
    river_lengths = {}
    for _, row in gdf[gdf["_primary_channel"]].iterrows():
        geometry = row.get("_inside_geometry")
        if geometry is None or geometry.is_empty:
            continue
        name = str(row.get("_decoded_name") or "").strip()
        river_lengths[name] = river_lengths.get(name, 0) + abs(GEOD.geometry_length(geometry)) / 1000

    inside_features = []
    outside_features = []
    for source_fid, row in gdf.iterrows():
        source_level = int(row.get(level_field) or 0)
        name = str(row.get("_decoded_name") or "").strip()
        total_length_km = round(float(river_lengths.get(name, 0)), 1)
        primary_channel = bool(row.get("_primary_channel"))
        display_level = visual_level(source_level, name, total_length_km, primary_channel)
        properties = {
            "name": name,
            "level": source_level,
            "source_level": source_level,
            "display_level": display_level,
            "total_length_km": total_length_km,
            "major_tributary": bool(name and total_length_km >= MAJOR_TRIBUTARY_LENGTH_KM),
            "primary_channel": primary_channel,
            "gbcode": int(row.get("GBCODE") or 0),
            "source_fid": int(source_fid),
        }
        for inside_basin, geometry, target in (
            (False, row.get("_outside_geometry"), outside_features),
            (True, row.get("_inside_geometry"), inside_features),
        ):
            if geometry is None or geometry.is_empty:
                continue
            geometry = geometry.simplify(simplify, preserve_topology=True)
            if geometry.is_empty:
                continue
            target.append(
                {
                    "type": "Feature",
                    "properties": {
                        **properties,
                        "inside_basin": inside_basin,
                        "length": round(float(geometry.length), 6),
                    },
                    "geometry": mapping(geometry),
                }
            )

    features = [*outside_features, *inside_features]

    output = OUTPUT_DIR / output_name
    payload = {
        "type": "FeatureCollection",
        "name": f"黄河流域{','.join(map(str, levels))}级河流",
        "metadata": {
            "source": str(source.relative_to(ROOT)),
            "source_crs": "EPSG:4490",
            "render_crs": "EPSG:4326",
            "boundary_treatment": "split at Yellow River basin boundary; outside portions retained as subdued context",
            "simplify_tolerance_degrees": simplify,
            "major_tributary_rule": f"clipped GBCODE 21011 centerline length >= {MAJOR_TRIBUTARY_LENGTH_KM} km",
            "display_hierarchy": "level 2: source level 2 plus Wei/Fen; level 3: other primary tributaries >= 200 km; level 4: remaining and ancillary water lines",
        },
        "features": features,
    }
    output.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"saved {output} ({len(features)} features)")


prepare_layer("黄河二、三级河流.shp", "rivers-2-3.geojson", (2, 3), "LEVEL_RIVE", 0.004)
prepare_layer("黄河四级河流.shp", "rivers-4.geojson", (4,), "LEVEL_", 0.005)
