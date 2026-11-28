"""Refresh the bird database from the 2026-08-22 workbook and image manifest.

The complete 8.22 species list is stored as ``catalog`` and receives image
metadata from the validated uniform library when it is available.  The six
visual专题 records in ``birds`` reuse the same library for the map ring.
"""

from __future__ import annotations

import json
import re
from pathlib import Path

import openpyxl


ROOT = Path(__file__).resolve().parents[1]
WORKBOOK = ROOT / "地图基本底图数据" / "候鸟湿地表格数据" / "（8.22更新）候鸟数据" / "湿地候鸟种类及保护级别汇编.xlsx"
INTRO_WORKBOOK = ROOT / "地图基本底图数据" / "候鸟湿地表格数据" / "（8.22更新）候鸟数据" / "湿地候鸟介绍汇编(1).xlsx"
BIRDS_JSON = ROOT / "src" / "data" / "birds.json"
SUPPLEMENT_JSON = ROOT / "src" / "data" / "bird-catalog-supplement.json"
SOURCE_PAGES_JSON = ROOT / "src" / "data" / "bird-source-pages.json"
LINK_BASELINE_JSON = ROOT / "src" / "data" / "bird-catalog-link-baseline.json"
ROLE_JSON = ROOT / "src" / "data" / "habitat-bird-roles.json"

# These are the only six records with specimen assets in public/assets/birds.
# The map keeps them as the visual/interactive subset while ``catalog`` holds
# all 62 rows from the update workbook.
FEATURED_WETLANDS = {
    "Ciconia boyciana": ["w06", "w08", "w09", "w11", "w12", "w13", "w14"],
    "Cygnus cygnus": ["w01", "w02", "w03", "w04", "w05", "w06", "w07", "w08", "w09", "w10", "w11", "w12", "w13", "w14"],
    "Grus grus": ["w03", "w04", "w07", "w08", "w09", "w10", "w13"],
    "Ciconia nigra": ["w01", "w02", "w03", "w04", "w05", "w06", "w07", "w08", "w09", "w10", "w11", "w13"],
    "Platalea leucorodia": ["w03", "w04", "w05", "w06", "w07", "w08", "w09", "w10", "w11", "w13", "w14"],
}

IMAGE_MANIFEST = ROOT / "project-data" / "birds" / "processed" / "bird-image-manifest.json"


def image_metadata(catalog_id: str) -> dict:
    """Read the validated uniform image manifest for one explicit catalog ID."""
    if not IMAGE_MANIFEST.exists():
        item = None
    else:
        manifest = json.loads(IMAGE_MANIFEST.read_text(encoding="utf-8"))
        item = manifest.get("entries", {}).get(catalog_id)
    if not item:
        return {
            "imagePath": None,
            "imageStatus": "unavailable",
            "imageSource": None,
            "imageReviewStatus": "pending",
            "imageReferencePhoto": None,
            "imagePromptVersion": "plate-v1",
            "imageAttribution": None,
        }

    variants = item.get("imageVariants", {})
    default_path = variants.get("male") or variants.get("default")
    fields = {
        "imagePath": default_path,
        "imageStatus": item.get("imageStatus", "transparent-specimen"),
        "imageSource": item.get("imageSource"),
        "imageReviewStatus": item.get("imageReviewStatus", "needs-review"),
        "imageReferencePhoto": "; ".join(source.get("referencePhoto", "") for source in item.get("sources", [])),
        "imagePromptVersion": item.get("imagePromptVersion", "uniform-v1-pillow-rembg"),
        "imageAttribution": item.get("imageAttribution"),
    }
    if item.get("imageReviewNote"):
        fields["imageReviewNote"] = item["imageReviewNote"]
    if variants:
        fields["imageVariants"] = variants
        fields["defaultSex"] = item.get("defaultSex", "default")
    fields["assetStatus"] = "transparent-specimen" if default_path else "none"
    return fields

