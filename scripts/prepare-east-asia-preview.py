from pathlib import Path
import json

import geopandas as gpd
import matplotlib.pyplot as plt
from matplotlib.patches import Rectangle
from shapely.geometry import box, mapping


ROOT = Path(__file__).resolve().parents[1]
NE = ROOT / "地图基本底图数据" / "东亚概览" / "NaturalEarth_50m"
VECTOR = NE / "vector"
OUT = NE / "processed"
PUBLIC_OUT = ROOT / "public" / "data" / "east-asia-context-merged.geojson"
OUT.mkdir(parents=True, exist_ok=True)

# The interactive journey frame is smaller than this source clip. The generous
# buffer keeps Natural Earth geometry behind wide desktop and cinematic views.
EXTENT = (50, 0, 170, 72)
CLIP = box(*EXTENT)
FRAME = box(90, 32, 120, 44)


def read_and_clip(path: Path, tolerance: float):
    frame = gpd.read_file(path)
    if frame.crs is not None and str(frame.crs).upper() not in {"EPSG:4326", "WGS 84"}:
        frame = frame.to_crs(4326)
    frame = frame[frame.geometry.notna() & ~frame.geometry.is_empty]
    frame = frame[frame.geometry.intersects(CLIP)].copy()
    frame["geometry"] = frame.geometry.intersection(CLIP).simplify(tolerance, preserve_topology=True)
    return frame[frame.geometry.notna() & ~frame.geometry.is_empty]


def add_features(collection, frame, layer, source, name_field=None):
    for _, row in frame.iterrows():
        geometry = row.geometry
        if geometry is None or geometry.is_empty:
            continue
        name = None
        if name_field and name_field in row.index:
            value = row[name_field]
            name = None if value is None else str(value)
        collection.append({
            "type": "Feature",
            "properties": {
                "layer": layer,
                "source": source,
                "name": name or "",
            },
            "geometry": mapping(geometry),
        })


def load_geojson(path: Path):
    return gpd.read_file(path)


