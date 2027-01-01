/**
 * HEIKA Unified Navigation Token & Parent-Child Hierarchy
 *
 * Design pillars (inspired by Ionic IonBackButton defaultHref + Android "Up vs Back"):
 * 1. Every route family has a canonical parent in NAV_PARENTS (no referrer guesswork).
 * 2. In-app back button ("Up") ALWAYS consumes the top LIFO overlay layer first,
 *    then climbs to the true parent (explicit `?from=` token -> cycle-free parent edge -> NAV_PARENTS).
 * 3. Returning never uses `router.push(prev)` (which caused A -> B -> A history loops).
 *    Instead it calls `history.back()` ONLY when the immediately preceding entry is verified
 *    to be that parent; otherwise it calls `router.replace(parent)`.
 * 4. Direction tokens (`push | pop | tab | zoom | zoom-out`) drive GPU View Transitions
 *    and Motion page entrances uniformly across Web routes and single-URL tabs.
 */

export type NavDirection = "push" | "pop" | "tab" | "zoom" | "zoom-out";

export const NAV_DIR_ATTR = "data-nav-dir";

const PARENT_EDGES_KEY = "heika-parent-edges-v1";
const ONE_SHOT_DIR_KEY = "heika-nav-dir-once-v1";
const RESTORE_SCROLL_KEY = "heika-nav-restore-scroll-v1";
const MAX_EDGE_ENTRIES = 48;

export type ParentEdge = {
  parent: string;
  scrollY: number;
  ts: number;
  viaPush?: boolean;
};

/** Canonical structural parent map (path-prefix checked from longest to shortest). */
const EXACT_PARENTS: Record<string, string> = {
  "/videos": "/?tab=discover",
  "/atlas": "/?mine=explore",
  "/explore": "/?mine=explore",
  "/creator": "/?tab=mine",
  "/benefits": "/?tab=mine",
  "/support": "/?tab=mine",
  "/topics": "/?tab=discover",
  "/series": "/?tab=discover",
  "/apps": "/",
  "/apps/discover": "/apps",
  "/apps/acquisitions": "/apps",
  "/apps/developer": "/apps",
  "/apps/developer/publish": "/apps/developer",
};

const PREFIX_PARENTS: Array<[string, string]> = [
  ["/explore/", "/?mine=explore"],
  ["/apps/developer/", "/apps/developer"],
  ["/apps/stories/", "/apps"],
  ["/apps/", "/apps"],
  ["/topics/", "/topics"],
  ["/series/", "/series"],
  ["/p/", "/?tab=discover"],
];

/** Friendly shorthand tokens accepted in `?from=` query strings. */
const FROM_ALIASES: Record<string, string> = {
  today: "/?tab=today",
  home: "/?tab=today",
  discover: "/?tab=discover",
  mine: "/?tab=mine",
  settings: "/?tab=settings",
  messages: "/?tab=messages",
  notifications: "/?tab=notifications",
  explore: "/?mine=explore",
  "exploration-center": "/?mine=explore",
  atlas: "/atlas",
  creator: "/creator",
  topics: "/topics",
  series: "/series",
  apps: "/apps",
  search: "/?tab=discover",
  topic: "/?tab=discover",
};

export function splitPathAndQuery(raw: string): { pathname: string; search: string; clean: string } {
  const trimmed = (raw || "").trim();
  const hashIdx = trimmed.indexOf("#");
  const noHash = hashIdx >= 0 ? trimmed.slice(0, hashIdx) : trimmed;
  if (!noHash) return { pathname: "/", search: "", clean: "/" };
  const qIdx = noHash.indexOf("?");
  if (qIdx < 0) return { pathname: noHash, search: "", clean: noHash };
  const pathname = noHash.slice(0, qIdx) || "/";
  const search = noHash.slice(qIdx);
  return { pathname, search, clean: `${pathname}${search}` };
}

/** Reject open-redirects, protocol-relative URLs, control chars, and overly long strings. */
export function sanitizeInternalHref(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 320) return null;
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return null;
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) return null;
  const { clean } = splitPathAndQuery(trimmed);
  return clean.startsWith("/") && !clean.startsWith("//") ? clean : null;
}

