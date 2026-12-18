"""Opt-in release smoke for a disposable Windows x64 runner; no downloads or external calls.

Run: py -3 verify_windows.py C:\\path\\to\\PixelPress-v1.3.zip
Requires Windows x64, Chrome and its matching ChromeDriver already installed.
Uses only a temporary browser profile, bundled example images and loopback.
Start PixelPress.cmd may also open the system default browser, as on an actual launch.
"""
import argparse
import base64
import hashlib
import io
import json
import os
from pathlib import Path
import platform
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
import zipfile

EXPECTED = '50e511f5ded298b29eafc6e7ef1d41e66d0d73287d8f8a5b500aec2a86e3ee73'
CENTERS = {'Examples/UI/mark.png': [29,44,49,255],
           'Examples/characters/mark.png': [255,186,105,255],
           'Examples/backgrounds/scene.png': [109,158,174,255]}
NO_PROXY = urllib.request.build_opener(urllib.request.ProxyHandler({}))
DECODE = """
const [b64,done]=arguments;
(async()=>{const bytes=Uint8Array.from(atob(b64),s=>s.charCodeAt(0));
const im=await createImageBitmap(new Blob([bytes],{type:'image/png'}));
try{const c=new OffscreenCanvas(im.width,im.height);const ctx=c.getContext('2d');
ctx.drawImage(im,0,0);
done([im.width,im.height,...ctx.getImageData(120,80,1,1).data]);}finally{im.close();}
})().catch(e=>done(String(e)));
"""

def expect(ok,msg):
    if not ok: raise RuntimeError(msg)

def retry(fn, seconds=20):
    deadline = time.monotonic()+seconds
    while True:
        value = fn()
        if value: return value
        if time.monotonic()>=deadline: raise TimeoutError(f'Timed out waiting for {fn.__name__}')
        time.sleep(.2)

def read_port(state, process):
    expect(process.poll() is None,'Start PixelPress.cmd exited before launch')
    if not state.is_file(): return None
    s = state.read_text(encoding='ascii').strip()
    return int(s) if s.isdecimal() and 0 < int(s) <= 65535 else None

def command(port, method, path, payload=None):
    rq=urllib.request.Request(f'http://127.0.0.1:{port}'+path,method=method,
        data=None if payload is None else json.dumps(payload).encode(),
        headers={'Content-Type':'application/json; charset=utf-8'})
    try:
        with NO_PROXY.open(rq,timeout=35) as resp: body=json.load(resp)
    except urllib.error.HTTPError as err:
        raise RuntimeError(f'WebDriver {path}: {err.read(1600).decode("utf8","replace")}') from err
    return body['value']

def find_driver():
    lookup=[shutil.which('chromedriver.exe')]
    if os.environ.get('CHROMEWEBDRIVER'): lookup.append(str(Path(os.environ['CHROMEWEBDRIVER'])/'chromedriver.exe'))
    for item in lookup:
        if item and Path(item).is_file(): return Path(item)
    raise RuntimeError('No preinstalled ChromeDriver. Use a runner with matching Chrome and ChromeDriver; no downloads performed.')

def kill_owned(proc):
    if proc and proc.poll() is None:
        subprocess.run(['taskkill.exe','/PID',str(proc.pid),'/T','/F'],
                       stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=15,check=False)
        try: proc.wait(timeout=5)
        except subprocess.TimeoutExpired: proc.kill(); proc.wait(timeout=5)