def main():
    merged = []
    layers = [
        (VECTOR / "land" / "ne_50m_land.shp", 0.025, "land", "Natural Earth 5.1.2", None),
        (VECTOR / "admin-0-countries" / "ne_50m_admin_0_countries.shp", 0.015, "countries", "Natural Earth 5.1.2", "NAME_ZH"),
        (VECTOR / "coastline" / "ne_50m_coastline.shp", 0.01, "coastline", "Natural Earth 5.1.2", None),
        (VECTOR / "lakes" / "ne_50m_lakes.shp", 0.01, "lakes", "Natural Earth 5.1.2", "name"),
        (VECTOR / "rivers-lake-centerlines" / "ne_50m_rivers_lake_centerlines.shp", 0.012, "rivers", "Natural Earth 5.1.2", "name"),
    ]
    for path, tolerance, layer, source, name_field in layers:
        add_features(merged, read_and_clip(path, tolerance), layer, source, name_field)

    basin = load_geojson(ROOT / "public" / "data" / "basin.geojson")
    basin = basin.to_crs(4326) if basin.crs and basin.crs.to_epsg() != 4326 else basin
    basin["geometry"] = basin.geometry.intersection(CLIP)
    add_features(merged, basin, "yellow-river-basin", "项目现有 basin.geojson", "W1102WB0_1")

    major_rivers = load_geojson(ROOT / "public" / "data" / "rivers-major.geojson")
    major_rivers = major_rivers.to_crs(4326) if major_rivers.crs and major_rivers.crs.to_epsg() != 4326 else major_rivers
    major_rivers = major_rivers[major_rivers.geometry.intersects(CLIP)].copy()
    major_rivers["geometry"] = major_rivers.geometry.intersection(CLIP)
    major_rivers = major_rivers[major_rivers.geometry.notna() & ~major_rivers.geometry.is_empty]
    add_features(merged, major_rivers, "yellow-river-network", "项目现有 rivers-major.geojson", "NAME")

    merged.append({
        "type": "Feature",
        "properties": {"layer": "study-frame", "source": "项目研究范围", "name": "32–44°N / 90–120°E"},
        "geometry": mapping(FRAME),
    })
    output = {"type": "FeatureCollection", "name": "east-asia-context-merged", "features": merged}
    output_text = json.dumps(output, ensure_ascii=False)
    (OUT / "east-asia-context-merged.geojson").write_text(output_text, encoding="utf-8")
    PUBLIC_OUT.write_text(output_text, encoding="utf-8")

    land = gpd.read_file(VECTOR / "land" / "ne_50m_land.shp")
    countries = gpd.read_file(VECTOR / "admin-0-countries" / "ne_50m_admin_0_countries.shp")
    lakes = gpd.read_file(VECTOR / "lakes" / "ne_50m_lakes.shp")
    rivers = gpd.read_file(VECTOR / "rivers-lake-centerlines" / "ne_50m_rivers_lake_centerlines.shp")
    for frame in (land, countries, lakes, rivers):
        if frame.crs and frame.crs.to_epsg() != 4326:
            frame.to_crs(4326, inplace=True)

    basin_plot = load_geojson(ROOT / "public" / "data" / "basin.geojson")
    basin_plot = basin_plot.to_crs(4326) if basin_plot.crs and basin_plot.crs.to_epsg() != 4326 else basin_plot
    major_plot = load_geojson(ROOT / "public" / "data" / "rivers-major.geojson")
    major_plot = major_plot.to_crs(4326) if major_plot.crs and major_plot.crs.to_epsg() != 4326 else major_plot
    yellow = major_plot[(major_plot.get("NAME") == "黄河") & (major_plot.get("main_stem") == True)]

    plt.rcParams["font.sans-serif"] = ["Microsoft YaHei", "SimHei", "DejaVu Sans"]
    plt.rcParams["axes.unicode_minus"] = False
    fig, ax = plt.subplots(figsize=(15, 9), dpi=160)
    fig.patch.set_facecolor("#f3f0e7")
    ax.set_facecolor("#e7eff0")
    land[land.geometry.intersects(CLIP)].plot(ax=ax, color="#d9e1d8", edgecolor="none", alpha=0.9)
    countries[countries.geometry.intersects(CLIP)].boundary.plot(ax=ax, color="#879c95", linewidth=0.38, alpha=0.7)
    lakes[lakes.geometry.intersects(CLIP)].plot(ax=ax, color="#91bdc2", edgecolor="#6e9fa4", linewidth=0.25, alpha=0.38)
    rivers[rivers.geometry.intersects(CLIP)].plot(ax=ax, color="#75a9ac", linewidth=0.28, alpha=0.28)
    basin_plot.plot(ax=ax, color="#d26b4b", edgecolor="#c76f55", linewidth=1.4, alpha=0.13)
    major_plot.plot(ax=ax, color="#4b8a8f", linewidth=0.35, alpha=0.5)
    if not yellow.empty:
        yellow.plot(ax=ax, color="#226a72", linewidth=1.15, alpha=0.9)
    ax.add_patch(Rectangle((90, 32), 30, 12, fill=False, edgecolor="#b98248", linewidth=1.4, linestyle=(0, (5, 4))))
    ax.text(117.5, 43.15, "32–44°N / 90–120°E 研究框", ha="right", va="bottom", fontsize=9, color="#8b653c")
    ax.text(108.4, 37.75, "黄河流域", ha="center", va="center", fontsize=15, color="#a55745", weight="bold", alpha=0.88)
    ax.text(55, 68, "东亚迁徙概览 · Natural Earth 50m", fontsize=16, color="#324f51", weight="bold")
    ax.text(55, 65.5, "扩展区域底图 + 黄河研究区正式图层", fontsize=9, color="#5e7774")
    ax.text(131.5, 48.0, "东方白鹳繁殖区", fontsize=10, color="#a85e4d", ha="center")
    ax.text(118.4, 27.0, "东部迁飞通道与越冬湿地背景", fontsize=9, color="#4e7d82", ha="center")
    ax.set_xlim(*EXTENT[:3:2])
    ax.set_ylim(EXTENT[1], EXTENT[3])
    ax.set_aspect("equal", adjustable="box")
    ax.set_xlabel("经度", color="#607875")
    ax.set_ylabel("纬度", color="#607875")
    ax.grid(True, linestyle=(0, (2, 6)), linewidth=0.35, color="#6e817b", alpha=0.22)
    ax.spines[:].set_color("#728984")
    ax.spines[:].set_linewidth(0.7)
    fig.text(0.91, 0.04, "Natural Earth 5.1.2 · 项目黄河 basin.geojson / rivers-major.geojson", ha="right", fontsize=7.5, color="#71827e")
    fig.tight_layout(rect=(0.02, 0.055, 0.98, 0.96))
    fig.savefig(OUT / "east-asia-context-preview.png", bbox_inches="tight", facecolor=fig.get_facecolor())
    plt.close(fig)
    print(f"features={len(merged)}")
    print(f"geojson={OUT / 'east-asia-context-merged.geojson'}")
    print(f"public_geojson={PUBLIC_OUT}")
    print(f"preview={OUT / 'east-asia-context-preview.png'}")


if __name__ == "__main__":
    main()
