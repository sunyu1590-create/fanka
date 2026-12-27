import { createHash } from "crypto";
import fs from "fs/promises";
import path from "path";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type ManifestItem = {
  path: string;
  group: string;
  size: number;
  hash: string;
};

type ManifestPayload = {
  version: string;
  totalFiles: number;
  totalBytes: number;
  generatedAt: string;
  items: ManifestItem[];
};

type ManifestCache = {
  payload: ManifestPayload;
  etag: string;
  expiresAt: number;
};

const CACHE_TTL_MS = 5 * 60 * 1000;
const CACHE_CONTROL = "public, max-age=300, stale-while-revalidate=3600";
const EXPLORE_DIR = path.join(process.cwd(), "public", "images", "explore");

const globalCacheHost = globalThis as typeof globalThis & {
  __heikaExploreAssetManifestCache?: ManifestCache;
  __heikaExploreAssetManifestPromise?: Promise<ManifestCache>;
};

async function collectFiles(dir: string, out: string[]): Promise<void> {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await collectFiles(fullPath, out);
    } else if (entry.isFile()) {
      out.push(fullPath);
    }
  }
}

async function buildManifest(): Promise<ManifestCache> {
  const filePaths: string[] = [];
  await collectFiles(EXPLORE_DIR, filePaths);
  filePaths.sort((a, b) => a.localeCompare(b));

  const items: ManifestItem[] = [];
  let totalBytes = 0;

  for (const fullPath of filePaths) {
    const rel = path.relative(EXPLORE_DIR, fullPath).split(path.sep).join("/");
    if (!rel || rel.startsWith("..")) continue;
    const [buf, stat] = await Promise.all([fs.readFile(fullPath), fs.stat(fullPath)]);
    const hash = createHash("sha256").update(buf).digest("hex").slice(0, 12);
    const slashIdx = rel.indexOf("/");
    const group = slashIdx >= 0 ? rel.slice(0, slashIdx) : "root";
    const size = stat.size;
    totalBytes += size;
    items.push({
      path: `/images/explore/${rel}`,
      group,
      size,
      hash,
    });
  }

  items.sort((a, b) => a.path.localeCompare(b.path));
  const versionHash = createHash("sha256");
  for (const item of items) {
    versionHash.update(`${item.path}:${item.hash}:${item.size}\n`);
  }
  const version = versionHash.digest("hex").slice(0, 16);
  const etag = `"${version}"`;
  const payload: ManifestPayload = {
    version,
    totalFiles: items.length,
    totalBytes,
    generatedAt: new Date().toISOString(),
    items,
  };

  return {
    payload,
    etag,
    expiresAt: Date.now() + CACHE_TTL_MS,
  };
}

async function getManifest(): Promise<ManifestCache> {
  const cached = globalCacheHost.__heikaExploreAssetManifestCache;
  if (cached && cached.expiresAt > Date.now()) {
    return cached;
  }
  if (!globalCacheHost.__heikaExploreAssetManifestPromise) {
    globalCacheHost.__heikaExploreAssetManifestPromise = buildManifest()
      .then((fresh) => {
        globalCacheHost.__heikaExploreAssetManifestCache = fresh;
        return fresh;
      })
      .finally(() => {
        globalCacheHost.__heikaExploreAssetManifestPromise = undefined;
      });
  }
  return globalCacheHost.__heikaExploreAssetManifestPromise;
}

function etagMatches(headerValue: string | null, etag: string): boolean {
  if (!headerValue) return false;
  const bare = etag.replace(/^W\//, "").replace(/^"|"$/g, "");
  return headerValue
    .split(",")
    .map((part) => part.trim())
    .some((token) => {
      if (token === "*") return true;
      const clean = token.replace(/^W\//, "").replace(/^"|"$/g, "");
      return clean === bare;
    });
}

export async function GET(req: NextRequest) {
  const manifest = await getManifest();
  const headers = {
    "Cache-Control": CACHE_CONTROL,
    ETag: manifest.etag,
  };

  if (etagMatches(req.headers.get("if-none-match"), manifest.etag)) {
    return new NextResponse(null, { status: 304, headers });
  }

  return NextResponse.json(manifest.payload, { status: 200, headers });
}
