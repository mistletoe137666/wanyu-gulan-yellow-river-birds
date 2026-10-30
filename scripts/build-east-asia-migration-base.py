import json
import math
from pathlib import Path

from PIL import Image, ImageDraw


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "public" / "data" / "east-asia-context-merged.geojson"
CHINA_BOUNDARY_SOURCE = ROOT / "public" / "data" / "china-national-land-boundary.geojson"
OUTPUT = ROOT / "public" / "data" / "east-asia-migration-base.png"
SVG_OUTPUT = ROOT / "public" / "data" / "east-asia-migration-base.svg"
WIDTH = 2560
MIN_LON, MAX_LON = 50.0, 170.0
MIN_LAT, MAX_LAT = 0.0, 72.0
# Closed Natural Earth country polygons cannot distinguish China's land border
# from its coastline. China therefore uses a dedicated open land-boundary line;
# Taiwan, Hong Kong and Macao remain province/coastline context only.
COUNTRY_POLYGON_BOUNDARY_EXCLUSIONS = {"中华人民共和国", "中华民国", "香港", "澳门"}


def mercator_y(latitude):
    limited = max(-85.05112878, min(85.05112878, latitude))
    radians = math.radians(limited)
    return math.log(math.tan(math.pi / 4 + radians / 2))


MIN_Y = mercator_y(MIN_LAT)
MAX_Y = mercator_y(MAX_LAT)
HEIGHT = round(WIDTH * (MAX_Y - MIN_Y) / math.radians(MAX_LON - MIN_LON))


def project(point):
    longitude, latitude = point[:2]
    x = (longitude - MIN_LON) / (MAX_LON - MIN_LON) * WIDTH
    y = (MAX_Y - mercator_y(latitude)) / (MAX_Y - MIN_Y) * HEIGHT
    return round(x), round(y)


def project_float(point):
    longitude, latitude = point[:2]
    x = (longitude - MIN_LON) / (MAX_LON - MIN_LON) * WIDTH
    y = (MAX_Y - mercator_y(latitude)) / (MAX_Y - MIN_Y) * HEIGHT
    return x, y


def geometry_parts(geometry):
    geometry_type = geometry.get("type")
    coordinates = geometry.get("coordinates") or []
    if geometry_type == "Polygon":
        return [("polygon", coordinates)]
    if geometry_type == "MultiPolygon":
        return [("polygon", polygon) for polygon in coordinates]
    if geometry_type == "LineString":
        return [("line", coordinates)]
    if geometry_type == "MultiLineString":
        return [("line", line) for line in coordinates]
    return []


def draw_dashed_line(draw, points, fill, width, dash=15, gap=12):
    for start, end in zip(points, points[1:]):
        dx = end[0] - start[0]
        dy = end[1] - start[1]
        distance = math.hypot(dx, dy)
        if distance == 0:
            continue
        cursor = 0.0
        while cursor < distance:
            segment_end = min(distance, cursor + dash)
            a = (start[0] + dx * cursor / distance, start[1] + dy * cursor / distance)
            b = (start[0] + dx * segment_end / distance, start[1] + dy * segment_end / distance)
            draw.line([a, b], fill=fill, width=width)
            cursor += dash + gap


def draw_patterned_polyline(draw, points, fill, width, pattern, offset=0.0):
    if len(points) < 2 or not pattern:
        return
    pattern_index = 0
    remaining = pattern[0]
    phase = offset % sum(pattern)
    while phase > remaining:
        phase -= remaining
        pattern_index = (pattern_index + 1) % len(pattern)
        remaining = pattern[pattern_index]
    remaining -= phase
    for start, end in zip(points, points[1:]):
        dx = end[0] - start[0]
        dy = end[1] - start[1]
        distance = math.hypot(dx, dy)
        if distance == 0:
            continue
        cursor = 0.0
        while cursor < distance:
            step = min(remaining, distance - cursor)
            if pattern_index % 2 == 0 and step > 0:
                a = (start[0] + dx * cursor / distance, start[1] + dy * cursor / distance)
                b = (start[0] + dx * (cursor + step) / distance, start[1] + dy * (cursor + step) / distance)
                draw.line([a, b], fill=fill, width=width)
            cursor += step
            remaining -= step
            if remaining <= 1e-6:
                pattern_index = (pattern_index + 1) % len(pattern)
                remaining = pattern[pattern_index]


def draw_repeated_markers(draw, points, fill, diameter, interval, offset=0.0):
    if len(points) < 2 or interval <= 0:
        return
    distance_to_marker = offset % interval
    radius = diameter / 2
    for start, end in zip(points, points[1:]):
        dx = end[0] - start[0]
        dy = end[1] - start[1]
        distance = math.hypot(dx, dy)
        if distance == 0:
            continue
        while distance_to_marker <= distance:
            x = start[0] + dx * distance_to_marker / distance
            y = start[1] + dy * distance_to_marker / distance
            draw.ellipse((x - radius, y - radius, x + radius, y + radius), fill=fill)
            distance_to_marker += interval
        distance_to_marker -= distance


