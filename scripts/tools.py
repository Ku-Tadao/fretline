"""Find or install the programs YouTube import runs: yt-dlp, Deno (its JavaScript runtime) and FFmpeg.

A copy on PATH or from an earlier setup is reused when it is at least the latest release.
Otherwise the latest official build goes into runtime\\tools, checked against its published SHA-256.
The chosen paths are written to runtime\\tools.json for engine/youtube.py.
"""
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parent.parent
TOOLS = ROOT / 'runtime' / 'tools'
CACHE = ROOT / '.cache'
GH = 'https://github.com/'


def get(url):
    with urllib.request.urlopen(url, timeout=60) as r:
        return r.geturl(), r.read()


def text(url):
    return get(url)[1].decode('utf-8', 'replace')


def sha(text_, name=None):
    """First SHA-256 in a checksum file, or the one on the line naming `name`."""
    for line in text_.splitlines():
        found = re.search(r'\b[0-9a-fA-F]{64}\b', line)
        if found and (name is None or line.strip().endswith(name)):
            return found.group().lower()
    raise ValueError('No checksum published')


def version(text_):
    """'2026.12.12', 'deno 2.9.9 (...)', 'ffmpeg version 8.1-full_build' and 'n9.1' -> tuple of ints."""
    found = re.search(r'(?<![\w.-])[nv]?(\d+(?:\.\d+)+)', text_)
    return tuple(int(x) for x in found.group(1).split('.')) if found else None


def installed(exe, flag):
    try:
        out = subprocess.run([str(exe), flag], capture_output=True, timeout=30,
                             creationflags=subprocess.CREATE_NO_WINDOW).stdout.decode('utf-8', 'replace')
    except OSError:
        return None
    first = out.strip().splitlines()[0] if out.strip() else ''
    if re.match(r'ffmpeg version N-', first):
        return (999,)  # A git master build is ahead of the last release.
    return version(first)


def digest_of(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


def download(url, digest, name):
    file = CACHE / url.split('/')[-1]
    if not file.is_file() or digest_of(file) != digest:
        print('Fetching', name, flush=True)
        part = file.with_suffix('.partial')
        with urllib.request.urlopen(url, timeout=100) as src, part.open('wb') as out:
            shutil.copyfileobj(src, out, length=1024 * 1024)
        if digest_of(part) != digest:
            part.unlink()
            raise ValueError('Checksum mismatch: ' + name)
        part.replace(file)
    return file


def unzip_one(archive, member, dest):
    with zipfile.ZipFile(archive) as z:
        entry = next(e for e in z.namelist() if e.replace('\\', '/').endswith('/' + member) or e == member)
        with z.open(entry) as src, dest.open('wb') as out:
            shutil.copyfileobj(src, out)


def tag(repo):
    """GitHub redirects /releases/latest to /releases/tag/<tag>."""
    with urllib.request.urlopen(urllib.request.Request(GH + repo + '/releases/latest', method='HEAD'), timeout=60) as r:
        return r.geturl().rstrip('/').rsplit('/tag/', 1)[1]


def latest_ytdlp():
    tag_ = tag('yt-dlp/yt-dlp')
    sums = get(GH + f'yt-dlp/yt-dlp/releases/download/{tag_}/SHA2-256SUMS')[1]
    url = GH + f'yt-dlp/yt-dlp/releases/download/{tag_}/yt-dlp.exe'

    def install(dest):
        shutil.copyfile(download(url, sha(sums.decode(), ' yt-dlp.exe'), 'yt-dlp ' + tag_), dest)
    return version(tag_), install


def latest_deno():
    asset = 'deno-x86_64-pc-windows-msvc.zip'
    tag_ = tag('denoland/deno')
    sums = get(GH + f'denoland/deno/releases/download/{tag_}/{asset}.sha256sum')[1]

    def install(dest):
        unzip_one(download(GH + f'denoland/deno/releases/download/{tag_}/{asset}', sha(sums.decode()), 'Deno ' + tag_),
                  'deno.exe', dest)
    return version(tag_), install


def latest_ffmpeg():
    release = text('https://www.gyan.dev/ffmpeg/builds/release-version').strip()
    url = f'https://www.gyan.dev/ffmpeg/builds/packages/ffmpeg-{release}-essentials_build.zip'

    def install(dest):
        unzip_one(download(url, sha(text(url + '.sha256')), 'FFmpeg ' + release), 'bin/ffmpeg.exe', dest)
    return version(release), install


SPECS = [('yt-dlp', 'yt-dlp.exe', '--version', latest_ytdlp),
         ('deno', 'deno.exe', '--version', latest_deno),
         ('ffmpeg', 'ffmpeg.exe', '-version', latest_ffmpeg)]


def setup():
    TOOLS.mkdir(parents=True, exist_ok=True)
    CACHE.mkdir(exist_ok=True)
    chosen, problems = {}, []
    for key, exe, flag, latest in SPECS:
        on_path = [Path(d) / exe for d in os.environ.get('PATH', '').split(os.pathsep) if d]
        candidates = list(dict.fromkeys(p for p in [TOOLS / exe, *on_path] if p.is_file()))
        have = [(installed(p, flag), str(p)) for p in candidates]
        have = [h for h in have if h[0]]
        best = max(have, default=None)
        try:
            target, install = latest()
            if best and best[0] >= target:
                print(f'{key}: using {best[1]} ({".".join(map(str, best[0]))})', flush=True)
                chosen[key] = best[1]
                continue
            dest = TOOLS / exe
            part = dest.with_suffix('.partial')
            install(part)
            part.replace(dest)
            print(f'{key}: installed {".".join(map(str, target))}', flush=True)
            chosen[key] = str(dest)
        except Exception as exc:  # Offline or a changed release page: keep what works, warn, go on.
            if best:
                chosen[key] = best[1]
                problems.append(f'{key}: could not check for a newer version ({exc}); using {best[1]}')
            else:
                problems.append(f'{key}: not installed ({exc})')
    # Copies inside this folder are stored relative to it, so moving the folder keeps them.
    chosen = {k: str(Path(v).relative_to(ROOT)) if Path(v).is_relative_to(ROOT) else v for k, v in chosen.items()}
    (ROOT / 'runtime' / 'tools.json').write_text(json.dumps(chosen, indent=1), encoding='utf-8')
    for p in problems:
        print('Warning:', p, flush=True)
    if len(chosen) < len(SPECS):
        print('YouTube import is unavailable until setup.cmd runs again with a connection. '
              'Local audio still works.', flush=True)


if __name__ == '__main__':
    assert version('2026.12.12') == (2026, 12, 12)
    assert version('deno 2.9.7 (stable, release, x86_64-pc-windows-msvc)') == (2, 9, 7)
    assert version('ffmpeg version 8.1-full_build-www.gyan.dev Copyright') == (8, 1)
    assert version('v2.9.9') == (2, 9, 9) and version('n9.1') == (9, 1)
    assert sha('Hash      : EFDEB5D780FABA02B4AF2DDDAAAE6B360C188F97F0E43774DF56E0240B7AEADE') == 'efdeb5d780faba02b4af2dddaaae6b360c188f97f0e43774df56e0240b7aeade'
    assert sha('aa' * 32 + '  yt-dlp\n' + 'bb' * 32 + '  yt-dlp.exe', ' yt-dlp.exe') == 'bb' * 32
    print('tools.py self-check passed')
