# Third-party notices

SkillRoute uses the third-party material below. Each licence's notice is kept here, as those licences require.
Checked on 22 Nov 2026 from each package's own metadata (see AUDIT.md for how).

## Icons — Lucide (ISC, with MIT portions from Feather)

The line icons in `static/index.html` and `static/app.js` (grid, clipboard, chart, sliders, log-out, check, x, mic, stop,
alert, chevrons) are SVG paths from [Lucide](https://lucide.dev). Licence text from `lucide-static@0.544.0/LICENSE`:

```
ISC License

Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2023 as part of Feather (MIT). All other copyright (c) for Lucide are held by Lucide Contributors 2025.

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

---

The MIT License (MIT) (for portions derived from Feather)

Copyright (c) 2013-2023 Cole Bemis

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Agent skills in `.claude/skills/`
- **ponytail** (6 skills) — MIT, Copyright (c) 2026 DietrichGebert. Full text: `.claude/skills/ponytail*/LICENSE`.
- **graphify** — Apache License 2.0, Copyright 2026 Safi Shamsi and the Graphify contributors.
  Full text and NOTICE: `.claude/skills/graphify/LICENSE`, `LICENSE-MIT`, `NOTICE`.

## Python packages (installed, not copied into this repository)
All permissive. From `requirements.lock.txt` (30 packages):
MIT — annotated-doc, annotated-types, anyio, fastapi, h11, httptools, iniconfig, pluggy, pydantic, pydantic_core, pytest,
PyYAML, typing-inspection, watchfiles ·
BSD-3-Clause — click, httpcore, httpx, idna, python-dotenv, starlette, uvicorn, websockets ·
BSD — colorama · BSD-2-Clause — Pygments · Apache-2.0 — opentelemetry-api, python-multipart ·
Apache-2.0 OR BSD-2-Clause — packaging · MIT-CMU — pillow · PSF-2.0 — typing_extensions ·
MPL-2.0 — certifi (used unmodified; MPL applies per file).

## Word export tool (`tools/md2docx.js`, dev only)
`docx` and its dependencies (installed from `tools/package.json`): 17 MIT, 2 ISC, `jszip` (MIT or GPL-3.0 — used under MIT),
`pako` (MIT and Zlib), `sax` (Blue Oak 1.0.0).

## Font — Gelasio (SIL Open Font Licence 1.1)
Copyright 2022 The Gelasio Project Authors (https://github.com/SorkinType/Gelasio), designed by Eben Sorkin.
No Reserved Font Name is declared. Used for:
- **Logo lettering:** the crest's S and R, the SKILLROUTE wordmark and the motto in `static/brand/*`, `static/favicon.svg`
  and the header crest in `static/index.html` are vector outlines drawn from Gelasio by `tools/redraw_logo_letters.py`
  (replacing earlier outlines traced from Microsoft's Georgia, which its font FAQ does not permit converting).
- **Web font:** `static/fonts/Gelasio-Regular.woff2` and `Gelasio-Bold.woff2` (Latin subsets) for the header and headings.
- **Source font:** `tools/fonts/Gelasio[wght].ttf`.
Full licence text: `static/fonts/OFL.txt` and `tools/fonts/OFL.txt`. Logo artwork made with the font is not itself
covered by the OFL; it belongs to the SkillRoute team (LICENSE). Word documents name Georgia as a heading font, which
only uses the copy installed on the reader's own computer.