PRIMARY_LATINS = [
    "Cygnus cygnus", "Ciconia nigra", "Platalea leucorodia", "Haliaeetus albicilla",
    "Aythya baeri", "Cygnus columbianus", "Ciconia boyciana", "Mergus squamatus",
    "Pelecanus crispus", "Otis tarda", "Grus grus", "Grus nigricollis",
    "Anser indicus", "Grus japonensis", "Grus leucogeranus", "Grus vipio",
    "Grus virgo", "Ichthyaetus relictus", "Larus saundersi", "Haliaeetus leucoryphus",
    "Aquila chrysaetos", "Nipponia nippon", "Mergus merganser", "Ardea alba",
]

# Taxonomic correction requested for the catalog. Keep this override explicit
# so a refresh from the legacy workbook does not restore the older Larus name.
LATIN_OVERRIDES = {
    "红嘴鸥": "Chroicocephalus ridibundus",
}

WETLAND_ALIASES = {
    "w01": ("扎陵湖", "鄂陵湖"),
    "w02": ("兰州银滩",),
    "w03": ("青铜峡",),
    "w04": ("银川黄河外滩",),
    "w05": ("乌梁素海",),
    "w06": ("包头黄河",),
    "w07": ("运城",),
    "w08": ("洽川",),
    "w09": ("河南黄河湿地",),
    "w10": ("河南黄河湿地", "新乡黄河"),
    "w11": ("河南黄河湿地", "民权黄河故道"),
    "w12": ("东平湖",),
    "w13": ("黄河三角洲",),
    "w14": ("白云湖",),
}


def clean(value: object) -> str:
    return re.sub(r"\s+", " ", str(value or "")).strip()


def protection_label(value: str) -> str:
    value = clean(value)
    if value.startswith("国家"):
        return f"{value}保护"
    return value


def read_introductions() -> dict[str, dict]:
    workbook = openpyxl.load_workbook(INTRO_WORKBOOK, data_only=True, read_only=True)
    sheet = workbook.active
    rows = list(sheet.iter_rows(values_only=True))
    headers = [clean(value) for value in rows[0]]
    introductions = {}
    for row_number, row in enumerate(rows[1:], start=2):
        values = {headers[index]: clean(row[index]) if index < len(row) else "" for index in range(len(headers))}
        name = values.get("鸟类名称", "")
        if name:
            introductions[name] = {"group": values.get("类别", ""), "text": values.get("介绍", ""), "sourceRow": row_number}
    return introductions


def read_catalog() -> list[dict]:
    workbook = openpyxl.load_workbook(WORKBOOK, data_only=True, read_only=True)
    sheet = workbook.active
    rows = list(sheet.iter_rows(values_only=True))
    headers = [clean(value) for value in rows[0]]
    introductions = read_introductions()
    catalog = []
    for row_number, row in enumerate(rows[1:], start=2):
        values = {headers[index]: clean(row[index]) if index < len(row) else "" for index in range(len(headers))}
        values["学名"] = LATIN_OVERRIDES.get(values["鸟类名称"], values["学名"])
        introduction = introductions.get(values["鸟类名称"], {})
        catalog.append({
                "id": f"YR-C{len(catalog) + 1:03d}",
                "group": values["类群"],
                "name": values["鸟类名称"],
                "latin": values["学名"],
                "protection": protection_label(values["保护级别"]),
                "iucn": values["IUCN"],
                "wetlandText": values["分布湿地"],
                "residency": values["居留型"],
                "note": values["备注"],
                "sourceRow": row_number,
                "introduction": introduction.get("text", ""),
                "introductionSourceRow": introduction.get("sourceRow"),
                "tier": "primary" if values["学名"] in PRIMARY_LATINS else "catalog",
                "primaryRank": PRIMARY_LATINS.index(values["学名"]) + 1 if values["学名"] in PRIMARY_LATINS else None,
                "mappedWetlandIds": [wetland_id for wetland_id, aliases in WETLAND_ALIASES.items() if any(alias in values["分布湿地"] for alias in aliases)],
                "occurrenceCount": 0,
                "sourceStatus": "verified-2026-08-22-workbook",
                "assetStatus": "none",
                "phenologyStatus": "unknown",
                **image_metadata(f"YR-C{len(catalog) + 1:03d}"),
            })
        catalog[-1]["occurrenceCount"] = len(catalog[-1]["mappedWetlandIds"])
    return catalog


