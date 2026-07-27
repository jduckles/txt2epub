"use strict";

/* ---------- text cleanup ---------- */

function normalizeLineEndings(text) {
  return text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}

function smartenPunctuation(text) {
  return text
    .replace(/(^|[\s([{—])"/g, "$1“")
    .replace(/"/g, "”")
    .replace(/(^|[\s([{—])'/g, "$1‘")
    .replace(/'/g, "’")
    .replace(/--/g, "—")
    .replace(/\.\.\./g, "…");
}

function escapeXHTML(text) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// Visible, user-triggered cleanup: normalized endings, trimmed lines, collapsed
// blank runs, optional smart quotes / hard-wrap rejoin. Plain text in, plain text out.
function tidyPlainText(rawText, opts) {
  let text = normalizeLineEndings(rawText || "");
  text = text.split("\n").map((l) => l.trim()).join("\n");
  if (opts.smartQuotes) text = smartenPunctuation(text);
  text = text.replace(/\n{3,}/g, "\n\n");
  if (opts.rejoinLines) {
    text = text
      .split(/\n{2,}/)
      .map((block) => block.replace(/-\n/g, "").replace(/\n+/g, " ").replace(/ {2,}/g, " ").trim())
      .join("\n\n");
  }
  return text.trim();
}

// Splits tidied text into cleaned <p> blocks for XHTML embedding.
function textToParagraphsHTML(rawText, opts) {
  const tidied = tidyPlainText(rawText, opts);
  const blocks = tidied.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  return blocks
    .map((block) => {
      const inner = opts.rejoinLines
        ? escapeXHTML(block)
        : block.split("\n").map(escapeXHTML).join("<br/>");
      return `<p>${inner}</p>`;
    })
    .join("\n");
}

/* ---------- seeded PRNG ---------- */

function xfnv1a(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------- spirograph (epicycle sum) ----------
   Two rotating harmonics summed together — the same construction behind a
   physical Spirograph toy (circles rolling on circles). Frequencies and
   amplitude are derived from the seed via r(n) = floor(9 * sin(q^n)),
   mirroring the classic tweetcart trick of using powers of a seed as a
   cheap pseudo-random source. */

function generateSpirograph(seed, numPoints = 900) {
  const rand = mulberry32(xfnv1a(seed));
  const q = 2 + rand() * 5;
  const r = (n) => {
    const v = Math.floor(9 * Math.sin(Math.pow(q, n)));
    return v === 0 ? 1 : v;
  };
  const f1 = r(3);
  let f2 = r(2);
  if (f2 === f1) f2 += f1 > 0 ? -2 : 2; // equal frequencies collapse the curve into a plain circle
  // amp1:amp2 kept close in magnitude (not derived raw off r(4)) so every seed
  // produces a visible rosette instead of "huge circle, imperceptible wobble".
  const amp1 = 1 * (0.3 + (Math.abs(r(4)) / 9) * 1.1);
  const amp2 = 1;

  const points = [];
  for (let i = 0; i <= numPoints; i++) {
    const t = i * 0.12;
    points.push([
      amp1 * Math.sin(f1 * t) + amp2 * Math.sin(f2 * t),
      amp1 * Math.cos(f1 * t) + amp2 * Math.cos(f2 * t),
    ]);
  }
  return points;
}

function spirographPathD(points, targetRadius, cx, cy) {
  let maxAbs = 1;
  for (const [x, y] of points) maxAbs = Math.max(maxAbs, Math.abs(x), Math.abs(y));
  const scale = targetRadius / maxAbs;
  return points
    .map(([x, y], i) => `${i === 0 ? "M" : "L"}${(cx + x * scale).toFixed(2)},${(cy + y * scale).toFixed(2)}`)
    .join(" ");
}

let _measureCtx = null;
function measureCtx() {
  if (!_measureCtx) _measureCtx = document.createElement("canvas").getContext("2d");
  return _measureCtx;
}

function wrapText(ctx, text, maxWidth) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const w of words) {
    const test = line ? line + " " + w : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

const COVER_W = 1600;
const COVER_H = 2400;

function generateCoverSVG(seed, title, author, bgHue, spiroHue) {
  const bgTop = `hsl(${bgHue}, 42%, 20%)`;
  const bgBottom = `hsl(${(bgHue + 30) % 360}, 46%, 10%)`;
  const strokeColor = `hsl(${spiroHue}, 75%, 68%)`;

  const cx = COVER_W / 2;
  const cy = COVER_H * 0.4;
  const radius = COVER_W * 0.36;
  const pathD = spirographPathD(generateSpirograph(seed), radius, cx, cy);

  const ctx = measureCtx();
  const titleFont = "bold 88px Georgia, serif";
  ctx.font = titleFont;
  const titleLines = wrapText(ctx, title && title.trim() ? title.trim() : "Untitled", COVER_W - 220);
  const authorFont = "50px Georgia, serif";
  ctx.font = authorFont;
  const authorLines = author && author.trim() ? wrapText(ctx, author.trim(), COVER_W - 220) : [];

  const titleStartY = COVER_H * 0.78;
  const titleTspans = titleLines
    .map((l, i) => `<tspan x="${cx}" dy="${i === 0 ? 0 : 98}">${escapeXHTML(l)}</tspan>`)
    .join("");
  const authorY = titleStartY + titleLines.length * 98 + 76;
  const authorTspans = authorLines
    .map((l, i) => `<tspan x="${cx}" dy="${i === 0 ? 0 : 62}">${escapeXHTML(l)}</tspan>`)
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${COVER_W}" height="${COVER_H}" viewBox="0 0 ${COVER_W} ${COVER_H}">
<defs>
<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
<stop offset="0%" stop-color="${bgTop}"/>
<stop offset="100%" stop-color="${bgBottom}"/>
</linearGradient>
</defs>
<rect width="${COVER_W}" height="${COVER_H}" fill="url(#bg)"/>
<path d="${pathD}" fill="none" stroke="${strokeColor}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round" opacity="0.92"/>
<rect x="36" y="36" width="${COVER_W - 72}" height="${COVER_H - 72}" fill="none" stroke="rgba(255,255,255,0.35)" stroke-width="3"/>
<text x="${cx}" y="${titleStartY}" font-family="Georgia, serif" font-weight="bold" font-size="88" fill="#fff" text-anchor="middle">${titleTspans}</text>
<text x="${cx}" y="${authorY}" font-family="Georgia, serif" font-size="50" fill="#f0e9dd" text-anchor="middle">${authorTspans}</text>
</svg>`;
}

function svgToPngBytes(svgString, width, height) {
  return new Promise((resolve, reject) => {
    const svgBlob = new Blob([svgString], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, width, height);
      URL.revokeObjectURL(url);
      canvas.toBlob((blob) => {
        if (!blob) return reject(new Error("cover rasterization failed"));
        blob.arrayBuffer().then((buf) => resolve(new Uint8Array(buf)));
      }, "image/png");
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("cover SVG failed to load"));
    };
    img.src = url;
  });
}

/* ---------- minimal ZIP writer (STORE method only) ----------
   ponytail: no compression, only "store" — keeps this dependency-free and
   is fully spec-legal for EPUB (only mimetype must be stored; deflating the
   rest is optional). Add CompressionStream('deflate-raw') later if file
   size ever matters. */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ bytes[i]) & 0xff];
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function u16(n) {
  return new Uint8Array([n & 0xff, (n >>> 8) & 0xff]);
}
function u32(n) {
  return new Uint8Array([n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff]);
}

function dosDateTime(date) {
  const time = ((date.getHours() & 0x1f) << 11) | ((date.getMinutes() & 0x3f) << 5) | ((date.getSeconds() >> 1) & 0x1f);
  const dateNum =
    (((date.getFullYear() - 1980) & 0x7f) << 9) | (((date.getMonth() + 1) & 0xf) << 5) | (date.getDate() & 0x1f);
  return { time: time & 0xffff, date: dateNum & 0xffff };
}

// files: [{ name: string, data: Uint8Array }] — first entry should be "mimetype"
function buildZip(files) {
  const enc = new TextEncoder();
  const { time, date } = dosDateTime(new Date());
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  let localSize = 0;

  for (const file of files) {
    const nameBytes = enc.encode(file.name);
    const data = file.data;
    const crc = crc32(data);
    const flags = 0x0800; // UTF-8 filenames

    const local = [
      u32(0x04034b50),
      u16(20),
      u16(flags),
      u16(0), // method: store
      u16(time),
      u16(date),
      u32(crc),
      u32(data.length),
      u32(data.length),
      u16(nameBytes.length),
      u16(0),
      nameBytes,
      data,
    ];
    let localLen = 0;
    for (const p of local) localLen += p.length;

    const central = [
      u32(0x02014b50),
      u16(20),
      u16(20),
      u16(flags),
      u16(0),
      u16(time),
      u16(date),
      u32(crc),
      u32(data.length),
      u32(data.length),
      u16(nameBytes.length),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      u32(0),
      u32(offset),
      nameBytes,
    ];

    localParts.push(...local);
    centralParts.push(...central);
    offset += localLen;
    localSize += localLen;
  }

  let centralSize = 0;
  for (const p of centralParts) centralSize += p.length;

  const end = [
    u32(0x06054b50),
    u16(0),
    u16(0),
    u16(files.length),
    u16(files.length),
    u32(centralSize),
    u32(localSize),
    u16(0),
  ];

  const allParts = [...localParts, ...centralParts, ...end];
  let total = 0;
  for (const p of allParts) total += p.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const p of allParts) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}

/* ---------- EPUB assembly ---------- */

const EPUB_CSS = `body { font-family: Georgia, "Times New Roman", serif; line-height: 1.5; margin: 1.5em; }
h1 { font-size: 1.6em; text-align: center; margin-bottom: 1.2em; page-break-before: always; }
p { margin: 0; text-indent: 1.5em; }
h1 + p, .noindent { text-indent: 0; }
.titlepage { text-align: center; margin-top: 30%; }
.titlepage h1 { page-break-before: avoid; }
.titlepage .author { font-size: 1.2em; margin-top: 1em; }
#cover { text-align: center; margin: 0; padding: 0; }
#cover img { max-width: 100%; height: auto; }
`;

function xhtmlDoc(title, bodyHTML) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml">
<head>
<title>${escapeXHTML(title)}</title>
<link rel="stylesheet" type="text/css" href="style.css"/>
</head>
<body>
${bodyHTML}
</body>
</html>`;
}

async function buildEpub(book) {
  const enc = new TextEncoder();
  const uuid = crypto.randomUUID();
  const modified = new Date().toISOString().replace(/\.\d+Z$/, "Z");
  const cleanupOpts = { rejoinLines: book.rejoinLines, smartQuotes: book.smartQuotes };

  const manifest = [];
  const spine = [];
  const navItems = [];
  const files = [];

  files.push({ name: "mimetype", data: enc.encode("application/epub+zip") });
  files.push({
    name: "META-INF/container.xml",
    data: enc.encode(`<?xml version="1.0" encoding="UTF-8"?>
<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0">
<rootfiles>
<rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
</rootfiles>
</container>`),
  });
  files.push({ name: "OEBPS/style.css", data: enc.encode(EPUB_CSS) });

  // cover
  const coverPngBytes = await svgToPngBytes(book.coverSVG, COVER_W, COVER_H);
  files.push({ name: "OEBPS/cover.png", data: coverPngBytes });
  manifest.push({ id: "cover-img", href: "cover.png", type: "image/png", properties: "cover-image" });
  const coverXhtml = xhtmlDoc("Cover", `<div id="cover"><img src="cover.png" alt="Cover"/></div>`);
  files.push({ name: "OEBPS/cover.xhtml", data: enc.encode(coverXhtml) });
  manifest.push({ id: "cover", href: "cover.xhtml", type: "application/xhtml+xml" });
  spine.push("cover");

  // title page
  const titleBody = `<div class="titlepage">
<h1>${escapeXHTML(book.title)}</h1>
${book.author ? `<p class="author noindent">${escapeXHTML(book.author)}</p>` : ""}
</div>`;
  files.push({ name: "OEBPS/titlepage.xhtml", data: enc.encode(xhtmlDoc(book.title, titleBody)) });
  manifest.push({ id: "titlepage", href: "titlepage.xhtml", type: "application/xhtml+xml" });
  spine.push("titlepage");
  navItems.push({ href: "titlepage.xhtml", label: "Title Page" });

  // front matter (optional)
  if (book.frontMatter && book.frontMatter.trim()) {
    const html = textToParagraphsHTML(book.frontMatter, cleanupOpts);
    files.push({ name: "OEBPS/frontmatter.xhtml", data: enc.encode(xhtmlDoc("Front Matter", html)) });
    manifest.push({ id: "frontmatter", href: "frontmatter.xhtml", type: "application/xhtml+xml" });
    spine.push("frontmatter");
    navItems.push({ href: "frontmatter.xhtml", label: "Front Matter" });
  }

  // nav / toc
  manifest.push({ id: "nav", href: "nav.xhtml", type: "application/xhtml+xml", properties: "nav" });
  manifest.push({ id: "ncx", href: "toc.ncx", type: "application/x-dtbncx+xml" });
  manifest.push({ id: "css", href: "style.css", type: "text/css" });

  // chapters
  book.chapters.forEach((ch, i) => {
    const id = `chapter${i + 1}`;
    const html = textToParagraphsHTML(ch.text, cleanupOpts);
    const title = ch.title && ch.title.trim() ? ch.title.trim() : `Chapter ${i + 1}`;
    const body = `<h1>${escapeXHTML(title)}</h1>\n${html}`;
    files.push({ name: `OEBPS/${id}.xhtml`, data: enc.encode(xhtmlDoc(title, body)) });
    manifest.push({ id, href: `${id}.xhtml`, type: "application/xhtml+xml" });
    spine.push(id);
    navItems.push({ href: `${id}.xhtml`, label: title });
  });

  // nav.xhtml
  const navList = navItems.map((n) => `<li><a href="${n.href}">${escapeXHTML(n.label)}</a></li>`).join("\n");
  const navXhtml = `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head><title>Table of Contents</title><link rel="stylesheet" type="text/css" href="style.css"/></head>
<body>
<nav epub:type="toc" id="toc">
<h1>Table of Contents</h1>
<ol>
${navList}
</ol>
</nav>
</body>
</html>`;
  files.push({ name: "OEBPS/nav.xhtml", data: enc.encode(navXhtml) });

  // toc.ncx
  const navPoints = navItems
    .map(
      (n, i) => `<navPoint id="navpoint-${i + 1}" playOrder="${i + 1}">
<navLabel><text>${escapeXHTML(n.label)}</text></navLabel>
<content src="${n.href}"/>
</navPoint>`
    )
    .join("\n");
  const tocNcx = `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
<head>
<meta name="dtb:uid" content="urn:uuid:${uuid}"/>
<meta name="dtb:depth" content="1"/>
</head>
<docTitle><text>${escapeXHTML(book.title)}</text></docTitle>
<navMap>
${navPoints}
</navMap>
</ncx>`;
  files.push({ name: "OEBPS/toc.ncx", data: enc.encode(tocNcx) });

  // content.opf
  const manifestXml = manifest
    .map(
      (m) =>
        `<item id="${m.id}" href="${m.href}" media-type="${m.type}"${m.properties ? ` properties="${m.properties}"` : ""}/>`
    )
    .join("\n");
  const spineXml = spine.map((id) => `<itemref idref="${id}"/>`).join("\n");
  const opf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book-id">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="book-id">urn:uuid:${uuid}</dc:identifier>
<dc:title>${escapeXHTML(book.title)}</dc:title>
${book.author ? `<dc:creator>${escapeXHTML(book.author)}</dc:creator>` : ""}
<dc:language>${escapeXHTML(book.language || "en")}</dc:language>
${book.publisher ? `<dc:publisher>${escapeXHTML(book.publisher)}</dc:publisher>` : ""}
${book.description ? `<dc:description>${escapeXHTML(book.description)}</dc:description>` : ""}
<dc:date>${book.pubdate || new Date().toISOString().slice(0, 10)}</dc:date>
<meta property="dcterms:modified">${modified}</meta>
<meta name="cover" content="cover-img"/>
</metadata>
<manifest>
${manifestXml}
</manifest>
<spine toc="ncx">
${spineXml}
</spine>
<guide>
<reference type="cover" title="Cover" href="cover.xhtml"/>
<reference type="title-page" title="Title Page" href="titlepage.xhtml"/>
</guide>
</package>`;
  files.push({ name: "OEBPS/content.opf", data: enc.encode(opf) });

  return buildZip(files);
}

/* ---------- chapter (signature) state ---------- */

let chapters = [{ title: "", text: "" }];
let activeChapterIndex = 0;

function toRoman(num) {
  const table = [
    [1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"],
    [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"],
  ];
  let n = num, out = "";
  for (const [v, s] of table) {
    while (n >= v) {
      out += s;
      n -= v;
    }
  }
  return out || "I";
}

function slugify(text) {
  return text.replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "").toLowerCase() || "book";
}

function cleanupOptsFromUI() {
  return {
    rejoinLines: document.getElementById("optRejoin").checked,
    smartQuotes: document.getElementById("optSmart").checked,
  };
}

function renderChapterTabs() {
  const container = document.getElementById("chapterTabs");
  container.innerHTML = "";
  chapters.forEach((ch, i) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "chapter-tab" + (i === activeChapterIndex ? " active" : "");
    btn.innerHTML = `<span class="tab-num">${toRoman(i + 1)}</span>${escapeXHTML(ch.title.trim() || "Untitled")}`;
    btn.addEventListener("click", () => switchToChapter(i));
    container.appendChild(btn);
  });
}

function loadActiveIntoEditor() {
  const ch = chapters[activeChapterIndex];
  document.getElementById("activeChapterTitle").value = ch.title;
  document.getElementById("activeChapterText").value = ch.text;
}

function switchToChapter(i) {
  if (i === activeChapterIndex) return;
  activeChapterIndex = i;
  loadActiveIntoEditor();
  renderChapterTabs();
}

function addChapterState(title = "", text = "") {
  chapters.push({ title, text });
  activeChapterIndex = chapters.length - 1;
  loadActiveIntoEditor();
  renderChapterTabs();
}

function removeActiveChapter() {
  if (chapters.length <= 1) {
    chapters[0] = { title: "", text: "" };
  } else {
    chapters.splice(activeChapterIndex, 1);
    activeChapterIndex = Math.max(0, activeChapterIndex - 1);
  }
  loadActiveIntoEditor();
  renderChapterTabs();
}

function moveActiveChapter(dir) {
  const target = activeChapterIndex + dir;
  if (target < 0 || target >= chapters.length) return;
  [chapters[activeChapterIndex], chapters[target]] = [chapters[target], chapters[activeChapterIndex]];
  activeChapterIndex = target;
  renderChapterTabs();
}

function replaceAllChapters(newChapters) {
  chapters = newChapters.length ? newChapters.map((c) => ({ title: c.title || "", text: c.text || "" })) : [{ title: "", text: "" }];
  activeChapterIndex = 0;
  loadActiveIntoEditor();
  renderChapterTabs();
}

/* ---------- cover state ---------- */

let coverSeed = String(Math.random());
let bgHue = Math.floor(Math.random() * 360);
let spiroHue = (bgHue + 150 + Math.floor(Math.random() * 60)) % 360;

function currentCoverSVG() {
  const title = document.getElementById("title").value;
  const author = document.getElementById("author").value;
  return generateCoverSVG(coverSeed, title, author, bgHue, spiroHue);
}

function renderCoverPreview() {
  document.getElementById("coverPreview").innerHTML = currentCoverSVG();
}

/* ---------- status ---------- */

function setStatus(msg, kind) {
  const el = document.getElementById("status");
  el.textContent = msg;
  el.className = "status-strip" + (kind ? ` ${kind}` : "");
}

/* ---------- project save / load (JSON) ---------- */

const PROJECT_FORMAT = "txt2epub-project";

function serializeProject() {
  return {
    format: PROJECT_FORMAT,
    version: 1,
    title: document.getElementById("title").value,
    author: document.getElementById("author").value,
    language: document.getElementById("language").value,
    publisher: document.getElementById("publisher").value,
    description: document.getElementById("description").value,
    pubdate: document.getElementById("pubdate").value,
    frontMatter: document.getElementById("frontmatter").value,
    rejoinLines: document.getElementById("optRejoin").checked,
    smartQuotes: document.getElementById("optSmart").checked,
    coverSeed,
    bgHue,
    spiroHue,
    chapters,
  };
}

function loadProject(data) {
  if (!data || typeof data !== "object" || !Array.isArray(data.chapters)) {
    throw new Error("not a valid txt2epub project file");
  }
  document.getElementById("title").value = data.title || "";
  document.getElementById("author").value = data.author || "";
  document.getElementById("language").value = data.language || "en";
  document.getElementById("publisher").value = data.publisher || "";
  document.getElementById("description").value = data.description || "";
  document.getElementById("pubdate").value = data.pubdate || new Date().toISOString().slice(0, 10);
  document.getElementById("frontmatter").value = data.frontMatter || "";
  document.getElementById("optRejoin").checked = !!data.rejoinLines;
  document.getElementById("optSmart").checked = !!data.smartQuotes;

  coverSeed = data.coverSeed || String(Math.random());
  bgHue = typeof data.bgHue === "number" ? data.bgHue : bgHue;
  spiroHue = typeof data.spiroHue === "number" ? data.spiroHue : spiroHue;
  document.getElementById("bgHueSlider").value = bgHue;
  document.getElementById("spiroHueSlider").value = spiroHue;

  replaceAllChapters(data.chapters);
  renderCoverPreview();
}

function saveProject() {
  const project = serializeProject();
  const blob = new Blob([JSON.stringify(project, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${slugify(project.title.trim())}.txt2epub.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  setStatus("Saved project " + a.download, "ok");
}

async function loadProjectFromFile(file) {
  try {
    const data = JSON.parse(await file.text());
    loadProject(data);
    currentLibraryId = null;
    setStatus("Loaded project " + file.name, "ok");
  } catch (err) {
    console.error(err);
    setStatus("Failed to load project: " + err.message, "error");
  }
}

/* ---------- shelf (localStorage library) ----------
   ponytail: localStorage caps out around 5-10MB/origin, fine for a
   handful of short stories. Swap for IndexedDB later if that's outgrown. */

const LIBRARY_KEY = "txt2epub:library";
let currentLibraryId = null;

function loadLibrary() {
  try {
    const list = JSON.parse(localStorage.getItem(LIBRARY_KEY));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function saveLibraryList(list) {
  localStorage.setItem(LIBRARY_KEY, JSON.stringify(list));
}

function saveToLibrary() {
  const project = serializeProject();
  const title = project.title.trim() || "Untitled";
  const list = loadLibrary();
  const now = new Date().toISOString();
  if (!currentLibraryId) currentLibraryId = crypto.randomUUID();
  const entry = { id: currentLibraryId, title, updatedAt: now, project };
  const idx = list.findIndex((e) => e.id === currentLibraryId);
  if (idx === -1) list.push(entry);
  else list[idx] = entry;
  saveLibraryList(list);
  renderLibrary();
  setStatus("Saved to shelf: " + title, "ok");
}

function openFromLibrary(id) {
  const entry = loadLibrary().find((e) => e.id === id);
  if (!entry) return;
  loadProject(entry.project);
  currentLibraryId = id;
  setStatus("Opened " + (entry.title || "Untitled"), "ok");
  document.getElementById("fileMenu").removeAttribute("open");
}

function deleteFromLibrary(id) {
  saveLibraryList(loadLibrary().filter((e) => e.id !== id));
  if (currentLibraryId === id) currentLibraryId = null;
  renderLibrary();
}

function clearLibrary() {
  const count = loadLibrary().length;
  if (!count) {
    setStatus("Shelf is already empty.", "ok");
    return;
  }
  const noun = count === 1 ? "book" : "books";
  if (!confirm(`Remove all ${count} saved ${noun} from this browser's shelf? This can't be undone.`)) return;
  localStorage.removeItem(LIBRARY_KEY);
  currentLibraryId = null;
  renderLibrary();
  setStatus(`Cleared ${count} saved ${noun} from the shelf.`, "ok");
}

function renderLibrary() {
  const list = loadLibrary().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const container = document.getElementById("libraryList");
  container.innerHTML = "";
  if (!list.length) {
    container.innerHTML = '<p class="library-empty">No saved books yet.</p>';
    return;
  }
  for (const entry of list) {
    const row = document.createElement("div");
    row.className = "library-row";

    const title = document.createElement("span");
    title.className = "library-title";
    title.textContent = entry.title || "Untitled";

    const when = document.createElement("span");
    when.className = "library-when";
    when.textContent = new Date(entry.updatedAt).toLocaleDateString();

    const openBtn = document.createElement("button");
    openBtn.type = "button";
    openBtn.textContent = "Open";
    openBtn.addEventListener("click", () => openFromLibrary(entry.id));

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.textContent = "×";
    delBtn.title = "Delete";
    delBtn.addEventListener("click", () => {
      if (confirm(`Delete "${entry.title || "Untitled"}"?`)) deleteFromLibrary(entry.id);
    });

    row.append(title, when, openBtn, delBtn);
    container.appendChild(row);
  }
}

/* ---------- generate ---------- */

async function generateEpub() {
  const title = document.getElementById("title").value.trim();
  const nonEmptyChapters = chapters.filter((c) => c.text.trim());

  if (!title) {
    setStatus("Title is required.", "error");
    return;
  }
  if (!nonEmptyChapters.length) {
    setStatus("Add at least one chapter with text.", "error");
    return;
  }

  setStatus("Building EPUB…");
  const btn = document.getElementById("generateBtn");
  btn.disabled = true;
  try {
    const opts = cleanupOptsFromUI();
    const book = {
      title,
      author: document.getElementById("author").value.trim(),
      language: document.getElementById("language").value.trim(),
      publisher: document.getElementById("publisher").value.trim(),
      description: document.getElementById("description").value.trim(),
      pubdate: document.getElementById("pubdate").value,
      frontMatter: document.getElementById("frontmatter").value,
      rejoinLines: opts.rejoinLines,
      smartQuotes: opts.smartQuotes,
      chapters: nonEmptyChapters,
      coverSVG: currentCoverSVG(),
    };

    const zipBytes = await buildEpub(book);
    const blob = new Blob([zipBytes], { type: "application/epub+zip" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slugify(title)}.epub`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setStatus("Bound! Downloaded " + a.download, "ok");
  } catch (err) {
    console.error(err);
    setStatus("Failed to build EPUB: " + err.message, "error");
  } finally {
    btn.disabled = false;
  }
}

/* ---------- CLI import (?import=http://127.0.0.1:PORT/payload.json) ---------- */

function tryUrlImport() {
  const importUrl = new URLSearchParams(location.search).get("import");
  if (!importUrl) return;
  let parsed;
  try {
    parsed = new URL(importUrl, location.href);
  } catch {
    return;
  }
  if (parsed.hostname !== "localhost" && parsed.hostname !== "127.0.0.1") return; // only trust loopback

  fetch(parsed.toString())
    .then((r) => r.json())
    .then((data) => {
      loadProject(data);
      currentLibraryId = null;
      setStatus(`Loaded ${data.chapters.length} chapter(s) from the txt2epub CLI`, "ok");
    })
    .catch((err) => setStatus("Failed to import from CLI: " + err.message, "error"));
}

/* ---------- UI wiring ---------- */

document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("pubdate").value = new Date().toISOString().slice(0, 10);

  document.getElementById("bgHueSlider").value = bgHue;
  document.getElementById("spiroHueSlider").value = spiroHue;
  renderCoverPreview();
  document.getElementById("title").addEventListener("input", renderCoverPreview);
  document.getElementById("author").addEventListener("input", renderCoverPreview);
  document.getElementById("bgHueSlider").addEventListener("input", (e) => {
    bgHue = +e.target.value;
    renderCoverPreview();
  });
  document.getElementById("spiroHueSlider").addEventListener("input", (e) => {
    spiroHue = +e.target.value;
    renderCoverPreview();
  });
  document.getElementById("newCoverBtn").addEventListener("click", () => {
    coverSeed = String(Math.random());
    bgHue = Math.floor(Math.random() * 360);
    spiroHue = (bgHue + 150 + Math.floor(Math.random() * 60)) % 360;
    document.getElementById("bgHueSlider").value = bgHue;
    document.getElementById("spiroHueSlider").value = spiroHue;
    renderCoverPreview();
  });

  // chapters (signatures)
  renderChapterTabs();
  loadActiveIntoEditor();

  const activeTitleInput = document.getElementById("activeChapterTitle");
  const activeTextInput = document.getElementById("activeChapterText");
  activeTitleInput.addEventListener("input", () => {
    chapters[activeChapterIndex].title = activeTitleInput.value;
    renderChapterTabs();
  });
  activeTextInput.addEventListener("input", () => {
    chapters[activeChapterIndex].text = activeTextInput.value;
  });
  activeTextInput.addEventListener("paste", () => {
    setTimeout(() => {
      const tidied = tidyPlainText(activeTextInput.value, cleanupOptsFromUI());
      activeTextInput.value = tidied;
      chapters[activeChapterIndex].text = tidied;
    }, 0);
  });

  document.getElementById("tidyBtn").addEventListener("click", () => {
    const tidied = tidyPlainText(activeTextInput.value, cleanupOptsFromUI());
    activeTextInput.value = tidied;
    chapters[activeChapterIndex].text = tidied;
    setStatus("Tidied chapter text.", "ok");
  });
  document.getElementById("moveUpBtn").addEventListener("click", () => moveActiveChapter(-1));
  document.getElementById("moveDownBtn").addEventListener("click", () => moveActiveChapter(1));
  document.getElementById("removeChapterBtn").addEventListener("click", () => removeActiveChapter());
  document.getElementById("addChapterBtn").addEventListener("click", () => addChapterState());

  const importTxtInput = document.getElementById("importTxtInput");
  document.getElementById("importTxtBtn").addEventListener("click", () => importTxtInput.click());
  importTxtInput.addEventListener("change", async () => {
    const files = Array.from(importTxtInput.files).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    for (const file of files) {
      const text = await file.text();
      addChapterState(file.name.replace(/\.txt$/i, ""), text);
    }
    importTxtInput.value = "";
  });

  document.getElementById("generateBtn").addEventListener("click", generateEpub);

  // file menu
  document.getElementById("saveProjectBtn").addEventListener("click", () => {
    saveProject();
    document.getElementById("fileMenu").removeAttribute("open");
  });
  const loadInput = document.getElementById("loadProjectInput");
  document.getElementById("loadProjectBtn").addEventListener("click", () => loadInput.click());
  loadInput.addEventListener("change", () => {
    if (loadInput.files[0]) loadProjectFromFile(loadInput.files[0]);
    loadInput.value = "";
    document.getElementById("fileMenu").removeAttribute("open");
  });
  document.getElementById("saveLibraryBtn").addEventListener("click", saveToLibrary);
  document.getElementById("clearLibraryBtn").addEventListener("click", clearLibrary);
  renderLibrary();

  tryUrlImport();
});
