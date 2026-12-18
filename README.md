# PixelPress v1.3

A private batch converter for screenshots and photos. Turn still PNG, JPEG and WebP files into shareable images at the size you choose. Convert one at a time or export the finished batch as a ZIP. Your source files are never overwritten.

**Source checkout:** use Node.js 22.19+ (22.x) or 24+, then run `npm ci` and `npm run dev`. For a production build, run `npm run build`. The Windows launcher instructions below apply to the **portable release ZIP**, not GitHub’s automatic source download. See [project licensing](PROJECT-NOTICE.md) and [distribution notes](DISTRIBUTION.md). No installable runtime or compiled app is committed here.

## New in v1.3

- **Folder mode.** Drop a folder or choose **Add folder**. The ZIP keeps the supported images in their relative folders rather than merging them into one flat directory. Try the included `Examples` folder: `UI/mark.png` and `characters/mark.png` have the same filename but belong to different folders. Only the selected files are processed, on your device. The selected root folder is kept, even for a single nested image. Empty folders and non-image files are skipped. The folder helper scans at most 10,000 entries, down to 16 folder levels.
- **Export sets.** Under **Export workflow**, select **Export set** to create a screenshot, thumbnail and square post in a single run. The starting sizes are **1920×1080**, **1280×720** and **1080×1080**. Set 2–6 sizes (64–4,096 px per axis) and give each a different filename suffix. Choose **Cover** for a centered crop or **Contain** to keep the whole image with padding. Saved redactions apply to every version, and the original is never rewritten.
- **JPEG vs WebP.** Under **Export workflow**, select **Compare JPEG and WebP**. Convert the image, then use **Compare JPEG and WebP** on its queue row to view the two results. The tool compares the same source and redactions under the same per-file size ceiling (default **500 KB = 500,000 bytes**). Inspect the actual image, pixel dimensions and bytes, not the file-size limit as if it were the achieved size. The app tries to match pixel dimensions under the cap; if the results differ, their dimensions are shown. A smaller file is not automatically sharper. If a codec cannot produce a valid file below the ceiling, there is no oversized download in its place.

## Exact sizes, redactions and recipes

- **Exact dimensions:** choose both dimensions from 64 to 4,096 px. Cover crops the middle to fill the size; Contain keeps the whole image and pads it (transparent for PNG/WebP, white for JPEG). Neither stretches the image. Exact sizing can upscale and takes precedence over the longest-edge setting. With a file-size cap, JPEG and WebP may lower quality, but a fixed-size export never shrinks to meet it. If the image cannot fit, raise the cap or choose different dimensions or output format and try again.
- **Solid redactions:** choose **Edit redactions** on an image. Draw rectangles on the original or use **Add rectangle** and enter left, top, width and height percentages with the keyboard. Save up to 24 rectangles per image. Changing the saved masks discards that row’s older result, so convert again before downloading. Cancel or Escape discards your unsaved edits. The new export replaces covered pixels with solid black; it does not modify the original. Review the actual exported image, especially around the edges of every mask. Anything you leave visible stays visible, and copies you exported earlier are unchanged.
- **Saved recipes:** save up to 12 named sets of output settings, then select one and Apply or Delete it. Recipes store format, quality, resize settings and an optional size cap. Only the recipe name and those settings are saved, not images, paths, filenames, rename prefixes, redaction masks, or multi-output workflows. Recipes stay in this browser; if storage is unavailable, they last until you close or reload the page.

## Also included

- **Target file size:** enable it in Output settings and set a per-image maximum from 1 to 32,000 KB (1 KB = 1,000 bytes). With a target set, PixelPress never returns a larger result. It tries to meet the limit by lowering quality for JPEG/WebP and, when needed, reducing dimensions unless an exact size is set. PNG remains lossless. If the image cannot fit, it shows an error instead of silently exceeding the limit; raise the cap and retry. The choice is saved in your browser and applies the next time you convert. It is not a promise to preserve exact quality or dimensions.
- **Before and after:** drag the divider to compare both images on the same image area. Tab to **Reveal converted image** and use the arrow keys; Home shows the original, End shows the converted image. Choose 1×, 2×, or 4× zoom. When zoomed in, the pan sliders move both images together and **Center image** resets the position.
- **Rename exports:** enter a filename prefix to export names such as `holiday-001.webp`. Numbers follow the order files were added and do not change if another row is removed. A fresh batch starts at 001. Archive entries and individual downloads use the same name and actual output extension. Unsafe filename characters are cleaned up automatically. This setting lasts for the open session and does not reconvert or rename the original files.

## Open the finished app on Windows

1. **Extract all** of the release ZIP into a new folder. Do not run it from inside the archive.
2. Open **Start PixelPress.cmd**. Your default browser opens the app. No account, internet connection, Node installation or Python installation is needed. This portable launcher is for x64 Windows.
3. Keep its console window open while you work. Close it or press Ctrl+C when finished. If your browser doesn't open, copy the displayed local address into a current browser.

