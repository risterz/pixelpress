# Build, test & deploy

[Back to the README](../README.md) · [Usage guide](USAGE.md) · [Distribution notes](../DISTRIBUTION.md)

PixelPress is a static app. The Windows launcher serves the same files locally; neither build uses an image-processing server.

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

Stage only the static **dist** directory and the required web notices. Never publish the Windows runtime or the project source as static assets. No Functions, database, file-storage service, or API key is required by the app.

Before deploying, confirm the intended audience and applicable [distribution requirements](../DISTRIBUTION.md).

1. Log in to the Cloudflare account that should own the deployment, e.g. `npx wrangler login`.
2. Set a unique project name in **wrangler.jsonc** if `pixelpress` is unavailable. On first deployment follow Wrangler's prompt to create/select the Pages project.
3. Run `npm run deploy`. This rebuilds first, then invokes `wrangler pages deploy` with the configured `pages_build_output_dir`. Review that account's default visibility before deployment. For restricted access configure Cloudflare Access on the deployment; no user-visible sign-in is built into the app itself.
4. Alternatively select Vite in Pages' Git integration, using `npm run build` and output directory `dist`.

Cloudflare configuration is included; the release was not deployed to or verified in a Cloudflare account. [Cloudflare Pages configuration reference](https://developers.cloudflare.com/pages/functions/wrangler-configuration/).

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

## Windows runtime provenance


The portable release includes the official CPython 3.14.11 x64 embeddable runtime from [python.org](https://www.python.org/ftp/python/3.14.11/python-3.14.11-embed-amd64.zip). The upstream ZIP was verified against SHA-256 `52b9775fe08eb7344068fb2ea161482cd78fdccbbe921603271cd60aaaec5964`. Its LICENSE.txt is included in runtime. Runtime binaries are unmodified.

## Verification

For this v1.3 release, the strict build and 56 command-line test groups passed (32 core, 13 folders and archives, 11 export variants). Cloud Chromium passed 75 browser checks: 14 new workflow checks and 61 existing checks. Synthetic input files went through the real browser conversion and ZIP workers. The packed production assets matched the tested build. Separately, the exact draft ZIP passed the [native Windows x64 smoke test](https://github.com/risterz/pixelpress/actions/runs/50316160432) on Windows Server 2025 and Chrome. Both `.cmd` entry points ran, and the three sample images matched the expected pixels and nested ZIP paths. This was a hosted runner, not a test on every Windows desktop.

- After `npm ci`, run `node tests/core.mjs`, `node tests/folders.mjs`, and `node tests/variants.mjs` for the fixture, sizing, path, filename, variants and ZIP test groups. For browser checks, run `npm run dev`, open `/tests/browser.html` for the original flows, `/tests/advanced.html` for target size, compare and rename, `/tests/studio.html` for exact sizing, redactions and recipes, or `/tests/batch.html` for folder mode, export sets and format comparison. Select the Run button on the test page. Test assets are synthetic and are not in the production dist. For the release harness, use a disposable development copy: put the exact `dist/assets` under `public/assets`, copy `dist/index.html` to `public/__qa-release/entry.txt`, then open `/tests/release.html` in the development preview. Never add those QA routes to the deployed `dist`.
- Run `python3 -I launcher.py --self-test` or `runtime\python.exe -I launcher.py --self-test` to verify the static routes, privacy policy and read-only serving behavior without a network connection or browser. This test does not bind a port.
- Release checks cover strict compilation, packaged-file integrity, and browser interactions in cloud Chromium. Browser budgets vary by device; a Safari/Firefox matrix and a mid-range cellular LCP benchmark were not performed.

See [DESIGN.md](../DESIGN.md) for visual and interaction rules. The export sets and comparison tool use the browser’s built-in codecs; they do not upload to an image service or install a codec.

### Windows release gate

For the exact v1.3 portable archive, follow the [Windows verification checklist](../verification/RELEASE-NATIVE.md). The optional smoke helper runs only on a disposable Windows x64 runner; the Windows workflow is manual only — check the available allowance before starting another run.
