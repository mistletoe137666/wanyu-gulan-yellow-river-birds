import csv
import json
import re
import sys
from pathlib import Path

from openpyxl import load_workbook


ROOT = Path(__file__).resolve().parents[1]
WETLANDS_PATH = ROOT / "src" / "data" / "wetlands.json"
BIRDS_PATH = ROOT / "src" / "data" / "birds.json"
MIGRATION_PATH = ROOT / "src" / "data" / "migration-ensemble.json"
WETLAND_CSV = ROOT / "地图基本底图数据" / "研究区湿地" / "8.25更新湿地" / "湿地2.csv"
BASIN_PATH = ROOT / "public" / "data" / "basin.geojson"
MIGRATION_DIR = ROOT / "迁徙群像"

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

DUPLICATE_NAMES = {
    "扎陵湖鄂陵湖",
    "乌梁素海",
    "洽川",
    "东平湖",
    "黄河口东营",
    "白云湖",
}

PROVINCES = {
    "青海": "青海",
    "甘肃": "甘肃",
    "四川": "四川",
    "陕西": "陕西",
    "内蒙古": "内蒙古",
    "河北": "河北",
    "北京": "北京",
    "山西": "山西",
    "山东": "山东",
    "河南": "河南",
    "湖北": "湖北",
    "江苏": "江苏",
}

PROFILE_STATES = {
    "winter": {
        "arrival": [14, 15, 16, 17],
        "stay": [18, 19, 20, 21, 22, 23, 0, 1, 2],
        "departure": [3, 4, 5],
    },
    "winter-late": {
        "arrival": [16, 17, 18],
        "stay": [19, 20, 21, 22, 23, 0, 1, 2],
        "departure": [3, 4],
    },
    "summer": {
        "arrival": [2, 3, 4],
        "stay": [5, 6, 7, 8, 9, 10, 11, 12],
        "departure": [13, 14, 15],
    },
    "summer-late": {
        "arrival": [4, 5],
        "stay": [6, 7, 8, 9, 10, 11],
        "departure": [12, 13, 14],
    },
    "passage": {
        "arrival": [2, 14],
        "stay": [3, 15],
        "departure": [4, 16],
    },
    "long-passage": {
        "arrival": [2, 13],
        "stay": [3, 4, 14, 15, 16],
        "departure": [5, 17],
    },
    "resident": {
        "arrival": [],
        "stay": list(range(24)),
        "departure": [],
    },
}

PHENOLOGY_PROFILE = {
    "YR-C001": "summer",
    "YR-C002": "winter-late",
    "YR-C003": "passage",
    "YR-C004": "winter",
    "YR-C005": "winter-late",
    "YR-C007": "passage",
    "YR-C008": "winter-late",
    "YR-C009": "winter-late",
    "YR-C010": "resident",
    "YR-C011": "winter",
    "YR-C012": "winter",
    "YR-C014": "winter",
    "YR-C015": "summer",
    "YR-C022": "winter",
    "YR-C025": "summer-late",
    "YR-C029": "summer",
    "YR-C040": "resident",
    "YR-C042": "long-passage",
    "YR-C044": "resident",
    "YR-C045": "winter-late",
    "YR-C046": "summer-late",
    "YR-C056": "resident",
    "YR-C057": "winter",
    "YR-C062": "winter",
}

ROUTE_DIRECTIONS = {
    "YR-C001": ("south", "south"),
    "YR-C002": ("northeast", "northeast"),
    "YR-C003": ("north", "north"),
    "YR-C004": ("northeast", "northeast"),
    "YR-C005": ("north", "north"),
    "YR-C007": ("northeast", "southwest"),
    "YR-C008": ("north", "north"),
    "YR-C009": ("northeast", "northeast"),
    "YR-C010": ("local", "local"),
    "YR-C011": ("northeast", "northeast"),
    "YR-C012": ("north", "north"),
    "YR-C014": ("north", "north"),
    "YR-C015": ("south", "south"),
    "YR-C022": ("north", "north"),
    "YR-C025": ("east", "east"),
    "YR-C029": ("south", "south"),
    "YR-C040": ("local", "local"),
    "YR-C042": ("north", "north"),
    "YR-C044": ("local", "local"),
    "YR-C045": ("north", "north"),
    "YR-C046": ("southwest", "southwest"),
    "YR-C056": ("local", "local"),
    "YR-C057": ("north", "north"),
    "YR-C062": ("northeast", "northeast"),
}