The launcher serves app assets only on 127.0.0.1. It does not receive or process images and does not provide an upload route. It remembers an OS-assigned port (only the port number) in your user settings directory so your browser preferences survive a restart. If the port is in use or settings cannot be written, it chooses an available local port and preferences may reset. On a regular HTTPS deployment, settings persist across sessions. If executable files are blocked by your organization's policy, use an approved host for the static dist folder rather than bypassing that policy.

**Other platforms, prebuilt app:** from this folder run `python3 -I launcher.py` with Python 3.9 or newer. You do not need to install npm dependencies to use the prebuilt app. Opening dist/index.html directly via file:// is not supported because the browser requires an HTTP(S) origin for module workers.

### Quick Windows check (optional)

**Check PixelPress.cmd** uses the bundled x64 runtime to check the release files, start a temporary copy of the actual launcher on loopback, and compare every served app asset with the extracted file. It closes only the temporary launcher when done. It does not open a browser, read personal images, or change your regular port preference. A PASS is a native launcher check **only on the Windows machine that ran it**; it is not browser UI or visual testing. Do not disable Windows security controls if an organization blocks the launcher.

For a brief browser smoke test: use **Start PixelPress.cmd**, import the included `Examples` folder, convert and extract the result ZIP, then inspect both `mark` files under their separate folders. Try one input with the three export sizes and under the JPEG/WebP 500 KB limit. Check the reported dimensions, byte sizes, and the actual images before sharing.

## Use it

- Drop image files, select **Choose files**, or paste clipboard images. A clipboard containing paths or text is not a file; use the picker for those.
- Pick a format and a maximum long edge, or choose exact dimensions. With a maximum long edge, images retain their proportions and are never enlarged. Keep the original dimensions when you do not need resizing. PNG is lossless, so its quality is not adjustable; WebP and JPEG use the chosen quality. JPEG blends transparent pixels onto white.
- Process a single item or the batch. Small targets 65% at 1280 px, Balanced 82% at 2048 px, and Detailed 94% at original size. A finished image retains the settings used to create it; convert it again to apply new settings. Each item displays actual processing stages, not a timer-based percentage. An unreadable file doesn't stop the others. Cancel an active job or retry a failed item; jobs not yet started can be cancelled too.
- Preview results before downloading, then save one file or the successful subset as a ZIP. Duplicate output names are disambiguated inside the ZIP. Keep original photos for archival use: this app re-encodes pixels rather than preserving original metadata, color profiles, or camera files.
- Ctrl/Cmd+O opens the picker, Ctrl/Cmd+V uses the native paste event, and Escape dismisses a dialog or cancels active work. Theme and output settings are stored only in your browser. Clearing or closing the app removes in-memory results.

## Develop and build

Prerequisite: Node.js 22.19+ on its 22.x line, or Node.js 24+. Tested toolchain: Node.js 24.24.0 with npm 11.21.3.

```sh
npm ci
npm run dev
npm run build
npm run preview
```

The build script runs `tsc && vite build`: strict TypeScript checks all of src and the Vite configuration before the production build is emitted to dist. The dev server is for local development only, and its hot reload uses a WebSocket. Use the built application to check production privacy behavior.

## Deploy to Cloudflare Pages

Deploy only the static **dist** directory. Never publish the Windows runtime or the project source as static assets. No Functions, database, file-storage service, or API key is required by the app.

1. Log in to the Cloudflare account that should own the deployment, e.g. `npx wrangler login`.
2. Set a unique project name in **wrangler.jsonc** if `pixelpress` is unavailable. On first deployment follow Wrangler's prompt to create/select the Pages project.
3. Run `npm run deploy`. This rebuilds first, then invokes `wrangler pages deploy` with the configured `pages_build_output_dir`. Review that account's default visibility before deployment. For restricted access configure Cloudflare Access on the deployment; no user-visible sign-in is built into the app itself.
4. Alternatively select Vite in Pages' Git integration, using `npm run build` and output directory `dist`.

