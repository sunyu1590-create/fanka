"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft, ArrowUpRight, BadgeCheck, ChevronRight, CircleAlert,
  Download, FileText, Heart, Info, Loader2, Package, Plus,
  Search, Share2, ShieldCheck, ShoppingBag, Sparkles, Wallet, X,
} from "lucide-react";
import { cloudFetch } from "@/lib/cloud";
import { MarkdownContent } from "@/components/MarkdownContent";
import SharePanel, { type SharePayload } from "@/components/SharePanel";
import { promptInApp } from "@/lib/in-app-dialog";
import { storeParent, storeRoutePath, type StoreRoute } from "@/lib/store-route";

/* ------------------------------------------------------------------ */
/* 类型                                                                */
/* ------------------------------------------------------------------ */

type Product = {
  id: string; creatorId: string; categoryId: string | null; title: string;
  summary: string | null; description: string | null; coverUrl: string | null;
  kind: string; pricePoints: number; comparePoints: number | null;
  deliveryType: string; status: string; featured: boolean; stock: number | null;
  purchaseLimit: number; version: number; license: string | null;
  afterSales: string | null; updateNotes: string | null; externalUrl: string | null;
  preview: { text: string | null; images: string[] };
  fileCount: number; createdAt: string; publishedAt: string | null;
};
type Category = { id: string; slug: string; name: string; description?: string | null; sort: number };
type Settings = {
  mode: string; realFundsEnabled: boolean; pointsPerYuan: number;
  minRechargeCents: number; maxRechargeCents: number; settlementDays?: number;
};
type WalletData = {
  paid: number; gift: number; total: number; paidValueCents: number; giftValueCents: number; pointsPerYuan: number;
  ledger: Array<{ id: number; bucket: string; delta: number; balanceAfter: number; kind: string; note: string | null; createdAt: string }>;
};
type Order = {
  id: string; orderNo: string; status: string; totalPoints: number; createdAt: string;
  items: Array<{ id: string; productId: string; title: string; pricePoints: number; quantity: number; deliveryStatus: string | null }>;
};
type Entitlement = {
  id: string; productId: string; grantedAt: string;
  product: { id: string; title: string; coverUrl: string | null; kind: string; deliveryType: string; content: string | null } | null;
  files: Array<{ name: string; size: number; mime: string; url: string | null }>;
};
type Recharge = {
  id: string; order_no: string; amount_cents: number; points: number; status: string;
  created_at: string; expires_at: string | null; external_txn_id: string | null; review_note: string | null; channel_id?: string;
};
type Channel = {
  id: string; name: string; kind: string; qrUrl: string | null; account_info: string | null;
  instructions: string | null; min_cents: number; max_cents: number; version: number;
};
type DetailData = {
  product: Product;
  creator: { id: string; nickname: string; avatarUrl: string | null; official: boolean } | null;
  category: Category | null;
  owned: boolean;
  entitlement: { id: string; download_count: number } | null;
  favorited: boolean;
  files: Array<{ name: string; size: number; mime: string }>;
  content: string | null;
  related: Product[];
  settings: Settings;
};
type CreatorData = {
  creator: { user_id: string; display_name: string | null; status: string; bio: string | null };
  products: Product[]; sales: number;
  earnings: { pending: number; available: number; frozen: number; paid: number; refunded: number };
  withdrawals: Array<{ id: string; withdrawal_no: string; points: number; net_points: number; cny_cents: number; status: string; created_at: string }>;
  accounts: Array<{ id: string; kind: string; account_name: string; account_masked: string }>;
  settings: { pointsPerYuan: number; minWithdrawPoints: number; platformFeeBps: number; settlementDays: number; realFundsEnabled: boolean; mode: string };
};

