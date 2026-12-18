<h1 align="center"><img src="docs/images/pixelpress-banner.svg" alt="PixelPress" width="100%"></h1>

<p align="center"><strong>One screenshot. Three exports. No uploads.</strong><br>
Make a full-size screenshot, a thumbnail and a square post from one image.<br>
PixelPress works on still PNG, JPEG and WebP files in your browser and leaves your originals alone.</p>

<p align="center"><a href="https://pixelpress-dq5.pages.dev/"><strong>Open PixelPress</strong></a> · <a href="https://github.com/risterz/pixelpress/releases/tag/v1.3.0">Release notes</a><br>
<a href="#visual-tour">Visual tour</a> · <a href="#first-export">First export</a> · <a href="docs/USAGE.md">Usage guide</a> · <a href="docs/DEVELOPMENT.md">Developer guide</a></p>

## Visual tour

| **01 / Make a set** | **02 / Compare the formats** |
| :--- | :--- |
| [![PixelPress showing a screenshot, thumbnail and square WebP export ready to download](docs/images/export-set.jpg)](docs/images/export-set.jpg) | [![PixelPress showing a split preview of JPEG and WebP with their file sizes](docs/images/format-comparison.jpg)](docs/images/format-comparison.jpg) |
| In **Export workflow → Export set**, start with 1920×1080, 1280×720 and 1080×1080, or set your own dimensions. | Choose **Compare JPEG and WebP**. With a 500 KB limit, this sample used **43,962 bytes as WebP** and **79,005 as JPEG**, at the same dimensions. |

*Open either screenshot for a closer look.*

**Need to hide a name?** Open **Edit redactions**, cover it, save and convert again. Check the new export before sharing. Earlier downloads still contain the original pixels.

## First export

1. **Open** [PixelPress](https://pixelpress-dq5.pages.dev/) in your browser. No install or sign-in needed.
2. **Add** a PNG, JPEG, or WebP and choose the format you want. Use **Add folder** if you want to keep your folder structure.
3. **Convert all**, then save one result or choose **Download ZIP** to get the batch. Your original files stay untouched.

## Under the hood

**Run from source** with Node.js 22.19 or later on the 22.x line, or Node.js 24+:

```sh
npm ci
npm run dev
```

Run `npm run build` for the static app in `dist/`. The [developer guide](docs/DEVELOPMENT.md) covers testing and deployment.

**Release checks:** v1.3 passed **75 browser checks** and **56 command-line checks**. A separate [Windows Server 2025 x64 run](https://github.com/risterz/pixelpress/actions/runs/50316160432) exercised both `.cmd` launchers from the separately packaged Windows ZIP. Chrome converted all three examples; the test checked pixels and folder paths in the downloaded ZIP.

[Design notes](DESIGN.md) · [Distribution and third-party notices](DISTRIBUTION.md) · [Project licensing](PROJECT-NOTICE.md)