Cloudflare configuration is included; the release was not deployed to or verified in a Cloudflare account. [Cloudflare Pages configuration reference](https://developers.cloudflare.com/pages/functions/wrangler-configuration/).

## What stays private

No accounts, cookies, analytics, uploads, external fonts, or third-party requests are used by the application. Browser file handles are read locally; processing happens in short-lived workers. Images, queue entries and redactions are not persisted. Versioned preferences and named conversion recipes use localStorage. Storage errors fall back to memory. A web host still receives ordinary requests for the page and static assets when you load the site.

The production page and response headers set a CSP that disallows outbound fetches and form submissions. SharedArrayBuffer, WASM and cross-origin isolation are unnecessary: native raster decoding, OffscreenCanvas and browser encoders handle the supported formats. The bundled launcher binds only to loopback and serves a fixed, generated allowlist of app assets. It does not log requested URLs, serve other files, or accept POST requests.

## Architecture and dependencies

| Location / dependency | Responsibility |
| --- | --- |
| src/components, src/App.tsx | Accessible workspace, queue controls, result previews and settings |
| src/hooks | Conversion scheduling, cancellation, preferences and lifecycle |
| src/lib, src/types | Input validation, filenames, worker boundary and shared contracts |
| src/workers | Raster conversion and ZIP creation off the main thread |
| React 19 and React DOM | Component rendering and local state; no global store |
| Vite, @vitejs/plugin-react and TypeScript | Fast development, strict checking and production bundling |
| Tailwind CSS v4 and @tailwindcss/vite | Local CSS generation; no runtime CDN |
| lucide-react | Accessible, tree-shaken SVG icons |
| fflate | ZIP archive writing; loaded on the archive path, not the initial view |
| @types/react and @types/react-dom | Development-time React type definitions |
| Wrangler | Cloudflare Pages deployment CLI, never shipped to the browser |
| Optional Windows CPython | Serves built assets on localhost. It contains no image-processing code. |

Dependency versions and integrity hashes are pinned in package-lock.json. Code for the app does not rely on a runtime npm installation.

## Input and browser limits

- Still JPEG, PNG and WebP only. Re-saving animated GIF/APNG/WebP as a single frame would silently discard data, so animated sources are not supported. SVG, HEIC, AVIF, RAW and PDF are not supported. A file extension alone is not trusted.
- Per-file limit: **32 MiB** encoded, **24 megapixels** decoded, **16,384 pixels** per axis. Queue: up to **200 files / 256 MiB** of source data, with an additional **256 MiB** cap on retained results and 12 rows per page. ZIP: up to **1,200 outputs / 192 MiB** of completed files; download individually above that. These are protective limits, not a promise about available device memory.
- Up to two concurrent conversions, or one when a redacted image is waiting or processing; some devices always use one. If the browser still runs out of memory, reduce the batch or resize the source elsewhere. ZIP creation also requires memory for the archive.
- Requires a modern browser with Worker, worker-side createImageBitmap and OffscreenCanvas 2D encoding. Browser codec support and quality differ. If a format cannot be encoded, try a supported output or a newer browser. Limited clipboard/image support? Use the picker instead.
- Re-encoding can make some files **larger**. Raster conversion is not color-managed archival processing; EXIF, GPS and text metadata are not copied intentionally, but visible writing or sensitive pixel content remains visible.
- Files and output buffers are not restored after refresh. Save your downloads before closing the tab. Before-unload prompts during work are controlled by your browser.
- Browsers may suppress downloads or request permission for them. Check your downloads list or use the ZIP option. The app cannot verify an actual filesystem write to the download destination.
- No claim of native Windows execution, WCAG certification, or guaranteed device-specific speed. See verification notes for the tested environment and actual behavior.

## Windows runtime provenance


The portable release includes the official CPython 3.14.11 x64 embeddable runtime from [python.org](https://www.python.org/ftp/python/3.14.11/python-3.14.11-embed-amd64.zip). The upstream ZIP was verified against SHA-256 `52b9775fe08eb7344068fb2ea161482cd78fdccbbe921603271cd60aaaec5964`. Its LICENSE.txt is included in runtime. Runtime binaries are unmodified.

## Verification

For this v1.3 release, the strict build and 56 command-line test groups passed (32 core, 13 folders and archives, 11 export variants). Cloud Chromium passed 75 browser checks: 14 new workflow checks and 61 existing checks. Synthetic input files went through the real browser conversion and ZIP workers. The packed production assets matched the tested build. This is not a native Windows launcher or hardware test. **Check PixelPress.cmd** is included for that machine-specific check and was not run on Windows as part of this release.

- After `npm ci`, run `node tests/core.mjs`, `node tests/folders.mjs`, and `node tests/variants.mjs` for the fixture, sizing, path, filename, variants and ZIP test groups. For browser checks, run `npm run dev`, open `/tests/browser.html` for the original flows, `/tests/advanced.html` for target size, compare and rename, `/tests/studio.html` for exact sizing, redactions and recipes, or `/tests/batch.html` for folder mode, export sets and format comparison. Select the Run button on the test page. Test assets are synthetic and are not in the production dist. For the release harness, use a disposable development copy: put the exact `dist/assets` under `public/assets`, copy `dist/index.html` to `public/__qa-release/entry.txt`, then open `/tests/release.html` in the development preview. Never add those QA routes to the deployed `dist`.
- Run `python3 -I launcher.py --self-test` or `runtime\python.exe -I launcher.py --self-test` to verify the static routes, privacy policy and read-only serving behavior without a network connection or browser. This test does not bind a port.
- Release checks cover strict compilation, packaged-file integrity, and browser interactions in cloud Chromium. Browser budgets vary by device; no native Windows execution, Safari/Firefox matrix, or mid-range cellular LCP benchmark was performed.

See **DESIGN.md** for visual and interaction rules. The export sets and comparison tool use the browser’s built-in codecs; they do not upload to an image service or install a codec.

### Windows release gate

For the exact v1.3 portable archive, follow the [Windows verification checklist](verification/RELEASE-NATIVE.md). The optional smoke helper runs only on a disposable Windows x64 runner; this repository does not trigger paid or automatic hosted jobs.
