"""Correct the explicitly audited left-facing legacy plates in-place.

This is separate from the raw3 ingest so the raw source archive remains
immutable.  Only the listed catalog IDs are mirrored; all other v1 files are
left untouched.
"""

from __future__ import annotations

import json
from pathlib import Path

from PIL import Image, ImageOps


ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "public" / "assets" / "birds" / "catalog"
TRANSPARENT = ROOT / "project-data" / "birds" / "images" / "transparent-specimen"
MANIFEST = ROOT / "project-data" / "birds" / "processed" / "bird-image-manifest.json"
AUDIT = ROOT / "project-data" / "birds" / "processed" / "bird-image-audit.json"

# Confirmed by visual inspection of the rendered alpha plates.
FLIP_IDS = {"YR-C003", "YR-C004", "YR-C005", "YR-C010", "YR-C025", "YR-C029", "YR-C042", "YR-C056"}


def validate(path: Path):
    with Image.open(path) as image:
        image = image.convert("RGBA")
        alpha = image.getchannel("A").point(lambda value: 255 if value > 8 else 0)
        bbox = alpha.getbbox()
        longest = max(bbox[2] - bbox[0], bbox[3] - bbox[1]) if bbox else 0
        if image.size != (1536, 1536) or longest != 1280:
            raise RuntimeError(f"invalid normalized plate after mirror: {path.name}, {image.size}, {longest}")


def main():
    for catalog_id in sorted(FLIP_IDS):
        path = CATALOG / f"{catalog_id}-default-uniform-v1.png"
        if not path.exists():
            raise FileNotFoundError(path)
        with Image.open(path) as image:
            mirrored = ImageOps.mirror(image.convert("RGBA"))
        mirrored.save(path, format="PNG", optimize=True)
        mirrored.save(TRANSPARENT / path.name, format="PNG", optimize=True)
        validate(path)

    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    for catalog_id in FLIP_IDS:
        for source in manifest.get("entries", {}).get(catalog_id, {}).get("sources", []):
            source["flipHorizontal"] = True
        manifest["entries"][catalog_id]["orientationNote"] = "legacy plate audited as left-facing; mirrored during uniform-v1 correction"
    MANIFEST.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    audit = json.loads(AUDIT.read_text(encoding="utf-8"))
    for item in audit.get("items", []):
        if item.get("catalogId") in FLIP_IDS:
            item["flipHorizontal"] = True
            item["orientationNote"] = "legacy plate audited as left-facing; mirrored during uniform-v1 correction"
    AUDIT.write_text(json.dumps(audit, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"mirrored={len(FLIP_IDS)}")


if __name__ == "__main__":
    main()
