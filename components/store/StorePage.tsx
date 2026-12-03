"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft, ArrowUpRight, BadgeCheck, Bookmark, Check, ChevronRight, CircleAlert,
  Download, FileText, Heart, Loader2, Minus, Package, Plus, RefreshCw, Search,
  Share2, ShieldCheck, ShoppingBag, Sparkles, Trash2, Wallet, X,
} from "lucide-react";
import { cloudFetch } from "@/lib/cloud";
import { MarkdownContent } from "@/components/MarkdownContent";
import { promptInApp } from "@/lib/in-app-dialog";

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
type WalletData = { paid: number; gift: number; total: number; paidValueCents: number; giftValueCents: number; pointsPerYuan: number; ledger: Array<{ id: number; bucket: string; delta: number; balanceAfter: number; kind: string; note: string | null; createdAt: string }> };
type Order = { id: string; orderNo: string; status: string; totalPoints: number; createdAt: string; items: Array<{ id: string; productId: string; title: string; pricePoints: number; quantity: number; deliveryStatus: string | null }> };
type Entitlement = { id: string; productId: string; grantedAt: string; product: { id: string; title: string; coverUrl: string | null; kind: string; deliveryType: string; content: string | null } | null; files: Array<{ name: string; size: number; mime: string; url: string | null }> };
type Recharge = { id: string; order_no: string; amount_cents: number; points: number; status: string; created_at: string; expires_at: string | null; external_txn_id: string | null; review_note: string | null; channel_id?: string };
type Channel = { id: string; name: string; kind: string; qrUrl: string | null; account_info: string | null; instructions: string | null; min_cents: number; max_cents: number; version: number };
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

function ProductCard({ product, onOpen }: { product: Product; onOpen: () => void }) {
  return (
    <button type="button" className="store-card" onClick={onOpen}>
      <span className="store-card-cover">
        {product.coverUrl
          ? <img src={product.coverUrl} alt="" loading="lazy" />
          : <span className="store-card-cover-fallback"><Package size={22} strokeWidth={1.4}/><small>{KIND_LABEL[product.kind] || "资源"}</small></span>}
        <span className="store-card-kind">{KIND_LABEL[product.kind] || "资源"}</span>
      </span>
      <span className="store-card-body">
        <strong>{product.title}</strong>
        <small>{product.summary || (product.deliveryType === "file" ? `${product.fileCount} 个资源文件` : "数字内容")}</small>
        <span className="store-card-price">
          {product.pricePoints > 0 ? <><b>{product.pricePoints.toLocaleString("zh-CN")}</b> 积分</> : <em>免费</em>}
          {product.stock === 0 && <i>已售罄</i>}
        </span>
      </span>
    </button>
  );
}