def load_json(path):
    with path.open(encoding="utf-8") as handle:
        return json.load(handle)


def save_json(path, value):
    with path.open("w", encoding="utf-8", newline="\n") as handle:
        json.dump(value, handle, ensure_ascii=False, indent=2)
        handle.write("\n")


def normalized_name(value):
    value = re.sub(r"[—‑－–\-（）()、，,·\s]", "", str(value or ""))
    for token in ("国际重要", "国家重要", "国家级", "省级", "自然保护区", "湿地公园", "湿地"):
        value = value.replace(token, "")
    return value


def parse_dms(value):
    numbers = re.findall(r"\d+(?:\.\d+)?", value)
    if len(numbers) != 4:
        raise ValueError(f"无法解析经纬度：{value}")
    latitude = float(numbers[0]) + float(numbers[1]) / 60
    longitude = float(numbers[2]) + float(numbers[3]) / 60
    return longitude, latitude


def point_in_ring(longitude, latitude, ring):
    inside = False
    previous = ring[-1]
    for current in ring:
        x1, y1 = previous[:2]
        x2, y2 = current[:2]
        intersects = ((y1 > latitude) != (y2 > latitude)) and (
            longitude < (x2 - x1) * (latitude - y1) / ((y2 - y1) or 1e-12) + x1
        )
        if intersects:
            inside = not inside
        previous = current
    return inside


def point_in_polygon(longitude, latitude, coordinates):
    if not point_in_ring(longitude, latitude, coordinates[0]):
        return False
    return not any(point_in_ring(longitude, latitude, hole) for hole in coordinates[1:])


def basin_contains(longitude, latitude, basin):
    features = basin.get("features", [basin])
    for feature in features:
        geometry = feature.get("geometry", feature)
        if geometry.get("type") == "Polygon":
            polygons = [geometry["coordinates"]]
        elif geometry.get("type") == "MultiPolygon":
            polygons = geometry["coordinates"]
        else:
            continue
        if any(point_in_polygon(longitude, latitude, polygon) for polygon in polygons):
            return True
    return False


def split_species(value):
    species = []
    for item in re.split(r"[、,，]", value or ""):
        name = re.sub(r"（.*?）|\(.*?\)", "", item).strip()
        if name:
            species.append(name)
    return species


def province_from_city(city):
    for token, province in PROVINCES.items():
        if str(city).startswith(token):
            return province
    return str(city).split("市", 1)[0]