def windows_run(archive):
    force_arch=(os.getenv('PROCESSOR_ARCHITEW6432') or platform.machine()).upper()
    expect(os.name=='nt' and force_arch in ('AMD64','X86_64'),'Requires native Windows x64; nothing was executed')
    expect(hashlib.sha256(archive.read_bytes()).hexdigest()==EXPECTED,'Archive SHA-256 mismatch')
    driver=find_driver()
    with tempfile.TemporaryDirectory(prefix='PixelPress Smoke ',ignore_cleanup_errors=True) as td:
        temp=Path(td)
        with zipfile.ZipFile(archive) as z:
            expect(z.testzip() is None,'Archive CRC error'); z.extractall(temp)
        app=temp/'PixelPress'
        env=dict(os.environ, LOCALAPPDATA=str(temp/'profile'))
        diag=subprocess.run(r'cmd.exe /d /c call ".\Check PixelPress.cmd"',cwd=app,
                  env=env, input=b'\r\n',stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=45)
        check=diag.stdout.decode(errors='replace')
        expect(diag.returncode==0 and 'PASS: Windows bundled runtime, launcher' in check,
               'Native diagnostic failed: '+check[-1800:])
        print('PASS: exact release SHA, ZIP CRC, native Check PixelPress.cmd')
        desktop=drv=None; sid=None
        try:
            desktop=subprocess.Popen(r'cmd.exe /d /c call ".\Start PixelPress.cmd"',cwd=app,
                 stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,env=env)
            port=retry(lambda: read_port(Path(env['LOCALAPPDATA'])/'PixelPress'/'port-v1',desktop))
            with socket.socket() as sock:
                sock.bind(('127.0.0.1',0)); dp=sock.getsockname()[1]
            drv=subprocess.Popen([str(driver),f'--port={dp}'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
            def driver_ready():
                expect(drv.poll() is None,'ChromeDriver exited early')
                try: return command(dp,'GET','/status').get('ready')
                except urllib.error.URLError: return False
            retry(driver_ready)
            downloads=temp/'downloads'; downloads.mkdir()
            chrome={'args':['--headless=new','--no-first-run','--disable-background-networking',
                    '--disable-component-update','--disable-sync','--disable-default-apps',
                    '--user-data-dir='+str(temp/'chrome')],
                'prefs':{'download.default_directory':str(downloads),'download.prompt_for_download':False}}
            info=command(dp,'POST','/session',{'capabilities':{'alwaysMatch':{
                'browserName':'chrome','goog:chromeOptions':chrome}}})
            sid='/session/'+info['sessionId']
            def s(method,path,payload=None): return command(dp,method,sid+path,payload)
            def js(code): return s('POST','/execute/sync',{'script':code,'args':[]})
            def cdp(cmd,params): return s('POST','/goog/cdp/execute',{'cmd':cmd,'params':params})
            s('POST','/url',{'url':f'http://127.0.0.1:{port}/'})
            retry(lambda: js('return !!document.getElementById("folder-input")'))
            cdp('Browser.setDownloadBehavior',{'behavior':'allow','downloadPath':str(downloads)})
            doc=cdp('DOM.getDocument',{})['root']['nodeId']
            folder=cdp('DOM.querySelector',{'nodeId':doc,'selector':'#folder-input'})['nodeId']
            cdp('DOM.setFileInputFiles',{'nodeId':folder,'files':[str(app/'Examples')]})
            retry(lambda: js('return document.querySelectorAll("[data-file-row]").length===3'))
            def click_label(label):
                locator="//button[normalize-space(.)='"+label+"']"
                el=s('POST','/element',{'using':'xpath','value':locator})
                s('POST','/element/'+el['element-6066-11e4-a52e-4f735466cecf']+'/click',{})
            click_label('PNG')
            retry(lambda: js("return [...document.querySelectorAll('button')].some(b=>b.textContent==='PNG'&&b.getAttribute('aria-pressed')==='true')"))
            click_label('Convert all')
            retry(lambda: js("""return document.querySelectorAll('[data-file-row][data-status="done"]').length===3"""))
            click_label('Download ZIP')
            out=downloads/'PixelPress-images.zip'; retry(lambda: out.is_file())
            with zipfile.ZipFile(io.BytesIO(out.read_bytes())) as z:
                expect(z.testzip() is None and len(z.namelist())==3 and set(z.namelist())==set(CENTERS),'Wrong exported ZIP structure: '+str(z.namelist()))
                for name,color in CENTERS.items():
                    png=z.read(name)
                    expect(png.startswith(b'\x89PNG\r\n\x1a\n'), 'Wrong PNG magic: '+name)
                    pixels=s('POST','/execute/async',{'script':DECODE,'args':[base64.b64encode(png).decode()]})
                    expect(pixels==[240,160,*color],f'Wrong image or pixels: {name} {pixels}')
            version=info['capabilities'].get('browserVersion','unknown')
            print(f'PASS: Start PixelPress.cmd; Chrome {version}; all three example images exported, decoded, and matched to their nested ZIP paths.')
        finally:
            try:
                if sid: command(dp,'DELETE',sid)
            finally:
                try: kill_owned(drv)
                finally: kill_owned(desktop)

if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('archive',type=Path)
    ap.add_argument('--disposable-windows-machine',action='store_true',
        help='Explicitly authorize the smoke on a disposable non-Actions test machine.')
    args=ap.parse_args()
    if os.name=='nt' and os.getenv('GITHUB_ACTIONS')!='true' and not args.disposable_windows_machine:
        ap.error('Intended for an isolated Windows runner. For a normal PC, use the two included .cmd files instead.')
    try: windows_run(args.archive)
    except (OSError,RuntimeError,ValueError,subprocess.SubprocessError,zipfile.BadZipFile) as err:
        print('SMOKE NOT PASSED:',err,file=sys.stderr); sys.exit(1)
