import importlib.util
import subprocess
import cv2
import numpy as np
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('prepare_welcome_video', ROOT / 'scripts/prepare-welcome-video.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
OUTPUT = ROOT / 'artifacts/welcome-film-fixtures'
OUTPUT.mkdir(parents=True, exist_ok=True)
for name, duration in [('opening', 8), ('dive', 3)]:
    source = OUTPUT / (name + '-source.avi')
    writer = cv2.VideoWriter(str(source), cv2.VideoWriter_fourcc(*'MJPG'), 24, (640, 360))
    if not writer.isOpened():
        raise RuntimeError('Could not create fixture source')
    for index in range(duration * 24):
        image = Image.new('RGB', (640, 360), '#d7dfd5')
        draw = ImageDraw.Draw(image)
        draw.text((30, 30), 'TEST FIXTURE ONLY - NOT PRESENTATION FOOTAGE', fill='#23473d')
        left = 30 + index % 480
        draw.rectangle((left, 190, left + 55, 245), fill='#50796c')
        writer.write(cv2.cvtColor(np.asarray(image), cv2.COLOR_RGB2BGR))
    writer.release()
    subprocess.run([module.binary('ffmpeg'), '-hide_banner', '-loglevel', 'error', '-y', '-i', str(source),
                    '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
                    str(OUTPUT / (name + '.mp4'))], check=True)
print('TEST-ONLY videos created in artifacts/welcome-film-fixtures; never publish these.')
