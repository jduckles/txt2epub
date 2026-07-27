// Self-check for the pure logic in app.js (zip writer, text cleanup).
// ponytail: shells out to the system `unzip` to validate archive integrity
// instead of writing a zip reader just for tests.
"use strict";
import assert from "node:assert";
import vm from "node:vm";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const dir = path.dirname(fileURLToPath(import.meta.url));
const src = fs.readFileSync(path.join(dir, "app.js"), "utf8");

const context = { document: { addEventListener() {} }, console, TextEncoder, Uint32Array, Uint8Array };
vm.createContext(context);
vm.runInContext(src, context);

// crc32 known test vector
assert.strictEqual(
  context.crc32(new TextEncoder().encode("The quick brown fox jumps over the lazy dog")),
  0x414fa339
);

// escapeXHTML
assert.strictEqual(context.escapeXHTML("A & B <C>"), "A &amp; B &lt;C&gt;");

// paragraph splitting, default opts (no rejoin, no smart quotes)
assert.strictEqual(
  context.textToParagraphsHTML("Hello\n\nWorld  ", { rejoinLines: false, smartQuotes: false }),
  "<p>Hello</p>\n<p>World</p>"
);

// hard-wrap rejoin + dehyphenation
assert.strictEqual(
  context.textToParagraphsHTML("We must co-\noperate\nnow.", { rejoinLines: true, smartQuotes: false }),
  "<p>We must cooperate now.</p>"
);

// smart quotes
assert.strictEqual(
  context.textToParagraphsHTML('"Hi," she said.', { rejoinLines: false, smartQuotes: true }),
  "<p>“Hi,” she said.</p>"
);

// tidyPlainText: visible cleanup used by the Tidy Text button / paste handler
assert.strictEqual(
  context.tidyPlainText("  line one  \n\n\n\nline two\n", { rejoinLines: false, smartQuotes: false }),
  "line one\n\nline two"
);

// spirograph: deterministic per seed, varies across seeds, stays within its target radius
const pointsA = context.generateSpirograph("cover-seed-1", 200);
const pointsB = context.generateSpirograph("cover-seed-1", 200);
const pointsC = context.generateSpirograph("cover-seed-2", 200);
assert.deepStrictEqual(pointsA, pointsB);
assert.notDeepStrictEqual(pointsA, pointsC);

const pathD = context.spirographPathD(pointsA, 100, 500, 500);
assert.ok(pathD.startsWith("M"), "path should start with a moveto");
assert.ok(pathD.includes("L"), "path should include lineto segments");
for (const [, xs, ys] of pathD.matchAll(/[ML](-?[\d.]+),(-?[\d.]+)/g)) {
  const dist = Math.hypot(Number(xs) - 500, Number(ys) - 500);
  assert.ok(dist <= 100.5, `point (${xs},${ys}) escaped the target radius`);
}

// zip writer round-trips through a real unzip binary
const enc = new TextEncoder();
const files = [
  { name: "mimetype", data: enc.encode("application/epub+zip") },
  { name: "OEBPS/content.opf", data: enc.encode("<package/>") },
];
const zipBytes = context.buildZip(files);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "txt2epub-test-"));
const zipPath = path.join(tmp, "test.epub");
fs.writeFileSync(zipPath, zipBytes);

execFileSync("unzip", ["-t", zipPath], { stdio: "pipe" });
const mimetypeOut = execFileSync("unzip", ["-p", zipPath, "mimetype"]).toString();
assert.strictEqual(mimetypeOut, "application/epub+zip");

fs.rmSync(tmp, { recursive: true, force: true });

console.log("OK: all app.js self-checks passed");
