import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageSequence
from scipy import ndimage

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / '候鸟迁徙' / '东方白鹳'
DESTINATION = ROOT / 'public' / 'assets' / 'journey' / 'stork'
REPORT = ROOT / 'artifacts' / 'stork-behavior'
SOURCES = {'resident': '越冬与繁殖.gif', 'stopover': '停歇.gif'}


def remove_green(image):
    pixels = np.asarray(image.convert('RGBA')).astype(np.float32) / 255
    color = pixels[:, :, :3]
    dominance = color[:, :, 1] - np.maximum(color[:, :, 0], color[:, :, 2])
    key_fraction = np.clip((dominance - .025) / np.maximum(.001, color[:, :, 1] - .025), 0, 1)
    alpha = (1 - key_fraction) * pixels[:, :, 3]
    foreground = color.copy()
    foreground[:, :, 1] = np.minimum(foreground[:, :, 1], np.maximum(foreground[:, :, 0], foreground[:, :, 2]) + .025)
    alpha[alpha < .08] = 0
    foreground[alpha == 0] = 0
    return Image.fromarray(np.round(np.dstack([foreground, alpha]) * 255).astype(np.uint8))


def main():
    DESTINATION.mkdir(parents=True, exist_ok=True)
    REPORT.mkdir(parents=True, exist_ok=True)
    contact = Image.new('RGB', (768, 512))
    draw = ImageDraw.Draw(contact)
    metadata = []
    for column, (name, filename) in enumerate(SOURCES.items()):
        frames = []
        durations = []
        with Image.open(SOURCE / filename) as original:
            for frame in ImageSequence.Iterator(original):
                durations.append(max(20, frame.info.get('duration', 40)))
                cutout = remove_green(frame)
                cutout.thumbnail((256, 256), Image.Resampling.LANCZOS)
                pixels = np.asarray(cutout).copy()
                components, count = ndimage.label(pixels[:, :, 3] > 24)
                sizes = np.bincount(components.ravel(), minlength=count + 1)
                pixels[sizes[components] < 10] = 0
                cutout = Image.fromarray(pixels)
                frames.append(cutout)
        animated = DESTINATION / (name + '.webp')
        frames[0].save(animated, save_all=True, append_images=frames[1:], duration=durations, loop=0, lossless=False, quality=88, method=5, exact=True)
        frames[0].save(DESTINATION / (name + '-still.webp'), lossless=True, method=6)
        for row, background in enumerate(['#f4f1e8', '#193d40']):
            draw.rectangle((column * 256, row * 256, (column + 1) * 256, (row + 1) * 256), fill=background)
            contact.paste(frames[len(frames) // 2], (column * 256, row * 256), frames[len(frames) // 2])
        with Image.open(animated) as published:
            fringe = 0
            visible = 0
            for frame in ImageSequence.Iterator(published):
                pixels = np.asarray(frame.convert('RGBA')).astype(np.int16)
                opaque = pixels[:, :, 3] > 100
                fringe += int(np.count_nonzero(opaque & (pixels[:, :, 1] - np.maximum(pixels[:, :, 0], pixels[:, :, 2]) > 55)))
                visible += int(np.count_nonzero(opaque))
            if fringe / max(1, visible) > .001:
                raise ValueError('Green fringe in ' + name)
        metadata.append({'id': name, 'source': str((SOURCE / filename).relative_to(ROOT)), 'frames': len(frames), 'durationMs': sum(durations), 'size': frames[0].size, 'bytes': animated.stat().st_size, 'greenFringeRatio': fringe / max(1, visible), 'anchor': [128, 240]})
    with Image.open(ROOT / 'public' / 'assets' / 'birds' / 'catalog' / 'YR-C009-flight.gif') as flight:
        still = flight.convert('RGBA')
        still.thumbnail((256, 256), Image.Resampling.LANCZOS)
        still.save(DESTINATION / 'flight-still.webp', lossless=True, method=6)
        for row, background in enumerate(['#f4f1e8', '#193d40']):
            draw.rectangle((512, row * 256, 768, (row + 1) * 256), fill=background)
            contact.paste(still, (512, row * 256), still)
    contact.save(REPORT / 'alpha-contact-sheet.png')
    (REPORT / 'asset-manifest.json').write_text(json.dumps(metadata, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps(metadata, ensure_ascii=True))


if __name__ == '__main__':
    main()
