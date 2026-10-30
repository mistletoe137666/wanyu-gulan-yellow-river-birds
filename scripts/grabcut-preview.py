from pathlib import Path
import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'public' / 'assets' / 'birds' / 'catalog'
OUT = ROOT / 'artifacts' / 'bird-grabcut-preview'
OUT.mkdir(parents=True, exist_ok=True)
FILES = [
    'YR-C006-default-uniform-v1.png',
    'YR-C031-female-uniform-v1.png',
    'YR-C031-male-uniform-v1.png',
    'YR-C032-default-uniform-v1.png',
    'YR-C062-default-uniform-v1.png',
]

for name in FILES:
    path = SOURCE / name
    # cv2.imread has trouble with non-ASCII Windows paths; decode bytes instead.
    rgba_input = cv2.imdecode(np.fromfile(path, dtype=np.uint8), cv2.IMREAD_UNCHANGED)
    bgr = rgba_input[:, :, :3]
    source_alpha = rgba_input[:, :, 3]
    rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
    distance = np.linalg.norm(rgb.astype(np.float32) - 255.0, axis=2)
    distance[source_alpha == 0] = 0
    ys, xs = np.where(distance > 36)
    if len(xs) == 0:
        raise RuntimeError(f'No foreground candidate in {name}')
    x0, x1 = max(1, int(xs.min()) - 24), min(rgb.shape[1] - 2, int(xs.max()) + 24)
    y0, y1 = max(1, int(ys.min()) - 24), min(rgb.shape[0] - 2, int(ys.max()) + 24)
    mask = np.full(rgb.shape[:2], cv2.GC_BGD, np.uint8)
    mask[y0:y1 + 1, x0:x1 + 1] = cv2.GC_PR_FGD
    mask[distance > 80] = cv2.GC_FGD
    # Keep the likely paper background outside the object rectangle as hard BG.
    bg_model = np.zeros((1, 65), np.float64)
    fg_model = np.zeros((1, 65), np.float64)
    cv2.grabCut(bgr, mask, None, bg_model, fg_model, 8, cv2.GC_INIT_WITH_MASK)
    alpha = np.where((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)
    rgba = np.dstack((rgb, alpha))
    Image.fromarray(rgba, 'RGBA').save(OUT / name)
    print(name, 'bbox', (x0, y0, x1, y1), 'foreground', int((alpha > 0).sum()))
