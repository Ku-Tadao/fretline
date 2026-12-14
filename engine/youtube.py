"""Import one public YouTube recording into the private session folder."""
import base64
import json
import re
import shutil
import subprocess
import tempfile
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
TOOLS = ROOT / 'runtime' / 'tools.json'


def tool(key):
    """The copy setup chose (scripts/tools.py), else one on PATH."""
    try:
        path = json.loads(TOOLS.read_text(encoding='utf-8')).get(key)
        if path and (ROOT / path).is_file():
            return str(ROOT / path)
    except (OSError, ValueError):
        pass
    return shutil.which(key + '.exe')


def run(args, folder):
    try:
        job = subprocess.run(args, cwd=folder, stdin=subprocess.DEVNULL, capture_output=True,
                             timeout=300, creationflags=subprocess.CREATE_NO_WINDOW)
    except subprocess.TimeoutExpired as exc:
        raise ValueError('The download timed out. Check your connection or open a local recording.') from exc
    if job.returncode:
        reason = job.stderr.decode('utf-8', 'replace').strip().splitlines()
        if any('403' in line or 'format is not available' in line for line in reason):
            raise ValueError('No public audio stream was available. Try another video or use local audio.')
        raise ValueError('Import failed. ' + (reason[-1][:300] if reason else 'Try a different recording.')
                         + ' If YouTube imports keep failing, run setup.cmd again to update yt-dlp.')


def download(config, progress):
    video = config.get('video')
    if not isinstance(video, str) or not re.fullmatch(r'[A-Za-z0-9_-]{11}', video):
        raise ValueError('Paste a single YouTube video link.')
    downloader, deno, ffmpeg = (tool(k) for k in ('yt-dlp', 'deno', 'ffmpeg'))
    if not downloader or not deno or not ffmpeg:
        raise RuntimeError('YouTube import needs yt-dlp, Deno and FFmpeg. Run setup.cmd again to install them. '
                           'You can also use a local recording.')
    progress('Downloading audio from YouTube…', 0.05)
    with tempfile.TemporaryDirectory(dir='.') as folder:
        root = Path(folder)
        # Fixed source host, output template and flags. No shell, browser cookies or user config.
        run([downloader, '--ignore-config', '--no-plugin-dirs', '--no-playlist', '--no-progress',
             '--check-formats', '--js-runtimes', 'deno:' + deno,
             '--socket-timeout', '20', '--retries', '2', '--max-filesize', '120M',
             '--match-filter', '!is_live & duration <= 900', '--write-info-json', '--write-thumbnail',
             '-f', 'bestaudio/best', '-o', 'song.%(ext)s', 'https://www.youtube.com/watch?v=' + video], folder)
        meta = root / 'song.info.json'
        if not meta.exists():
            raise ValueError('Choose a public, non-live recording up to 15 minutes long.')
        info = json.loads(meta.read_text(encoding='utf-8'))
        media = next((p for p in root.glob('song.*') if p.suffix in
                      ('.webm', '.m4a', '.mp4', '.opus', '.ogg', '.mp3')), None)
        if media is None:
            raise ValueError('No usable audio found. Choose a smaller recording or open a local file.')
        progress('Decoding audio…', 0.78)
        decode = [ffmpeg, '-nostdin', '-loglevel', 'error', '-protocol_whitelist', 'file']
        run([*decode, '-i', media.name, '-t', '901', '-vn', '-ac', '2', '-ar', '44100',
             '-f', 's16le', 'decoded.pcm'], folder)
        pcm = root / 'decoded.pcm'
        frames = pcm.stat().st_size // 4
        if not 22050 <= frames <= 900 * 44100:
            raise ValueError('Choose between half a second and 15 minutes of audio.')
        thumb = ''
        image = next((p for p in root.glob('song.*') if p.suffix in ('.jpg', '.webp', '.png')), None)
        if image:
            try:
                run([*decode, '-i', image.name, '-vf', 'scale=240:-2', '-frames:v', '1', 'cover.jpg'], folder)
                thumb = base64.b64encode((root / 'cover.jpg').read_bytes()).decode('ascii')
            except ValueError:
                pass  # A missing cover does not prevent practice.
        pcm.replace('stem0.pcm')
        return dict(frames=frames, thumb=thumb, title=info.get('track') or info.get('title') or video,
                    artist=info.get('artist') or info.get('uploader') or '')
