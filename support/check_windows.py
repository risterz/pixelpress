"""Native Windows diagnostic for PixelPress, run with the bundled CPython runtime."""
from __future__ import annotations

import http.client
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time


def main() -> int:
    if os.name != 'nt':
        print('This diagnostic must be run on Windows. It has not tested Windows on this machine.')
        return 2
    root = Path(__file__).resolve().parents[1]
    runtime = root / 'runtime' / 'python.exe'
    launcher = root / 'launcher.py'
    dist = root / 'dist'
    cmd = root / 'Start PixelPress.cmd'
    if (Path(sys.executable).resolve() != runtime.resolve() or not all(
        p.is_file() for p in [cmd, launcher, dist / 'index.html', dist / '_headers']
    )):
        raise ValueError('Extract the entire ZIP into a new folder, then open Check PixelPress.cmd.')
    if not all(s in cmd.read_text(encoding='ascii') for s in ['%~dp0runtime\\python.exe', '%~dp0launcher.py']):
        raise ValueError('The launch command does not reference the bundled runtime and launcher.')
    test = subprocess.run([str(runtime), '-I', str(launcher), '--self-test'], cwd=root, timeout=15)
    if test.returncode != 0:
        raise ValueError('The bundled runtime or static asset self-test failed.')
    routes = [('/', dist / 'index.html'), ('/pixelpress.svg', dist / 'pixelpress.svg')]
    routes.extend(('/' + p.relative_to(dist).as_posix(), p) for p in sorted((dist / 'assets').rglob('*')) if p.is_file())
    if not any(p.suffix == '.js' for _, p in routes):
        raise ValueError('Missing application JavaScript. Extract the complete release.')
    # Do not read or overwrite the regular launcher's remembered port or user settings.
    with tempfile.TemporaryDirectory(prefix='pixelpress-check-') as temp:
        env = dict(os.environ, LOCALAPPDATA=temp)
        proc = subprocess.Popen([str(runtime), '-I', str(launcher), '--no-browser'], cwd=root, env=env,
                                stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            state = Path(temp) / 'PixelPress' / 'port-v1'
            deadline = time.monotonic() + 12
            while True:
                if proc.poll() is not None:
                    raise RuntimeError(f'Launcher exited before serving the app (exit {proc.returncode}).')
                if state.is_file():
                    value = state.read_text(encoding='ascii').strip()
                    if value.isdecimal() and 0 < int(value) <= 65535:
                        port = int(value)
                        break
                if time.monotonic() >= deadline:
                    raise RuntimeError('The local launcher did not report a port in time.')
                time.sleep(0.05)
            for route, path in routes:
                conn = http.client.HTTPConnection('127.0.0.1', port, timeout=4)
                try:
                    conn.request('GET', route)
                    response = conn.getresponse()
                    if (response.status != 200 or "connect-src 'none'" not in (response.getheader('Content-Security-Policy') or '')
                            or response.read() != path.read_bytes()):
                        raise RuntimeError(f'The local launcher did not serve the expected asset: {route}')
                finally:
                    conn.close()
        finally:
            if proc.poll() is None:
                proc.terminate()
                try:
                    proc.wait(timeout=4)
                except subprocess.TimeoutExpired:
                    proc.kill(); proc.wait(timeout=4)
    print(f'PASS: Windows bundled runtime, launcher and {len(routes)} live app assets verified on loopback.')
    print('This check uses no personal images and does not open or test your browser. Use Start PixelPress.cmd to try your browser.')
    return 0


if __name__ == '__main__':
    try:
        sys.exit(main())
    except (OSError, ValueError, RuntimeError, subprocess.SubprocessError, http.client.HTTPException) as error:
        print(f'CHECK FAILED: {error}')
        sys.exit(1)