const KIND_LABEL: Record<string, string> = { digital: "数字资源", tool: "工具", membership: "会员", free: "免费", third_party: "第三方" };
const ORDER_STATUS: Record<string, string> = { pending: "待支付", paid: "已支付", delivering: "交付中", delivered: "已交付", delivery_failed: "交付失败", canceled: "已取消", refunding: "退款中", refunded: "已退款" };
const RECHARGE_STATUS: Record<string, string> = { pending_payment: "待付款", submitted: "待核实", need_more: "需补充材料", approved: "已入账", rejected: "已拒绝", canceled: "已取消", expired: "已过期", amount_mismatch: "金额不符", refund_pending: "待退款", refunded: "已退款" };
const PRODUCT_STATUS: Record<string, string> = { draft: "草稿", pending: "审核中", on_sale: "在售", rejected: "已驳回", off_sale: "已下架", banned: "已封禁" };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const yuan = (cents: number) => (cents / 100).toFixed(2);
function sizeText(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1048576).toFixed(1)} MB`;
}
function dateText(value: string | null | undefined) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

async function api<T>(path: string, body?: unknown, method?: "GET" | "POST"): Promise<T> {
  const response = await cloudFetch(path, {
    method: method || (body ? "POST" : "GET"),
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error((result as { error?: string } | null)?.error || "请求失败，请稍后重试");
  return (result as { data: T }).data;
}

/* ------------------------------------------------------------------ */
/* 通用小部件                                                          */
/* ------------------------------------------------------------------ */

function ProductCard({ product, categoryName, onOpen }: { product: Product; categoryName?: string; onOpen: () => void }) {
  const cover = product.coverUrl?.trim() || "";
  const summary = product.summary?.trim() || "";
  return (
    <button type="button" className={`store-card${cover ? " has-cover" : " text-only"}`} onClick={onOpen}>
      {cover && (
        <span className="store-card-media">
          <img src={cover} alt="" loading="lazy" />
        </span>
      )}
      <span className="store-card-body">
        <span className="store-card-kicker">
          {categoryName || KIND_LABEL[product.kind] || "资源"}
          {product.featured && <i>精选</i>}
        </span>
        <strong>{product.title}</strong>
        {summary && <small>{summary}</small>}
        <span className="store-card-price">
          {product.pricePoints > 0
            ? <><b>{product.pricePoints.toLocaleString("zh-CN")}</b> 积分</>
            : <em>免费</em>}
          {product.stock === 0 && <i>已售罄</i>}
          <ArrowUpRight size={13} aria-hidden="true" />
        </span>
      </span>
    </button>
  );
}

function StoreSubHeader({ title, onBack, actions }: { title: string; onBack: () => void; actions?: ReactNode }) {
  return (
    <header className="store-subheader">
      <button type="button" className="store-back" aria-label="返回上一页" onClick={onBack}>
        <ArrowLeft size={20} />
      </button>
      <strong>{title}</strong>
      <div className="store-subheader-actions">{actions}</div>
    </header>
  );
}

function EmptyState({ icon, title, note, action }: { icon: ReactNode; title: string; note?: string; action?: ReactNode }) {
  return (
    <div className="store-empty">
      {icon}
      <strong>{title}</strong>
      {note && <span>{note}</span>}
      {action}
    </div>
  );
}

function StatusPill({ status, map }: { status: string; map: Record<string, string> }) {
  return <em className={`store-status status-${status}`}>{map[status] || status}</em>;
}

/* ------------------------------------------------------------------ */
/* 主组件                                                              */
/* ------------------------------------------------------------------ */

export default function StorePage({ accountId, route, onRouteChange, onBackToOrigin, onLogin, onNotice }: {
  accountId: string | null;
  route: StoreRoute;
  onRouteChange: (route: StoreRoute, options?: { replace?: boolean; keepScroll?: boolean }) => void;
  onBackToOrigin: (origin: { tab: "messages" | "discover"; peerId?: string } | null) => void;
  onLogin: () => void;
  onNotice: (message: string) => void;
}) {
  const notify = useCallback((message: string) => onNotice(message), [onNotice]);
  const go = useCallback((next: StoreRoute, options?: { replace?: boolean; keepScroll?: boolean }) => onRouteChange(next, options), [onRouteChange]);

  /* -------- 首页 -------- */
  const [settings, setSettings] = useState<Settings | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [featured, setFeatured] = useState<Product[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [homeCategory, setHomeCategory] = useState("all");
  const [sort, setSort] = useState("featured");
  const [searchDraft, setSearchDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");

  /* -------- 商品详情 -------- */
  const [detail, setDetail] = useState<DetailData | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [wallet, setWallet] = useState<WalletData | null>(null);
  const [busy, setBusy] = useState(false);
  const purchaseKey = useRef<string | null>(null);

  /* -------- 个人 -------- */
  const [orders, setOrders] = useState<Order[]>([]);
  const [entitlements, setEntitlements] = useState<Entitlement[]>([]);
  const [recharges, setRecharges] = useState<Recharge[]>([]);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [favorites, setFavorites] = useState<Product[]>([]);
  const [personalLoading, setPersonalLoading] = useState(false);
  const [personalError, setPersonalError] = useState("");
  const [personalLoaded, setPersonalLoaded] = useState(false);

  /* -------- 充值 -------- */
  const [rechargeAmount, setRechargeAmount] = useState(10);
  const [customAmount, setCustomAmount] = useState("");
  const [channelId, setChannelId] = useState("");
  const [createdRecharge, setCreatedRecharge] = useState<Recharge | null>(null);
  const [txnId, setTxnId] = useState("");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [rechargeLoading, setRechargeLoading] = useState(false);
  const [rechargeError, setRechargeError] = useState("");
  const [rechargeLoaded, setRechargeLoaded] = useState(false);
  const proofRef = useRef<HTMLInputElement>(null);

  /* -------- 创作者 -------- */
  const [creator, setCreator] = useState<CreatorData | null>(null);
  const [creatorTab, setCreatorTab] = useState<"products" | "earnings" | "withdraw">("products");
  const [creatorBusy, setCreatorBusy] = useState(false);
  const [creatorError, setCreatorError] = useState("");
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [form, setForm] = useState({ title: "", summary: "", description: "", content: "", pricePoints: 0, kind: "digital", deliveryType: "text", categoryId: "", coverUrl: "", license: "", afterSales: "", updateNotes: "", stock: "", purchaseLimit: 1 });
  const [formFiles, setFormFiles] = useState<Array<{ name: string; size: number; mime: string; path: string }>>([]);
  const [withdrawPoints, setWithdrawPoints] = useState(0);
  const [payout, setPayout] = useState({ kind: "wechat", accountName: "", accountNo: "" });
  const coverRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  /* -------- 分享 -------- */
  const [shareOpen, setShareOpen] = useState(false);

  const categoryName = useMemo(() => new Map(categories.map((item) => [item.id, item.name])), [categories]);
  const pointsPerYuan = settings?.pointsPerYuan || wallet?.pointsPerYuan || 100;

  /* ------------------------------------------------------------------ */
  /* 数据加载                                                            */
  /* ------------------------------------------------------------------ */

  const loadHome = useCallback(async (nextPage = 1, append = false, override?: { category?: string; q?: string; sort?: string }) => {
    const cat = override?.category ?? homeCategory;
    const q = override?.q ?? "";
    const nextSort = override?.sort ?? sort;
    if (append) setLoadingMore(true); else setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ view: "home", page: String(nextPage), limit: "12", sort: nextSort });
      if (cat !== "all") params.set("category", cat);
      if (q) params.set("q", q);
      const data = await api<{ settings: Settings; categories: Category[]; featured: Product[]; products: { items: Product[]; total: number; page: number; hasMore: boolean }; wallet: WalletData | null }>(`/api/v1/store?${params.toString()}`);
      setSettings(data.settings);
      setCategories(data.categories);
      setFeatured(data.featured);
      setProducts((current) => append ? [...current, ...data.products.items] : data.products.items);
      setTotal(data.products.total);
      setHasMore(data.products.hasMore);
      setPage(data.products.page);
      if (data.wallet) setWallet(data.wallet);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "商城加载失败");
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, [homeCategory, sort]);

  const loadWallet = useCallback(async () => {
    if (!accountId) return;
    try {
      const data = await api<WalletData>("/api/v1/store?view=wallet");
      setWallet(data);
    } catch { /* 钱包加载失败不阻塞商品浏览 */ }
  }, [accountId]);

  const loadDetail = useCallback(async (id: string) => {
    if (!UUID_RE.test(id)) {
      setDetail(null);
      setDetailError("商品链接无效，可能是复制时被截断。");
      return;
    }
    setDetailLoading(true);
    setDetailError("");
    try {
      const data = await api<DetailData>(`/api/v1/store?view=product&id=${encodeURIComponent(id)}`);
      setDetail(data);
      setSettings(data.settings);
    } catch (cause) {
      setDetail(null);
      setDetailError(cause instanceof Error ? cause.message : "商品加载失败");
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const loadPersonal = useCallback(async () => {
    if (!accountId) { setPersonalLoaded(true); return; }
    setPersonalLoading(true);
    setPersonalError("");
    try {
      const [walletData, orderData, entitlementData, favoriteData, rechargeData] = await Promise.all([
        api<WalletData>("/api/v1/store?view=wallet"),
        api<{ items: Order[] }>("/api/v1/store?view=orders"),
        api<{ items: Entitlement[] }>("/api/v1/store?view=entitlements"),
        api<{ items: Array<{ product: Product | null }> }>("/api/v1/store?view=favorites"),
        api<{ items: Recharge[]; channels: Channel[]; settings: Settings }>("/api/v1/store?view=recharges"),
      ]);
      setWallet(walletData);
      setOrders(orderData.items);
      setEntitlements(entitlementData.items);
      setFavorites(favoriteData.items.map((row) => row.product).filter((row): row is Product => Boolean(row)));
      setRecharges(rechargeData.items);
      setChannels(rechargeData.channels);
      if (rechargeData.settings) setSettings(rechargeData.settings);
      setPersonalLoaded(true);
    } catch (cause) {
      setPersonalError(cause instanceof Error ? cause.message : "我的商城加载失败");
    } finally {
      setPersonalLoading(false);
    }
  }, [accountId]);

  const loadRechargePage = useCallback(async () => {
    if (!accountId) { setRechargeLoaded(true); return; }
    setRechargeLoading(true);
    setRechargeError("");
    try {
      const data = await api<{ items: Recharge[]; channels: Channel[]; settings: Settings }>("/api/v1/store?view=recharges");
      setRecharges(data.items);
      setChannels(data.channels);
      setSettings(data.settings);
      if (!channelId && data.channels.length) setChannelId(data.channels[0].id);
      setRechargeLoaded(true);
    } catch (cause) {
      setRechargeError(cause instanceof Error ? cause.message : "充值配置加载失败");
    } finally {
      setRechargeLoading(false);
    }
  }, [accountId, channelId]);

  const loadCreator = useCallback(async () => {
    if (!accountId) return;
    setCreatorBusy(true);
    setCreatorError("");
    try {
      const data = await api<CreatorData>("/api/v1/store?view=creator");
      setCreator(data);
    } catch (cause) {
      setCreatorError(cause instanceof Error ? cause.message : "创作者中心加载失败");
    } finally {
      setCreatorBusy(false);
    }
  }, [accountId]);

  /* -------- 路由驱动加载 -------- */
  const listingKey = route.view === "home" ? "home" : route.view === "category" ? `c:${route.slug}` : route.view === "search" ? `q:${route.q}` : "other";
  useEffect(() => {
    if (route.view === "home") {
      setHomeCategory("all");
      void loadHome(1, false, { category: "all", q: "" });
    } else if (route.view === "category") {
      setHomeCategory(route.slug);
      void loadHome(1, false, { category: route.slug, q: "" });
    } else if (route.view === "search") {
      setSearchDraft(route.q);
      void loadHome(1, false, { category: "all", q: route.q });
    }
    // 只有列表类路由变化才重新拉取；进入详情/个人页时保留首页缓存。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listingKey]);

  useEffect(() => {
    if (route.view !== "product") {
      setDetail(null);
      setDetailError("");
      return;
    }
    purchaseKey.current = null;
    void loadDetail(route.id);
    void loadWallet();
  }, [route, loadDetail, loadWallet]);

  useEffect(() => {
    if (!["me", "owned", "orders", "recharges", "favorites", "wallet"].includes(route.view)) return;
    if (!accountId) { setPersonalLoaded(true); return; }
    if (!personalLoaded) void loadPersonal();
  }, [route.view, accountId, personalLoaded, loadPersonal]);

  useEffect(() => {
    if (route.view !== "recharge") return;
    if (!accountId) { setRechargeLoaded(true); return; }
    if (!rechargeLoaded) void loadRechargePage();
  }, [route.view, accountId, rechargeLoaded, loadRechargePage]);

  useEffect(() => {
    if (route.view !== "creator") return;
    if (!accountId) return;
    if (!creator) void loadCreator();
  }, [route.view, accountId, creator, loadCreator]);

  /* -------- 返回 -------- */
  const back = useCallback(() => {
    if (route.view === "home") return;
    if (route.view === "product" && route.from === "chat") {
      onBackToOrigin({ tab: "messages", ...(route.peer ? { peerId: route.peer } : {}) });
      return;
    }
    // 二级页返回一律用 replace 回到父级：history.back() 会触发浏览器穿越，
    // 在 Next App Router 下与并发渲染争用历史栈时偶发跳到 /，导致商城被整体退出。
    const parent = storeParent(route);
    if (parent) go(parent, { replace: true });
  }, [route, go, onBackToOrigin]);

  const exitToHome = useCallback(() => go({ view: "home" }), [go]);

  /* ------------------------------------------------------------------ */
  /* 商品操作                                                            */
  /* ------------------------------------------------------------------ */

  const purchase = async () => {
    if (!detail) return;
    if (!accountId) { onLogin(); return; }
    if (detail.product.creatorId === accountId) { go({ view: "creator" }); return; }
    if (detail.product.pricePoints > 0 && wallet && wallet.total < detail.product.pricePoints) {
      go({ view: "recharge", need: detail.product.pricePoints - wallet.total, returnTo: storeRoutePath(route) });
      return;
    }
    setBusy(true);
    try {
      const key = purchaseKey.current || (purchaseKey.current = `buy:${detail.product.id}:${crypto.randomUUID()}`);
      const data = await api<{ order: Order; wallet: WalletData }>("/api/v1/store", {
        action: "purchase", productId: detail.product.id, idempotencyKey: key,
      });
      purchaseKey.current = null;
      setWallet(data.wallet);
      notify("购买成功，资源已加入「已购」");
      await loadDetail(detail.product.id);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "购买失败";
      notify(message);
      if (/积分不足|余额不足/.test(message)) {
        await loadWallet();
        go({ view: "recharge", need: detail.product.pricePoints, returnTo: storeRoutePath(route) });
      } else if (/价格|下架|库存|失效|变化/.test(message)) {
        await loadDetail(detail.product.id);
      }
    } finally {
      setBusy(false);
    }
  };

  const toggleFavorite = async () => {
    if (!detail) return;
    if (!accountId) { onLogin(); return; }
    try {
      const data = await api<{ favorited: boolean }>("/api/v1/store", { action: "favorite", productId: detail.product.id, value: !detail.favorited });
      setDetail((current) => current ? { ...current, favorited: data.favorited } : current);
      notify(data.favorited ? "已收藏" : "已取消收藏");
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : "收藏失败");
    }
  };

  const downloadEntitlement = async (entitlementId: string, index: number) => {
    try {
      const data = await api<{ url: string; name: string }>(`/api/v1/store/download?entitlement=${encodeURIComponent(entitlementId)}&index=${index}`);
      window.open(data.url, "_blank", "noopener,noreferrer");
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : "下载失败");
    }
  };

  const requestRefund = async (order: Order) => {
    const reason = await promptInApp("请填写退款原因，至少 3 个字。说明会进入人工审核，不会公开展示。", "", { title: "申请退款", confirmLabel: "提交申请" });
    if (!reason || reason.trim().length < 3) return;
    try {
      await api("/api/v1/store", { action: "refund_request", orderId: order.id, reason: reason.trim() });
      notify("退款申请已提交，等待人工处理");
      await loadPersonal();
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : "退款申请失败");
    }
  };

  /* ------------------------------------------------------------------ */
  /* 充值                                                                */
  /* ------------------------------------------------------------------ */

  const createRecharge = async () => {
    if (!accountId) { onLogin(); return; }
    const cents = customAmount ? Math.round(Number(customAmount) * 100) : rechargeAmount * 100;
    if (!Number.isFinite(cents) || cents <= 0) { notify("请输入有效金额"); return; }
    const min = settings?.minRechargeCents || 500;
    const max = settings?.maxRechargeCents || 100000;
    if (cents < min || cents > max) { notify(`充值金额需在 ¥${yuan(min)} - ¥${yuan(max)} 之间`); return; }
    if (!channelId) { notify("请选择支付方式"); return; }
    setBusy(true);
    try {
      const data = await api<{ recharge: Recharge; testMode: boolean }>("/api/v1/store", { action: "recharge_create", amountCents: cents, channelId });
      setCreatedRecharge(data.recharge);
      notify(data.testMode ? "已创建测试充值单，不会产生真实收款" : "充值单已创建，请完成付款");
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : "创建充值单失败");
    } finally {
      setBusy(false);
    }
  };

  const submitRecharge = async () => {
    if (!createdRecharge) return;
    if (txnId.trim().length < 3) { notify("请填写外部交易号"); return; }
    setBusy(true);
    try {
      let proofPath: string | undefined;
      if (proofFile) {
        const formData = new FormData();
        formData.append("file", proofFile);
        formData.append("purpose", "proof");
        const response = await cloudFetch("/api/v1/store/upload", { method: "POST", body: formData });
        const result = await response.json().catch(() => null);
        if (!response.ok) throw new Error((result as { error?: string } | null)?.error || "凭证上传失败");
        proofPath = (result as { data: { path: string } }).data.path;
      }
      await api("/api/v1/store", { action: "recharge_submit", id: createdRecharge.id, externalTxnId: txnId.trim(), proofPath });
      notify("已提交，等待人工核实到账");
      setCreatedRecharge(null);
      setTxnId("");
      setProofFile(null);
      await loadRechargePage();
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : "提交失败");
    } finally {
      setBusy(false);
    }
  };

  /* ------------------------------------------------------------------ */
  /* 创作者                                                              */
  /* ------------------------------------------------------------------ */

  const applyCreator = async () => {
    const name = await promptInApp("创作者名称会展示在商品页，2-24 个字。", "", { title: "申请成为创作者", confirmLabel: "提交申请" });
    if (!name || name.trim().length < 2) return;
    setCreatorBusy(true);
    try {
      await api("/api/v1/store", { action: "creator_apply", displayName: name.trim() });
      notify("入驻申请已提交，等待审核");
      await loadCreator();
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : "申请失败");
    } finally {
      setCreatorBusy(false);
    }
  };

  const openEditor = (product?: Product) => {
    setEditingProduct(product || null);
    setForm(product ? {
      title: product.title, summary: product.summary || "", description: product.description || "",
      content: "", pricePoints: product.pricePoints, kind: product.kind, deliveryType: product.deliveryType,
      categoryId: product.categoryId || "", coverUrl: product.coverUrl || "", license: product.license || "",
      afterSales: product.afterSales || "", updateNotes: product.updateNotes || "", stock: product.stock === null ? "" : String(product.stock),
      purchaseLimit: product.purchaseLimit,
    } : { title: "", summary: "", description: "", content: "", pricePoints: 0, kind: "digital", deliveryType: "text", categoryId: "", coverUrl: "", license: "", afterSales: "", updateNotes: "", stock: "", purchaseLimit: 1 });
    setFormFiles([]);
    setEditorOpen(true);
  };

  const uploadProductFile = async (file: File, purpose: "product" | "cover") => {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("purpose", purpose);
    const response = await cloudFetch("/api/v1/store/upload", { method: "POST", body: formData });
    const result = await response.json().catch(() => null);
    if (!response.ok) throw new Error((result as { error?: string } | null)?.error || "上传失败");
    const data = (result as { data: { path: string; name: string; size: number; mime: string; url: string | null } }).data;
    if (purpose === "cover") setForm((current) => ({ ...current, coverUrl: data.url || "" }));
    else setFormFiles((current) => [...current, { name: data.name, size: data.size, mime: data.mime, path: data.path }]);
  };

  const saveProduct = async () => {
    setCreatorBusy(true);
    try {
      const data = await api<{ id: string; status: string }>("/api/v1/store", {
        action: "product_save", id: editingProduct?.id, version: editingProduct?.version,
        title: form.title, summary: form.summary, description: form.description, content: form.content,
        pricePoints: Number(form.pricePoints) || 0, kind: form.kind, deliveryType: form.deliveryType,
        categoryId: form.categoryId || null, coverUrl: form.coverUrl || null, license: form.license,
        afterSales: form.afterSales, updateNotes: form.updateNotes,
        stock: form.stock === "" ? null : Number(form.stock), purchaseLimit: Number(form.purchaseLimit) || 1,
        files: formFiles,
      });
      notify(data.status === "on_sale" ? "商品已发布" : "草稿已保存");
      setEditorOpen(false);
      await loadCreator();
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : "保存失败");
    } finally {
      setCreatorBusy(false);
    }
  };

  const submitProduct = async (id: string, offline = false) => {
    try {
      await api("/api/v1/store", { action: offline ? "product_offline" : "product_submit", id });
      notify(offline ? "商品已下架" : "已提交审核");
      await loadCreator();
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : "操作失败");
    }
  };

  const savePayout = async () => {
    if (payout.accountName.trim().length < 2 || payout.accountNo.trim().length < 4) { notify("请填写完整收款信息"); return; }
    setCreatorBusy(true);
    try {
      await api("/api/v1/store", { action: "payout_account_save", ...payout });
      notify("收款账户已绑定");
      setPayout({ kind: "wechat", accountName: "", accountNo: "" });
      await loadCreator();
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : "绑定失败");
    } finally {
      setCreatorBusy(false);
    }
  };

  const requestWithdraw = async () => {
    if (!creator?.accounts[0]) { notify("请先绑定收款账户"); return; }
    if (withdrawPoints < creator.settings.minWithdrawPoints) { notify(`最低提现 ${creator.settings.minWithdrawPoints} 积分`); return; }
    setCreatorBusy(true);
    try {
      await api("/api/v1/store", { action: "withdraw_request", points: withdrawPoints, accountId: creator.accounts[0].id, idempotencyKey: `wd:${crypto.randomUUID()}` });
      notify("提现申请已提交，等待人工审核");
      await loadCreator();
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : "提现申请失败");
    } finally {
      setCreatorBusy(false);
    }
  };

  /* ------------------------------------------------------------------ */
  /* 渲染                                                                */
  /* ------------------------------------------------------------------ */

  const detailYuan = detail ? (detail.product.pricePoints / pointsPerYuan).toFixed(2) : "0.00";
  const shareTarget = useMemo(
    () => (detail ? { type: "product" as const, id: detail.product.id } : null),
    [detail?.product.id],
  );
  const closeShare = useCallback(() => setShareOpen(false), []);
  const sharePayload = useMemo<SharePayload | null>(() => {
    if (!detail) return null;
    const product = detail.product;
    const price = product.pricePoints > 0 ? `${product.pricePoints.toLocaleString("zh-CN")} 积分` : "免费";
    const origin = typeof window !== "undefined" ? window.location.origin : "https://moonclean.shop";
    return {
      title: product.title,
      blurb: [detail.category?.name, price].filter(Boolean).join(" · "),
      url: `${origin}/store/${product.id}`,
      text: `《${product.title}》 ${price} · HEIKA 商城 ${origin}/store/${product.id}`,
      ...(product.coverUrl ? { cover: product.coverUrl } : {}),
      ...(detail.creator?.nickname ? { author: detail.creator.nickname } : {}),
      source: "黑卡 HEIKA · 商城",
    };
  }, [detail]);

  /* ---------------- 首页 ---------------- */
  const renderHome = () => {
    const featuredIds = new Set(featured.map((item) => item.id));
    const gridItems = (homeCategory === "all" && page === 1)
      ? products.filter((item) => !featuredIds.has(item.id))
      : products;
    const hero = featured.find((item) => item.coverUrl) || featured[0];
    const side = featured.filter((item) => item.id !== hero?.id).slice(0, 2);
    return (
      <div className="store-home store-view-enter" key="home">
        <header className="store-home-head">
          <h1>商城</h1>
          <div className="store-home-tools">
            <button type="button" className="store-points" onClick={() => accountId ? go({ view: "wallet" }) : onLogin()} aria-label="查看购物积分">
              <Wallet size={15} />
              <b>{wallet ? wallet.total.toLocaleString("zh-CN") : "—"}</b>
              <span>积分</span>
            </button>
            <button type="button" className="store-me-link" onClick={() => accountId ? go({ view: "me" }) : onLogin()}>
              我的商城 <ChevronRight size={15} />
            </button>
          </div>
        </header>

        <div className="store-search">
          <Search size={16} />
          <input
            value={searchDraft}
            onChange={(event) => setSearchDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              const term = searchDraft.trim().slice(0, 40);
              if (term) go({ view: "search", q: term });
              else go({ view: "home" }, { replace: true });
            }}
            placeholder="搜索商品、工具或资源"
            aria-label="搜索商品"
            maxLength={40}
          />
          {searchDraft && <button type="button" aria-label="清空搜索" onClick={() => setSearchDraft("")}><X size={14} /></button>}
        </div>

        <nav className="store-catnav" aria-label="商品分类">
          <button type="button" aria-current={homeCategory === "all" ? "true" : undefined} className={homeCategory === "all" ? "selected" : ""} onClick={() => { setHomeCategory("all"); void loadHome(1, false, { category: "all", q: "" }); }}>全部</button>
          {categories.map((item) => (
            <button
              type="button"
              key={item.id}
              aria-current={homeCategory === item.slug ? "true" : undefined}
              className={homeCategory === item.slug ? "selected" : ""}
              onClick={() => { setHomeCategory(item.slug); void loadHome(1, false, { category: item.slug, q: "" }); }}
            >{item.name}</button>
          ))}
        </nav>

        {!loading && featured.length > 0 && (
          featured.some((item) => item.coverUrl)
            ? (
              <section className={`store-editorial${side.length ? "" : " no-side"}`} aria-label="编辑精选">
                <button type="button" className="store-hero" onClick={() => go({ view: "product", id: hero.id })}>
                  <span className="store-hero-cover">{hero.coverUrl ? <img src={hero.coverUrl} alt="" /> : null}</span>
                  <span className="store-hero-copy">
                    <small>编辑精选</small>
                    <strong>{hero.title}</strong>
                    {hero.summary && <span>{hero.summary}</span>}
                    <em>{hero.pricePoints > 0 ? `${hero.pricePoints.toLocaleString("zh-CN")} 积分` : "免费获取"} <ArrowUpRight size={12} /></em>
                  </span>
                </button>
                <div className="store-editorial-side">
                  {side.map((item) => (
                    <button type="button" key={item.id} className={item.coverUrl ? "" : "text-only"} onClick={() => go({ view: "product", id: item.id })}>
                      {item.coverUrl && <span className="store-editorial-thumb"><img src={item.coverUrl} alt="" /></span>}
                      <span className="store-editorial-copy">
                        <strong>{item.title}</strong>
                        <small>{item.pricePoints > 0 ? `${item.pricePoints} 积分` : "免费"}</small>
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            )
            : (
              <section className="store-editorial-text" aria-label="编辑精选">
                <header><span>编辑精选</span><small>来自后台真实配置</small></header>
                {featured.slice(0, 3).map((item) => (
                  <button type="button" key={item.id} onClick={() => go({ view: "product", id: item.id })}>
                    <span><strong>{item.title}</strong>{item.summary && <small>{item.summary}</small>}</span>
                    <em>{item.pricePoints > 0 ? `${item.pricePoints} 积分` : "免费"}</em>
                    <ChevronRight size={15} />
                  </button>
                ))}
              </section>
            )
        )}

        {loading && !products.length && (
          <div className="store-grid" aria-busy="true">{[0, 1, 2, 3].map((item) => <div className="store-card skeleton" key={item} />)}</div>
        )}
        {!loading && error && (
          <EmptyState icon={<CircleAlert size={22} />} title="商城加载失败" note={error} action={<button type="button" onClick={() => void loadHome(1)}>重试</button>} />
        )}
        {!loading && !error && !products.length && (
          <EmptyState icon={<ShoppingBag size={24} />} title={homeCategory === "all" ? "商城正在准备中" : "这个分类还没有商品"} note={homeCategory === "all" ? "创作者上架后会出现在这里。" : "换个分类看看，或回到全部商品。"} action={homeCategory !== "all" ? <button type="button" onClick={() => { setHomeCategory("all"); void loadHome(1, false, { category: "all" }); }}>查看全部</button> : undefined} />
        )}

        {(gridItems.length > 0 || (loading && products.length > 0)) && (
          <>
            <header className="store-section-head">
              <div>
                <h2>{homeCategory === "all" ? "全部商品" : categories.find((item) => item.slug === homeCategory)?.name || "商品"}</h2>
                <p>{total} 件在售 · 数据来自服务端</p>
              </div>
              <select value={sort} onChange={(event) => { setSort(event.target.value); void loadHome(1, false, { sort: event.target.value }); }} aria-label="商品排序">
                <option value="featured">精选优先</option>
                <option value="new">最新上架</option>
                <option value="price_asc">积分从低到高</option>
                <option value="price_desc">积分从高到低</option>
              </select>
            </header>
            <div className="store-grid">
              {gridItems.map((product) => (
                <ProductCard key={product.id} product={product} categoryName={product.categoryId ? categoryName.get(product.categoryId) : undefined} onOpen={() => go({ view: "product", id: product.id })} />
              ))}
            </div>
            {hasMore && (
              <button type="button" className="store-more" disabled={loadingMore} onClick={() => void loadHome(page + 1, true)}>
                {loadingMore ? <Loader2 size={15} className="spin" /> : null}加载更多
              </button>
            )}
          </>
        )}

        <p className="store-footnote">
          {settings?.mode === "test" || !settings?.realFundsEnabled
            ? "当前为测试模式：积分为站内测试积分，不产生真实收款，也不可提现。"
            : "真实资金模式已由管理员开启；充值需人工核实到账，提现需人工审核。"}
        </p>
      </div>
    );
  };

  /* ---------------- 商品详情 ---------------- */
  const renderProduct = () => {
    if (detailLoading && !detail) {
      return (
        <div className="store-view store-view-enter" key="product-loading">
          <StoreSubHeader title="商品详情" onBack={back} />
          <div className="store-detail-loading"><Loader2 size={20} className="spin" /><span>正在加载商品…</span></div>
        </div>
      );
    }
    if (!detail) {
      return (
        <div className="store-view store-view-enter" key="product-error">
          <StoreSubHeader title="商品详情" onBack={back} />
          <EmptyState
            icon={<CircleAlert size={22} />}
            title="商品不可访问"
            note={detailError || "可能已下架、链接无效或没有访问权限。"}
            action={<>
              <button type="button" onClick={() => { if (route.view === "product") void loadDetail(route.id); }}>重试</button>
              <button type="button" onClick={exitToHome}>返回商城</button>
            </>}
          />
        </div>
      );
    }

    const product = detail.product;
    const isOwner = product.creatorId === accountId;
    const unavailable = product.status !== "on_sale";
    const soldOut = product.stock === 0;
    const priceLabel = product.pricePoints > 0 ? `${product.pricePoints.toLocaleString("zh-CN")} 积分` : "免费";

    return (
      <div className="store-view store-detail-page store-view-enter" key={`product-${product.id}`}>
        <StoreSubHeader
          title="商品详情"
          onBack={back}
          actions={<>
            <button type="button" aria-label={detail.favorited ? "取消收藏" : "收藏商品"} className={detail.favorited ? "active" : ""} onClick={() => void toggleFavorite()}><Heart size={18} fill={detail.favorited ? "currentColor" : "none"} /></button>
            <button type="button" aria-label="分享商品" onClick={() => setShareOpen(true)}><Share2 size={18} /></button>
          </>}
        />

        <div className={`store-detail-body${product.coverUrl ? " has-cover" : " no-cover"}`}>
          {product.coverUrl && (
            <div className="store-detail-cover"><img src={product.coverUrl} alt="" /></div>
          )}

          <div className="store-detail-info">
            <div className="store-detail-meta">
              <span>{detail.category?.name || KIND_LABEL[product.kind] || "数字资源"}</span>
              {product.featured && <em>编辑精选</em>}
              {unavailable && <i>{PRODUCT_STATUS[product.status] || "不可购买"}</i>}
              {!unavailable && soldOut && <i>已售罄</i>}
            </div>
            <h1>{product.title}</h1>
            {product.summary && <p>{product.summary}</p>}
            <div className="store-detail-author">
              <span>{(detail.creator?.nickname || "H").slice(0, 1)}</span>
              <div>
                <strong>{detail.creator?.nickname || "HEIKA 官方"}{detail.creator?.official && <BadgeCheck size={13} />}</strong>
                <small>{detail.creator?.official ? "官方认证" : "创作者"} · 发布于 {dateText(product.publishedAt || product.createdAt)}</small>
              </div>
            </div>
            {detail.owned && <div className="store-owned-badge"><ShieldCheck size={14} /> 你已拥有这份资源</div>}

            <div className="store-buybar" role="group" aria-label="购买操作">
              <div className="store-buybar-price">
                <strong>{priceLabel}</strong>
                <small>{product.pricePoints > 0 ? `约 ¥${detailYuan} · 积分支付` : "免费获取，无需积分"}</small>
              </div>
              {isOwner
                ? <button type="button" className="store-buy secondary" onClick={() => { setCreatorTab("products"); go({ view: "creator" }); }}>管理商品</button>
                : detail.owned
                  ? <button type="button" className="store-buy" onClick={() => { const el = document.getElementById("store-owned"); if (el) el.scrollIntoView({ behavior: "smooth", block: "start" }); else go({ view: "owned" }); }}>查看资源</button>
                  : unavailable
                    ? <button type="button" className="store-buy" disabled>{PRODUCT_STATUS[product.status] || "暂不可购买"}</button>
                    : soldOut
                      ? <button type="button" className="store-buy" disabled>已售罄</button>
                      : <button type="button" className="store-buy" disabled={busy} onClick={() => void purchase()}>
                        {busy ? <Loader2 size={16} className="spin" /> : null}
                        {product.pricePoints > 0 ? "立即购买" : "免费获取"}
                      </button>}
            </div>
          </div>

          <div className="store-detail-blocks">
            {detail.owned && (detail.content || detail.files.length > 0) && (
              <section className="store-detail-block store-owned-content" id="store-owned">
                <h2><ShieldCheck size={15} /> 已购内容</h2>
                {detail.content && <div className="store-prose"><MarkdownContent source={detail.content} /></div>}
                {detail.files.length > 0 && (
                  <div className="store-owned-files">
                    {detail.files.map((file, index) => (
                      <button type="button" key={`${file.name}-${index}`} onClick={() => void downloadEntitlement(detail.entitlement?.id || "", index)}>
                        <Download size={14} />{file.name}<small>{sizeText(file.size)}</small>
                      </button>
                    ))}
                  </div>
                )}
              </section>
            )}

            {product.description && (
              <section className="store-detail-block"><h2>商品介绍</h2><div className="store-prose"><MarkdownContent source={product.description} /></div></section>
            )}

            <section className="store-detail-block">
              <h2>资源清单</h2>
              {detail.files.length
                ? <ul>{detail.files.map((file, index) => <li key={`${file.name}-${index}`}><FileText size={14} /><span>{file.name}</span><small>{sizeText(file.size)}</small></li>)}</ul>
                : <p>该商品为在线内容或会员权益，不含可下载文件。</p>}
            </section>

            <section className="store-detail-block">
              <h2>交付方式</h2>
              <p>{product.deliveryType === "file"
                ? `购买后可在本页与「我的商城 · 已购资源」下载 ${product.fileCount} 个文件。`
                : product.deliveryType === "text"
                  ? "购买后在本页直接阅读完整内容，同时保存到「已购资源」。"
                  : product.deliveryType === "membership"
                    ? "购买后会员权益立即生效，可在账号权益中查看。"
                    : "交付说明以商品介绍与售后说明为准。"}</p>
            </section>

            {product.preview.text && (
              <section className="store-detail-block"><h2>免费预览</h2><div className="store-prose"><MarkdownContent source={product.preview.text} /></div></section>
            )}
            {product.license && <section className="store-detail-block"><h2>使用授权</h2><p>{product.license}</p></section>}
            <section className="store-detail-block">
              <h2>购买须知</h2>
              <p>数字内容使用购物积分支付，价格与可购状态以服务端返回为准。当前{settings?.mode === "test" || !settings?.realFundsEnabled ? "为测试模式，不产生真实收款，" : "充值需人工核实到账，"}退款需人工审核；已交付的受保护内容不会在购买前加载。</p>
            </section>
            {product.afterSales && <section className="store-detail-block"><h2>售后说明</h2><p>{product.afterSales}</p></section>}
            {product.updateNotes && <section className="store-detail-block"><h2>更新说明</h2><p>{product.updateNotes}</p></section>}
          </div>
        </div>

        <SharePanel
          open={shareOpen}
          payload={sharePayload}
          target={shareTarget}
          surface="web"
          onClose={closeShare}
          onNotice={notify}
        />
      </div>
    );
  };

  /* ---------------- 我的商城 ---------------- */
  const renderMe = () => {
    if (!accountId) {
      return <div className="store-view store-view-enter" key="me-guest"><StoreSubHeader title="我的商城" onBack={back} /><EmptyState icon={<Wallet size={22} />} title="登录后查看我的商城" note="购物积分、已购资源、订单与收藏都保存在账号里。" action={<button type="button" onClick={onLogin}>去登录</button>} /></div>;
    }
    return (
      <div className="store-view store-me store-view-enter" key="me">
        <StoreSubHeader title="我的商城" onBack={back} />
        <section className="store-me-wallet">
          <small>购物积分</small>
          <strong>{(wallet?.total || 0).toLocaleString("zh-CN")}</strong>
          <p>约 ¥{((wallet?.total || 0) / pointsPerYuan).toFixed(2)} · 实付 {(wallet?.paid || 0).toLocaleString("zh-CN")} · 赠送 {(wallet?.gift || 0).toLocaleString("zh-CN")}</p>
          <div>
            <button type="button" onClick={() => go({ view: "recharge" })}><Plus size={14} />充值</button>
            <button type="button" onClick={() => go({ view: "wallet" })}><FileText size={14} />积分明细</button>
          </div>
        </section>

        {personalLoading && !personalLoaded && <div className="store-empty compact"><Loader2 size={18} className="spin" /><span>正在加载…</span></div>}
        {personalError && <EmptyState icon={<CircleAlert size={20} />} title="加载失败" note={personalError} action={<button type="button" onClick={() => void loadPersonal()}>重试</button>} />}

        <div className="store-me-list">
          <button type="button" onClick={() => go({ view: "owned" })}><span><Package size={17} />已购资源</span><small>{entitlements.length ? `${entitlements.length} 份` : "购买后可随时访问"}</small><ChevronRight size={16} /></button>
          <button type="button" onClick={() => go({ view: "orders" })}><span><FileText size={17} />全部订单</span><small>{orders.length ? `${orders.length} 笔` : "暂无订单"}</small><ChevronRight size={16} /></button>
          <button type="button" onClick={() => go({ view: "favorites" })}><span><Heart size={17} />商品收藏</span><small>{favorites.length ? `${favorites.length} 件` : "还没有收藏"}</small><ChevronRight size={16} /></button>
          <button type="button" onClick={() => go({ view: "creator" })}><span><Sparkles size={17} />创作者中心</span><small>商品、收益与提现</small><ChevronRight size={16} /></button>
          <button type="button" onClick={() => go({ view: "recharges" })}><span><Wallet size={17} />充值记录</span><small>{recharges.length ? `${recharges.length} 笔` : "暂无记录"}</small><ChevronRight size={16} /></button>
        </div>

        <p className="store-support"><Info size={13} /> 商城支持：订单、交付或退款问题请在「消息」中联系管理员，并附上订单号。</p>
      </div>
    );
  };

  /* ---------------- 已购 ---------------- */
  const renderOwned = () => (
    <div className="store-view store-view-enter" key="owned">
      <StoreSubHeader title="已购资源" onBack={back} />
      {!accountId ? <EmptyState icon={<Package size={22} />} title="登录后查看已购资源" action={<button type="button" onClick={onLogin}>去登录</button>} />
        : personalLoading && !personalLoaded ? <div className="store-detail-loading"><Loader2 size={20} className="spin" /><span>正在加载…</span></div>
          : entitlements.length ? (
            <div className="store-list">
              {entitlements.map((item) => (
                <article className="store-owned-item" key={item.id}>
                  <span className="store-owned-cover">{item.product?.coverUrl ? <img src={item.product.coverUrl} alt="" /> : <Package size={18} />}</span>
                  <div>
                    <strong>{item.product?.title || "已购资源"}</strong>
                    <small>获得于 {dateText(item.grantedAt)} · {item.files.length ? `${item.files.length} 个文件` : "在线内容"}</small>
                    {item.product?.content && <details><summary>查看内容</summary><div className="store-prose"><MarkdownContent source={item.product.content} /></div></details>}
                    {item.files.length > 0 && <div className="store-owned-files">{item.files.map((file, index) => <button type="button" key={`${file.name}-${index}`} onClick={() => void downloadEntitlement(item.id, index)}><Download size={13} />{file.name}</button>)}</div>}
                  </div>
                </article>
              ))}
            </div>
          ) : <EmptyState icon={<Package size={22} />} title="还没有已购资源" note="购买成功后可在这里随时访问。" action={<button type="button" onClick={exitToHome}>去逛逛</button>} />}
    </div>
  );

  /* ---------------- 订单 ---------------- */
  const renderOrders = () => (
    <div className="store-view store-view-enter" key="orders">
      <StoreSubHeader title="全部订单" onBack={back} />
      {!accountId ? <EmptyState icon={<FileText size={22} />} title="登录后查看订单" action={<button type="button" onClick={onLogin}>去登录</button>} />
        : personalLoading && !personalLoaded ? <div className="store-detail-loading"><Loader2 size={20} className="spin" /><span>正在加载…</span></div>
          : personalError ? <EmptyState icon={<CircleAlert size={20} />} title="加载失败" note={personalError} action={<button type="button" onClick={() => void loadPersonal()}>重试</button>} />
            : orders.length ? (
              <div className="store-list">
                {orders.map((order) => (
                  <article className="store-order" key={order.id}>
                    <header><span>{order.orderNo}</span><StatusPill status={order.status} map={ORDER_STATUS} /></header>
                    {order.items.map((item) => <div className="store-order-line" key={item.id}><span>{item.title}</span><small>{item.pricePoints} 积分 × {item.quantity}</small></div>)}
                    <footer>
                      <small>{dateText(order.createdAt)} · 合计 {order.totalPoints} 积分</small>
                      {["paid", "delivered", "delivery_failed"].includes(order.status) && <button type="button" onClick={() => void requestRefund(order)}>申请退款</button>}
                    </footer>
                  </article>
                ))}
              </div>
            ) : <EmptyState icon={<FileText size={22} />} title="还没有订单" note="购买记录会保存在这里。" action={<button type="button" onClick={exitToHome}>去逛逛</button>} />}
    </div>
  );

  /* ---------------- 充值记录 ---------------- */
  const renderRecharges = () => (
    <div className="store-view store-view-enter" key="recharges">
      <StoreSubHeader title="充值记录" onBack={back} actions={<button type="button" className="store-text-action" onClick={() => go({ view: "recharge" })}>充值</button>} />
      {!accountId ? <EmptyState icon={<Wallet size={22} />} title="登录后查看充值记录" action={<button type="button" onClick={onLogin}>去登录</button>} />
        : personalLoading && !personalLoaded ? <div className="store-detail-loading"><Loader2 size={20} className="spin" /><span>正在加载…</span></div>
          : recharges.length ? (
            <div className="store-list">
              {recharges.map((item) => (
                <article className="store-order" key={item.id}>
                  <header><span>{item.order_no}</span><StatusPill status={item.status} map={RECHARGE_STATUS} /></header>
                  <div className="store-order-line"><span>充值 ¥{yuan(item.amount_cents)}</span><small>+{item.points} 积分</small></div>
                  <footer><small>{dateText(item.created_at)}{item.review_note ? ` · ${item.review_note}` : ""}</small></footer>
                </article>
              ))}
            </div>
          ) : <EmptyState icon={<Wallet size={22} />} title="还没有充值记录" note="充值到账后积分可用于购买资源。" action={<button type="button" onClick={() => go({ view: "recharge" })}>去充值</button>} />}
    </div>
  );

  /* ---------------- 收藏 ---------------- */
  const renderFavorites = () => (
    <div className="store-view store-view-enter" key="favorites">
      <StoreSubHeader title="商品收藏" onBack={back} />
      {!accountId ? <EmptyState icon={<Heart size={22} />} title="登录后查看收藏" action={<button type="button" onClick={onLogin}>去登录</button>} />
        : personalLoading && !personalLoaded ? <div className="store-detail-loading"><Loader2 size={20} className="spin" /><span>正在加载…</span></div>
          : favorites.length ? (
            <div className="store-grid">
              {favorites.map((product) => <ProductCard key={product.id} product={product} categoryName={product.categoryId ? categoryName.get(product.categoryId) : undefined} onOpen={() => go({ view: "product", id: product.id })} />)}
            </div>
          ) : <EmptyState icon={<Heart size={22} />} title="还没有收藏商品" note="在商品详情点击心形即可收藏。" action={<button type="button" onClick={exitToHome}>去逛逛</button>} />}
    </div>
  );

  /* ---------------- 积分明细 ---------------- */
  const renderWallet = () => (
    <div className="store-view store-view-enter" key="wallet">
      <StoreSubHeader title="积分明细" onBack={back} actions={<button type="button" className="store-text-action" onClick={() => go({ view: "recharge" })}>充值</button>} />
      <section className="store-wallet-panel">
        <small>当前购物积分</small>
        <strong>{(wallet?.total || 0).toLocaleString("zh-CN")}</strong>
        <p>约 ¥{((wallet?.total || 0) / pointsPerYuan).toFixed(2)} · 实付 {wallet?.paid || 0} / 赠送 {wallet?.gift || 0}</p>
      </section>
      {wallet?.ledger?.length
        ? <div className="store-ledger">{wallet.ledger.map((row) => <div key={row.id}><span>{row.note || row.kind}</span><small>{dateText(row.createdAt)}</small><b className={row.delta > 0 ? "up" : "down"}>{row.delta > 0 ? "+" : ""}{row.delta}</b></div>)}</div>
        : <EmptyState icon={<Wallet size={22} />} title="还没有积分记录" note="充值、购买、退款都会记录在这里。" />}
    </div>
  );

  /* ---------------- 充值页 ---------------- */
  const renderRecharge = () => {
    if (!accountId) {
      return <div className="store-view store-view-enter" key="recharge-guest"><StoreSubHeader title="充值积分" onBack={back} /><EmptyState icon={<Wallet size={22} />} title="登录后充值" action={<button type="button" onClick={onLogin}>去登录</button>} /></div>;
    }
    if (!rechargeLoaded && !rechargeError) {
      return <div className="store-view store-view-enter" key="recharge-loading"><StoreSubHeader title="充值积分" onBack={back} /><div className="store-detail-loading"><Loader2 size={20} className="spin" /><span>正在读取充值配置…</span></div></div>;
    }
    if (rechargeError) {
      return <div className="store-view store-view-enter" key="recharge-error"><StoreSubHeader title="充值积分" onBack={back} /><EmptyState icon={<CircleAlert size={22} />} title="充值配置加载失败" note={rechargeError} action={<button type="button" onClick={() => void loadRechargePage()}>重试</button>} /></div>;
    }
    if (rechargeLoaded && !channels.length) {
      return (
        <div className="store-view store-view-enter" key="recharge-closed">
          <StoreSubHeader title="充值积分" onBack={back} />
          <EmptyState
            icon={<Wallet size={22} />}
            title="充值暂未开放"
            note="管理员还没有配置可用的支付渠道。你仍可查看已有积分与充值记录。"
            action={<><button type="button" onClick={() => go({ view: "recharges" })}>积分记录</button><button type="button" onClick={back}>返回</button></>}
          />
        </div>
      );
    }

    return (
      <div className="store-view store-recharge-page store-view-enter" key="recharge">
        <StoreSubHeader title="充值积分" onBack={back} />
        <p className="store-recharge-rate">兑换比例 <b>{pointsPerYuan} 积分 = 1 元</b>，由管理员配置版本。{settings?.mode === "test" || !settings?.realFundsEnabled ? " 当前为测试模式，不产生真实收款。" : " 付款后需提交交易号，人工核实到账。"}</p>

        {!createdRecharge ? (
          <>
            {route.view === "recharge" && route.need ? (
              <div className="store-need-note">还差 <b>{route.need.toLocaleString("zh-CN")}</b> 积分即可购买。充值到账后请返回原商品继续。</div>
            ) : null}
            <div className="store-amount-grid">
              {[5, 10, 20, 30, 50, 100].map((amount) => (
                <button type="button" key={amount} className={!customAmount && rechargeAmount === amount ? "selected" : ""} onClick={() => { setRechargeAmount(amount); setCustomAmount(""); }}>
                  ¥{amount}<small>{(amount * pointsPerYuan).toLocaleString("zh-CN")} 积分</small>
                </button>
              ))}
            </div>
            <label className="store-field">自定义金额
              <input type="number" min={(settings?.minRechargeCents || 500) / 100} max={(settings?.maxRechargeCents || 100000) / 100} value={customAmount} onChange={(event) => setCustomAmount(event.target.value)} placeholder={`${(settings?.minRechargeCents || 500) / 100} - ${(settings?.maxRechargeCents || 100000) / 100} 元`} />
            </label>
            <p className="store-recharge-estimate">预计到账 <b>{Math.floor((customAmount ? Number(customAmount) * 100 : rechargeAmount * 100) * pointsPerYuan / 100).toLocaleString("zh-CN")}</b> 积分</p>

            <div className="store-channel-list" role="radiogroup" aria-label="支付方式">
              {channels.map((channel) => (
                <button type="button" role="radio" aria-checked={channelId === channel.id} key={channel.id} className={channelId === channel.id ? "selected" : ""} onClick={() => setChannelId(channel.id)}>
                  <span>{channel.kind === "wechat" ? "微信支付" : channel.kind === "alipay" ? "支付宝" : "银行转账"}<small>{channel.name} · 限额 ¥{yuan(channel.min_cents)} - ¥{yuan(channel.max_cents)}</small></span>
                  {channel.qrUrl && <img src={channel.qrUrl} alt="收款码" />}
                </button>
              ))}
            </div>
            {channels.find((channel) => channel.id === channelId)?.instructions && <p className="store-muted">{channels.find((channel) => channel.id === channelId)?.instructions}</p>}
            <button type="button" className="store-primary-wide" disabled={busy} onClick={() => void createRecharge()}>{busy ? "创建中…" : "创建充值单"}</button>
            <p className="store-footnote">创建充值单不会立即增加积分；只有人工核实到账后才会入账。用户自报付款不作为到账依据。</p>
          </>
        ) : (
          <>
            <div className="store-recharge-created">
              <small>充值单 {createdRecharge.order_no}</small>
              <strong>¥{yuan(createdRecharge.amount_cents)}</strong>
              <span>到账 {createdRecharge.points} 积分 · {RECHARGE_STATUS[createdRecharge.status] || createdRecharge.status}</span>
              <p>请按渠道说明完成付款，再填写外部交易号。截图与自报金额不能单独作为到账依据。</p>
              {channels.find((channel) => channel.id === createdRecharge.channel_id)?.qrUrl && <img src={channels.find((channel) => channel.id === createdRecharge.channel_id)?.qrUrl || ""} alt="渠道收款码" />}
              {channels.find((channel) => channel.id === createdRecharge.channel_id)?.account_info && <p className="store-muted">{channels.find((channel) => channel.id === createdRecharge.channel_id)?.account_info}</p>}
            </div>
            <label className="store-field">外部交易号<input value={txnId} onChange={(event) => setTxnId(event.target.value)} maxLength={80} placeholder="微信/支付宝账单中的交易单号" /></label>
            <button type="button" className="store-proof-btn" onClick={() => proofRef.current?.click()}>{proofFile ? proofFile.name : "上传付款凭证（可选）"}</button>
            <input ref={proofRef} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" hidden onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ""; if (file) setProofFile(file); }} />
            <button type="button" className="store-primary-wide" disabled={busy} onClick={() => void submitRecharge()}>{busy ? "提交中…" : "我已付款，提交核实"}</button>
            <button type="button" className="store-text-btn" onClick={() => setCreatedRecharge(null)}>返回修改金额</button>
            {route.view === "recharge" && route.returnTo && <button type="button" className="store-text-btn" onClick={() => window.location.assign(route.returnTo!)}>返回原商品</button>}
          </>
        )}

        <h3 className="store-subhead">最近充值</h3>
        {recharges.length
          ? recharges.slice(0, 6).map((item) => (
            <article className="store-order" key={item.id}>
              <header><span>{item.order_no}</span><StatusPill status={item.status} map={RECHARGE_STATUS} /></header>
              <div className="store-order-line"><span>¥{yuan(item.amount_cents)}</span><small>+{item.points} 积分</small></div>
              <footer><small>{dateText(item.created_at)}{item.review_note ? ` · ${item.review_note}` : ""}</small></footer>
            </article>
          ))
          : <p className="store-muted">还没有充值记录。</p>}
      </div>
    );
  };

  /* ---------------- 分类 / 搜索（独立二级页） ---------------- */
  const renderListing = (title: string) => (
    <div className="store-view store-view-enter" key={`list-${title}`}>
      <StoreSubHeader title={title} onBack={back} />
      {loading && !products.length ? <div className="store-grid" aria-busy="true">{[0, 1, 2, 3].map((item) => <div className="store-card skeleton" key={item} />)}</div> : null}
      {!loading && error && <EmptyState icon={<CircleAlert size={22} />} title="加载失败" note={error} action={<button type="button" onClick={() => void loadHome(1)}>重试</button>} />}
      {!loading && !error && !products.length && <EmptyState icon={<ShoppingBag size={24} />} title="没有找到相关商品" note="换个关键词或分类再试试。" action={<button type="button" onClick={exitToHome}>回到商城</button>} />}
      {!!products.length && (
        <>
          <p className="store-result-count">{total} 件商品</p>
          <div className="store-grid">{products.map((product) => <ProductCard key={product.id} product={product} categoryName={product.categoryId ? categoryName.get(product.categoryId) : undefined} onOpen={() => go({ view: "product", id: product.id })} />)}</div>
          {hasMore && <button type="button" className="store-more" disabled={loadingMore} onClick={() => void loadHome(page + 1, true)}>{loadingMore ? <Loader2 size={15} className="spin" /> : null}加载更多</button>}
        </>
      )}
    </div>
  );

  /* ---------------- 创作者 ---------------- */
  const renderCreator = () => (
    <div className="store-view store-creator store-view-enter" key="creator">
      <StoreSubHeader title="创作者中心" onBack={back} actions={<button type="button" className="store-text-action" onClick={() => void loadCreator()}>刷新</button>} />
      {!accountId ? <EmptyState icon={<Sparkles size={22} />} title="登录后进入创作者中心" action={<button type="button" onClick={onLogin}>去登录</button>} />
        : creatorBusy && !creator ? <div className="store-detail-loading"><Loader2 size={20} className="spin" /><span>正在加载创作者数据…</span></div>
          : creatorError ? <EmptyState icon={<CircleAlert size={20} />} title="加载失败" note={creatorError} action={<button type="button" onClick={() => void loadCreator()}>重试</button>} />
            : creator && creator.creator.status !== "approved" ? (
              <div className="store-creator-apply">
                <Sparkles size={24} />
                <h2>{creator.creator.status === "pending" ? "入驻审核中" : creator.creator.status === "suspended" ? "创作者权限已暂停" : "成为 HEIKA 创作者"}</h2>
                <p>{creator.creator.status === "pending" ? "管理员审核通过后即可上架数字商品。审核期间可以先了解结算规则。" : creator.creator.status === "suspended" ? "请联系管理员了解暂停原因与恢复条件。" : "发布 AI 资源、模板、教程或工具。平台按成交积分收取服务费，收益经过售后期后可申请提现。"}</p>
                {creator.creator.status === "none" && <button type="button" onClick={() => void applyCreator()} disabled={creatorBusy}>提交入驻申请</button>}
                <div className="store-creator-rules">
                  <p>当前服务费率：{(creator.settings.platformFeeBps / 100).toFixed(1)}% · 结算周期 {creator.settings.settlementDays ?? 7} 天 · 兑换比例 {pointsPerYuan} 积分 = 1 元</p>
                  <p>测试模式下不产生真实资金；真实提现需管理员人工付款与核实。</p>
                </div>
              </div>
            ) : creator ? (
              <>
                <div className="store-creator-metrics">
                  <div><strong>{creator.products.length}</strong><span>商品</span></div>
                  <div><strong>{creator.sales}</strong><span>成交</span></div>
                  <div><strong>{creator.earnings.available.toLocaleString("zh-CN")}</strong><span>可结算积分</span></div>
                  <div><strong>{creator.earnings.pending.toLocaleString("zh-CN")}</strong><span>待结算</span></div>
                </div>
                <div className="store-filter-bar">
                  <button type="button" className={creatorTab === "products" ? "selected" : ""} onClick={() => setCreatorTab("products")}>商品管理</button>
                  <button type="button" className={creatorTab === "earnings" ? "selected" : ""} onClick={() => setCreatorTab("earnings")}>收益</button>
                  <button type="button" className={creatorTab === "withdraw" ? "selected" : ""} onClick={() => setCreatorTab("withdraw")}>提现</button>
                </div>

                {creatorTab === "products" && (
                  <div className="store-list">
                    <button type="button" className="store-create-product" onClick={() => openEditor()}><Plus size={16} />新建商品</button>
                    {creator.products.map((product) => (
                      <article className="store-product-row" key={product.id}>
                        <span className="store-owned-cover">{product.coverUrl ? <img src={product.coverUrl} alt="" /> : <Package size={17} />}</span>
                        <div><strong>{product.title}</strong><small>{product.pricePoints} 积分 · {PRODUCT_STATUS[product.status] || product.status}</small></div>
                        <div className="store-product-actions">
                          <button type="button" onClick={() => openEditor(product)}>编辑</button>
                          {product.status === "draft" && <button type="button" onClick={() => void submitProduct(product.id)}>提交审核</button>}
                          {product.status === "on_sale" && <button type="button" onClick={() => void submitProduct(product.id, true)}>下架</button>}
                        </div>
                      </article>
                    ))}
                    {!creator.products.length && <EmptyState icon={<Package size={20} />} title="还没有商品" note="创建第一个数字商品，提交审核后上架。" />}
                  </div>
                )}

                {creatorTab === "earnings" && (
                  <div className="store-list">
                    <div className="store-earning-grid">
                      {[["待结算", creator.earnings.pending], ["可结算", creator.earnings.available], ["提现冻结", creator.earnings.frozen], ["已结算", creator.earnings.paid]].map(([label, value]) => <div key={String(label)}><span>{label}</span><strong>{Number(value).toLocaleString("zh-CN")}</strong><small>积分</small></div>)}
                    </div>
                    <p className="store-muted">收益在订单成交后进入待结算，经过售后周期自动转为可结算；退款订单会冲正对应收益。</p>
                    <h3 className="store-subhead">提现记录</h3>
                    {creator.withdrawals.length ? creator.withdrawals.map((item) => <article className="store-order" key={item.id}><header><span>{item.withdrawal_no}</span><em>{item.status}</em></header><div className="store-order-line"><span>{item.points} 积分</span><small>预计 ¥{yuan(item.cny_cents)}</small></div></article>) : <p className="store-muted">还没有提现记录。</p>}
                  </div>
                )}

                {creatorTab === "withdraw" && (
                  <div className="store-list">
                    <div className="store-withdraw-card">
                      <small>可结算收益</small><strong>{creator.earnings.available.toLocaleString("zh-CN")} 积分</strong>
                      <label>提现积分<input type="number" min={creator.settings.minWithdrawPoints} max={creator.earnings.available} value={withdrawPoints || ""} onChange={(event) => setWithdrawPoints(Number(event.target.value) || 0)} placeholder={`最低 ${creator.settings.minWithdrawPoints}`} /></label>
                      <p>预计到账 ¥{((withdrawPoints * (1 - creator.settings.platformFeeBps / 10000)) / 100).toFixed(2)} · 手续费 {creator.settings.platformFeeBps / 100}%</p>
                      <button type="button" disabled={creatorBusy || withdrawPoints < creator.settings.minWithdrawPoints} onClick={() => void requestWithdraw()}>申请提现</button>
                    </div>
                    <h3 className="store-subhead">收款账户</h3>
                    {creator.accounts.map((account) => <div className="store-account-row" key={account.id}><span>{account.kind === "wechat" ? "微信" : account.kind === "alipay" ? "支付宝" : "银行卡"} · {account.account_name}</span><small>{account.account_masked}</small></div>)}
                    <div className="store-payout-form">
                      <select value={payout.kind} onChange={(event) => setPayout({ ...payout, kind: event.target.value })}><option value="wechat">微信收款</option><option value="alipay">支付宝</option><option value="bank">银行卡</option></select>
                      <input value={payout.accountName} onChange={(event) => setPayout({ ...payout, accountName: event.target.value })} placeholder="收款人姓名" maxLength={40} />
                      <input value={payout.accountNo} onChange={(event) => setPayout({ ...payout, accountNo: event.target.value })} placeholder="收款账号（加密保存，仅显示尾号）" maxLength={80} />
                      <button type="button" disabled={creatorBusy} onClick={() => void savePayout()}>绑定账户</button>
                    </div>
                    <p className="store-muted">提现需人工审核与实际付款核实；测试模式下不会执行真实转账。</p>
                  </div>
                )}
              </>
            ) : null}
    </div>
  );

  /* ---------------- 路由出口 ---------------- */
  const view = (() => {
    switch (route.view) {
      case "home": return renderHome();
      case "product": return renderProduct();
      case "me": return renderMe();
      case "owned": return renderOwned();
      case "orders": return renderOrders();
      case "recharges": return renderRecharges();
      case "favorites": return renderFavorites();
      case "wallet": return renderWallet();
      case "recharge": return renderRecharge();
      case "creator": return renderCreator();
      case "category": return renderListing(categories.find((item) => item.slug === route.slug)?.name || "分类");
      case "search": return renderListing(route.q ? `“${route.q}” 的结果` : "搜索结果");
      default: return renderHome();
    }
  })();

  return (
    <section className={`store-shell${route.view === "home" ? " is-home" : " is-deep"}`} aria-label="HEIKA STORE 商城">
      {view}

      {editorOpen && (
        <div className="store-editor-backdrop" role="dialog" aria-modal="true" aria-label="商品编辑">
          <div className="store-editor">
            <header><strong>{editingProduct ? "编辑商品" : "新建商品"}</strong><button type="button" aria-label="关闭" onClick={() => setEditorOpen(false)}><X size={18} /></button></header>
            <div className="store-editor-body">
              <label>标题<input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} maxLength={60} placeholder="例如：AI 工作流模板包" /></label>
              <label>一句话简介<input value={form.summary} onChange={(event) => setForm({ ...form, summary: event.target.value })} maxLength={200} /></label>
              <div className="store-form-row">
                <label>分类<select value={form.categoryId} onChange={(event) => setForm({ ...form, categoryId: event.target.value })}><option value="">未分类</option>{categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
                <label>类型<select value={form.kind} onChange={(event) => setForm({ ...form, kind: event.target.value })}><option value="digital">数字资源</option><option value="tool">工具</option><option value="membership">会员</option><option value="free">免费</option></select></label>
              </div>
              <div className="store-form-row">
                <label>积分价格<input type="number" min={0} value={form.pricePoints} onChange={(event) => setForm({ ...form, pricePoints: Number(event.target.value) || 0 })} /></label>
                <label>交付方式<select value={form.deliveryType} onChange={(event) => setForm({ ...form, deliveryType: event.target.value })}><option value="text">在线内容</option><option value="file">文件下载</option><option value="membership">会员权益</option><option value="link">外部链接</option></select></label>
              </div>
              <label>商品介绍（公开）<textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} rows={4} maxLength={8000} /></label>
              {form.deliveryType === "text" && <label>付费正文（仅购买后可见）<textarea value={form.content} onChange={(event) => setForm({ ...form, content: event.target.value })} rows={5} maxLength={20000} /></label>}
              <div className="store-form-row">
                <label>库存（留空不限）<input type="number" min={0} value={form.stock} onChange={(event) => setForm({ ...form, stock: event.target.value })} /></label>
                <label>限购<input type="number" min={1} max={99} value={form.purchaseLimit} onChange={(event) => setForm({ ...form, purchaseLimit: Number(event.target.value) || 1 })} /></label>
              </div>
              <label>使用授权<input value={form.license} onChange={(event) => setForm({ ...form, license: event.target.value })} maxLength={2000} placeholder="例如：仅限个人使用，不可转售" /></label>
              <label>售后说明<input value={form.afterSales} onChange={(event) => setForm({ ...form, afterSales: event.target.value })} maxLength={1000} /></label>
              <label>更新说明<input value={form.updateNotes} onChange={(event) => setForm({ ...form, updateNotes: event.target.value })} maxLength={1000} /></label>
              <div className="store-upload-row">
                <button type="button" onClick={() => coverRef.current?.click()}>上传封面</button>
                <button type="button" onClick={() => fileRef.current?.click()}>上传资源文件</button>
                <input ref={coverRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ""; if (file) void uploadProductFile(file, "cover"); }} />
                <input ref={fileRef} type="file" hidden multiple onChange={(event) => { const files = Array.from(event.currentTarget.files || []); event.currentTarget.value = ""; for (const file of files) void uploadProductFile(file, "product"); }} />
              </div>
              {form.coverUrl && <p className="store-muted">封面已上传</p>}
              {formFiles.length > 0 && <div className="store-file-chips">{formFiles.map((file, index) => <span key={`${file.path}-${index}`}>{file.name}<button type="button" aria-label="移除文件" onClick={() => setFormFiles((current) => current.filter((_, i) => i !== index))}><X size={11} /></button></span>)}</div>}
            </div>
            <footer><button type="button" onClick={() => setEditorOpen(false)}>取消</button><button type="button" className="primary" disabled={creatorBusy || form.title.trim().length < 2} onClick={() => void saveProduct()}>{creatorBusy ? "保存中…" : "保存"}</button></footer>
          </div>
        </div>
      )}
    </section>
  );
}
