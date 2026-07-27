# txt2epub

Paste or import text, arrange it into chapters ("signatures"), bind it into a `.epub` with a generated cover. Runs entirely client-side — no server, no build step, no runtime dependencies.

## Use it

Open `index.html` directly, or serve the folder (e.g. `python3 -m http.server`).

Projects can be saved to a JSON file (File → Save Project) or kept in this browser's Shelf (File → Save to Shelf) to reopen and keep editing later.

## Command-line launcher

Load a set of text files as chapters straight from your terminal:

```
./txt2epub *.txt
./txt2epub --title "My Story" --author "Jane Doe" ch1.txt ch2.txt
./txt2epub --url http://localhost:8934/ draft/*.txt   # point at your own hosted copy
```

Opens the hosted tool (default `https://jduckles.github.io/txt2epub/`, or set `$TXT2EPUB_URL`) with the files pre-loaded. It works by briefly serving the file contents from a local port that the already-open browser tab fetches — nothing is uploaded anywhere, and the local server exits as soon as the page has loaded the chapters. Requires Python 3, no other dependencies.

## Deploy to GitHub Pages

Push this folder to a repo, then in **Settings → Pages** set the source to the branch/root. No build step needed.

## How it works

- `app.js` cleans pasted text (line endings, paragraphs, optional hard-wrap rejoin / smart punctuation — applied automatically on paste, or on demand via Tidy Text), generates a seeded spirograph cover (two summed rotating harmonics, the same construction as a physical Spirograph toy) rasterized to PNG, and assembles the `.epub` with a hand-rolled ZIP writer (store-only — valid per the EPUB/OCF spec, avoids needing a JS deflate implementation).
- `fonts/fraunces.woff2` is a subsetted, self-hosted instance of [Fraunces](https://github.com/google/fonts/tree/main/ofl/fraunces) (SIL OFL, see `fonts/OFL.txt`) used for headings.
- `test.mjs` — run with `node test.mjs` — checks the zip writer, text-cleanup, and spirograph logic (uses the system `unzip` to validate archive integrity).
- `txt2epub` (the CLI) is a dependency-free Python 3 script.

## License

MIT (see `LICENSE`). The bundled font (`fonts/fraunces.woff2`) is separately licensed under the SIL Open Font License (see `fonts/OFL.txt`).
