import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const outDir = path.join(root, "public", "data", "releases");
const PAGE_SIZE = 15;

// Load TS modules via Node strip-types / dynamic eval fallback
const loadReleases = async () => {
  const histSrc = fs.readFileSync(path.join(root, "lib", "release-history.ts"), "utf8");
  const notesSrc = fs.readFileSync(path.join(root, "lib", "release-notes.ts"), "utf8");

  const histJs = histSrc
    .split(/\r?\n/)
    .filter((line) => !line.trimStart().startsWith("import ") && !line.trimStart().startsWith("export type "))
    .join("\n")
    .replace(/export const HISTORICAL_RELEASES\s*:\s*[^=]+=/, "return ");
  const HISTORICAL_RELEASES = new Function(histJs)();

  const notesJs = notesSrc
    .split(/\r?\n/)
    .filter((line) => !line.trimStart().startsWith("import ") && !line.trimStart().startsWith("export type "))
    .join("\n")
    .replace(/export const RELEASES\s*:\s*[^=]+=/, "return ");
  const RELEASES = new Function("HISTORICAL_RELEASES", notesJs)(HISTORICAL_RELEASES);
  return RELEASES;
};

const releases = await loadReleases();
if (!Array.isArray(releases) || releases.length === 0) {
  throw new Error("No releases parsed from lib/release-notes.ts");
}

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const [latest, ...history] = releases;
fs.writeFileSync(path.join(outDir, "latest.json"), JSON.stringify(latest), "utf8");

const totalPages = Math.max(1, Math.ceil(history.length / PAGE_SIZE));
const pages = [];
for (let i = 0; i < totalPages; i += 1) {
  const chunk = history.slice(i * PAGE_SIZE, (i + 1) * PAGE_SIZE);
  const pageNum = i + 1;
  const file = `page-${pageNum}.json`;
  fs.writeFileSync(path.join(outDir, file), JSON.stringify(chunk), "utf8");
  pages.push({
    page: pageNum,
    file,
    count: chunk.length,
    fromVersion: chunk[0]?.version || "",
    toVersion: chunk[chunk.length - 1]?.version || "",
  });
}

const index = {
  latestVersion: latest?.version || "",
  latestDate: latest?.date || "",
  totalReleases: releases.length,
  historyCount: history.length,
  pageSize: PAGE_SIZE,
  totalPages,
  pages,
};
fs.writeFileSync(path.join(outDir, "index.json"), JSON.stringify(index), "utf8");

const latestKb = (fs.statSync(path.join(outDir, "latest.json")).size / 1024).toFixed(1);
const idxKb = (fs.statSync(path.join(outDir, "index.json")).size / 1024).toFixed(1);
console.log(`Split ${releases.length} releases -> latest.json (${latestKb} KB), index.json (${idxKb} KB), ${totalPages} pages`);
