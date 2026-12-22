"""Fetch Poly Haven's CC0 Jacaranda Tree and verify its offline render dependencies."""
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
from pathlib import Path
from urllib.request import Request, urlopen

root = Path(__file__).resolve().parents[1] / 'output' / 'render-assets' / 'jacaranda_tree'
headers = {'User-Agent': 'Interlude study room / offline environment art'}

def fetch(item):
    name, file = item
    path = root / name
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists():
        with path.open('rb') as current:
            if hashlib.file_digest(current, 'md5').hexdigest() == file['md5']:
                return
    part = path.with_suffix(path.suffix + '.download')
    if file['size'] > 16 * 1024**2:
        # A CDN or proxy may cap a single response. Check every byte range on receipt.
        step = 4 * 1024**2
        def segment(start):
            end = min(start + step, file['size']) - 1
            request = Request(file['url'] + '?from=' + str(start), headers={
                **headers, 'Range': f'bytes={start}-{end}'})
            for attempt in range(3):
                try:
                    with urlopen(request, timeout=60) as response:
                        chunk = response.read()
                        if response.status != 206 or len(chunk) != end - start + 1:
                            raise OSError('Incomplete range')
                        return chunk
                except OSError:
                    if attempt == 2:
                        raise
        with ThreadPoolExecutor(max_workers=8) as pool, part.open('wb') as target:
            for chunk in pool.map(segment, range(0, file['size'], step)):
                target.write(chunk)
        with part.open('rb') as current:
            if hashlib.file_digest(current, 'md5').hexdigest() != file['md5']:
                raise OSError('Incorrect asset digest: ' + name)
        part.replace(path)
        print(name, flush=True)
        return
    for attempt in range(3):
        digest = hashlib.md5()
        try:
            with urlopen(Request(file['url'], headers=headers), timeout=80) as source, part.open('wb') as target:
                while chunk := source.read(1024 * 1024):
                    target.write(chunk)
                    digest.update(chunk)
            if digest.hexdigest() != file['md5']:
                raise OSError('Incomplete asset: ' + name)
            part.replace(path)
            print(name, flush=True)
            return
        except OSError:
            if attempt == 2:
                raise

if __name__ == '__main__':
    with urlopen(Request('https://api.polyhaven.com/files/jacaranda_tree', headers=headers), timeout=30) as data:
        asset = json.load(data)['blend']['1k']['blend']
    with ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(fetch, [('jacaranda_tree_1k.blend', asset), *asset['include'].items()]))