def read_supplement() -> list[dict]:
    """Read the curated 68-species supplement.

    The supplement is kept outside the legacy workbook so rerunning the
    workbook refresh cannot silently drop the 2026-11 supplementary records.
    """
    if not SUPPLEMENT_JSON.exists():
        return []
    payload = json.loads(SUPPLEMENT_JSON.read_text(encoding="utf-8-sig"))
    return payload.get("records", [])


def read_source_pages() -> dict[str, dict]:
    """Read the verified BirdLife / BOW / GBIF page index.

    Kept outside the workbook so rerunning the legacy refresh keeps the
    2026-11 source links on both primary and supplementary records.
    """
    if not SOURCE_PAGES_JSON.exists():
        return {}
    payload = json.loads(SOURCE_PAGES_JSON.read_text(encoding="utf-8-sig"))
    return payload.get("records", {})


def read_link_baseline() -> tuple[dict[str, dict], dict[str, dict]]:
    """Read the frozen 2026-08 wetland-link and audio baseline.

    The workbook's free-text distribution column cannot reproduce every
    historical link (for example several aliases intentionally cover two
    wetlands).  Keeping a checked-in baseline prevents a workbook refresh from
    silently truncating those links or dropping the existing audio metadata.
    """
    if not LINK_BASELINE_JSON.exists():
        return {}, {}
    payload = json.loads(LINK_BASELINE_JSON.read_text(encoding="utf-8-sig"))
    return payload.get("catalog", {}), payload.get("featured", {})


def read_previous_catalog() -> dict[str, dict]:
    """Read the current catalog so incremental links survive a refresh."""
    if not BIRDS_JSON.exists():
        return {}
    payload = json.loads(BIRDS_JSON.read_text(encoding="utf-8-sig"))
    return {
        record.get("id"): record
        for record in payload.get("catalog", [])
        if record.get("id")
    }


def read_role_wetland_links() -> dict[str, list[str]]:
    """Collect wetlands that have curated seasonal-role evidence per bird.

    A role record is stronger evidence than a representative occurrence link,
    but it is still a station-level interpretation.  It is merged into the
    bird's representative wetland list only to keep the habitat detail page
    able to reach the species; it does not turn every other link into a role.
    """
    if not ROLE_JSON.exists():
        return {}
    payload = json.loads(ROLE_JSON.read_text(encoding="utf-8-sig"))
    links: dict[str, list[str]] = {}
    for record in payload.get("records", []):
        bird_id = record.get("birdId")
        wetland_id = record.get("wetlandId")
        if bird_id and wetland_id:
            links.setdefault(bird_id, [])
            if wetland_id not in links[bird_id]:
                links[bird_id].append(wetland_id)
    return links


def preserve_image_cache_suffix(record: dict, previous: dict) -> None:
    """Keep a deployed cache-busting suffix when the image file is unchanged."""
    previous_path = previous.get("imagePath")
    current_path = record.get("imagePath")
    if not isinstance(previous_path, str) or not isinstance(current_path, str) or "?" not in previous_path:
        return
    previous_base, query = previous_path.split("?", 1)
    if current_path == previous_base:
        record["imagePath"] = previous_path
    variants = record.get("imageVariants")
    previous_variants = previous.get("imageVariants")
    if isinstance(variants, dict) and isinstance(previous_variants, dict):
        for key, value in variants.items():
            previous_value = previous_variants.get(key)
            if not isinstance(previous_value, str) or "?" not in previous_value:
                continue
            previous_base, query = previous_value.split("?", 1)
            if value == previous_base:
                variants[key] = previous_value


def merge_wetland_ids(*groups: object) -> list[str]:
    """Merge wetland ID groups in priority order without duplicates."""
    merged: list[str] = []
    for group in groups:
        if not isinstance(group, (list, tuple, set)):
            continue
        for wetland_id in group:
            if wetland_id and wetland_id not in merged:
                merged.append(wetland_id)
    return merged