def import_wetlands():
    wetlands_data = load_json(WETLANDS_PATH)
    birds_data = load_json(BIRDS_PATH)
    basin = load_json(BASIN_PATH)
    existing = [wetland for wetland in wetlands_data["wetlands"] if wetland.get("sourceBatch") != "2026-08-25"]
    if len(existing) != 14:
        raise RuntimeError(f"预期保留 14 个原节点，实际为 {len(existing)}")

    all_birds = [*birds_data.get("catalog", []), *birds_data.get("birds", [])]
    bird_names = {bird.get("name") for bird in all_birds}
    rows = []
    skipped = []
    with WETLAND_CSV.open(encoding="utf-8-sig", newline="") as handle:
        for row in csv.DictReader(handle):
            name = row["湿地名称"].strip()
            if normalized_name(name) in DUPLICATE_NAMES:
                skipped.append(name)
                continue
            rows.append(row)

    if len(rows) != 20 or len(skipped) != 6:
        raise RuntimeError(f"增量核验失败：新增 {len(rows)}，跳过 {len(skipped)}")

    additions = []
    for number, row in enumerate(rows, start=15):
        longitude, latitude = parse_dms(row["中心点经纬度"])
        relation = "inside" if basin_contains(longitude, latitude, basin) else "outside-context"
        featured = split_species(row["特色物种"])
        linked = [name for name in featured if name in bird_names]
        additions.append({
            "id": f"w{number:02d}",
            "name": row["湿地名称"].strip(),
            "province": province_from_city(row["所在城市"]),
            "city": row["所在城市"].strip(),
            "flowSegment": "流域内关联区" if relation == "inside" else "迁飞通道外围",
            "longitude": round(longitude, 6),
            "latitude": round(latitude, 6),
            "type": row["湿地类型"].strip(),
            "protection": "来源表未提供保护级别",
            "totalBirds": row["鸟类种类记录"].strip(),
            "nationalFirstClass": [],
            "nationalSecondClass": [],
            "featuredSpecies": featured,
            "linkedBirdNames": linked,
            "migrationRole": row["关联候鸟"].strip(),
            "flyway": row["候鸟通道"].strip(),
            "relationToBasin": relation,
            "status": "8.25 新增代表点",
            "sourceBatch": "2026-08-25",
            "sourceStatus": "team-compiled-unverified",
            "coordinateNote": "队友汇编中心点；代表性点位，不等同于湿地或保护区法定边界。",
        })

    inside_count = sum(item["relationToBasin"] == "inside" for item in additions)
    if inside_count != 4:
        raise RuntimeError(f"流域包含核验失败：预期 4 个，实际 {inside_count} 个")

    new_ids = {wetland["id"] for wetland in additions}
    links = {wetland["id"]: set(wetland["linkedBirdNames"]) for wetland in additions}
    for collection_name in ("catalog", "birds"):
        for bird in birds_data.get(collection_name, []):
            mapped = [wetland_id for wetland_id in bird.get("mappedWetlandIds", []) if wetland_id not in new_ids]
            mapped.extend(wetland_id for wetland_id, names in links.items() if bird.get("name") in names)
            bird["mappedWetlandIds"] = list(dict.fromkeys(mapped))
            if "occurrenceCount" in bird:
                bird["occurrenceCount"] = len(bird["mappedWetlandIds"])

    metadata = wetlands_data.setdefault("metadata", {})
    metadata["title"] = "黄河研究区34个代表性湿地与迁飞关联节点"
    source = "地图基本底图数据/研究区湿地/8.25更新湿地/湿地2.csv"
    if source not in metadata.get("source", ""):
        metadata["source"] = f"{metadata.get('source', '')}；{source}".strip("；")
    metadata["sourceDate"] = "2026-08-25"
    metadata["note"] = "原14个节点保持不变；8.25批次仅新增此前未收录的代表点。流域外节点用于迁飞通道背景，不计作黄河流域内湿地。"
    metadata["counts"] = {"total": 34, "original": 14, "added": 20, "addedInside": 4, "addedOutsideContext": 16}
    wetlands_data["wetlands"] = [*existing, *additions]

    save_json(WETLANDS_PATH, wetlands_data)
    save_json(BIRDS_PATH, birds_data)
    print(f"wetlands: kept={len(existing)} added={len(additions)} inside={inside_count} outside={len(additions) - inside_count}")
    print("skipped duplicates:", "、".join(skipped))


def normalize_id(value):
    match = re.search(r"YR[-‑–—]C\d{3}", str(value or "").replace("_", ""), re.IGNORECASE)
    if not match:
        raise ValueError(f"无法识别 bird_id：{value}")
    return match.group(0).upper().replace("‑", "-").replace("–", "-").replace("—", "-")


