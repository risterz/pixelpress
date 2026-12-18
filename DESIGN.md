# PixelPress design: Pressroom

PixelPress looks like a print-preflight desk: a warm paper workspace, a tray for the originals, a control panel for output settings, and restrained registration-orange controls. The tool itself is the landing page. There are no remote fonts, photos, icon services, or analytics.

## Design tokens

Tokens live in `src/styles.css`. The small spacing scale is 4, 8, 12, 16, 24, 32 and 48 px at the browser default size. Corner radii are 6 px for individual controls, 10 px for grouped controls and 14 px for panels. A single hairline and a shallow shadow separate adjacent surfaces. Do not add translucent overlays to the workbench; only modal dialogs have a dimmed backdrop.

| Role | Light | Dark | Where |
| --- | --- | --- | --- |
| Paper | #F5F4EF | #161B18 | Workspace |
| Surface | #FFFEFA | #202622 | Control panel and queue |
| Recess | #EEEDE6 | #2A302B | Control tracks, keyboard hints |
| Ink | #1C241F | #F2F1E9 | Headings, content |
| Muted ink | #536058 | #B4BCB0 | Hints and secondary labels |
| Rule | #C6C9BD | #454E45 | Panel boundaries |
| Strong rule | #899389 | #758274 | Control boundaries |
| Registration orange | #AF3919 | #FF986D | Primary actions, focus, active settings |
| Ink on orange | #FFFAF3 | #2B170F | Primary button text |
| Success ink | #246345 | #A1D4A5 | Finished state, accompanied by text |
| Error ink | #A82F2F | #FFACA0 | Failed state, accompanied by reason and recovery |

Selected text/background contrast ratios (WCAG luminance formula): body on surface 15.75:1 light / 13.61:1 dark; secondary label on paper 5.99:1 / 8.94:1; primary button 5.91:1 / 8.09:1. These are measurements of the listed pairs, not a certification of full WCAG conformance.

## Type and rhythm

The system sans family fits the device and language without fetching a font. The main heading uses a compact, fluid type scale, while section headings identify actionable parts of the page. Labels are sentence case; only the small workspace label uses an uppercase mono face. Counters, sizes, quality, and stage metadata use tabular numerals so list updates do not bounce. Allow long filenames in detail views and truncate them in queue rows without shortening their accessible labels.

## Components

- **Brand and theme.** An orange registration tile holds a bundled Lucide layers mark. A persistent theme selector sits alongside the local-processing label. System follows the OS; explicit light/dark choices win.
- **Input tray.** A dashed border, crop marks and local CSS halftone distinguish the drop target. Overlapping illustrated file sheets use only outlines, flat fills and an inline Lucide icon. Dragging adds a solid accent state and changes the heading; a labeled file picker and image paste remain alternatives.
- **Queue.** Real files, badges, conversion descriptions and output actions share one row. A distinct icon and an explicit word communicate status. Failed rows include recovery text. Long queues are paged; the summary still refers to the whole batch.
- **Output panel.** Format is a segmented selector. Presets, a quality range and a longest-edge selector follow. PNG disables the irrelevant quality control. Text explains transparency and completed-file behavior. Active presets use a check and border treatment as well as color.
- **Inspection.** An aligned reveal opens at 50% and 1×. Separate Original and Converted labels show the real format, size, and pixel dimensions. Drag the divider or use the native 44 px reveal range (Home: original only; End: converted only). At 2× or 4×, use the pan ranges to reposition both images at once, or Center image to reset the view. At 1× the full source fits. Layers are clipped on opposite sides of one divider so a transparent result cannot leak the original underneath; the same checkerboard remains visible behind both. Overlay is allowed only for matching aspects or minor-edge rounding within half an output pixel and 1%; other pairs use contained, unstretched views. Images use one object URL per file, revoked on close. Native modal focus containment, Escape, and restoration also apply to the separate clear-queue confirmation.
- **Redaction.** The local preview follows the same EXIF orientation as the converter. Its image box is the only pointer drawing surface, so checkerboard margins never enter the coordinates. A separate draft holds up to 24 solid black regions. Mouse, pen, touch, or an explicit Add rectangle button work without moving or editing the original file. Percentage position and size fields, a selectable region list, and clear/remove buttons provide the same controls from a keyboard. Cancel discards the draft. Save redactions stores the regions for the next conversion; preview the exported result before sharing.
- **Interactions.** Controls have a minimum 44 px target, a 3 px focus-visible outline, and hover/active feedback. Transition duration is 140 ms. Reduced-motion settings remove transitions and animations. The first keyboard target skips directly to the workbench; dialogs use browser focus containment and Escape.
- **Layout.** Wide screens show the input/queue column beside settings, capped at 1360 px to avoid long scanning distances on 4K displays. Below 700 px the panels stack; the queue and its actions wrap rather than pushing the viewport sideways. An inline textual error is more important than keeping a fixed-height row.

## Batch workflows

A folder import should make directory context visible when two source images share a name, without showing an absolute device path. Preserve the relative layout in ZIP exports, and keep individual-file downloads simple. Multi-size and format results belong together: label each export by dimensions, format, and actual byte count. Show failures beside their affected output; never imply a skipped or failed result was exported. Reuse a common crop/pad choice and the source’s saved redactions. Avoid showing the original as a successful comparison result while a new conversion is pending.