/** Strip `?from=` from a parent URL to keep query strings compact and prevent nested recursion. */
export function stripFromParam(raw: string): string {
  const safe = sanitizeInternalHref(raw);
  if (!safe) return "/";
  const { pathname, search } = splitPathAndQuery(safe);
  if (!search) return pathname;
  const params = new URLSearchParams(search.slice(1));
  params.delete("from");
  const qs = params.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}

export function getCanonicalParent(pathname: string): string {
  const cleanPath = splitPathAndQuery(pathname || "/").pathname;
  if (EXACT_PARENTS[cleanPath]) return EXACT_PARENTS[cleanPath];
  for (const [prefix, parent] of PREFIX_PARENTS) {
    if (cleanPath.startsWith(prefix)) return parent;
  }
  return "/";
}

export function resolveFromParam(
  rawFrom: string | null | undefined,
  currentPathname: string,
  fallback?: string,
): string {
  const resolvedFallback = fallback || getCanonicalParent(currentPathname);
  if (typeof rawFrom !== "string" || !rawFrom.trim()) return resolvedFallback;
  const trimmed = rawFrom.trim();
  const alias = FROM_ALIASES[trimmed.toLowerCase()];
  if (alias) {
    const aliasPath = splitPathAndQuery(alias).pathname;
    if (aliasPath !== currentPathname || splitPathAndQuery(alias).search !== "") return alias;
  }
  const safe = sanitizeInternalHref(trimmed);
  if (!safe) return resolvedFallback;
  const { pathname } = splitPathAndQuery(safe);
  if (pathname === currentPathname) return resolvedFallback;
  return stripFromParam(safe);
}

/** Build a child route URL carrying a clean single-level `?from=<parent>` token. */
export function buildChildHref(targetHref: string, fromHref?: string | null): string {
  const safeTarget = sanitizeInternalHref(targetHref);
  if (!safeTarget) return targetHref;
  const { pathname: targetPath, search: targetSearch } = splitPathAndQuery(safeTarget);
  const rawFrom = fromHref ?? (typeof window !== "undefined" ? `${window.location.pathname}${window.location.search}` : "");
  const cleanFrom = rawFrom ? stripFromParam(rawFrom) : "";
  const { pathname: fromPath } = splitPathAndQuery(cleanFrom);
  // Avoid pointing a page back to itself
  if (!cleanFrom || fromPath === targetPath) return safeTarget;
  // Don't double-write an existing explicit ?from=
  const params = new URLSearchParams(targetSearch ? targetSearch.slice(1) : "");
  if (!params.has("from")) {
    params.set("from", cleanFrom);
  }
  const qs = params.toString();
  return qs ? `${targetPath}?${qs}` : targetPath;
}

function readParentEdges(): Record<string, ParentEdge> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.sessionStorage.getItem(PARENT_EDGES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, ParentEdge>)
      : {};
  } catch {
    return {};
  }
}

function writeParentEdges(edges: Record<string, ParentEdge>): void {
  if (typeof window === "undefined") return;
  try {
    const entries = Object.entries(edges).sort((a, b) => (b[1]?.ts || 0) - (a[1]?.ts || 0));
    const trimmed = Object.fromEntries(entries.slice(0, MAX_EDGE_ENTRIES));
    window.sessionStorage.setItem(PARENT_EDGES_KEY, JSON.stringify(trimmed));
  } catch {
    /* ignore storage quota errors */
  }
}

function isAncestorInEdges(edges: Record<string, ParentEdge>, startPath: string, candidatePath: string): boolean {
  let cursor = startPath;
  const visited = new Set<string>();
  for (let i = 0; i < 16; i += 1) {
    if (visited.has(cursor)) return false;
    visited.add(cursor);
    const edge = edges[cursor];
    if (!edge?.parent) return false;
    const parentPath = splitPathAndQuery(edge.parent).pathname;
    if (parentPath === candidatePath) return true;
    cursor = parentPath;
  }
  return false;
}

