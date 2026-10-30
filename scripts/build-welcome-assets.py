from pathlib import Path
import base64
import json
import urllib.request
import re
import numpy as np
import rasterio
from rasterio.enums import Resampling
from rasterio.features import rasterize
from rasterio.transform import from_bounds
from rasterio.windows import from_bounds as window_from_bounds
from PIL import Image, ImageFilter


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "public/assets/cover"
BOUNDS = (94.0, 31.5, 121.0, 43.0)
WIDTH, HEIGHT = 2200, 1172


def project(coordinate):
    longitude, latitude = coordinate[:2]
    return ((longitude - BOUNDS[0]) / (BOUNDS[2] - BOUNDS[0]) * WIDTH,
            (BOUNDS[3] - latitude) / (BOUNDS[3] - BOUNDS[1]) * HEIGHT)


def path_for(coordinates):
    return "M" + "L".join(f"{horizontal:.1f},{vertical:.1f}" for horizontal, vertical in map(project, coordinates))


def create_terrain():
    source = ROOT / "地图基本底图数据/DEM/DEM_90m_Copernicus_32-44N_90-120E.tif"
    with rasterio.open(source) as dataset:
        heights = dataset.read(1, window=window_from_bounds(*BOUNDS, dataset.transform),
                               out_shape=(HEIGHT, WIDTH), boundless=True, fill_value=0,
                               resampling=Resampling.bilinear).astype(float)
    heights = np.clip(heights, 0, 6500)
    gradient_y, gradient_x = np.gradient(heights)
    relief = np.clip((-gradient_x * .85 + gradient_y * .65) / 175, -.32, .28)
    shade = .94 + relief
    stops = [0, 350, 1000, 2000, 3000, 4000, 4800, 5700, 6500]
    colors = np.array([[215, 208, 174], [190, 199, 157], [129, 164, 132],
                       [73, 130, 108], [47, 112, 97], [79, 135, 111],
                       [163, 184, 153], [226, 224, 196], [244, 240, 219]])
    pixels = np.stack([np.interp(heights, stops, colors[:, channel]) * shade
                       for channel in range(3)], axis=-1)
    basin = json.loads((ROOT / "public/data/basin.geojson").read_text(encoding="utf-8"))
    mask = rasterize([(feature["geometry"], 255) for feature in basin["features"]],
                     out_shape=(HEIGHT, WIDTH), transform=from_bounds(*BOUNDS, WIDTH, HEIGHT), dtype="uint8")
    expanded = Image.fromarray(mask).filter(ImageFilter.MaxFilter(101)).filter(ImageFilter.GaussianBlur(65))
    alpha = np.maximum(np.array(expanded).astype(float) * .93, mask.astype(float) * .94)
    horizontal, vertical = np.meshgrid(np.linspace(0, 1, WIDTH), np.linspace(0, 1, HEIGHT))
    edge = np.minimum(np.minimum(horizontal * 12, (1 - horizontal) * 15),
                      np.minimum(vertical * 10, (1 - vertical) * 12))
    alpha *= np.clip(edge, 0, 1) * np.clip((1 - vertical - .047) / .14, 0, 1)
    image = Image.fromarray(np.dstack([np.clip(pixels, 0, 255).astype("uint8"), alpha.astype("uint8")]))
    image.save(OUTPUT / "river-terrain.webp", quality=92, method=6)