export default function StorePage({ accountId, initialProductId, onProductConsumed, onLogin, onNotice }: {
  accountId: string | null;
  initialProductId?: string | null;
  onProductConsumed?: () => void;
  onLogin: () => void;
  onNotice: (message: string) => void;
}) {
  const [view, setView] = useState<"home" | "product" | "wallet" | "orders" | "creator">("home");
  const [settings, setSettings] = useState<{ mode: string; realFundsEnabled: boolean; pointsPerYuan: number; minRechargeCents: number; maxRechargeCents: number; settlementDays?: number } | null>(null);
  const [wallet, setWallet] = useState<WalletData | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [featured, setFeatured] = useState<Product[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [category, setCategory] = useState("all");
  const [sort, setSort] = useState("featured");
  const [query, setQuery] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [detail, setDetail] = useState<{ product: Product; creator: { nickname: string; avatarUrl: string | null; official: boolean } | null; category: Category | null; owned: boolean; entitlement: { id: string; download_count: number } | null; favorited: boolean; files: Array<{ name: string; size: number; mime: string }>; content: string | null; related: Product[] } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  const [orders, setOrders] = useState<Order[]>([]);
  const [entitlements, setEntitlements] = useState<Entitlement[]>([]);
  const [recharges, setRecharges] = useState<Recharge[]>([]);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [personalTab, setPersonalTab] = useState<"owned" | "orders" | "favorites">("owned");
  const [favorites, setFavorites] = useState<Product[]>([]);
  const [rechargeOpen, setRechargeOpen] = useState(false);
  const [rechargeAmount, setRechargeAmount] = useState(10);
  const [customAmount, setCustomAmount] = useState("");
  const [channelId, setChannelId] = useState("");
  const [createdRecharge, setCreatedRecharge] = useState<Recharge | null>(null);
  const [txnId, setTxnId] = useState("");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareRooms, setShareRooms] = useState<Array<{ id: string; peer: { id: string; nickname: string } }>>([]);

  const [creator, setCreator] = useState<CreatorData | null>(null);
  const [creatorTab, setCreatorTab] = useState<"products" | "earnings" | "withdraw">("products");
  const [creatorBusy, setCreatorBusy] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [form, setForm] = useState({ title: "", summary: "", description: "", content: "", pricePoints: 0, kind: "digital", deliveryType: "text", categoryId: "", coverUrl: "", license: "", afterSales: "", updateNotes: "", stock: "", purchaseLimit: 1 });
  const [formFiles, setFormFiles] = useState<Array<{ name: string; size: number; mime: string; path: string }>>([]);
  const [withdrawPoints, setWithdrawPoints] = useState(0);
  const [payout, setPayout] = useState({ kind: "wechat", accountName: "", accountNo: "" });

  const fileRef = useRef<HTMLInputElement>(null);
  const coverRef = useRef<HTMLInputElement>(null);
  const proofRef = useRef<HTMLInputElement>(null);

  const notify = useCallback((message: string) => onNotice(message), [onNotice]);

  const loadHome = useCallback(async (nextPage = 1, append = false) => {
    if (!append) setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ view: "home", page: String(nextPage), limit: "12", sort });
      if (category !== "all") params.set("category", category);
      if (appliedQuery) params.set("q", appliedQuery);
      const data = await api<{ settings: typeof settings; categories: Category[]; featured: Product[]; products: { items: Product[]; total: number; page: number; hasMore: boolean }; wallet: WalletData | null }>(`/api/v1/store?${params.toString()}`);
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
    }
  }, [category, sort, appliedQuery]);

  useEffect(() => { void loadHome(1, false); }, [loadHome]);

  const purchaseKey = useRef<string | null>(null);
  const openProduct = useCallback(async (id: string) => {
    // 每次打开新商品都换一个购买请求标识：同一商品重复点击沿用同一个键，
    // 网络超时重试不会重复扣费；只有换商品或购买成功后才重置。
    purchaseKey.current = null;
    setDetailLoading(true);
    setView("product");
    try {
      const data = await api<typeof detail>(`/api/v1/store?view=product&id=${encodeURIComponent(id)}`);
      setDetail(data);
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : "商品打开失败");
      setView("home");
    } finally {
      setDetailLoading(false);
    }
  }, [notify]);

  const consumedProduct = useRef("");
  useEffect(() => {
    if (!initialProductId || consumedProduct.current === initialProductId) return;
    consumedProduct.current = initialProductId;
    void openProduct(initialProductId);
    onProductConsumed?.();
  }, [initialProductId, openProduct, onProductConsumed]);

  const loadPersonal = useCallback(async () => {
    if (!accountId) { onLogin(); return; }
    setView("orders");
    setLoading(true);
    try {
      const [walletData, orderData, entitlementData, favoriteData, rechargeData] = await Promise.all([
        api<WalletData>("/api/v1/store?view=wallet"),
        api<{ items: Order[] }>("/api/v1/store?view=orders"),
        api<{ items: Entitlement[] }>("/api/v1/store?view=entitlements"),
        api<{ items: Array<{ product: Product | null }> }>("/api/v1/store?view=favorites"),
        api<{ items: Recharge[]; channels: Channel[]; settings: typeof settings }>("/api/v1/store?view=recharges"),
      ]);
      setWallet(walletData);
      setOrders(orderData.items);
      setEntitlements(entitlementData.items);
      setFavorites(favoriteData.items.map((row) => row.product).filter((row): row is Product => Boolean(row)));
      setRecharges(rechargeData.items);
      setChannels(rechargeData.channels);
      if (rechargeData.settings) setSettings(rechargeData.settings);
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : "个人商城加载失败");
    } finally {
      setLoading(false);
    }
  }, [accountId, notify, onLogin]);

  const loadCreator = useCallback(async () => {
    if (!accountId) { onLogin(); return; }
    setView("creator");
    setCreatorBusy(true);
    try {
      const data = await api<CreatorData>("/api/v1/store?view=creator");
      setCreator(data);
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : "创作者中心加载失败");
    } finally {
      setCreatorBusy(false);
    }
  }, [accountId, notify, onLogin]);

  const purchase = async () => {
    if (!detail) return;
    if (!accountId) { onLogin(); return; }
    if (detail.product.pricePoints > 0 && (wallet?.total || 0) < detail.product.pricePoints) {
      setRechargeOpen(true);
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
      setDetail((current) => current ? { ...current, owned: true } : current);
      notify("购买成功，资源已加入「已购」");
      await openProduct(detail.product.id);
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : "购买失败");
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

  const openShare = async () => {
    if (!detail) return;
    setShareOpen(true);
    if (!accountId) return;
    try {
      const data = await api<{ items?: Array<{ conversation_id: string; peer?: { id: string; nickname: string } }> }>("/api/v1/messages");
      const items = Array.isArray(data.items) ? data.items : [];
      setShareRooms(items.slice(0, 20).map((row) => ({
        id: row.conversation_id,
        peer: { id: row.peer?.id || "", nickname: row.peer?.nickname || "探索者" },
      })).filter((row) => row.peer.id));
    } catch { setShareRooms([]); }
  };

  const sendShare = async (peerId: string) => {
    if (!detail) return;
    try {
      await api("/api/v1/share", {
        action: "send", resourceType: "product", resourceId: detail.product.id,
        targets: [{ peerId }], idempotencyKey: `share:${detail.product.id}:${peerId}:${crypto.randomUUID()}`,
      });
      setShareOpen(false);
      notify("已发送到会话");
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : "分享失败");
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

  const createRecharge = async () => {
    if (!accountId) { onLogin(); return; }
    const cents = customAmount ? Math.round(Number(customAmount) * 100) : rechargeAmount * 100;
    if (!Number.isFinite(cents) || cents <= 0) { notify("请输入有效金额"); return; }
    if (!channelId) { notify("请选择支付方式"); return; }
    setBusy(true);
    try {
      const data = await api<{ recharge: Recharge; testMode: boolean }>("/api/v1/store", { action: "recharge_create", amountCents: cents, channelId });
      setCreatedRecharge(data.recharge);
      notify(data.testMode ? "已创建测试充值单，不会产生真实收款" : "充值单已创建");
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
      setRechargeOpen(false);
      setCreatedRecharge(null); setTxnId(""); setProofFile(null);
      await loadPersonal();
      setPersonalTab("orders");
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : "提交失败");
    } finally {
      setBusy(false);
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

  const currentCategoryName = useMemo(() => categories.find((item) => item.slug === category)?.name || "全部", [categories, category]);
  const detailYuan = detail ? ((detail.product.pricePoints / (settings?.pointsPerYuan || 100))).toFixed(2) : "0.00";
  // 没有人工精选时，用当前真实在售商品补足编辑位，避免首页出现空白 hero。
  const editorial = featured.length ? featured : products.slice(0, 3);

  return (
    <section className="store-shell" aria-label="HEIKA STORE 商城">
      <header className="store-header">
        <div className="store-brand">
          <span className="store-brand-mark"><ShoppingBag size={16} strokeWidth={1.8}/></span>
          <div><strong>HEIKA STORE</strong><small>精选 AI 与数字资源</small></div>
        </div>
        <div className="store-header-actions">
          <button type="button" className="store-wallet-chip" onClick={() => { if (!accountId) { onLogin(); return; } void loadPersonal(); setPersonalTab("owned"); }}>
            <Wallet size={14}/><span>{wallet ? `${wallet.total.toLocaleString("zh-CN")}` : "登录"}</span><small>积分</small>
          </button>
          <button type="button" className="store-icon-btn" aria-label="创作者中心" onClick={() => void loadCreator()}><Sparkles size={16}/></button>
        </div>
      </header>

      {view === "home" && (
        <>
          <div className="store-search">
            <Search size={16}/>
            <input value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { setAppliedQuery(query.trim()); setPage(1); } }} placeholder="搜索商品、工具或资源" aria-label="搜索商品" maxLength={40}/>
            {query && <button type="button" aria-label="清空搜索" onClick={() => { setQuery(""); setAppliedQuery(""); }}><X size={14}/></button>}
          </div>

          <div className="store-category-row" role="tablist" aria-label="商品分类">
            <button type="button" role="tab" aria-selected={category === "all"} className={category === "all" ? "selected" : ""} onClick={() => setCategory("all")}>全部</button>
            {categories.map((item) => <button type="button" role="tab" key={item.id} aria-selected={category === item.slug} className={category === item.slug ? "selected" : ""} onClick={() => setCategory(item.slug)}>{item.name}</button>)}
          </div>

          {!loading && editorial.length > 0 && (
            <section className="store-editorial" aria-label="编辑精选">
              <button type="button" className="store-hero" onClick={() => void openProduct(editorial[0].id)}>
                <span className="store-hero-cover">{editorial[0].coverUrl ? <img src={editorial[0].coverUrl} alt=""/> : <Package size={28}/>}</span>
                <span className="store-hero-copy">
                  <small>编辑精选</small>
                  <strong>{editorial[0].title}</strong>
                  <span>{editorial[0].summary || "HEIKA 精选数字资源"}</span>
                  <em>{editorial[0].pricePoints > 0 ? `${editorial[0].pricePoints.toLocaleString("zh-CN")} 积分` : "免费获取"} <ArrowUpRight size={12}/></em>
                </span>
              </button>
              <div className="store-editorial-side">
                {editorial.slice(1, 3).map((item) => (
                  <button type="button" key={item.id} onClick={() => void openProduct(item.id)}>
                    <span>{item.coverUrl ? <img src={item.coverUrl} alt=""/> : <Package size={17}/>}</span>
                    <strong>{item.title}</strong>
                    <small>{item.pricePoints > 0 ? `${item.pricePoints} 积分` : "免费"}</small>
                  </button>
                ))}
              </div>
            </section>
          )}

          <div className="store-section-head">
            <div><h2>{appliedQuery ? `“${appliedQuery}” 的结果` : currentCategoryName}</h2><p>{total} 件商品 · 真实在售</p></div>
            <select value={sort} onChange={(event) => setSort(event.target.value)} aria-label="商品排序">
              <option value="featured">精选优先</option>
              <option value="new">最新上架</option>
              <option value="price_asc">积分从低到高</option>
              <option value="price_desc">积分从高到低</option>
            </select>
          </div>

          {loading && !products.length && <div className="store-grid">{[0,1,2,3].map((item) => <div className="store-card skeleton" key={item}/>)}</div>}
          {!loading && error && <div className="store-empty"><CircleAlert size={22}/><strong>商城加载失败</strong><span>{error}</span><button type="button" onClick={() => void loadHome(1)}>重试</button></div>}
          {!loading && !error && !products.length && <div className="store-empty"><ShoppingBag size={24}/><strong>{appliedQuery ? "没有找到相关商品" : "这个分类还没有商品"}</strong><span>{appliedQuery ? "换个关键词再试试。" : "创作者上架后会出现在这里。"}</span></div>}
          {!!products.length && <div className="store-grid">{products.map((product) => <ProductCard key={product.id} product={product} onOpen={() => void openProduct(product.id)}/>)}</div>}
          {hasMore && <button type="button" className="store-more" disabled={loading} onClick={() => void loadHome(page + 1, true)}>{loading ? <Loader2 size={15} className="spin"/> : null}加载更多</button>}

          <div className="store-quick-links">
            <button type="button" onClick={() => { void loadPersonal(); setPersonalTab("owned"); }}><Package size={16}/>我的已购</button>
            <button type="button" onClick={() => { void loadPersonal(); setPersonalTab("orders"); }}><FileText size={16}/>订单与充值</button>
            <button type="button" onClick={() => void loadCreator()}><Sparkles size={16}/>创作者中心</button>
          </div>
          <p className="store-footnote">
            {settings?.mode === "test" || !settings?.realFundsEnabled
              ? "当前为测试模式：积分为站内测试积分，不产生真实收款，也不可提现。"
              : "真实资金模式已由管理员开启；充值需人工核实到账，提现需人工审核。"}
          </p>
        </>
      )}

      {view === "product" && (
        <div className="store-detail">
          <header className="store-detail-bar">
            <button type="button" aria-label="返回商城" onClick={() => { setView("home"); setDetail(null); }}><ArrowLeft size={20}/></button>
            <div>
              <button type="button" aria-label="收藏商品" className={detail?.favorited ? "active" : ""} onClick={() => void toggleFavorite()}><Heart size={18} fill={detail?.favorited ? "currentColor" : "none"}/></button>
              <button type="button" aria-label="分享商品" onClick={() => void openShare()}><Share2 size={18}/></button>
            </div>
          </header>
          {detailLoading && <div className="store-detail-loading"><Loader2 size={20} className="spin"/><span>正在加载商品…</span></div>}
          {!detailLoading && !detail && <div className="store-empty"><CircleAlert size={22}/><strong>商品不可访问</strong><span>可能已下架或没有权限。</span><button type="button" onClick={() => setView("home")}>返回商城</button></div>}
          {detail && (
            <>
              <div className="store-detail-cover">{detail.product.coverUrl ? <img src={detail.product.coverUrl} alt=""/> : <span><Package size={34}/><small>{KIND_LABEL[detail.product.kind]}</small></span>}</div>
              <div className="store-detail-head">
                <div className="store-detail-meta"><span>{detail.category?.name || KIND_LABEL[detail.product.kind]}</span>{detail.product.featured && <em>编辑精选</em>}{detail.product.stock === 0 && <i>已售罄</i>}</div>
                <h1>{detail.product.title}</h1>
                <p>{detail.product.summary}</p>
                <div className="store-detail-author">
                  <span>{detail.creator?.nickname?.slice(0, 1) || "H"}</span>
                  <div><strong>{detail.creator?.nickname || "HEIKA 官方"}{detail.creator?.official && <BadgeCheck size={13}/>}</strong><small>{detail.creator?.official ? "官方认证" : "创作者"}</small></div>
                </div>
              </div>

              <div className="store-detail-price">
                <div><strong>{detail.product.pricePoints > 0 ? detail.product.pricePoints.toLocaleString("zh-CN") : "免费"}</strong>{detail.product.pricePoints > 0 && <span>积分</span>}<small>约 ¥{detailYuan}</small></div>
                <em>{detail.product.deliveryType === "file" ? `含 ${detail.product.fileCount} 个资源文件` : detail.product.deliveryType === "text" ? "购买后在线阅读" : detail.product.deliveryType === "membership" ? "会员权益" : "交付说明见详情"}</em>
              </div>

              <section className="store-detail-block">
                <h2>资源清单</h2>
                {detail.files.length ? <ul>{detail.files.map((file) => <li key={file.name}><FileText size={14}/><span>{file.name}</span><small>{sizeText(file.size)}</small></li>)}</ul> : <p className="store-muted">该商品为在线内容或会员权益，不含可下载文件。</p>}
              </section>

              {detail.product.preview.text && <section className="store-detail-block"><h2>免费预览</h2><div className="store-prose"><MarkdownContent source={detail.product.preview.text}/></div></section>}

              {detail.product.description && <section className="store-detail-block"><h2>商品介绍</h2><div className="store-prose"><MarkdownContent source={detail.product.description}/></div></section>}

              {detail.owned && detail.content && <section className="store-detail-block store-owned-content"><h2><ShieldCheck size={15}/> 已购内容</h2><div className="store-prose"><MarkdownContent source={detail.content}/></div></section>}
              {detail.owned && detail.files.length > 0 && <section className="store-detail-block"><h2>已购文件</h2><div className="store-owned-files">{detail.files.map((file, index) => <button type="button" key={file.name} onClick={() => void downloadEntitlement(detail.entitlement?.id || "", index)}><Download size={14}/>{file.name}<small>{sizeText(file.size)}</small></button>)}</div></section>}

              {detail.product.license && <section className="store-detail-block"><h2>使用授权</h2><p>{detail.product.license}</p></section>}
              {detail.product.afterSales && <section className="store-detail-block"><h2>售后说明</h2><p>{detail.product.afterSales}</p></section>}
              {detail.product.updateNotes && <section className="store-detail-block"><h2>更新说明</h2><p>{detail.product.updateNotes}</p></section>}

              {detail.related.length > 0 && <section className="store-detail-block"><h2>相关推荐</h2><div className="store-grid compact">{detail.related.map((product) => <ProductCard key={product.id} product={product} onOpen={() => void openProduct(product.id)}/>)}</div></section>}

              <div className="store-buybar">
                <div><strong>{detail.product.pricePoints > 0 ? `${detail.product.pricePoints.toLocaleString("zh-CN")} 积分` : "免费"}</strong><small>{detail.owned ? "已拥有该资源" : detail.product.pricePoints > 0 ? `约 ¥${detailYuan}` : "直接获取"}</small></div>
                {detail.owned
                  ? <button type="button" className="store-buy secondary" onClick={() => { void loadPersonal(); setPersonalTab("owned"); }}>查看已购</button>
                  : detail.product.creatorId === accountId
                    ? <button type="button" className="store-buy secondary" onClick={() => { setView("creator"); setCreatorTab("products"); void loadCreator(); }}>这是我发布的商品</button>
                  : detail.product.stock === 0
                    ? <button type="button" className="store-buy" disabled>已售罄</button>
                    : <button type="button" className="store-buy" disabled={busy} onClick={() => void purchase()}>{busy ? <Loader2 size={16} className="spin"/> : null}{detail.product.pricePoints > 0 ? "积分购买" : "免费获取"}</button>}
              </div>
            </>
          )}
        </div>
      )}

      {(view === "orders" || view === "wallet") && (
        <div className="store-personal">
          <header className="store-detail-bar"><button type="button" aria-label="返回商城" onClick={() => setView("home")}><ArrowLeft size={20}/></button><strong>我的商城</strong><span/></header>
          <div className="store-wallet-panel">
            <small>购物积分</small>
            <strong>{(wallet?.total || 0).toLocaleString("zh-CN")}</strong>
            <p>约 ¥{((wallet?.total || 0) / (wallet?.pointsPerYuan || 100)).toFixed(2)} · 实付 {wallet?.paid || 0} / 赠送 {wallet?.gift || 0}</p>
            <div><button type="button" onClick={() => setRechargeOpen(true)}><Plus size={14}/>充值</button><button type="button" onClick={() => { void loadPersonal(); setPersonalTab("orders"); }}><FileText size={14}/>明细</button></div>
          </div>
          <div className="store-filter-bar" role="tablist">
            <button type="button" role="tab" aria-selected={personalTab === "owned"} className={personalTab === "owned" ? "selected" : ""} onClick={() => setPersonalTab("owned")}>已购资源</button>
            <button type="button" role="tab" aria-selected={personalTab === "orders"} className={personalTab === "orders" ? "selected" : ""} onClick={() => setPersonalTab("orders")}>订单与充值</button>
            <button type="button" role="tab" aria-selected={personalTab === "favorites"} className={personalTab === "favorites" ? "selected" : ""} onClick={() => setPersonalTab("favorites")}>商品收藏</button>
          </div>

          {loading && <div className="store-empty"><Loader2 size={18} className="spin"/><span>正在加载…</span></div>}

          {!loading && personalTab === "owned" && (entitlements.length ? <div className="store-list">{entitlements.map((item) => (
            <article className="store-owned-item" key={item.id}>
              <span className="store-owned-cover">{item.product?.coverUrl ? <img src={item.product.coverUrl} alt=""/> : <Package size={18}/>}</span>
              <div><strong>{item.product?.title || "已购资源"}</strong><small>获得于 {dateText(item.grantedAt)} · 下载 {item.files.length} 个文件</small>
                {item.product?.content && <details><summary>查看内容</summary><div className="store-prose"><MarkdownContent source={item.product.content}/></div></details>}
                {item.files.length > 0 && <div className="store-owned-files">{item.files.map((file, index) => <button type="button" key={file.name} onClick={() => void downloadEntitlement(item.id, index)}><Download size={13}/>{file.name}</button>)}</div>}
              </div>
            </article>
          ))}</div> : <div className="store-empty"><Package size={22}/><strong>还没有已购资源</strong><span>购买成功后可在这里随时访问。</span><button type="button" onClick={() => setView("home")}>去逛逛</button></div>)}

          {!loading && personalTab === "orders" && (
            <div className="store-list">
              {orders.length ? orders.map((order) => (
                <article className="store-order" key={order.id}>
                  <header><span>{order.orderNo}</span><em className={`status-${order.status}`}>{ORDER_STATUS[order.status] || order.status}</em></header>
                  {order.items.map((item) => <div className="store-order-line" key={item.id}><span>{item.title}</span><small>{item.pricePoints} 积分 × {item.quantity}</small></div>)}
                  <footer><small>{dateText(order.createdAt)} · 合计 {order.totalPoints} 积分</small>{["paid", "delivered", "delivery_failed"].includes(order.status) && <button type="button" onClick={() => void requestRefund(order)}>申请退款</button>}</footer>
                </article>
              )) : <div className="store-empty compact"><FileText size={20}/><strong>还没有订单</strong><span>购买记录会保存在这里。</span></div>}
              <h3 className="store-subhead">充值记录</h3>
              {recharges.length ? recharges.map((item) => (
                <article className="store-order" key={item.id}>
                  <header><span>{item.order_no}</span><em className={`status-${item.status}`}>{RECHARGE_STATUS[item.status] || item.status}</em></header>
                  <div className="store-order-line"><span>充值 ¥{yuan(item.amount_cents)}</span><small>+{item.points} 积分</small></div>
                  <footer><small>{dateText(item.created_at)}{item.review_note ? ` · ${item.review_note}` : ""}</small></footer>
                </article>
              )) : <div className="store-empty compact"><Wallet size={20}/><strong>还没有充值记录</strong><span>充值到账后积分可用于购买资源。</span></div>}
              <h3 className="store-subhead">积分明细</h3>
              <div className="store-ledger">{(wallet?.ledger || []).map((row) => <div key={row.id}><span>{row.note || row.kind}</span><small>{dateText(row.createdAt)}</small><b className={row.delta > 0 ? "up" : "down"}>{row.delta > 0 ? "+" : ""}{row.delta}</b></div>)}</div>
            </div>
          )}

          {!loading && personalTab === "favorites" && (favorites.length ? <div className="store-grid compact">{favorites.map((product) => <ProductCard key={product.id} product={product} onOpen={() => void openProduct(product.id)}/>)}</div> : <div className="store-empty"><Heart size={22}/><strong>还没有收藏商品</strong><span>在商品详情点击心形即可收藏。</span></div>)}
        </div>
      )}

      {view === "creator" && (
        <div className="store-creator">
          <header className="store-detail-bar"><button type="button" aria-label="返回商城" onClick={() => setView("home")}><ArrowLeft size={20}/></button><strong>创作者中心</strong><span/></header>
          {creatorBusy && !creator && <div className="store-empty"><Loader2 size={18} className="spin"/><span>正在加载创作者数据…</span></div>}
          {creator && creator.creator.status !== "approved" && (
            <div className="store-creator-apply">
              <Sparkles size={24}/>
              <h2>{creator.creator.status === "pending" ? "入驻审核中" : creator.creator.status === "suspended" ? "创作者权限已暂停" : "成为 HEIKA 创作者"}</h2>
              <p>{creator.creator.status === "pending" ? "管理员审核通过后即可上架数字商品。审核期间可以先了解结算规则。" : creator.creator.status === "suspended" ? "请联系管理员了解暂停原因与恢复条件。" : "发布 AI 资源、模板、教程或工具。平台按成交积分收取服务费，收益经过售后期后可申请提现。"}</p>
              {creator.creator.status === "none" && <button type="button" onClick={() => void applyCreator()} disabled={creatorBusy}>提交入驻申请</button>}
              <div className="store-creator-rules"><p>当前服务费率：{(creator.settings.platformFeeBps / 100).toFixed(1)}% · 结算周期 {creator.settings.settlementDays ?? 7} 天 · 兑换比例 100 积分 = 1 元</p><p>测试模式下不产生真实资金；真实提现需管理员人工付款与核实。</p></div>
            </div>
          )}
          {creator && creator.creator.status === "approved" && (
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

              {creatorTab === "products" && <div className="store-list">
                <button type="button" className="store-create-product" onClick={() => openEditor()}><Plus size={16}/>新建商品</button>
                {creator.products.map((product) => <article className="store-product-row" key={product.id}>
                  <span className="store-owned-cover">{product.coverUrl ? <img src={product.coverUrl} alt=""/> : <Package size={17}/>}</span>
                  <div><strong>{product.title}</strong><small>{product.pricePoints} 积分 · {product.status === "on_sale" ? "在售" : product.status === "pending" ? "审核中" : product.status === "rejected" ? "已驳回" : product.status === "off_sale" ? "已下架" : "草稿"}</small></div>
                  <div className="store-product-actions">
                    <button type="button" onClick={() => openEditor(product)}>编辑</button>
                    {product.status === "draft" && <button type="button" onClick={() => void submitProduct(product.id)}>提交审核</button>}
                    {product.status === "on_sale" && <button type="button" onClick={() => void submitProduct(product.id, true)}>下架</button>}
                  </div>
                </article>)}
                {!creator.products.length && <div className="store-empty compact"><Package size={20}/><strong>还没有商品</strong><span>创建第一个数字商品，提交审核后上架。</span></div>}
              </div>}

              {creatorTab === "earnings" && <div className="store-list">
                <div className="store-earning-grid">
                  {[["待结算", creator.earnings.pending], ["可结算", creator.earnings.available], ["提现冻结", creator.earnings.frozen], ["已结算", creator.earnings.paid]].map(([label, value]) => <div key={String(label)}><span>{label}</span><strong>{Number(value).toLocaleString("zh-CN")}</strong><small>积分</small></div>)}
                </div>
                <p className="store-muted">收益在订单成交后进入待结算，经过售后周期自动转为可结算；退款订单会冲正对应收益。</p>
                <h3 className="store-subhead">提现记录</h3>
                {creator.withdrawals.length ? creator.withdrawals.map((item) => <article className="store-order" key={item.id}><header><span>{item.withdrawal_no}</span><em>{item.status}</em></header><div className="store-order-line"><span>{item.points} 积分</span><small>预计 ¥{yuan(item.cny_cents)}</small></div></article>) : <div className="store-empty compact"><span>还没有提现记录。</span></div>}
              </div>}

              {creatorTab === "withdraw" && <div className="store-list">
                <div className="store-withdraw-card">
                  <small>可结算收益</small><strong>{creator.earnings.available.toLocaleString("zh-CN")} 积分</strong>
                  <label>提现积分<input type="number" min={creator.settings.minWithdrawPoints} max={creator.earnings.available} value={withdrawPoints || ""} onChange={(event) => setWithdrawPoints(Number(event.target.value) || 0)} placeholder={`最低 ${creator.settings.minWithdrawPoints}`}/></label>
                  <p>预计到账 ¥{((withdrawPoints * (1 - creator.settings.platformFeeBps / 10000)) / 100).toFixed(2)} · 手续费 {creator.settings.platformFeeBps / 100}%</p>
                  <button type="button" disabled={creatorBusy || withdrawPoints < creator.settings.minWithdrawPoints} onClick={() => void requestWithdraw()}>申请提现</button>
                </div>
                <h3 className="store-subhead">收款账户</h3>
                {creator.accounts.map((account) => <div className="store-account-row" key={account.id}><span>{account.kind === "wechat" ? "微信" : account.kind === "alipay" ? "支付宝" : "银行卡"} · {account.account_name}</span><small>{account.account_masked}</small></div>)}
                <div className="store-payout-form">
                  <select value={payout.kind} onChange={(event) => setPayout({ ...payout, kind: event.target.value })}><option value="wechat">微信收款</option><option value="alipay">支付宝</option><option value="bank">银行卡</option></select>
                  <input value={payout.accountName} onChange={(event) => setPayout({ ...payout, accountName: event.target.value })} placeholder="收款人姓名" maxLength={40}/>
                  <input value={payout.accountNo} onChange={(event) => setPayout({ ...payout, accountNo: event.target.value })} placeholder="收款账号（加密保存，仅显示尾号）" maxLength={80}/>
                  <button type="button" disabled={creatorBusy} onClick={() => void savePayout()}>绑定账户</button>
                </div>
                <p className="store-muted">提现需人工审核与实际付款核实；测试模式下不会执行真实转账。</p>
              </div>}
            </>
          )}
        </div>
      )}

      {editorOpen && (
        <div className="store-editor-backdrop" role="dialog" aria-modal="true" aria-label="商品编辑">
          <div className="store-editor">
            <header><strong>{editingProduct ? "编辑商品" : "新建商品"}</strong><button type="button" aria-label="关闭" onClick={() => setEditorOpen(false)}><X size={18}/></button></header>
            <div className="store-editor-body">
              <label>标题<input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} maxLength={60} placeholder="例如：AI 工作流模板包"/></label>
              <label>一句话简介<input value={form.summary} onChange={(event) => setForm({ ...form, summary: event.target.value })} maxLength={200}/></label>
              <div className="store-form-row">
                <label>分类<select value={form.categoryId} onChange={(event) => setForm({ ...form, categoryId: event.target.value })}><option value="">未分类</option>{categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
                <label>类型<select value={form.kind} onChange={(event) => setForm({ ...form, kind: event.target.value })}><option value="digital">数字资源</option><option value="tool">工具</option><option value="membership">会员</option><option value="free">免费</option></select></label>
              </div>
              <div className="store-form-row">
                <label>积分价格<input type="number" min={0} value={form.pricePoints} onChange={(event) => setForm({ ...form, pricePoints: Number(event.target.value) || 0 })}/></label>
                <label>交付方式<select value={form.deliveryType} onChange={(event) => setForm({ ...form, deliveryType: event.target.value })}><option value="text">在线内容</option><option value="file">文件下载</option><option value="membership">会员权益</option><option value="link">外部链接</option></select></label>
              </div>
              <label>商品介绍（公开）<textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} rows={4} maxLength={8000}/></label>
              {form.deliveryType === "text" && <label>付费正文（仅购买后可见）<textarea value={form.content} onChange={(event) => setForm({ ...form, content: event.target.value })} rows={5} maxLength={20000}/></label>}
              <div className="store-form-row">
                <label>库存（留空不限）<input type="number" min={0} value={form.stock} onChange={(event) => setForm({ ...form, stock: event.target.value })}/></label>
                <label>限购<input type="number" min={1} max={99} value={form.purchaseLimit} onChange={(event) => setForm({ ...form, purchaseLimit: Number(event.target.value) || 1 })}/></label>
              </div>
              <label>使用授权<input value={form.license} onChange={(event) => setForm({ ...form, license: event.target.value })} maxLength={2000} placeholder="例如：仅限个人使用，不可转售"/></label>
              <label>售后说明<input value={form.afterSales} onChange={(event) => setForm({ ...form, afterSales: event.target.value })} maxLength={1000}/></label>
              <label>更新说明<input value={form.updateNotes} onChange={(event) => setForm({ ...form, updateNotes: event.target.value })} maxLength={1000}/></label>
              <div className="store-upload-row">
                <button type="button" onClick={() => coverRef.current?.click()}>上传封面</button>
                <button type="button" onClick={() => fileRef.current?.click()}>上传资源文件</button>
                <input ref={coverRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ""; if (file) void uploadProductFile(file, "cover"); }}/>
                <input ref={fileRef} type="file" hidden multiple onChange={(event) => { const files = Array.from(event.currentTarget.files || []); event.currentTarget.value = ""; for (const file of files) void uploadProductFile(file, "product"); }}/>
              </div>
              {form.coverUrl && <p className="store-muted">封面已上传</p>}
              {formFiles.length > 0 && <div className="store-file-chips">{formFiles.map((file, index) => <span key={`${file.path}-${index}`}>{file.name}<button type="button" aria-label="移除文件" onClick={() => setFormFiles((current) => current.filter((_, i) => i !== index))}><X size={11}/></button></span>)}</div>}
            </div>
            <footer><button type="button" onClick={() => setEditorOpen(false)}>取消</button><button type="button" className="primary" disabled={creatorBusy || form.title.trim().length < 2} onClick={() => void saveProduct()}>{creatorBusy ? "保存中…" : "保存"}</button></footer>
          </div>
        </div>
      )}

      {shareOpen && detail && (
        <div className="store-modal-backdrop" role="dialog" aria-modal="true" aria-label="分享商品">
          <div className="store-modal">
            <header><strong>分享商品</strong><button type="button" aria-label="关闭" onClick={() => setShareOpen(false)}><X size={18}/></button></header>
            <button type="button" className="store-copy-link" onClick={async () => { try { await navigator.clipboard.writeText(`${window.location.origin}/store/${detail.product.id}`); notify("商品链接已复制"); } catch { notify("复制失败"); } }}>复制商品链接</button>
            <h3>发送到会话</h3>
            {!accountId && <p className="store-muted">登录后可发送到私信。</p>}
            {shareRooms.length ? shareRooms.map((room) => <button type="button" className="store-share-row" key={room.id} onClick={() => void sendShare(room.peer.id)}><span>{room.peer.nickname.slice(0, 1)}</span><strong>{room.peer.nickname}</strong><ChevronRight size={15}/></button>) : accountId ? <p className="store-muted">暂无可发送的会话，先在消息页发起聊天。</p> : null}
          </div>
        </div>
      )}

      {rechargeOpen && (
        <div className="store-modal-backdrop" role="dialog" aria-modal="true" aria-label="充值购物积分">
          <div className="store-modal store-recharge">
            <header><strong>充值购物积分</strong><button type="button" aria-label="关闭" onClick={() => { setRechargeOpen(false); setCreatedRecharge(null); }}><X size={18}/></button></header>
            {!createdRecharge ? <>
              <p className="store-muted">充值比例：100 积分 = 1 元（由管理员配置）。{settings?.mode === "test" || !settings?.realFundsEnabled ? "当前为测试模式，不产生真实收款。" : "请按渠道说明完成付款后提交交易号，等待人工核实。"}</p>
              <div className="store-amount-grid">{[5, 10, 20, 30, 50, 100].map((amount) => <button type="button" key={amount} className={!customAmount && rechargeAmount === amount ? "selected" : ""} onClick={() => { setRechargeAmount(amount); setCustomAmount(""); }}>¥{amount}<small>{amount * (settings?.pointsPerYuan || 100)} 积分</small></button>)}</div>
              <label>自定义金额<input type="number" min={(settings?.minRechargeCents || 500) / 100} max={(settings?.maxRechargeCents || 100000) / 100} value={customAmount} onChange={(event) => setCustomAmount(event.target.value)} placeholder={`${(settings?.minRechargeCents || 500) / 100} - ${(settings?.maxRechargeCents || 100000) / 100} 元`}/></label>
              <div className="store-channel-list">{channels.length ? channels.map((channel) => <button type="button" key={channel.id} className={channelId === channel.id ? "selected" : ""} onClick={() => setChannelId(channel.id)}><span>{channel.kind === "wechat" ? "微信支付" : channel.kind === "alipay" ? "支付宝" : "银行转账"}<small>{channel.name}</small></span>{channel.qrUrl && <img src={channel.qrUrl} alt="收款码"/>}</button>) : <p className="store-muted">管理员暂未开放充值渠道。</p>}</div>
              {channels.find((channel) => channel.id === channelId)?.instructions && <p className="store-muted">{channels.find((channel) => channel.id === channelId)?.instructions}</p>}
              <button type="button" className="store-primary-wide" disabled={busy || !channels.length} onClick={() => void createRecharge()}>{busy ? "创建中…" : "创建充值单"}</button>
            </> : <>
              <div className="store-recharge-created">
                <small>充值单 {createdRecharge.order_no}</small>
                <strong>¥{yuan(createdRecharge.amount_cents)}</strong>
                <span>到账 {createdRecharge.points} 积分</span>
                <p>请完成付款后填写外部交易号。人工核实到账前不会增加积分；截图与自报金额不能单独作为到账依据。</p>
                {channels.find((channel) => channel.id === createdRecharge.channel_id)?.qrUrl && <img src={channels.find((channel) => channel.id === createdRecharge.channel_id)?.qrUrl || ""} alt="渠道收款码"/>}
              </div>
              <label>外部交易号<input value={txnId} onChange={(event) => setTxnId(event.target.value)} maxLength={80} placeholder="微信/支付宝账单中的交易单号"/></label>
              <button type="button" className="store-proof-btn" onClick={() => proofRef.current?.click()}>{proofFile ? proofFile.name : "上传付款凭证（可选）"}</button>
              <input ref={proofRef} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" hidden onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ""; if (file) setProofFile(file); }}/>
              <button type="button" className="store-primary-wide" disabled={busy} onClick={() => void submitRecharge()}>{busy ? "提交中…" : "我已付款，提交核实"}</button>
              <button type="button" className="store-text-btn" onClick={() => setCreatedRecharge(null)}>返回修改金额</button>
            </>}
          </div>
        </div>
      )}
    </section>
  );
}