/**
 * Record a parent -> child navigation edge with cycle prevention.
 * If the target page is already an ancestor of `from`, we DO NOT overwrite its parent
 * (so Explore -> Room -> Pet -> Room keeps Room's parent as Explore, never Pet!).
 */
export function recordParentEdge(
  targetHref: string,
  fromHref: string,
  scrollY = 0,
  viaPush = true,
): void {
  if (typeof window === "undefined") return;
  const targetPath = splitPathAndQuery(targetHref).pathname;
  const safeFrom = stripFromParam(fromHref);
  const fromPath = splitPathAndQuery(safeFrom).pathname;
  if (!targetPath || !safeFrom || targetPath === fromPath) return;

  const edges = readParentEdges();
  // Cycle prevention: returning to an existing ancestor keeps that ancestor's own parent.
  if (isAncestorInEdges(edges, fromPath, targetPath)) return;
  // Special rule: returning to canonical hub `/` or `/?mine=explore` resets downward edges.
  if (targetPath === "/" && safeFrom.startsWith("/explore")) return;

  edges[targetPath] = {
    parent: safeFrom,
    scrollY: Number.isFinite(scrollY) && scrollY > 0 ? Math.round(scrollY) : 0,
    ts: Date.now(),
    viaPush,
  };
  writeParentEdges(edges);
}

export function getRecordedParentEdge(pathname: string): ParentEdge | null {
  const cleanPath = splitPathAndQuery(pathname).pathname;
  const edge = readParentEdges()[cleanPath];
  if (!edge || typeof edge.parent !== "string") return null;
  const safe = sanitizeInternalHref(edge.parent);
  if (!safe) return null;
  return { ...edge, parent: safe };
}

export function clearParentEdge(pathname: string): void {
  if (typeof window === "undefined") return;
  const cleanPath = splitPathAndQuery(pathname).pathname;
  const edges = readParentEdges();
  if (!(cleanPath in edges)) return;
  delete edges[cleanPath];
  writeParentEdges(edges);
}

export function resolveParentHref(options: {
  currentPathname: string;
  search?: string;
  explicitFrom?: string | null;
  fallback?: string;
}): { parent: string; scrollY: number; fromEdge: boolean; viaPush: boolean } {
  const { currentPathname, search = "", explicitFrom, fallback } = options;
  const canonicalFallback = fallback || getCanonicalParent(currentPathname);
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const queryFrom = explicitFrom ?? params.get("from");
  const edge = getRecordedParentEdge(currentPathname);

  if (queryFrom && queryFrom.trim()) {
    const resolved = resolveFromParam(queryFrom, currentPathname, canonicalFallback);
    const resolvedPath = splitPathAndQuery(resolved).pathname;
    const edges = readParentEdges();
    // Cycle guard: if `?from=` points to a child/descendant of the current page
    // (e.g. Explore -> Room -> Pet -> Link to /explore/room?from=/explore/pet),
    // ignore the cyclic `?from=` and honor this page's existing true parent edge.
    if (isAncestorInEdges(edges, resolvedPath, currentPathname)) {
      if (edge && splitPathAndQuery(edge.parent).pathname !== currentPathname) {
        return { parent: edge.parent, scrollY: edge.scrollY, fromEdge: true, viaPush: false };
      }
      return { parent: canonicalFallback, scrollY: 0, fromEdge: false, viaPush: false };
    }
    const matchingEdgeScroll =
      edge && splitPathAndQuery(edge.parent).clean === splitPathAndQuery(resolved).clean
        ? edge.scrollY
        : 0;
    const matchingViaPush = Boolean(
      edge && splitPathAndQuery(edge.parent).clean === splitPathAndQuery(resolved).clean && edge.viaPush,
    );
    return { parent: resolved, scrollY: matchingEdgeScroll, fromEdge: Boolean(edge), viaPush: matchingViaPush };
  }

  if (edge) {
    const edgePath = splitPathAndQuery(edge.parent).pathname;
    if (edgePath !== currentPathname) {
      return { parent: edge.parent, scrollY: edge.scrollY, fromEdge: true, viaPush: Boolean(edge.viaPush) };
    }
  }

  return { parent: canonicalFallback, scrollY: 0, fromEdge: false, viaPush: false };
}