def create_landscape():
    rivers = json.loads((ROOT / "public/data/rivers-major.geojson").read_text(encoding="utf-8"))
    wetlands = json.loads((ROOT / "src/data/wetlands.json").read_text(encoding="utf-8"))["wetlands"]
    image = base64.b64encode((OUTPUT / "river-terrain.webp").read_bytes()).decode("ascii")
    basin = json.loads((ROOT / "public/data/basin.geojson").read_text(encoding="utf-8"))
    basin_path = " ".join(path_for(ring) + "Z" for feature in basin["features"] for ring in feature["geometry"]["coordinates"])
    coverage = rasterize([(feature["geometry"], 255) for feature in basin["features"]],
                         out_shape=(HEIGHT, WIDTH), transform=from_bounds(*BOUNDS, WIDTH, HEIGHT), dtype="uint8")
    coverage = np.array(Image.fromarray(coverage).filter(ImageFilter.MaxFilter(61)))
    paths = {"main": [], "secondary": []}
    for feature in rivers["features"]:
        geometry = feature["geometry"]
        lines = [geometry["coordinates"]] if geometry["type"] == "LineString" else geometry["coordinates"]
        group = "main" if feature["properties"].get("main_stem") and feature["properties"].get("NAME") == "黄河" else "secondary"
        for coordinates in lines:
            paths[group].append(path_for(coordinates))
    main_path = " ".join(paths["main"])
    tributaries = " ".join(paths["secondary"])
    dots = []
    for wetland in wetlands:
        horizontal, vertical = project([wetland["longitude"], wetland["latitude"]])
        if not (0 <= horizontal < WIDTH and 0 <= vertical < HEIGHT):
            continue
        if not coverage[int(vertical), int(horizontal)]:
            continue
        dots.append(f'<circle cx="{horizontal:.1f}" cy="{vertical:.1f}" r="3.3"/>')
    svg = f'''<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 {WIDTH} {HEIGHT}">
      <defs><clipPath id="river-basin"><path d="{basin_path}"/></clipPath></defs>
      <image width="{WIDTH}" height="{HEIGHT}" xlink:href="data:image/webp;base64,{image}"/>
      <path d="{tributaries}" clip-path="url(#river-basin)" fill="none" stroke="#cce1ce" stroke-width="1.3" stroke-opacity=".35"/>
      <path d="{main_path}" fill="none" stroke="#4e6e52" stroke-width="9" stroke-opacity=".4" stroke-linejoin="round"/>
      <path d="{main_path}" fill="none" stroke="#c69c53" stroke-width="5.4" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="{main_path}" fill="none" stroke="#ffe4a2" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
      <g fill="#f8edc9" stroke="#6c7858" stroke-width="1.6">{''.join(dots)}</g>
    </svg>'''
    (OUTPUT / "river-landscape.svg").write_text(svg, encoding="utf-8")


def create_birds():
    source = ROOT / "public/assets/birds/catalog/YR-C009-flight.gif"
    with Image.open(source) as image:
        for name, frame in [("stork-flight", 8), ("stork-companion", 32)]:
            image.seek(frame)
            bird = image.convert("RGBA")
            bird = bird.crop(bird.getbbox())
            bird.save(OUTPUT / f"{name}.webp", quality=95, method=6)
    with Image.open(ROOT / "public/assets/background/paper-fiber.png") as paper:
        paper.thumbnail((480, 480))
        paper.save(OUTPUT / "paper-fiber.webp", quality=75, method=6)


def fetch_title_font():
    destination = OUTPUT / "title-calligraphy.ttf"
    if not destination.exists():
        request = urllib.request.Request(
            "https://fonts.googleapis.com/css2?family=Ma+Shan+Zheng&text=%E5%8D%83%E7%BF%8E%E6%B1%87%E5%B7%9D&display=swap",
            headers={"User-Agent": "Mozilla/5.0"})
        stylesheet = urllib.request.urlopen(request, timeout=30).read().decode("utf-8")
        address = re.search(r"url\((https://[^)]+)\)", stylesheet).group(1)
        destination.write_bytes(urllib.request.urlopen(address, timeout=30).read())
    license_file = OUTPUT / "FONT-LICENSE.txt"
    if not license_file.exists():
        license_address = "https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/mashanzheng/OFL.txt"
        license_file.write_bytes(urllib.request.urlopen(license_address, timeout=30).read())


if __name__ == "__main__":
    OUTPUT.mkdir(parents=True, exist_ok=True)
    create_terrain()
    create_landscape()
    create_birds()
    fetch_title_font()
    print("Cover assets saved to", OUTPUT)
