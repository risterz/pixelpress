"""Package/verify the existing production build (requires an extracted x64 runtime)."""
from argparse import ArgumentParser
from pathlib import Path, PurePosixPath
from hashlib import sha256
from zipfile import ZipFile, ZIP_DEFLATED
import json
import os
import struct

ROOT = Path(__file__).resolve().parents[1]
NAMES = {'.gitignore', 'README.md', 'DESIGN.md', 'Start PixelPress.cmd', 'Check PixelPress.cmd',
         'THIRD-PARTY.txt', 'launcher.py', 'package.json', 'package-lock.json', 'index.html',
         'tsconfig.json', 'vite.config.ts', 'wrangler.jsonc', 'PROJECT-NOTICE.md', 'DISTRIBUTION.md'}
DIRS = {'dist', 'Examples', 'public', 'runtime', 'src', 'support', 'tests', 'licenses'}


def files():
    found = []
    for p in ROOT.iterdir():
        if p.name in NAMES:
            found.append(p)
        elif p.name in DIRS:
            found.extend(f for f in p.rglob('*') if f.is_file() and not f.is_symlink()
                         and '__pycache__' not in f.parts and f.suffix not in {'.pyc', '.tsbuildinfo'})
    return sorted(found, key=lambda f: f.relative_to(ROOT).as_posix())


def main():
    ap = ArgumentParser(description=__doc__)
    ap.add_argument('zipfile', type=Path)
    ap.add_argument('--verify', action='store_true', help='check an existing ZIP against this source/build')
    args = ap.parse_args()
    out = args.zipfile.resolve()
    if not args.verify:
        if out.exists():
            ap.error('Choose a new ZIP path; existing releases are never overwritten.')
        if out.is_relative_to(ROOT):
            ap.error('Choose a ZIP path outside the source tree.')
        with ZipFile(out, 'x', ZIP_DEFLATED, compresslevel=9) as z:
            for f in files():
                z.write(f, (PurePosixPath('PixelPress') / f.relative_to(ROOT).as_posix()).as_posix())
    with ZipFile(out) as z:
        if z.testzip() is not None:
            raise ValueError('Failed ZIP CRC')
        names = z.namelist()
        expected = ['PixelPress/' + f.relative_to(ROOT).as_posix() for f in files()]
        if sorted(names) != sorted(expected) or len(names) != len(set(names)):
            raise ValueError('ZIP does not contain the exact release file list.')
        for f, n in zip(files(), expected):
            if f.read_bytes() != z.read(n):
                raise ValueError(f'Packaging changed file {n}.')
        for r in NAMES | {'dist/index.html', 'runtime/python.exe', 'runtime/LICENSE.txt',
                           'support/check_windows.py', 'tests/core.mjs', 'src/App.tsx'}:
            if 'PixelPress/' + r not in names:
                raise ValueError('Missing required release file: '+r)
        for n in ['PixelPress/runtime/python.exe', 'PixelPress/runtime/python314.dll']:
            data=z.read(n); offset=struct.unpack_from('<I', data, 0x3c)[0]
            if data[:2] != b'MZ' or data[offset:offset+4] != b'PE\0\0' or struct.unpack_from('<H', data, offset+4)[0] != 0x8664:
                raise ValueError('Missing x64 executable header: '+n)
        pkg=json.loads(z.read('PixelPress/package.json'))
    print(f"PixelPress v{pkg['version']}: {len(names)} exact files, verified CRCs, x64 runtime, bundled source & build.")
    print(f'{out.name}: {os.path.getsize(out)} bytes, SHA-256 {sha256(out.read_bytes()).hexdigest()}')


if __name__ == '__main__':
    main()