def refresh() -> tuple[int, int]:
    catalog = read_catalog()
    supplement = read_supplement()
    known_ids = {record["id"] for record in catalog}
    known_latins = {record["latin"] for record in catalog}
    for record in supplement:
        if record["id"] in known_ids:
            raise ValueError(f"Duplicate catalog id in supplement: {record['id']}")
        if record["latin"] in known_latins:
            raise ValueError(f"Duplicate Latin name in supplement: {record['latin']}")
        known_ids.add(record["id"])
        known_latins.add(record["latin"])
        catalog.append(record)
    source_pages = read_source_pages()
    baseline_catalog, baseline_featured = read_link_baseline()
    previous_catalog = read_previous_catalog()
    role_links = read_role_wetland_links()
    for record in catalog:
        baseline_entry = baseline_catalog.get(record["id"], {})
        previous_entry = previous_catalog.get(record["id"], {})
        preserve_image_cache_suffix(record, previous_entry)
        record["mappedWetlandIds"] = merge_wetland_ids(
            record.get("mappedWetlandIds", []),
            baseline_entry.get("mappedWetlandIds", []),
            previous_entry.get("mappedWetlandIds", []),
            role_links.get(record["id"], []),
        )
        record["occurrenceCount"] = len(record["mappedWetlandIds"])
        record["wetlandAssociationNote"] = "湿地关联为图鉴空间筛选或既有资料整理，不等同于该站点的繁殖/停歇/越冬角色证据。"
        if not record.get("audio") and baseline_entry.get("audio"):
            record["audio"] = baseline_entry["audio"]
        source = source_pages.get(record["id"])
        if not source:
            continue
        record["sourcePages"] = source["sourcePages"]
        record["sourceIds"] = [
            f"birdlife-{record['id']}",
            f"gbif-{record['id']}",
            f"birdreport-{record['id']}",
        ]
        record["taxonomyNote"] = source.get("taxonomyNote")
        record["sourcePagesVerifiedAt"] = source.get("verifiedAt", "2026-11-07")
    catalog_by_latin = {record["latin"]: record for record in catalog}
    # PowerShell and some spreadsheet exports may leave a UTF-8 BOM in this
    # file; utf-8-sig accepts both BOM and plain UTF-8 without changing output.
    data = json.loads(BIRDS_JSON.read_text(encoding="utf-8-sig"))
    featured = data.get("birds", [])
    matched = 0

    for bird in featured:
        record = catalog_by_latin.get(clean(bird.get("latin")))
        if not record:
            bird["catalogStatus"] = "not-in-2026-08-22-update"
            bird["evidence"] = "8.22 更新表未收录；保留为界面演示卡，待补充正式资料"
            continue
        matched += 1
        bird["taxon"] = record["group"]
        bird["protection"] = record["protection"]
        bird["iucn"] = record["iucn"]
        bird["distribution"] = record["wetlandText"]
        bird["residency"] = record["residency"]
        bird["introduction"] = record["introduction"]
        bird["introductionSourceRow"] = record["introductionSourceRow"]
        bird["sourceRow"] = record["sourceRow"]
        bird["catalogStatus"] = "matched-2026-08-22-update"
        bird["evidence"] = "8.22 更新表（湿地候鸟种类及保护级别汇编）"
        bird["note"] = record["note"]
        bird["wetlands"] = merge_wetland_ids(
            bird.get("wetlands", []),
            FEATURED_WETLANDS.get(bird["latin"], []),
            baseline_featured.get(bird["id"], {}).get("mappedWetlandIds", []),
            role_links.get(record["id"], []),
        )
        bird["indexLabel"] = f"图鉴关联 · 黄河关联 {len(bird.get('wetlands', [])):02d} 处"
        bird["tier"] = "primary"
        bird["primaryRank"] = PRIMARY_LATINS.index(bird["latin"]) + 1 if bird["latin"] in PRIMARY_LATINS else None
        bird["mappedWetlandIds"] = bird["wetlands"]
        bird["occurrenceCount"] = len(bird["wetlands"])
        bird["wetlandAssociationNote"] = record["wetlandAssociationNote"]
        bird["sourceStatus"] = "verified-2026-08-22-workbook"
        bird["assetStatus"] = "transparent-specimen"
        bird["phenologyStatus"] = "demonstration" if "arrival" in bird and "departure" in bird else "unknown"
        # Keep the six visual专题 records on the same validated image library
        # as the 62-row catalog; this also removes the old mixed-size paths.
        for image_key in ("imagePath", "imageStatus", "imageSource", "imageReviewStatus", "imageReferencePhoto", "imagePromptVersion", "imageAttribution", "imageVariants", "defaultSex", "imageReviewNote"):
            if image_key in record:
                bird[image_key] = record[image_key]

    # The existing avocet specimen remains available as a provisional visual
    # candidate, but is intentionally excluded from the verified catalog and
    # the 24-species primary layer until a source record is supplied.
    for bird in featured:
        if bird.get("id") == "avocet":
            record = catalog_by_latin.get(clean(bird.get("latin")))
            if record:
                bird["wetlands"] = merge_wetland_ids(
                    bird.get("wetlands", []),
                    record.get("mappedWetlandIds", []),
                )
                bird["indexLabel"] = f"图鉴关联 · 黄河关联 {len(bird['wetlands']):02d} 处"
            bird["tier"] = "candidate"
            bird["primaryRank"] = None
            bird["mappedWetlandIds"] = bird.get("wetlands", [])
            bird["occurrenceCount"] = len(bird.get("wetlands", []))
            bird["sourceStatus"] = "verified-2026-11-07-birdlife-gbif"
            bird["assetStatus"] = "transparent-specimen"
            bird["phenologyStatus"] = "demonstration"
            bird["catalogStatus"] = "supplement-2026-11-birdlife-gbif"
            bird["evidence"] = "2026-11 补充图鉴记录（BirdLife / GBIF 页面核对）"
            bird["candidateReason"] = "已有标本素材，保留为可视化候选；2026-11 已补充图鉴文字档案，但不进入 24 种 primary 图层"
            manifest = json.loads(IMAGE_MANIFEST.read_text(encoding="utf-8")) if IMAGE_MANIFEST.exists() else {}
            candidate_image = manifest.get("candidate", {})
            if candidate_image.get("imagePath"):
                bird["imagePath"] = candidate_image["imagePath"]
                bird["imageStatus"] = candidate_image.get("imageStatus", "transparent-specimen")
                bird["imageVariants"] = {"default": candidate_image["imagePath"]}
                bird["defaultSex"] = "default"
                bird["imageReviewStatus"] = candidate_image.get("imageReviewStatus", "needs-review")
                bird["imageSource"] = "existing avocet specimen · uniform-v1 processing"
                bird["imageReferencePhoto"] = None
                bird["imageAttribution"] = None
                bird["imagePromptVersion"] = None

    metadata = data.setdefault("metadata", {})
    metadata.update(
        {
            "source": "湿地候鸟种类及保护级别汇编.xlsx；湿地候鸟介绍汇编(1).xlsx；src/data/bird-catalog-supplement.json；src/data/bird-source-pages.json（BirdLife / eBird-BOW / GBIF 逐种核对）",
            "sourceDate": "2026-11-07",
            "catalogCount": len(catalog),
            "featuredCount": len(featured),
            "primaryCount": len(PRIMARY_LATINS),
            "candidateCount": sum(bird.get("tier") == "candidate" for bird in featured),
            "supplementCount": len(supplement),
            "introductionCount": sum(bool(record["introduction"]) for record in catalog),
            "catalogNote": "catalog 由 8.22 更新表 62 条基础记录与 2026-11 补充的 68 条物种档案稳定合并为 130 条；130 条均配 uniform-v1 透明画像。分布湿地字段保留原始文字或 GBIF 辅助筛选结果，不将其直接解释为法定湿地边界。",
            "imageUpdatedAt": "2026-11-10",
            "imageWorkflow": "Birds of the World / Macaulay Library 来源照片；uniform-v1 透明标本处理；保留摄影师、资产页与授权提示。",
            "imagedCatalogCount": sum(record.get("imageStatus") == "transparent-specimen" for record in catalog),
        }
    )
    data["catalog"] = catalog
    data["primaryBirdIds"] = [record["id"] for record in catalog if record["tier"] == "primary"]
    BIRDS_JSON.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return len(catalog), matched


if __name__ == "__main__":
    catalog_count, matched_count = refresh()
    print(f"Updated {BIRDS_JSON}: catalog={catalog_count}, featuredMatched={matched_count}")
