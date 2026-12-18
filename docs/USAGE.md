# Put PixelPress to work

Start with the included `Examples` folder. It has two different images called `mark.png`. Both should come out of the ZIP with the same names they went in with, without overwriting each other.

## Convert a folder without flattening it

1. Choose **Add folder** and select `Examples`, or drop the whole folder into PixelPress.
2. Leave **Export workflow** on **Single export**, choose **PNG**, and leave **Rename exports** off.
3. Click **Convert all**, then **Download ZIP**. Extract the ZIP and open both `mark.png` files.

```text
Examples/
├── UI/mark.png
├── backgrounds/scene.png
└── characters/mark.png
```

The ZIP keeps the selected root and its subfolders. Empty folders and unrelated files are skipped. For loose images, use **Choose files** or paste an image from the clipboard. Pasting text that contains a file path won’t import the file.

## Turn one screenshot into three sizes

Choose **Export workflow → Export set**. With WebP selected and renaming off, one `harbor.png` produces:

| Output | Dimensions | Filename |
| --- | --- | --- |
| Screenshot | 1920 × 1080 | `harbor-screenshot.webp` |
| Thumbnail | 1280 × 720 | `harbor-thumbnail.webp` |
| Square post | 1080 × 1080 | `harbor-square.webp` |

Under **Fit for all sizes**, use **Cover (center crop)** when the picture should fill the frame. Use **Contain (padding)** when you need the full picture, like a game screenshot with a health bar in the corner. PNG and WebP can have transparent padding; JPEG gets white. Neither setting stretches the image.

Edit the sizes or use **Add output** for up to six versions. Give each a distinct suffix. An exact size can enlarge a small source; it can’t restore missing detail.

## Pick the sharper file under 500 KB

1. Select **Compare JPEG and WebP** under **Export workflow**. Leave **Comparison limit per format (KB)** at `500`.
2. Convert the image. When both versions finish, click **Compare JPEG and WebP** on its queue row.
3. Move the divider over fine text, hair, foliage, or another detail you care about. Zoom in and check the dimensions and byte count before choosing which version to download.

500 KB means **at most 500,000 bytes per file**, not that both results will be the same size. The app tries to match their pixel dimensions; check the displayed values. If only one format fits, you can still download it. For a strict width and height, enable **Exact output size**. A result that can’t meet both limits fails instead of quietly getting smaller.

## Hide a detail before sharing

On the image’s queue row, choose **Edit redactions**. Drag a rectangle across the sensitive area, or choose **Add rectangle** and type its position and size as percentages. Click **Save redactions**, then convert again.

Saved masks replace the covered pixels with solid black in every new version of that image. Editing a mask removes old results from the queue, **not** from your Downloads folder. Open the new export and check the edges of each mask before sharing. The original stays untouched.

## Save the settings, not the pictures

In **Single export**, choose a format, size, quality, and optional file-size target. Under **Saved recipes**, enter a name such as `Help-center screenshot` and choose **Save recipe**. Next time, select it and click **Apply recipe** before converting.

You can keep 12 recipes in the same browser. A recipe does not save multi-size export sets, filename prefixes, redactions, paths, or images. Download finished files before reloading or closing the tab.

## When a job doesn’t fit

| What you see | What to try |
| --- | --- |
| File won’t import | Use a **still** PNG, JPEG, or WebP. Each source must be at most **32 MiB**, **24 megapixels**, and **16,384 px per side**. Animated files aren’t supported. |
| Batch or ZIP too large | Split the batch: up to **200 inputs / 256 MiB** of source files. A ZIP holds up to **1,200 outputs / 192 MiB**. Download individual results if the ZIP is too large. |
| Exact export misses its target | Raise the KB limit or lower the requested dimensions, then use the row’s **Convert again** control. Other successful files remain available. |
| Windows browser didn’t open | Keep the launcher console open and copy its local address into your browser. Start from the extracted portable ZIP, not GitHub’s source archive. |

[Back to the README](../README.md) · [Build, test & deploy](DEVELOPMENT.md) · [Design notes](../DESIGN.md)
