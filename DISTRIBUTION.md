# Source and release contents

This source repository includes the application, lockfile, build and test code, launcher scripts, and small synthetic image fixtures. No Windows binaries, package caches, built web assets or uploaded user images belong here. Windows ZIPs belong in release assets, not Git history.

## Component notices

| Component used by the v1.3 web build | Locked version | Notices |
| --- | --- | --- |
| React and React DOM | 19.3.1 | MIT |
| scheduler | 0.28.0 | MIT |
| fflate | 0.8.4 | MIT |
| lucide-react | 1.94.0 | ISC; upstream lists individual Feather-derived icons under MIT |
| Tailwind CSS (generated CSS) | 4.3.5 | MIT |
| Vite (generated module-preload helper) | 8.4.4 | MIT; upstream notices included |
| Rolldown (generated bundling helpers) | 1.5.1 | MIT; upstream notices included |

The six package license files for React, React DOM, scheduler, fflate, Lucide and Tailwind are reproduced in [THIRD-PARTY.txt](THIRD-PARTY.txt). The build tool notices are under [licenses](licenses/). Lockfile metadata covers tools requested during development; their code is not vendored with the source. Recheck licenses and shipped bytes whenever versions or packaging change.

## Portable Windows release

The previously tested app archive is `PixelPress-v1.3.zip` (SHA-256 `50e511f5ded298b29eafc6e7ef1d41e66d0d73287d8f8a5b500aec2a86e3ee73`). Its `runtime/LICENSE.txt` and the copy here, [CPython's official runtime license](licenses/CPython-3.14.11-LICENSE.txt), are byte-identical. The bundled runtime is CPython 3.14.11 embedded x64. See the README for the verified upstream archive URL and checksum, and [Python's Windows documentation](https://docs.python.org/3.14/using/windows.html#the-embeddable-package) for its purpose.

Keep the upstream notices with distributions. The Windows runtime license contains **Additional Conditions for this Windows binary build**, including conditions involving distributors and external end users of Microsoft's Distributable Code. Before distributing externally, decide how those users will agree to appropriate terms, or avoid redistributing the runtime. A private source push does not distribute the Windows runtime. This inventory is not legal clearance.

For the original ZIP, include the accompanying browser notices with any distribution: its THIRD-PARTY.txt already contains the first six notices but does not include the Vite and Rolldown notices added here. Future portable packages made with this source's packaging script include the full licenses directory. For a static deployment, copy THIRD-PARTY.txt and the Vite and Rolldown notice files alongside the assets without changing their text. The release gate is separate from source staging: native Windows launch and the sample folder conversion must pass before a public Windows release.
