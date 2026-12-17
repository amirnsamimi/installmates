import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
const files = [
  "index.html",
  "app.js",
  "calendar.js",
  "style.css",
  "Vazirmatn.woff2",
  "manifest.webmanifest",
  "icon192.png",
  "icon512.png",
  "sw.js",
];
const hash = createHash("sha256");
for (const name of files) {
  const bytes = await readFile("public/" + name);
  hash.update(bytes);
  if (name.endsWith(".js"))
    execFileSync(process.execPath, ["--check", "public/" + name]);
}
for (const file of ["api/ledger.js", "core/db.mjs"])
  execFileSync(process.execPath, ["--check", file]);
await mkdir("dist", { recursive: true });
await cp("public", "dist", { recursive: true });
const sw = await readFile("public/sw.js", "utf8");
await writeFile(
  "dist/sw.js",
  sw.replace(
    "ghest-shell-v2",
    "ghest-shell-" + hash.digest("hex").slice(0, 12),
  ),
);
console.log("Build complete: 9 PWA assets in dist/; API syntax checked.");
