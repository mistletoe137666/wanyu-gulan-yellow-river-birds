from pathlib import Path
import json
import subprocess
import sys
import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "output/imagegen/river-cinematic"
OUTPUT = ROOT / "public/assets/cover/cinematic"
SIZE = (2048, 1152)
CHROMA = Path.home() / ".codex/skills/.system/imagegen/scripts/remove_chroma_key.py"


def build_layers():
    background = Image.open(SOURCE / "background.png").convert("RGB").resize(SIZE, Image.Resampling.LANCZOS)
    background.save(OUTPUT / "background.webp", quality=91, method=6)
    layers = {}
    for name in ("midground", "foreground"):
        cutout = SOURCE / (name + "-alpha.png")
        subprocess.run([sys.executable, str(CHROMA), "--input", str(SOURCE / (name + ".png")),
                        "--out", str(cutout), "--key-color", "#ff00ff", "--soft-matte",
                        "--transparent-threshold", "45", "--opaque-threshold", "160",
                        "--edge-feather", "0.4", "--spill-cleanup", "--force"], check=True)
        image = Image.open(cutout).convert("RGBA").resize(SIZE, Image.Resampling.LANCZOS)
        pixels = np.array(image, dtype=float)
        spill = np.maximum(0, np.minimum(pixels[:, :, 0], pixels[:, :, 2]) - pixels[:, :, 1] - 4)
        pixels[:, :, 0] -= spill
        pixels[:, :, 2] -= spill
        if name == "midground":
            distance = np.full(SIZE[0], 40.0)
            feather = np.zeros((SIZE[1], SIZE[0]))
            for row in range(SIZE[1] - 1, -1, -1):
                distance = np.where(pixels[row, :, 3] > 32, distance + 1, 0)
                blend = np.clip(distance / 38, 0, 1)
                feather[row] = blend * blend * (3 - 2 * blend)
            feather = Image.fromarray((feather * 255).astype("uint8")).filter(ImageFilter.GaussianBlur(12))
            pixels[:, :, 3] *= np.asarray(feather, dtype=float) / 255
        image = Image.fromarray(np.clip(pixels, 0, 255).astype("uint8"))
        image.save(OUTPUT / (name + ".webp"), quality=92, method=6)
        layers[name] = image
    cloud = Image.open(SOURCE / "mist.png").convert("L").resize(SIZE, Image.Resampling.LANCZOS)
    opacity = np.clip((np.asarray(cloud, dtype=float) - 12) / 230 * 235, 0, 235).astype("uint8")
    mist = Image.new("RGBA", SIZE, (241, 236, 219, 0))
    mist.putalpha(Image.fromarray(opacity))
    mist.save(OUTPUT / "mist.webp", quality=86, method=6)
    pixels = np.asarray(background, dtype=float)
    red, green, blue = pixels[:, :, 0], pixels[:, :, 1], pixels[:, :, 2]
    horizontal, vertical = np.meshgrid(np.linspace(0, 1, SIZE[0]), np.linspace(0, 1, SIZE[1]))
    mask = np.clip((green - red + 1) / 9, 0, 1) * np.clip((green - 135) / 55, 0, 1)
    mask *= (horizontal > .35) & (horizontal < .91) & (vertical > .59)
    water = background.convert("RGBA")
    water.putalpha(Image.fromarray((mask * 190).astype("uint8")).filter(ImageFilter.GaussianBlur(3)))
    water.save(OUTPUT / "water.webp", quality=85, method=6)
    poster = background.convert("RGBA")
    poster.alpha_composite(layers["midground"])
    poster.alpha_composite(layers["foreground"])
    poster.convert("RGB").save(OUTPUT / "poster.webp", quality=88, method=6)
    original = Image.open(SOURCE / "master.png").convert("RGB")
    original.save(OUTPUT / "master-poster.webp", quality=89, method=6)


def build_birds():
    source = Image.open(ROOT / "public/assets/birds/catalog/YR-C009-flight.gif")
    duration = 0
    for frame in range(source.n_frames):
        source.seek(frame)
        duration += source.info.get("duration", 40)
    frame_count, per_atlas, columns = 48, 24, 4
    tile = (384, 352)
    for atlas_index in range(2):
        atlas = Image.new("RGBA", (tile[0] * columns, tile[1] * 6))
        for local_frame in range(per_atlas):
            source.seek(round((atlas_index * per_atlas + local_frame) / frame_count * (source.n_frames - 1)))
            frame = source.convert("RGBA")
            frame.putalpha(frame.getchannel("A").filter(ImageFilter.MinFilter(11)).filter(ImageFilter.GaussianBlur(.8)))
            frame = frame.resize(tile, Image.Resampling.LANCZOS).filter(ImageFilter.GaussianBlur(.25))
            atlas.alpha_composite(frame, ((local_frame % columns) * tile[0], (local_frame // columns) * tile[1]))
        atlas.save(OUTPUT / ("birds-" + str(atlas_index) + ".webp"), quality=88, method=6)
    return {"frames": frame_count, "framesPerAtlas": per_atlas, "columns": columns,
            "tileWidth": tile[0], "tileHeight": tile[1], "durationMs": duration}


if __name__ == "__main__":
    OUTPUT.mkdir(parents=True, exist_ok=True)
    build_layers()
    sprites = build_birds()
    manifest = {"version": 1, "artSize": list(SIZE), "sprites": sprites,
                "images": {name: name + ".webp" for name in ("background", "midground", "foreground", "water", "mist")}}
    manifest["images"].update({"birds0": "birds-0.webp", "birds1": "birds-1.webp"})
    (OUTPUT / "scene.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({"output": str(OUTPUT), "sprites": sprites,
                      "assets": {path.name: path.stat().st_size for path in OUTPUT.glob("*.webp")}}, ensure_ascii=True))