def draw_polygon(draw, rings, fill, hole_fill):
    if not rings:
        return
    outer = [project(point) for point in rings[0]]
    if len(outer) >= 3:
        draw.polygon(outer, fill=fill)
    for hole in rings[1:]:
        projected = [project(point) for point in hole]
        if len(projected) >= 3:
            draw.polygon(projected, fill=hole_fill)


def draw_layer(image, features, layer):
    overlay = Image.new("RGBA", image.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    styles = {
        "land": ((216, 225, 211, 255), None, 0),
        "lakes": ((163, 199, 205, 210), (136, 179, 186, 180), 1),
        "rivers": (None, (127, 176, 182, 155), 1),
        # The ArcGIS .lyrx uses a 3 pt lavender base, two black dash layers,
        # and a repeating 0.3 pt circular marker layer.
        "countries": (None, (44, 55, 56, 210), 2),
        "china-national-land-boundary": (None, (0, 0, 0, 255), 3),
        "coastline": (None, (82, 123, 124, 190), 2),
        "yellow-river-basin": ((180, 134, 92, 52), (121, 88, 67, 235), 3),
    }
    fill, stroke, width = styles[layer]
    for feature in features:
        for kind, part in geometry_parts(feature.get("geometry") or {}):
            if kind == "polygon":
                draw_polygon(draw, part, fill, (231, 237, 235, 255))
                if stroke and part:
                    points = [project(point) for point in part[0]]
                    if layer == "yellow-river-basin":
                        draw_dashed_line(draw, points, stroke, width)
                    elif layer == "china-national-land-boundary":
                        draw.line(points, fill=(216, 200, 240, 255), width=11, joint="curve")
                        draw_patterned_polyline(draw, points, (0, 0, 0, 255), 1, [9, 6])
                        draw_patterned_polyline(draw, points, (0, 0, 0, 255), 3, [1, 8, 1, 6])
                        draw_repeated_markers(draw, points, (0, 0, 0, 255), 1.2, 14.4, 3.05)
                    elif layer == "countries":
                        draw.line(points, fill=(216, 200, 240, 150), width=6, joint="curve")
                        draw_dashed_line(draw, points, (44, 55, 56, 210), 2, dash=3, gap=12)
                        draw_dashed_line(draw, points, (44, 55, 56, 132), 1, dash=18, gap=11)
                    elif len(points) >= 2:
                        draw.line(points, fill=stroke, width=width, joint="curve")
            elif kind == "line" and stroke:
                points = [project(point) for point in part]
                if len(points) >= 2:
                    if layer == "china-national-land-boundary":
                        draw.line(points, fill=(216, 200, 240, 255), width=11, joint="curve")
                        draw_patterned_polyline(draw, points, (0, 0, 0, 255), 1, [9, 6])
                        draw_patterned_polyline(draw, points, (0, 0, 0, 255), 3, [1, 8, 1, 6])
                        draw_repeated_markers(draw, points, (0, 0, 0, 255), 1.2, 14.4, 3.05)
                    elif layer == "countries":
                        draw.line(points, fill=(216, 200, 240, 150), width=6, joint="curve")
                        draw_dashed_line(draw, points, (44, 55, 56, 210), 2, dash=3, gap=12)
                        draw_dashed_line(draw, points, (44, 55, 56, 132), 1, dash=18, gap=11)
                    else:
                        draw.line(points, fill=stroke, width=width, joint="curve")
    return Image.alpha_composite(image, overlay)


def svg_line_path(points, close=False):
    projected = [project_float(point) for point in points]
    if len(projected) < 2:
        return ""
    commands = [f"M{projected[0][0]:.2f},{projected[0][1]:.2f}"]
    commands.extend(f"L{x:.2f},{y:.2f}" for x, y in projected[1:])
    if close:
        commands.append("Z")
    return "".join(commands)


def svg_layer_path(features):
    parts = []
    for feature in features:
        for kind, coordinates in geometry_parts(feature.get("geometry") or {}):
            if kind == "polygon":
                parts.extend(svg_line_path(ring, close=True) for ring in coordinates if len(ring) >= 3)
            elif kind == "line" and len(coordinates) >= 2:
                parts.append(svg_line_path(coordinates))
    return "".join(parts)


def write_svg(grouped):
    styles = {
        "land": 'fill="#d8e1d3" stroke="none"',
        "yellow-river-basin": 'fill="#b4865c" fill-opacity=".2" stroke="#795843" stroke-opacity=".92" stroke-width=".82" stroke-dasharray="4 4"',
        "lakes": 'fill="#a3c7cd" fill-opacity=".82" stroke="#88b3ba" stroke-opacity=".72" stroke-width=".35"',
        "rivers": 'fill="none" stroke="#7fb0b6" stroke-opacity=".62" stroke-width=".35"',
        "countries": 'fill="none"',
        "china-national-land-boundary": 'fill="none"',
        "coastline": 'fill="none" stroke="#527b7c" stroke-opacity=".78" stroke-width=".55"',
    }
    paths = []
    for layer in ("land", "yellow-river-basin", "lakes", "rivers", "countries", "china-national-land-boundary", "coastline"):
        data = svg_layer_path(grouped.get(layer, []))
        if layer == "china-national-land-boundary":
            paths.append(
                f'<path data-layer="china-national-land-boundary-casing" d="{data}" fill="none" '
                'stroke="#d8c8f0" stroke-width="4" stroke-linecap="butt" stroke-linejoin="miter" vector-effect="non-scaling-stroke"/>'
            )
            paths.append(
                f'<path data-layer="china-national-land-boundary-secondary" d="{data}" fill="none" '
                'stroke="#000" stroke-width=".333" stroke-dasharray="3.173 1.983" '
                'stroke-linecap="butt" stroke-linejoin="miter" vector-effect="non-scaling-stroke"/>'
            )
            paths.append(
                f'<path data-layer="china-national-land-boundary-primary" d="{data}" fill="none" '
                'stroke="#000" stroke-width=".933" stroke-dasharray=".198 2.777 .198 1.983" '
                'stroke-linecap="butt" stroke-linejoin="miter" vector-effect="non-scaling-stroke"/>'
            )
            paths.append(
                f'<path data-layer="china-national-land-boundary-marker" d="{data}" fill="none" '
                'stroke="#000" stroke-width=".4" stroke-dasharray=".01 5.147" stroke-dashoffset="1.091" '
                'stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>'
            )
        elif layer == "countries":
            paths.append(
                f'<path data-layer="countries-casing" d="{data}" fill="none" '
                'stroke="#d8c8f0" stroke-opacity=".66" stroke-width="2.8" '
                'stroke-linecap="butt" stroke-linejoin="miter"/>'
            )
            paths.append(
                f'<path data-layer="countries-primary" d="{data}" fill="none" '
                'stroke="#2c3738" stroke-opacity=".84" stroke-width=".72" '
                'stroke-dasharray="1.1 5.4 1.1 3.8" stroke-linecap="butt" stroke-linejoin="miter"/>'
            )
            paths.append(
                f'<path data-layer="countries-secondary" d="{data}" fill="none" '
                'stroke="#2c3738" stroke-opacity=".58" stroke-width=".28" '
                'stroke-dasharray="7.8 5.1" stroke-linecap="butt" stroke-linejoin="miter"/>'
            )
        else:
            paths.append(f'<path data-layer="{layer}" d="{data}" {styles[layer]}/>')
    svg = (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {WIDTH} {HEIGHT}" '
        'preserveAspectRatio="none" shape-rendering="geometricPrecision">'
        f'<rect width="{WIDTH}" height="{HEIGHT}" fill="#e7edeb"/>'
        '<g fill-rule="evenodd" stroke-linecap="round" stroke-linejoin="round">'
        + "".join(paths)
        + "</g></svg>"
    )
    SVG_OUTPUT.write_text(svg, encoding="utf-8")


def main():
    data = json.loads(SOURCE.read_text(encoding="utf-8"))
    china_boundary_data = json.loads(CHINA_BOUNDARY_SOURCE.read_text(encoding="utf-8"))
    grouped = {}
    for feature in data.get("features", []):
        grouped.setdefault(feature.get("properties", {}).get("layer"), []).append(feature)
    grouped["countries"] = [
        feature for feature in grouped.get("countries", [])
        if feature.get("properties", {}).get("name") not in COUNTRY_POLYGON_BOUNDARY_EXCLUSIONS
    ]
    grouped["china-national-land-boundary"] = china_boundary_data.get("features", [])
    image = Image.new("RGBA", (WIDTH, HEIGHT), (231, 237, 235, 255))
    for layer in ("land", "yellow-river-basin", "lakes", "rivers", "countries", "china-national-land-boundary", "coastline"):
        image = draw_layer(image, grouped.get(layer, []), layer)
    image.convert("RGB").save(OUTPUT, optimize=True)
    write_svg(grouped)
    print(f"Wrote {OUTPUT} and {SVG_OUTPUT} ({WIDTH}x{HEIGHT})")


if __name__ == "__main__":
    main()
