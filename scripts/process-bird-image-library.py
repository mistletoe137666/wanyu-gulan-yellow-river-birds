"""Build the versioned, uniform bird-image library from explicit sources.

The script is intentionally deterministic: it never infers a species from a
neighbouring row, and it never changes the bird's morphology.  It normalizes
orientation, transparency, crop and canvas size, then validates every output
before publishing it to ``public/assets/birds/catalog``.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import shutil
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from PIL import Image, ImageChops, ImageOps
from scipy import ndimage

try:
    from rembg import new_session, remove
except Exception:  # pragma: no cover - fallback is useful on offline machines
    new_session = None
    remove = None


ROOT = Path(__file__).resolve().parents[1]
RAW3 = ROOT / "public" / "assets" / "birds" / "image raw3"
RAW3_ARCHIVE = ROOT / "project-data" / "birds" / "images" / "reference-photo" / "raw3-20260823"
STAGING = ROOT / "project-data" / "birds" / "processed" / "uniform-staging"
TRANSPARENT = ROOT / "project-data" / "birds" / "images" / "transparent-specimen"
CATALOG = ROOT / "public" / "assets" / "birds" / "catalog"
MANIFEST = ROOT / "project-data" / "birds" / "processed" / "bird-image-manifest.json"
AUDIT = ROOT / "project-data" / "birds" / "processed" / "bird-image-audit.json"

# Raw3 is deliberately mapped by exact filename.  This is the only source of
# truth for the newly collected files.
RAW3_MAP = {
    "白骨顶.jpg": ("YR-C061", "default"),
    "白肩雕.webp": ("YR-C047", "default"),
    "白鹈鹕.jpg": ("YR-C058", "default"),
    "白头鹤.webp": ("YR-C006", "default"),
    "白腰杓鹬-雌.webp": ("YR-C031", "female"),
    "白腰杓鹬.webp": ("YR-C031", "male"),
    "斑嘴鹈鹕.webp": ("YR-C059", "default"),
    "斑嘴鸭.jpg": ("YR-C021", "default"),
    "彩鹮.webp": ("YR-C043", "default"),
    "苍鹭.webp": ("YR-C041", "default"),
    "草原雕.webp": ("YR-C048", "default"),
    "赤麻鸭.jpg": ("YR-C019", "default"),
    "大杓鹬.webp": ("YR-C032", "default"),
    "豆雁.jpg": ("YR-C017", "default"),
    "鹗.webp": ("YR-C053", "default"),
    "翻石鹬.webp": ("YR-C033", "default"),
    "凤头麦鸡.webp": ("YR-C034", "default"),
    "凤头䴙䴘.jpg": ("YR-C037", "default"),
    "高山兀鹫.webp": ("YR-C052", "default"),
    "黑颈䴙䴘.jpg": ("YR-C039", "default"),
    "红隼-雌.webp": ("YR-C054", "female"),
    "红隼.webp": ("YR-C054", "male"),
    "红头潜鸭.jpg": ("YR-C023", "default"),
    "红嘴鸥.webp": ("YR-C028", "default"),
    "鸿雁.jpg": ("YR-C016", "default"),
    "胡兀鹫.webp": ("YR-C050", "default"),
    "灰雁.webp": ("YR-C018", "default"),
    "角䴙䴘.jpg": ("YR-C038", "default"),
    "猎隼.webp": ("YR-C055", "default"),
    "林沙锥.jpg": ("YR-C036", "default"),
    "绿头鸭.webp": ("YR-C020", "default"),
    "棉凫-雌.jpg": ("YR-C024", "female"),
    "棉凫.jpg": ("YR-C024", "male"),
    "普通鸬鹚.webp": ("YR-C060", "default"),
    "水雉.webp": ("YR-C035", "default"),
    "秃鹫.webp": ("YR-C051", "default"),
    "乌雕.webp": ("YR-C049", "default"),
    "小鸥.webp": ("YR-C030", "default"),
    "疣鼻天鹅.webp": ("YR-C013", "default"),
    "渔鸥.webp": ("YR-C027", "default"),
    "中华秋沙鸭.jpg": ("YR-C062", "default"),
    "棕头鸥.jpg": ("YR-C026", "default"),
}

# Existing sources fill the five featured species and the records that were
# already reviewed before raw3 arrived.  They are copied, never overwritten.
EXISTING_MAP = {
    "YR-C001": {"default": "public/assets/birds/catalog/YR-C001-male-directory-v1.png"},
    "YR-C002": {"default": "public/assets/birds/catalog/YR-C002-male-directory-v1.png"},
    "YR-C003": {"default": "public/assets/birds/catalog/YR-C003-commons-plate-v1.png"},
    "YR-C004": {"default": "public/assets/birds/catalog/YR-C004-male-directory-v1.png"},
    "YR-C005": {"default": "public/assets/birds/crane.png"},
    "YR-C007": {"default": "public/assets/birds/catalog/YR-C007-male-directory-v1.png"},
    "YR-C008": {
        "male": "public/assets/birds/catalog/YR-C008-male-directory-v1.png",
        "female": "public/assets/birds/catalog/YR-C008-female-directory-v1.png",
    },
    "YR-C009": {"default": "public/assets/birds/oriental-stork.png"},
    "YR-C010": {"default": "public/assets/birds/black-stork.png"},
    "YR-C011": {"default": "public/assets/birds/catalog/YR-C011-commons-plate-v2.png"},
    "YR-C012": {"default": "public/assets/birds/swan.png"},
    "YR-C014": {"default": "public/assets/birds/catalog/YR-C014-male-directory-v1.png"},
    "YR-C015": {"default": "public/assets/birds/catalog/YR-C015-male-directory-v1.png"},
    "YR-C022": {
        "male": "public/assets/birds/catalog/YR-C022-male-directory-v1.png",
        "female": "public/assets/birds/catalog/YR-C022-female-directory-v1.png",
    },
    "YR-C025": {"default": "public/assets/birds/catalog/YR-C025-male-directory-v1.png"},
    "YR-C029": {"default": "public/assets/birds/catalog/YR-C029-male-directory-v1.png"},
    "YR-C040": {"default": "public/assets/birds/catalog/YR-C040-male-directory-v1.png"},
    "YR-C042": {"default": "public/assets/birds/spoonbill.png"},
    "YR-C044": {"default": "public/assets/birds/catalog/YR-C044-male-directory-v1.png"},
    "YR-C045": {"default": "public/assets/birds/catalog/YR-C045-male-directory-v1.png"},
    "YR-C046": {"default": "public/assets/birds/catalog/YR-C046-male-directory-v1.png"},
    "YR-C056": {"default": "public/assets/birds/catalog/YR-C056-male-directory-v1.png"},
    "YR-C057": {"default": "public/assets/birds/catalog/YR-C057-male-directory-v1.png"},
}

FLIP_RAW3 = {
    name for name in RAW3_MAP
    if name.lower().endswith((".jpg", ".jpeg")) and name not in {"凤头䴙䴘.jpg", "红头潜鸭.jpg"}
}
FLIP_RAW3.add("中华秋沙鸭.jpg")


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def alpha_bbox(image: Image.Image):
    alpha = image.getchannel("A")
    # Ignore isolated, nearly invisible anti-aliasing pixels at the edge.
    alpha = alpha.point(lambda value: 255 if value > 8 else 0)
    return alpha.getbbox()


def has_white_plate(image: Image.Image) -> bool:
    """Detect a composited white plate inside an already-RGBA image.

    Alpha alone is not proof that the background was removed: several raw3
    files carry a transparent page margin around an opaque white rectangle.
    Such a plate produces long, perfectly straight 0 -> 255 alpha edges, while
    real feathers never do.  A 300 px threshold is well above the longest
    straight edge produced by plumage in this library (observed < 130 px).
    """
    alpha = np.asarray(image.convert("RGBA"))[:, :, 3].astype(np.int16)
    if alpha.size == 0:
        return False
    longest = 0
    longest = max(longest, int(((alpha[:, 1:] >= 245) & (alpha[:, :-1] <= 10)).sum(axis=0).max()))
    longest = max(longest, int(((alpha[:, :-1] >= 245) & (alpha[:, 1:] <= 10)).sum(axis=0).max()))
    longest = max(longest, int(((alpha[1:, :] >= 245) & (alpha[:-1, :] <= 10)).sum(axis=1).max()))
    longest = max(longest, int(((alpha[:-1, :] >= 245) & (alpha[1:, :] <= 10)).sum(axis=1).max()))
    return longest > 300


def remove_border_white(image: Image.Image) -> Image.Image:
    """Delete near-white paper reachable from the canvas border.

    White plumage enclosed by the subject is never reachable through the
    transparent outside margin, so it is preserved.
    """
    array = np.array(image.convert("RGBA"))
    alpha = array[:, :, 3]
    rgb = array[:, :, :3].astype(np.int16)
    very_light = (rgb.min(axis=2) >= 244) & ((rgb.max(axis=2) - rgb.min(axis=2)) <= 8) & (alpha > 24)
    passable = very_light | (alpha <= 24)
    labels, _ = ndimage.label(passable)
    border = set(labels[0, :]) | set(labels[-1, :]) | set(labels[:, 0]) | set(labels[:, -1])
    hit = np.isin(labels, list(border)) & very_light
    if hit.any():
        array[hit, 3] = 0
        image = Image.fromarray(array, "RGBA")
    return image


def keep_largest_component(image: Image.Image) -> Image.Image:
    """Drop detached specks left by the matting model, keep separated feathers."""
    array = np.array(image.convert("RGBA"))
    alpha = array[:, :, 3]
    labels, count = ndimage.label(alpha > 12)
    if count <= 1:
        return image
    sizes = ndimage.sum(alpha > 12, labels, range(1, count + 1))
    subject = int(sizes.max())
    tiny = np.isin(labels, [i + 1 for i, size in enumerate(sizes) if size < subject * 0.0005])
    if tiny.any():
        array[tiny, 3] = 0
        image = Image.fromarray(array, "RGBA")
    return image


def remove_background(image: Image.Image, session):
    rgba = image.convert("RGBA")
    # Keep an existing cutout only when it is genuinely background-free.
    if alpha_bbox(rgba) and not has_white_plate(rgba):
        return rgba
    if remove and session:
        rgba = remove(rgba.convert("RGB"), session=session, post_process_mask=True).convert("RGBA")
    else:
        # Conservative offline fallback for plain white backgrounds.
        pixels = []
        for r, g, b, _ in rgba.getdata():
            distance = max(r, g, b) - min(r, g, b)
            alpha = 0 if r > 246 and g > 246 and b > 246 else 255
            pixels.append((r, g, b, alpha if distance > 6 or alpha else 0))
        rgba.putdata(pixels)
    rgba = remove_border_white(rgba)
    return keep_largest_component(rgba)


def normalize(source: Path, destination: Path, flip: bool, session):
    with Image.open(source) as opened:
        image = ImageOps.exif_transpose(opened).convert("RGBA")
    if flip:
        image = ImageOps.mirror(image)
    image = remove_background(image, session)
    bbox = alpha_bbox(image)
    if not bbox:
        raise ValueError(f"empty transparent subject: {source.name}")
    image = image.crop(bbox)
    scale = 1280 / max(image.size)
    size = (max(1, round(image.width * scale)), max(1, round(image.height * scale)))
    image = image.resize(size, Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (1536, 1536), (0, 0, 0, 0))
    canvas.alpha_composite(image, ((1536 - image.width) // 2, (1536 - image.height) // 2))
    # Lanczos can leave a few sub-threshold edge pixels. Re-measure the
    # composited subject and make one final proportional correction so the
    # audited alpha boundary is exactly 1280 px, independent of source size.
    for _ in range(2):
        measured = alpha_bbox(canvas)
        if not measured:
            raise ValueError(f"empty transparent subject after resize: {source.name}")
        longest = max(measured[2] - measured[0], measured[3] - measured[1])
        if longest == 1280:
            break
        subject = canvas.crop(measured)
        factor = 1280 / longest
        adjusted = subject.resize((max(1, round(subject.width * factor)), max(1, round(subject.height * factor))), Image.Resampling.LANCZOS)
        canvas = Image.new("RGBA", (1536, 1536), (0, 0, 0, 0))
        canvas.alpha_composite(adjusted, ((1536 - adjusted.width) // 2, (1536 - adjusted.height) // 2))
    canvas.save(destination, format="PNG", optimize=True)


def validate(path: Path) -> dict:
    with Image.open(path) as image:
        rgba = image.mode == "RGBA"
        bbox = alpha_bbox(image.convert("RGBA")) if rgba else None
        longest = max(bbox[2] - bbox[0], bbox[3] - bbox[1]) if bbox else 0
        return {"size": list(image.size), "mode": image.mode, "alpha": rgba, "bbox": list(bbox) if bbox else None, "subjectLongest": longest,
                "valid": image.size == (1536, 1536) and rgba and longest == 1280}


def source_entries() -> dict[str, dict[str, dict]]:
    entries: dict[str, dict[str, dict]] = {}
    for filename, (catalog_id, sex) in RAW3_MAP.items():
        path = RAW3 / filename
        if not path.exists():
            raise FileNotFoundError(path)
        key = "female" if sex == "female" else "male" if sex == "male" else "default"
        entries.setdefault(catalog_id, {})[key] = {"path": path, "sourceFile": filename, "archive": f"project-data/birds/images/reference-photo/raw3-20260823/{filename}", "raw3": True, "flipHorizontal": filename in FLIP_RAW3}
    for catalog_id, variants in EXISTING_MAP.items():
        for sex, relative in variants.items():
            path = ROOT / relative
            if not path.exists():
                raise FileNotFoundError(path)
            entries.setdefault(catalog_id, {})[sex] = {"path": path, "sourceFile": relative, "archive": f"project-data/birds/images/reference-photo/existing-20260823/{path.name}", "raw3": False, "flipHorizontal": False}
    return entries


def main(clean_raw3: bool):
    entries = source_entries()
    if len(entries) != 62:
        raise RuntimeError(f"expected 62 catalog IDs, got {len(entries)}")
    raw_files = sorted(p for p in RAW3.iterdir() if p.is_file())
    if len(raw_files) != 42 or len(RAW3_MAP) != 42:
        raise RuntimeError(f"raw3 count mismatch: files={len(raw_files)}, mapping={len(RAW3_MAP)}")
    unknown = {p.name for p in raw_files} - set(RAW3_MAP)
    if unknown:
        raise RuntimeError(f"unmapped raw3 files: {sorted(unknown)}")

    if STAGING.exists():
        shutil.rmtree(STAGING)
    STAGING.mkdir(parents=True)
    TRANSPARENT.mkdir(parents=True, exist_ok=True)
    CATALOG.mkdir(parents=True, exist_ok=True)
    if new_session:
        try:
            session = new_session("bria-rmbg")
        except Exception:
            session = new_session("u2net")
    else:
        session = None
    manifest_entries = {}
    audit = []
    for catalog_id in sorted(entries):
        manifest_item = {"imageVariants": {}, "sources": [], "imageReviewStatus": "needs-review"}
        for sex, source in entries[catalog_id].items():
            suffix = sex if sex in {"male", "female"} else "default"
            output_name = f"{catalog_id}-{suffix}-uniform-v1.png"
            output = STAGING / output_name
            normalize(source["path"], output, source["flipHorizontal"], session)
            check = validate(output)
            if not check["valid"]:
                raise RuntimeError(f"validation failed for {output.name}: {check}")
            final_catalog = CATALOG / output_name
            final_archive = TRANSPARENT / output_name
            manifest_item["imageVariants"][sex] = f"/assets/birds/catalog/{output_name}"
            manifest_item["sources"].append({"sourceFile": source["sourceFile"], "referencePhoto": source["archive"], "flipHorizontal": source["flipHorizontal"], "sha256": sha256(source["path"]), "outputPath": str(final_catalog.relative_to(ROOT)).replace("\\", "/"), "validation": check})
            audit.append({"catalogId": catalog_id, "sex": sex, "sourceFile": source["sourceFile"], "flipHorizontal": source["flipHorizontal"], "outputPath": str(final_catalog.relative_to(ROOT)).replace("\\", "/"), "validation": check, "reviewStatus": "needs-review"})
        if any("白鹈鹕" in source.get("sourceFile", "") or "红头潜鸭" in source.get("sourceFile", "") for source in manifest_item["sources"]):
            manifest_item["imageReviewNote"] = "原始素材可见 Adobe Stock 水印，已保留但版权与发布许可待确认；不得用于正式发布直至复核。"
        manifest_item["imagePath"] = manifest_item["imageVariants"].get("male") or manifest_item["imageVariants"].get("default")
        manifest_item["defaultSex"] = "male" if "male" in manifest_item["imageVariants"] else "default"
        manifest_item["imageStatus"] = "transparent-specimen"
        manifest_item["imageSource"] = "raw3 / existing project specimen · deterministic orientation and uniform-v1 processing"
        manifest_item["imageAttribution"] = "队友整理素材；原始参考文件已归档，处理结果待逐张复核"
        manifest_item["imagePromptVersion"] = "uniform-v1-pillow-rembg"
        manifest_entries[catalog_id] = manifest_item

    for path in STAGING.iterdir():
        shutil.copy2(path, CATALOG / path.name)
        shutil.copy2(path, TRANSPARENT / path.name)

    candidate_source = ROOT / "public/assets/birds/avocet.png"
    candidate_output = STAGING / "avocet-default-uniform-v1.png"
    normalize(candidate_source, candidate_output, False, session)
    candidate_check = validate(candidate_output)
    if not candidate_check["valid"]:
        raise RuntimeError(f"candidate validation failed: {candidate_check}")
    shutil.copy2(candidate_output, CATALOG / candidate_output.name)
    shutil.copy2(candidate_output, TRANSPARENT / candidate_output.name)
    audit.append({"catalogId": "avocet", "sex": "default", "sourceFile": str(candidate_source.relative_to(ROOT)).replace("\\", "/"), "flipHorizontal": False, "outputPath": "public/assets/birds/catalog/avocet-default-uniform-v1.png", "validation": candidate_check, "reviewStatus": "needs-review"})

    manifest = {"generatedAt": datetime.now(timezone.utc).isoformat(), "spec": {"canvas": [1536, 1536], "subjectLongest": 1280, "format": "RGBA PNG"}, "entries": manifest_entries, "candidate": {"imagePath": "/assets/birds/catalog/avocet-default-uniform-v1.png", "imageStatus": "transparent-specimen", "imageReviewStatus": "needs-review"}}
    MANIFEST.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    AUDIT.write_text(json.dumps({"generatedAt": manifest["generatedAt"], "items": audit}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    if clean_raw3:
        RAW3_ARCHIVE.mkdir(parents=True, exist_ok=True)
        for source in raw_files:
            shutil.copy2(source, RAW3_ARCHIVE / source.name)
        archive_hashes = {p.name: sha256(p) for p in RAW3_ARCHIVE.iterdir() if p.is_file()}
        source_hashes = {p.name: sha256(p) for p in raw_files}
        if archive_hashes != source_hashes:
            raise RuntimeError("raw3 archive hash mismatch; source directory was retained")
        shutil.rmtree(RAW3)
    print(f"processed catalog={len(manifest_entries)} variants={len(audit)-1} candidate=1 raw3={len(raw_files)} clean={clean_raw3}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--archive-and-clean", action="store_true")
    args = parser.parse_args()
    main(args.archive_and_clean)
