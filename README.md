# PixelPress

**Give one screenshot three jobs.** Turn a game capture into a full-size screenshot, a thumbnail, and a square post in one run. PixelPress converts still PNG, JPEG, and WebP images in your browser. Your originals stay untouched, and your images never get uploaded.

![PixelPress in dark mode with screenshot, thumbnail, and square WebP exports ready to download](docs/images/export-set.jpg)

## Try it on Windows

1. From the [private v1.3.0 release draft](https://github.com/risterz/pixelpress/releases), download **`PixelPress-v1.3.zip`**. Use the Windows release asset, not GitHub’s source archive.
2. **Extract all**, then double-click **`Start PixelPress.cmd`**. Keep the console open while you work. No Node or Python installation needed on Windows x64.
3. Click **Add folder** and pick the included `Examples` folder. Choose **PNG**, click **Convert all**, then **Download ZIP**. Look inside: `Examples/UI/mark.png` and `Examples/characters/mark.png` both survived, each in its own folder.

## Three things worth trying

| When you need… | Try this |
| --- | --- |
| A screenshot, thumbnail, and square post | Choose **Export workflow → Export set**. Start with 1920×1080, 1280×720, and 1080×1080, or pick your own sizes. |
| A sharp image under 500 KB | Choose **Compare JPEG and WebP**. Zoom in on small text, compare the actual bytes, and download the version you prefer. |
| To hide a name before sharing | Open **Edit redactions**, cover the name, save, and convert again. Check the exported image. The covered pixels are black, but copies you downloaded earlier haven’t changed. |

![PixelPress comparing JPEG and WebP from the same sample, with a divider and byte counts](docs/images/format-comparison.jpg)

*One sample, one 500 KB limit. WebP came in at 43,962 bytes; JPEG at 79,005 bytes. Both kept the same dimensions.*

The [usage guide](docs/USAGE.md) walks through these jobs, including when to crop, when to pad, and what to change if an image won’t fit your limit.

## Run from source

Use Node.js 22.19 or later on the 22.x line, or Node.js 24+.

```sh
npm ci
npm run dev
```

For a production build, run `npm run build`. The static app lands in `dist/`. See [build, test & deployment](docs/DEVELOPMENT.md) for the full setup.

## Tested, not just zipped

v1.3 passed **75 browser checks** and **56 command-line checks**. In a separate [Windows Server 2025 x64 run](https://github.com/risterz/pixelpress/actions/runs/50316160432), the exact release ZIP passed both `.cmd` launchers. Chrome converted all three example images, and the test checked the pixels and folder paths in the downloaded ZIP.

<details>
<summary>Windows runtime provenance</summary>

The portable package includes the [official CPython 3.14.11 x64 embeddable runtime](https://www.python.org/ftp/python/3.14.11/python-3.14.11-embed-amd64.zip). Upstream archive SHA-256: `52b9775fe08eb7344068fb2ea161482cd78fdccbbe921603271cd60aaaec5964`.

</details>

[Design notes](DESIGN.md) · [Distribution and third-party notices](DISTRIBUTION.md) · [Project licensing](PROJECT-NOTICE.md)
