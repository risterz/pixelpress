import { unzipSync } from 'fflate';
import { convertImage } from '../src/lib/index.ts';

const $ = (selector) => document.querySelector(selector);
const assert = (condition, message) => { if (!condition) throw Error(message); };
const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));
async function until(get, reason, limit = 15000) {
  const end = performance.now() + limit;
  while (performance.now() < end) { const result = get(); if (result) return result; await delay(30); }
  throw Error('Timed out: ' + reason);
}
async function rejection(promise, expected) {
  try { await promise; } catch (error) {
    assert(expected.test(String(error)), 'Unexpected error: ' + error);
    return;
  }
  throw Error('Expected failure, got a successful file');
}
function dimensionsFit(result, sourceWidth, sourceHeight) {
  assert(result.width <= sourceWidth && result.height <= sourceHeight, 'Upscaled source');
  assert(Math.abs(result.height - result.width * sourceHeight / sourceWidth) <= 1.1, 'Aspect ratio changed');
}
const defaults = { format: 'jpeg', quality: .94, maxEdge: 0 };
function checkFit(result, cap, mime) {
  assert(result.blob.type === mime && result.blob.size > 0, 'Output missing or wrong codec: ' + result.blob.type);
  assert(result.blob.size <= cap, String(result.blob.size) + ' bytes exceeded ' + cap);
  assert(result.targetBytes === cap, 'Result does not record the applied cap');
}
async function realFile(width, height, name = 'scene-original.png', texture = true) {
  const surface = document.createElement('canvas');
  surface.width = width; surface.height = height;
  const ctx = surface.getContext('2d');
  if (texture) {
    const im = ctx.createImageData(width, height);
    let state = 0xfa12ab7b;
    for (let i = 0; i < im.data.length; i += 4) {
      state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
      im.data[i] = state & 255;
      im.data[i + 1] = (state >>> 8) & 255;
      im.data[i + 2] = (state >>> 16) & 255;
      im.data[i + 3] = 255;
    }
    ctx.putImageData(im, 0, 0);
  } else {
    ctx.fillStyle = '#0d42ae'; ctx.fillRect(8, 8, width - 12, height - 12);
  }
  const blob = await new Promise(resolve => surface.toBlob(resolve, 'image/png'));
  return new File([blob], name, { type: 'image/png' });
}
async function bytes(blob) { return new Uint8Array(await blob.arrayBuffer()); }
function sameBytes(a, b) { return a?.length === b?.length && a.every((value, i) => value === b[i]); }
async function decoded(blob) {
  const bm = await createImageBitmap(blob);
  try {
    const canvas = new OffscreenCanvas(bm.width, bm.height);
    const ctx = canvas.getContext('2d'); ctx.drawImage(bm, 0, 0);
    return { width: bm.width, height: bm.height, alpha: ctx.getImageData(0, 0, 1, 1).data[3] };
  } finally { bm.close(); }
}

