/**
 * HEIKA STORE 路由模型
 *
 * 商城首页是商城范围内唯一显示黑卡全局底栏的页面；
 * 商品详情、分类、搜索、我的商城及其子页全部是独立二级页，
 * 由这里统一生成/解析地址，避免每个页面各自拼 URL 导致返回层级错乱。
 */

export type StoreRoute =
  | { view: "home" }
  | { view: "product"; id: string; from?: "chat"; peer?: string }
  | { view: "category"; slug: string }
  | { view: "search"; q: string }
  | { view: "me" }
  | { view: "owned" }
  | { view: "orders" }
  | { view: "order"; id: string }
  | { view: "recharges" }
  | { view: "favorites" }
  | { view: "wallet" }
  | { view: "creator" }
  | { view: "recharge"; need?: number; returnTo?: string };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,60}$/i;

/** 二级页返回的上一级；home 没有上一级。 */
export function storeParent(route: StoreRoute): StoreRoute | null {
  switch (route.view) {
    case "home":
      return null;
    case "product":
    case "category":
    case "search":
      return { view: "home" };
    case "order":
      return { view: "orders" };
    case "me":
      return { view: "home" };
    default:
      return { view: "me" };
  }
}

/** 是否属于需要隐藏全局底栏的商城深层页面。 */
export function isStoreDeep(route: StoreRoute): boolean {
  return route.view !== "home";
}

/** 生成标准地址。商品地址保持 /store/<id>，与官方分享链接完全一致。 */
export function storeRoutePath(route: StoreRoute): string {
  switch (route.view) {
    case "home":
      return "/store";
    case "product": {
      const params = new URLSearchParams();
      if (route.from === "chat") {
        params.set("from", "chat");
        if (route.peer) params.set("peer", route.peer);
      }
      const query = params.toString();
      return `/store/${route.id}${query ? `?${query}` : ""}`;
    }
    case "category":
      return `/store/c/${encodeURIComponent(route.slug)}`;
    case "order":
      return `/store/order/${route.id}`;
    case "search":
      return `/store/search${route.q ? `?q=${encodeURIComponent(route.q)}` : ""}`;
    case "recharge": {
      const params = new URLSearchParams();
      if (route.need) params.set("need", String(route.need));
      if (route.returnTo) params.set("return", route.returnTo);
      const query = params.toString();
      return `/store/recharge${query ? `?${query}` : ""}`;
    }
    default:
      return `/store/${route.view}`;
  }
}

/** 从地址解析商城路由；不是商城地址时返回 null。 */
export function parseStoreRoute(pathname: string, search = ""): StoreRoute | null {
  if (pathname !== "/store" && !pathname.startsWith("/store/")) return null;
  const params = new URLSearchParams(search);
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length <= 1) return { view: "home" };

  const head = parts[1];
  if (head === "p" && parts[2] && UUID_RE.test(parts[2])) {
    const from = params.get("from") === "chat" ? "chat" : undefined;
    const peer = params.get("peer") || "";
    return { view: "product", id: parts[2].toLowerCase(), ...(from ? { from } : {}), ...(peer ? { peer } : {}) };
  }
  // 兼容历史深链 /store/<uuid>
  if (UUID_RE.test(head)) {
    return { view: "product", id: head.toLowerCase() };
  }
  if (head === "c" && parts[2] && SLUG_RE.test(parts[2])) {
    return { view: "category", slug: parts[2].toLowerCase() };
  }
  if (head === "search") {
    return { view: "search", q: (params.get("q") || "").slice(0, 40) };
  }
  if (head === "order" && parts[2] && UUID_RE.test(parts[2])) {
    return { view: "order", id: parts[2].toLowerCase() };
  }
  if (head === "recharge") {
    const need = Number(params.get("need")) || 0;
    const rawReturn = (params.get("return") || "").slice(0, 200);
    // 只接受站内商城路径，拒绝 javascript:、外部域名等跳转目标。
    const returnTo = /^\/store\/[0-9a-f-]{36}(\?[^\s]*)?$/i.test(rawReturn) ? rawReturn : "";
    return { view: "recharge", ...(need > 0 ? { need } : {}), ...(returnTo ? { returnTo } : {}) };
  }
  if (["me", "owned", "orders", "recharges", "favorites", "wallet", "creator"].includes(head)) {
    return { view: head as "me" | "owned" | "orders" | "recharges" | "favorites" | "wallet" | "creator" };
  }
  // 未知商城子路径：留在商城并提示不可访问，不回退首页静默改地址。
  return { view: "product", id: "" };
}
