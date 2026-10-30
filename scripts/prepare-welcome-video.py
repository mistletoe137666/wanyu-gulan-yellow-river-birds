import argparse
import hashlib
import json
import shutil
import subprocess
from pathlib import Path

import cv2
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / 'public/assets/cover/film'


def binary(name):
    suffix = '.exe' if __import__('os').name == 'nt' else ''
    candidates = [ROOT / 'node_modules/@remotion/compositor-win32-x64-msvc' / (name + suffix),
                  ROOT / 'promo-video/node_modules/@remotion/compositor-win32-x64-msvc' / (name + suffix)]
    found = next((str(candidate) for candidate in candidates if candidate.exists()), None)
    return found or shutil.which(name)


def inspect(source):
    command = [binary('ffprobe'), '-v', 'error', '-show_streams', '-show_format', '-of', 'json', str(source)]
    info = json.loads(subprocess.check_output(command, text=True, encoding='utf-8'))
    video = next(stream for stream in info['streams'] if stream['codec_type'] == 'video')
    return {'width': video['width'], 'height': video['height'], 'codec': video['codec_name'],
            'duration': float(info['format']['duration']), 'frameRate': video['avg_frame_rate'],
            'hasAudio': any(stream['codec_type'] == 'audio' for stream in info['streams'])}


def sample_frames(source, directory):
    capture = cv2.VideoCapture(str(source))
    total = int(capture.get(cv2.CAP_PROP_FRAME_COUNT))
    sample_indices = sorted(set(round(index * (total - 1) / 7) for index in range(8)))
    samples = []
    for index in sample_indices:
        capture.set(cv2.CAP_PROP_POS_FRAMES, index)
        success, frame = capture.read()
        if not success:
            raise RuntimeError('Cannot decode review frame ' + str(index))
        samples.append(Image.fromarray(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)))
    capture.release()
    samples[0].save(directory / 'first-frame.webp', quality=96, method=6)
    samples[-1].save(directory / 'last-frame.webp', quality=96, method=6)
    samples[-1].save(directory / 'last-frame.png')
    sheet = Image.new('RGB', (1280, 760), '#e9e5d8')
    for index, sample in enumerate(samples):
        sample = sample.copy()
        sample.thumbnail((630, 162))
        left, top = (index % 2) * 640, (index // 2) * 190
        sheet.paste(sample, (left + (640 - sample.width) // 2, top + 23))
        ImageDraw.Draw(sheet).text((left + 12, top + 5), 'Frame ' + str(sample_indices[index]), fill='#23473d')
    sheet.save(directory / 'review-contact-sheet.jpg', quality=93)


def main():
    parser = argparse.ArgumentParser(description='Stage reviewed cover videos; never generates video or calls an API.')
    parser.add_argument('kind', choices=['opening', 'dive'])
    parser.add_argument('source', type=Path)
    parser.add_argument('--start', type=float, default=0)
    parser.add_argument('--duration', type=float)
    parser.add_argument('--output-dir', type=Path, default=ROOT / 'output/welcome-film')
    parser.add_argument('--publish', action='store_true')
    parser.add_argument('--approved', action='store_true')
    args = parser.parse_args()
    if not binary('ffmpeg') or not binary('ffprobe'):
        parser.error('FFmpeg and FFprobe are required; existing Remotion binaries or PATH are supported.')
    source = args.source.resolve(strict=True)
    if args.publish and not args.approved:
        parser.error('Inspect the contact sheet and video first, then explicitly pass --approved --publish.')
    info = inspect(source)
    if abs(info['width'] / info['height'] - 16 / 9) > .035:
        parser.error('Expected a 16:9 landscape video; do not silently crop the composition.')
    duration = args.duration if args.duration is not None else info['duration'] - args.start
    if args.start < 0 or duration <= 0 or args.start + duration > info['duration'] + .05:
        parser.error('Selected time range is outside the video.')
    if args.kind == 'dive' and duration < 3:
        parser.error('The dive source must contain at least three seconds; do not stretch a short clip.')
    if args.kind == 'opening' and not 5 <= duration <= 12:
        parser.error('The opening should be about eight seconds (accepted review range: 5 to 12 seconds).')
    duration = min(duration, 3) if args.kind == 'dive' else duration
    directory = args.output_dir.resolve() / args.kind
    directory.mkdir(parents=True, exist_ok=True)
    output = directory / (args.kind + '.mp4')
    subprocess.run([binary('ffmpeg'), '-hide_banner', '-loglevel', 'error', '-y', '-ss', str(args.start),
                    '-i', str(source), '-t', str(duration), '-vf', "scale=-2:'min(1080,ih)'", '-an',
                    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p',
                    '-movflags', '+faststart', str(output)], check=True)
    sample_frames(output, directory)
    processed = inspect(output)
    provenance = {'source': source.name, 'sourceSha256': hashlib.sha256(source.read_bytes()).hexdigest(),
                  'sourceInfo': info, 'start': args.start, 'outputInfo': processed,
                  'reviewApproved': args.approved, 'published': args.publish}
    if args.publish:
        manifest_path = PUBLIC / 'film.json'
        manifest = json.loads(manifest_path.read_text(encoding='utf-8'))
        if args.kind == 'dive' and not manifest.get('opening'):
            parser.error('Publish the approved opening first; the dive must start from its final frame.')
        shutil.copy2(output, PUBLIC / (args.kind + '.mp4'))
        if args.kind == 'opening':
            shutil.copy2(directory / 'first-frame.webp', PUBLIC / 'opening-poster.webp')
            shutil.copy2(directory / 'last-frame.webp', PUBLIC / 'poster.webp')
            manifest.update(opening='opening.mp4', dive=None, poster='poster.webp', openingPoster='opening-poster.webp', status='opening-only')
        else:
            manifest.update(dive='dive.mp4', status='ready')
        temporary = manifest_path.with_suffix('.json.new')
        temporary.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding='utf-8')
        temporary.replace(manifest_path)
    (directory / 'provenance.json').write_text(json.dumps(provenance, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps({'reviewDirectory': str(directory), 'output': processed, 'published': args.publish}, ensure_ascii=True))


if __name__ == '__main__':
    main()