$('#run').onclick = async () => {
  $('#run').disabled = true;
  $('#state').textContent = 'Running';
  let passed = 0, failed = 0;
  const line = message => { $('#log').textContent += message + '\n'; };
  const test = async (label, fn) => {
    try { const detail = await fn(); passed++; line('PASS ' + label + (detail ? ' (' + detail + ')' : '')); }
    catch (e) { failed++; line('FAIL ' + label + ': ' + (e?.stack || e)); }
    $('#state').textContent = passed + ' passed, ' + failed + ' failed';
  };
  let app;
  const preferenceKey = 'pixelpress:preferences:v1';
  const previousPreferences = localStorage.getItem(preferenceKey);
  localStorage.removeItem(preferenceKey);
  try {
    const original = await realFile(320, 224);
    const before = await bytes(original);
    for (const format of ['jpeg', 'webp']) {
      await test('Textured ' + format.toUpperCase() + ' uses quality-only for a reachable cap', async () => {
        const hi = await convertImage(original, { ...defaults, format });
        const lo = await convertImage(original, { ...defaults, format, quality: .45 });
        assert(hi.blob.size > lo.blob.size + 1000, 'Texture does not differentiate actual quality');
        const cap = Math.floor((hi.blob.size + lo.blob.size) / 2);
        const result = await convertImage(original, { ...defaults, format, targetBytes: cap });
        checkFit(result, cap, 'image/' + format);
        assert(result.width === 320 && result.height === 224, 'Reachable quality fit resized original');
        assert(Number.isFinite(result.qualityUsed) && result.qualityUsed <= defaults.quality, 'Quality metadata invalid');
        const shape = await decoded(result.blob);
        assert(shape.width === result.width && shape.height === result.height, 'Decoded dimensions disagree');
        return result.blob.size + '/' + cap + ' B, ' + result.width + '×' + result.height;
      });
    }
    const largeSource = await realFile(448, 288);
    for (const format of ['jpeg', 'webp']) {
      await test('Aggressive ' + format.toUpperCase() + ' target downsizes without stretching', async () => {
        const cap = 5000;
        const result = await convertImage(largeSource, { ...defaults, format, targetBytes: cap });
        checkFit(result, cap, 'image/' + format);
        dimensionsFit(result, 448, 288);
        assert(result.width < 448, 'Target test unexpectedly fit at original dimensions');
        return result.blob.size + '/' + cap + ' B, ' + result.width + '×' + result.height;
      });
    }
    await test('Textured PNG uses dimension reduction and genuine PNG encoder', async () => {
      const source = await realFile(384, 256);
      const cap = 110000;
      const result = await convertImage(source, { ...defaults, format: 'png', targetBytes: cap });
      checkFit(result, cap, 'image/png');
      dimensionsFit(result, 384, 256);
      assert(result.width < 384 && result.qualityUsed === undefined, 'PNG was not downsized or reports irrelevant quality');
      return result.blob.size + '/' + cap + ' B, ' + result.width + '×' + result.height;
    });
    await test('A PNG already under its cap keeps transparent original dimensions', async () => {
      const source = await realFile(64, 40, 'transparency.png', false);
      const result = await convertImage(source, { ...defaults, format: 'png', targetBytes: 500000 });
      const shape = await decoded(result.blob);
      checkFit(result, 500000, 'image/png');
      assert(shape.width === 64 && shape.height === 40 && shape.alpha === 0, 'Original dimensions or alpha were lost');
    });
    await test('Impossible lossless target fails clearly; no oversized success', async () => {
      const data = await realFile(72, 72);
      await rejection(convertImage(data, { ...defaults, format: 'png', targetBytes: 1000 }), /could not reach this file-size target/i);
    });
    await test('Cancel an active target worker, recover, preserve original bytes', async () => {
      const ctl = new AbortController();
      let sawWorker = false;
      await rejection(convertImage(original, { ...defaults, targetBytes: 3500 }, {
        signal: ctl.signal, onProgress: () => { sawWorker = true; ctl.abort(); },
      }), /abort|cancel/i);
      assert(sawWorker, 'Cancellation missed active worker');
      checkFit(await convertImage(original, { ...defaults, targetBytes: 500000 }), 500000, 'image/jpeg');
      assert(original.name === 'scene-original.png' && sameBytes(before, await bytes(original)), 'Input changed');
    });

    const prod = new URL(location.href).searchParams.has('release');
    await test('Production app mounts in a 360 px viewport', async () => {
      const fr = document.createElement('iframe');
      fr.title = 'PixelPress release at 360 px';
      fr.style.cssText = 'display:block;border:0;width:360px;height:850px';
      $('#frames').append(fr);
      if (prod) {
        const response = await fetch('/__qa-release/entry.txt');
        assert(response.ok, 'Staged production entry unavailable');
        fr.srcdoc = await response.text();
      } else fr.src = '/';
      await until(() => fr.contentDocument?.querySelector('#file-input'), 'release app');
      const w = fr.contentWindow, d = fr.contentDocument;
      app = { w, d,
        select: selector => d.querySelector(selector),
        rows: () => [...d.querySelectorAll('[data-file-row]')],
        button: name => [...d.querySelectorAll('button')].find(b => (b.getAttribute('aria-label') || b.textContent).trim() === name),
        buttonPattern: re => [...d.querySelectorAll('button')].find(b => re.test((b.getAttribute('aria-label') || b.textContent).trim())),
        click: name => {
          const b = app.button(name); assert(b && !b.disabled, 'Unavailable control: ' + name); b.click();
        },
        label: name => [...d.querySelectorAll('label')].find(label => label.textContent.trim().includes(name))?.control,
        set: (input, value, type = 'input') => {
          assert(input, 'Missing field');
          const setter = Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value').set;
          setter.call(input, value);
          input.dispatchEvent(new w.Event(type, { bubbles: true }));
        },
        add: files => {
          const field = d.querySelector('#file-input'), transfer = new w.DataTransfer();
          files.forEach(file => transfer.items.add(file));
          field.files = transfer.files;
          field.dispatchEvent(new w.Event('change', { bubbles: true }));
        },
        fits: () => d.documentElement.scrollWidth <= d.documentElement.clientWidth + 1,
      };
      assert(app.fits(), 'Empty app overflow: ' + d.documentElement.scrollWidth + '/' + d.documentElement.clientWidth);
    });
    if (!app) throw Error('Cannot proceed without the real app');
    const { w, d } = app;
    const originals = [original, new File([original], 'remove-this.png', {type:'image/png'}), new File([original], original.name, {type:'image/png'})];
    await test('500 KB control valid, rename prefix unsafe chars handled, original names retained', async () => {
      app.click('JPEG');
      await until(() => app.button('JPEG')?.getAttribute('aria-pressed') === 'true', 'JPEG selection committed');
      const target = app.label('Target file size'), renaming = app.label('Rename exports');
      assert(target && renaming, 'Missing labeled checkboxes');
      if (!target.checked) target.click();
      await until(() => app.select('#target-size'), 'cap toggle committed');
      if (!renaming.checked) renaming.click();
      const targetEntry = await until(() => app.select('#target-size'), 'number cap control');
      const nameEntry = await until(() => app.select('#filename-prefix'), 'name prefix control');
      assert(targetEntry?.type === 'number' && nameEntry?.type === 'text', 'Missing accessible editors');
      app.set(targetEntry, '500');
      app.set(nameEntry, ' bad:/\\*?<>|NAME ');
      nameEntry.dispatchEvent(new w.FocusEvent('blur', { bubbles: true }));
      await delay(50);
      assert(targetEntry.value === '500', 'Unexpected KB value');
      app.add(originals);
      await until(() => app.rows().length === 3, 'three distinct queue rows');
      assert(app.rows()[0].textContent.includes(original.name) && app.rows()[2].textContent.includes(original.name), 'Original filename was replaced in queue');
      app.rows()[1].querySelector('button[aria-label^="Remove "]')?.click();
      await until(() => app.rows().length === 2, 'removed unconverted middle slot');
      const lateConvert = app.rows()[1].querySelector('button[aria-label^="Convert "]');
      app.set(targetEntry, '0');
      await until(() => targetEntry.getAttribute('aria-invalid') === 'true' && lateConvert?.disabled, 'invalid cap blocks conversion');
      app.set(targetEntry, '500');
      await until(() => !lateConvert?.disabled, 'valid cap permits conversion');
      assert(lateConvert && !lateConvert.disabled, 'Missing individual convert');
      lateConvert.click();
      await until(() => app.rows()[1]?.dataset.status === 'done', 'last item completes before first');
      app.click('Convert all');
      await until(() => app.rows().every(row => row.dataset.status === 'done'), 'two successful results');
      assert(app.rows().every(r => /JPEG.*500 KB cap/.test(r.textContent)), 'Result lost the JPEG format or 500 KB cap metadata: ' + app.rows().map(r => r.textContent).join('; '));
      assert(app.fits(), 'Settings/results overflow phone width');
    });

    await test('Individual and ZIP names agree, slots stable, bytes and cap verified', async () => {
      const actual = [];
      const created = new Map();
      const create = w.URL.createObjectURL;
      w.URL.createObjectURL = blob => { const url = create.call(w.URL, blob); created.set(url, blob); return url; };
      const intercept = event => {
        const a = event.target.closest('a[download]');
        if (a) { event.preventDefault(); actual.push({name: a.download, blob: created.get(a.href)}); }
      };
      d.addEventListener('click', intercept);
      try {
        app.click('PNG'); // Existing JPEG files must keep their encoded extension.
        await until(() => app.button('PNG')?.getAttribute('aria-pressed') === 'true', 'PNG choice committed before downloads');
        const rows = app.rows();
        assert(rows.length === 2 && rows.every(row => row.dataset.status === 'done'), 'Missing successful UI results');
        for (const row of rows) row.querySelector('button[aria-label^="Download "]')?.click();
        app.click('Download ZIP');
        await until(() => actual.length === 3, 'two files plus ZIP downloads');
        const files = actual.filter(x => x.blob?.type === 'image/jpeg');
        const zip = actual.find(x => x.blob?.type === 'application/zip');
        assert(zip && files.length === 2, 'Incorrect MIME in transfers: ' + actual.map(x => x.name + ' [' + (x.blob?.type || 'missing Blob') + ']').join(', '));
        assert(/-001\.jpg$/.test(files[0].name) && /-003\.jpg$/.test(files[1].name), 'Add-order numbering not stable: ' + files.map(x => x.name));
        assert(files.every(x => !/[<>:"/\\|?*]/.test(x.name) && /bad.*name/i.test(x.name) && x.blob.size <= 500000), 'Unsafe or wrong name/cap: ' + files.map(x => x.name));
        const contents = unzipSync(await bytes(zip.blob));
        const archiveNames = Object.keys(contents);
        assert(archiveNames.length === 2, 'Wrong number of files in ZIP');
        for (const result of files) {
          const data = await bytes(result.blob);
          assert(data[0] === 255 && data[1] === 216 && sameBytes(data, contents[result.name]), 'Archive bytes differ from individual ' + result.name);
          assert((await decoded(result.blob)).width === 320, 'Generous cap unexpectedly resized photo');
        }
        return archiveNames.join(', ');
      } finally {
        d.removeEventListener('click', intercept);
        w.URL.createObjectURL = create;
      }
    });
    await test('Comparison reveals both endpoints, zoom and pan, and restores focus', async () => {
      const opener = app.rows()[0].querySelector('button[aria-label^="Preview "]');
      opener.focus(); opener.click();
      const modal = await until(() => app.select('dialog[open]'), 'opened comparison');
      const control = name => modal.querySelector('[aria-label="' + name + '"]') || app.label(name);
      const viewport = await until(() => app.select('[data-preview-mode="overlay"]'), 'matching-dimensions overlay');
      const reveal = await until(() => control('Reveal converted image'), 'accessible slider');
      assert(reveal.type === 'range', 'Missing keyboard-focusable reveal slider');
      for (const edge of ['0', '100']) {
        reveal.focus(); assert(d.activeElement === reveal, 'Reveal control does not accept keyboard focus');
        app.set(reveal, edge, 'input');
        await until(() => viewport.dataset.reveal === edge, 'rendered reveal at ' + edge);
      }
      app.click('Zoom 2×');
      await until(() => viewport.dataset.zoom === '2', '2x rendered zoom');
      app.click('Zoom 4×');
      await until(() => viewport.dataset.zoom === '4', '4x rendered zoom');
      const x = control('Pan horizontally'), y = control('Pan vertically');
      const positions = [];
      for (const [slider, property] of [[x, '--preview-left'], [y, '--preview-top']]) {
        assert(slider?.type === 'range' && !slider.disabled, 'Pan not represented by active native keyboard range');
        slider.focus(); assert(d.activeElement === slider, 'Cannot focus Pan range');
        const centered = viewport.style.getPropertyValue(property);
        positions.push([property, centered]);
        app.set(slider, '83', 'input');
        await until(() => slider.value === '83' && viewport.style.getPropertyValue(property) !== centered, 'pan applies to image position');
      }
      app.click('Center image');
      await until(() => x.value === '50' && y.value === '50' && positions.every(([prop, centered]) => viewport.style.getPropertyValue(prop) === centered), 'recentering pan');
      const box = modal.getBoundingClientRect();
      assert(box.left >= -1 && box.right <= 361 && modal.scrollWidth <= modal.clientWidth + 1 && app.fits(), 'Comparison wider than viewport');
      if (typeof modal.requestClose === 'function') modal.requestClose();
      else app.click('Close preview');
      await until(() => !app.select('dialog[open]') && d.activeElement === opener, 'preview closed and focus restored');
    });
    await test('Production UI shows impossible cap as a failed job without a download', async () => {
      app.click('PNG');
      app.set(app.select('#target-size'), '1');
      const impossible = await realFile(72, 72, 'cap-impossible.png');
      app.add([impossible]);
      await until(() => app.rows().length === 3, 'new cap test input');
      const row = app.rows()[2];
      row.querySelector('button[aria-label^="Convert "]')?.click();
      await until(() => row.dataset.status === 'error', 'target failure in queue');
      assert(/could not reach this file-size target/i.test(row.textContent), 'Missing target explanation: ' + row.textContent);
      assert(!row.querySelector('button[aria-label^="Download "]'), 'Failed cap exposed a download');
    });
    await test('Preview falls back to side-by-side when a tiny rounded edge changes aspect', async () => {
      const input = await realFile(1200, 4, 'aspect-strip.png');
      const capEnabled = app.label('Target file size');
      if (capEnabled.checked) capEnabled.click();
      const maxEdge = app.select('#max-edge');
      maxEdge.value = '800';
      maxEdge.dispatchEvent(new w.Event('change', { bubbles: true }));
      app.add([input]);
      await until(() => app.rows().length === 4, 'strip queued');
      const row = app.rows()[3];
      row.querySelector('button[aria-label^="Convert "]')?.click();
      await until(() => row.dataset.status === 'done', 'strip converted');
      row.querySelector('button[aria-label^="Preview "]')?.click();
      await until(() => /aspect ratios differ/i.test(app.select('dialog[open]')?.textContent), 'non-stretch fallback visible');
      const pane = app.select('.compare-optics[data-preview-mode="side-by-side"]');
      assert(pane?.querySelectorAll('img').length === 2 && app.fits(), 'Fallback pictures/layout missing');
      app.click('Close preview');
      await until(() => !app.select('dialog[open]'), 'fallback closes');
    });
    await test('No image bytes or filenames sent offsite during conversions, previews and downloads', () => {
      const urls = [performance, app.w.performance].flatMap(p => p.getEntriesByType('resource').map(x => x.name));
      const http = urls.filter(url => /^https?:/.test(url));
      assert(http.length > 0, 'No network observations');
      assert(http.every(url => new URL(url).origin === location.origin), 'External resource requested');
      assert(http.every(url => !/scene-original|remove-this|cap-impossible|aspect-strip/i.test(decodeURIComponent(url))), 'A filename entered an HTTP URL');
    });
    const manualKeys = $('#keys');
    manualKeys.disabled = false;
    manualKeys.onclick = async () => {
      const opener = app.rows()[0].querySelector('button[aria-label^="Preview "]');
      opener.click();
      const modal = await until(() => app.select('dialog[open]'), 'manual modal');
      const range = await until(() => modal.querySelector('[aria-label="Reveal converted image"]') || app.label('Reveal converted image'), 'manual reveal input');
      const tracker = $('#key-result');
      range.focus();
      let seen = [];
      const print = () => { tracker.textContent = 'Reveal: ' + range.value + ' · ' + seen.join(', '); };
      print();
      range.addEventListener('keydown', e => {
        if (e.isTrusted && ['Home','End','ArrowLeft','ArrowRight'].includes(e.key))
          w.requestAnimationFrame(() => { seen.push(e.key + '→' + range.value); print(); });
      });
      const observer = new w.MutationObserver(() => {
        if (!app.select('dialog[open]')) {
          observer.disconnect();
          tracker.textContent = seen.join(', ') + ' · ' + (d.activeElement === opener ? 'focus returned' : 'focus not returned');
        }
      });
      observer.observe(d.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open'] });
    };
  } catch (e) {
    failed++; line('FAIL Unexpected fixture or setup error: ' + (e?.stack || e));
  } finally {
    if (previousPreferences===null) localStorage.removeItem(preferenceKey);
    else localStorage.setItem(preferenceKey, previousPreferences);
    $('#state').textContent = (failed ? 'FAILED' : 'PASSED') + ': ' + passed + ' passed, ' + failed + ' failed';
    document.title = (failed ? 'FAIL' : 'PASS') + ' PixelPress 1.1 integration checks';
  }
};