def migration_rows():
    records = []
    for path in sorted(MIGRATION_DIR.glob("*.xlsx")):
        workbook = load_workbook(path, read_only=True, data_only=True)
        for sheet in workbook.worksheets:
            values = list(sheet.iter_rows(values_only=True))
            headers = [str(value or "").replace("\\_", "_") for value in values[0]]
            for values_row in values[1:]:
                row = dict(zip(headers, values_row))
                row["_file"] = path.name
                records.append(row)
    csv_path = MIGRATION_DIR / "小鸟.csv"
    with csv_path.open(encoding="utf-8-sig", newline="") as handle:
        for row in csv.DictReader(handle):
            row["_file"] = csv_path.name
            records.append(row)
    return records


def confidence_level(note):
    note = str(note or "")
    if "中等" in note or "较少" in note or "零散" in note:
        return "medium"
    if "概括" in note or "一般" in note or "样本有限" in note:
        return "generalized"
    return "high"


def states_for(profile):
    states = ["absent"] * 24
    for state_name in ("arrival", "stay", "departure"):
        for index in PROFILE_STATES[profile][state_name]:
            states[index] = state_name
    return states


def import_migration():
    birds_data = load_json(BIRDS_PATH)
    birds_by_id = {bird["id"]: bird for bird in birds_data.get("catalog", [])}
    records = []
    for row in migration_rows():
        bird_id = normalize_id(row.get("bird_id") or row.get("bird_id".replace("_", "\\_")) or row.get("bird\\_id"))
        bird = birds_by_id.get(bird_id)
        if not bird:
            raise RuntimeError(f"迁徙表中的鸟种不在正式名录：{bird_id}")
        note = str(row.get("备注与可信度") or "").strip()
        profile = PHENOLOGY_PROFILE[bird_id]
        arrival_from, departure_to = ROUTE_DIRECTIONS[bird_id]
        records.append({
            "birdId": bird_id,
            "name": bird["name"],
            "breedingArea": str(row.get("繁殖地") or "").strip(),
            "routeSummary": str(row.get("迁徙方向/通道") or "").replace("**", "").strip(),
            "basinRole": str(row.get("黄河流域角色") or "").strip(),
            "winteringArea": str(row.get("越冬地") or "").strip(),
            "annualWindow": str(row.get("全年时间窗口") or "").strip(),
            "sourceText": str(row.get("来源链接") or "").replace("[", "").replace("]", "").strip(),
            "sourceStatus": "citation-text-only",
            "evidenceNote": note,
            "confidence": confidence_level(note),
            "profile": profile,
            "stateByTerm": states_for(profile),
            "arrivalFrom": arrival_from,
            "departureTo": departure_to,
            "sourceFile": row["_file"],
        })

    records.sort(key=lambda item: int(item["birdId"].split("C")[1]))
    if len(records) != 24 or len({item["birdId"] for item in records}) != 24:
        raise RuntimeError(f"迁徙群像必须正好包含24个唯一鸟种，实际为 {len(records)}")
    if set(PHENOLOGY_PROFILE) != {item["birdId"] for item in records}:
        raise RuntimeError("迁徙表与24种主叙事鸟清单不一致")

    output = {
        "metadata": {
            "title": "四时群飞谱·24种主叙事候鸟迁徙概括数据",
            "sourceDate": "2026-08-25",
            "termOrder": "立春至大寒",
            "routeType": "概括方向带，不代表GPS追踪航迹",
            "phenologyMethod": "根据队友汇编的月份与季节窗口映射到相邻节气，仅用于叙事分期，不表示逐湿地精确到达日期。",
            "sourceStatus": "来源名称已保留，URL与逐条文献核验仍待补充。",
        },
        "birds": records,
    }
    save_json(MIGRATION_PATH, output)
    print(f"migration ensemble: birds={len(records)} terms=24 cells={len(records) * 24}")


if __name__ == "__main__":
    import_wetlands()
    import_migration()
