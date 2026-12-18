# PixelPress v1.3.0: Windows release gate

**Candidate:** PixelPress-v1.3.zip. SHA-256:
`50e511f5ded298b29eafc6e7ef1d41e66d0d73287d8f8a5b500aec2a86e3ee73`.
This gate is for those exact bytes. A repack (including notices) needs a new checksum, review and run.

## Disposable native Windows x64

Keep the repository and release draft private. Before scheduling a hosted job, confirm GitHub Actions access and that the job is within the owner's authorized usage. Do not enable an automatic push trigger or paid minute overages. Supply the draft ZIP on the runner without committing the ZIP to Git. Do not use any public paste, Pages site or artifact mirror.

Requirements: Python 3.10+, matching existing Chrome/ChromeDriver on PATH (or CHROMEWEBDRIVER points at its directory), and a private copy of the candidate available on disk. From an already-authorized, disposable Windows x64 Actions job:

```powershell
python verify_windows.py "$env:RUNNER_TEMP\PixelPress-v1.3.zip"
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
```

Only on another **disposable test machine**, add `--disposable-windows-machine`. The test starts the real double-click commands, selects only the bundled Examples directory, checks three successful PNG exports, reads the actually downloaded ZIP, and checks nested paths, dimensions and a known pixel per image. The check is fail-closed if ChromeDriver is unavailable, versions mismatch, a format/ZIP assertion fails, or the host is not Windows x64. Localhost is the only network destination used by the smoke driver. It does not install software or modify repository settings. The launcher can also open the machine's normal browser.

## Non-disposable desktop alternative

In PowerShell, run `Get-FileHash .\PixelPress-v1.3.zip -Algorithm SHA256` and compare to the digest above. Extract into a new folder. Double-click **Check PixelPress.cmd** and check for its PASS message. Then open **Start PixelPress.cmd**, **Add folder → Examples**, select **PNG** and **Convert all**. Download the ZIP: it must contain **Examples/UI/mark.png**, **Examples/characters/mark.png** and **Examples/backgrounds/scene.png**. Open both mark files and confirm the images differ. Record the Windows architecture, OS/browser version, checksum and result; close the PixelPress console. Do not use a Wine, Linux Chromium or TypeScript pass as evidence of a native Windows run.

## Draft release notes

PixelPress v1.3 adds folder imports that keep subfolders in ZIP exports, 2–6 exact-size outputs per image, and side-by-side JPEG/WebP previews under one size limit. All image processing stays on your device. On Windows x64, extract the entire ZIP into a fresh folder and open **Start PixelPress.cmd**.

**Verified:** 75 browser groups on Linux Chromium and 56 command-line checks passed. The exact v1.3 ZIP also passed [native Windows verification](https://github.com/risterz/pixelpress/actions/runs/50316160432) on Windows Server 2025 x64, including both launchers and actual PNG conversions. The test does not clear the separate [external distribution requirements](../DISTRIBUTION.md). Keep the release unpublished until those requirements are confirmed.