/** Scroll restoration token for returning to a parent route. */
export function setPendingRestoreScroll(url: string, scrollY: number): void {
  if (typeof window === "undefined" || !(scrollY > 0)) return;
  try {
    const clean = splitPathAndQuery(url).clean;
    window.sessionStorage.setItem(RESTORE_SCROLL_KEY, JSON.stringify({ url: clean, scrollY: Math.round(scrollY), ts: Date.now() }));
  } catch {
    /* ignore */
  }
}

export function consumePendingRestoreScroll(url: string): number | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(RESTORE_SCROLL_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { url?: string; scrollY?: number; ts?: number };
    const cur = splitPathAndQuery(url);
    const target = splitPathAndQuery(parsed.url || "");
    const fresh = !parsed.ts || Date.now() - parsed.ts < 15000;
    if (!fresh) {
      window.sessionStorage.removeItem(RESTORE_SCROLL_KEY);
      return null;
    }
    if ((target.clean === cur.clean || (target.pathname === "/" && cur.pathname === "/" && target.search === cur.search)) &&
      typeof parsed.scrollY === "number" && parsed.scrollY > 0) {
      window.sessionStorage.removeItem(RESTORE_SCROLL_KEY);
      return parsed.scrollY;
    }
  } catch {
    /* ignore */
  }
  return null;
}

/** Direction token management for View Transitions & Motion page entrances. */
let dirClearTimer: number | null = null;

export function setNavDirection(dir: NavDirection, ttlMs = 560): void {
  if (typeof document === "undefined") return;
  document.documentElement.setAttribute(NAV_DIR_ATTR, dir);
  if (dirClearTimer !== null) window.clearTimeout(dirClearTimer);
  dirClearTimer = window.setTimeout(() => {
    dirClearTimer = null;
    document.documentElement.removeAttribute(NAV_DIR_ATTR);
  }, ttlMs);
}

export function setOneShotNavDirection(dir: NavDirection): void {
  setNavDirection(dir);
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(ONE_SHOT_DIR_KEY, JSON.stringify({ dir, ts: Date.now() }));
  } catch {
    /* ignore */
  }
}

export function consumeOneShotNavDirection(defaultDir: NavDirection = "push"): NavDirection {
  if (typeof window === "undefined") return defaultDir;
  try {
    const raw = window.sessionStorage.getItem(ONE_SHOT_DIR_KEY);
    if (!raw) return defaultDir;
    window.sessionStorage.removeItem(ONE_SHOT_DIR_KEY);
    const parsed = JSON.parse(raw) as { dir?: string; ts?: number };
    if (parsed.ts && Date.now() - parsed.ts > 4000) return defaultDir;
    if (parsed.dir === "push" || parsed.dir === "pop" || parsed.dir === "tab" || parsed.dir === "zoom" || parsed.dir === "zoom-out") {
      return parsed.dir;
    }
  } catch {
    /* ignore */
  }
  return defaultDir;
}

/**
 * Global LIFO Back-Layer Stack (modals, drawers, fullscreen viewers, landscape game modes,
 * Explore drawers, comment sheets). Shared across web UI and Android `system.back`.
 */
type BackLayerHandler = () => boolean;
const backLayerStack: BackLayerHandler[] = [];

export function registerBackLayer(handler: BackLayerHandler): () => void {
  backLayerStack.push(handler);
  return () => {
    const idx = backLayerStack.lastIndexOf(handler);
    if (idx !== -1) backLayerStack.splice(idx, 1);
  };
}

export function runTopBackLayer(): boolean {
  for (let i = backLayerStack.length - 1; i >= 0; i -= 1) {
    try {
      if (backLayerStack[i]()) return true;
    } catch {
      /* ignore faulty handler */
    }
  }
  return false;
}
