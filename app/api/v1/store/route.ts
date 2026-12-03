import { createHash, createCipheriv, randomBytes } from "node:crypto";
import { NextRequest } from "next/server";
import {
  ApiError, context, dbError, jsonBody, respond, textField, uuid,
} from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import {
  ledgerView, orderView, pointsToYuanCents, publicProduct, signedProductFiles,
  storeSettings, yuanCentsToPoints,
} from "@/lib/server/store";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const MAX_PAGE = 24;

function intField(value: unknown, name: string, min: number, max: number) {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) throw new ApiError(400, `${name}须为 ${min}-${max} 的整数`);
  return parsed;
}

function optionalText(value: unknown, max: number) {
  if (typeof value !== "string") return null;
  const text = value.trim().slice(0, max);
  return text || null;
}

async function walletView(userId: string) {
  const db = adminClient();
  await db.from("store_wallet_accounts").upsert({ user_id: userId }, { onConflict: "user_id", ignoreDuplicates: true });
  const [{ data: account }, { data: ledger }] = await Promise.all([
    db.from("store_wallet_accounts").select("paid_points,gift_points,version,updated_at").eq("user_id", userId).maybeSingle(),
    db.from("store_ledger").select("id,bucket,delta,balance_after,kind,ref_type,ref_id,note,created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(30),
  ]);
  const settings = await storeSettings();
  const paid = Number(account?.paid_points || 0), gift = Number(account?.gift_points || 0);
  return {
    paid, gift, total: paid + gift,
    paidValueCents: pointsToYuanCents(paid, settings.pointsPerYuan),
    giftValueCents: pointsToYuanCents(gift, settings.pointsPerYuan),
    pointsPerYuan: settings.pointsPerYuan,
    version: Number(account?.version || 0),
    updatedAt: account?.updated_at ?? null,
    ledger: (ledger ?? []).map(ledgerView),
  };
}

function accountNumberMask(kind: string, value: string) {
  const compact = value.replace(/\s+/g, "");
  if (kind === "bank") return `**** **** **** ${compact.slice(-4)}`;
  if (compact.includes("@")) {
    const [name, domain] = compact.split("@");
    return `${name.slice(0, 2)}***@${domain}`;
  }
  return `${compact.slice(0, 2)}****${compact.slice(-4)}`;
}

function encryptAccount(value: string) {
  const secret = process.env.STORE_PAYOUT_SECRET || process.env.HEIKA_REAUTH_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!secret) return null;
  const key = createHash("sha256").update(secret).digest();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return `v1:${iv.toString("base64url")}:${cipher.getAuthTag().toString("base64url")}:${encrypted.toString("base64url")}`;
}

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, false);
    const me = user?.id ?? null;
    const db = adminClient();
    const p = req.nextUrl.searchParams;
    const view = p.get("view") || "home";
    const settings = await storeSettings();

    if (view === "settings" || view === "home") {
      const [{ data: categories }, { data: featured }] = await Promise.all([
        db.from("store_categories").select("id,slug,name,description,sort").eq("active", true).order("sort").order("name"),
        db.from("store_products").select("id,creator_id,category_id,title,summary,cover_url,kind,price_points,compare_points,delivery_type,featured,stock,purchase_limit,version,preview,files,license,after_sales,update_notes,status,created_at,published_at").eq("status", "on_sale").eq("featured", true).order("featured_sort").limit(6),
      ]);
      if (view === "settings") return { settings };
      const page = Math.max(1, Number(p.get("page") || 1) || 1);
      const limit = Math.min(MAX_PAGE, Math.max(1, Number(p.get("limit") || 12) || 12));
      const category = p.get("category");
      const q = (p.get("q") || "").trim();
      const sort = p.get("sort") || "featured";
      let query = db.from("store_products")
        .select("id,creator_id,category_id,title,summary,cover_url,kind,price_points,compare_points,delivery_type,featured,stock,purchase_limit,version,preview,files,license,after_sales,update_notes,status,created_at,published_at", { count: "exact" })
        .eq("status", "on_sale");
      if (category && category !== "all") {
        const { data: cat } = await db.from("store_categories").select("id").eq("slug", category).maybeSingle();
        if (cat?.id) query = query.eq("category_id", cat.id);
      }
      if (q) query = query.or(`title.ilike.%${q.replace(/[%_]/g, "")}%,summary.ilike.%${q.replace(/[%_]/g, "")}%`);
      if (sort === "price_asc") query = query.order("price_points", { ascending: true });
      else if (sort === "price_desc") query = query.order("price_points", { ascending: false });
      else if (sort === "new") query = query.order("published_at", { ascending: false });
      else query = query.order("featured", { ascending: false }).order("featured_sort").order("published_at", { ascending: false });
      const from = (page - 1) * limit;
      const { data: products, count, error } = await query.range(from, from + limit - 1);
      dbError(error);
      const wallet = me ? await walletView(me) : null;
      return {
        settings,
        categories: categories ?? [],
        featured: (featured ?? []).map((row) => publicProduct(row as Record<string, unknown>)),
        products: {
          items: (products ?? []).map((row) => publicProduct(row as Record<string, unknown>)),
          total: count ?? 0, page, limit, hasMore: (count ?? 0) > from + limit,
        },
        wallet,
        signedIn: Boolean(me),
      };
    }

    if (view === "product") {
      const id = uuid(p.get("id"), "商品");
      const { data: row, error } = await db.from("store_products")
        .select("id,creator_id,category_id,title,summary,description,content,cover_url,kind,price_points,compare_points,delivery_type,files,preview,license,after_sales,update_notes,external_url,status,featured,stock,purchase_limit,version,created_at,published_at")
        .eq("id", id).maybeSingle();
      dbError(error);
      if (!row) throw new ApiError(404, "商品不存在");
      const product = row as Record<string, unknown>;
      const isOwner = me && product.creator_id === me;
      const isStaff = Boolean(me) && (await db.from("profiles").select("role").eq("id", me).maybeSingle()).data?.role === "admin";
      if (product.status !== "on_sale" && !isOwner && !isStaff) throw new ApiError(404, "商品已下架或未上架");
      const [{ data: creator }, { data: category }, { data: entitlement }, { data: favorite }] = await Promise.all([
        db.from("profiles").select("id,nickname,avatar_url,role").eq("id", product.creator_id).maybeSingle(),
        product.category_id ? db.from("store_categories").select("id,slug,name").eq("id", product.category_id).maybeSingle() : Promise.resolve({ data: null }),
        me ? db.from("store_entitlements").select("id,status,granted_at,download_count").eq("user_id", me).eq("product_id", id).eq("status", "active").maybeSingle() : Promise.resolve({ data: null }),
        me ? db.from("store_favorites").select("product_id").eq("user_id", me).eq("product_id", id).maybeSingle() : Promise.resolve({ data: null }),
      ]);
      const files = Array.isArray(product.files) ? product.files as Array<{ name?: string; size?: number; mime?: string }> : [];
      const related = product.category_id
        ? (await db.from("store_products").select("id,creator_id,category_id,title,summary,cover_url,kind,price_points,compare_points,delivery_type,featured,stock,purchase_limit,version,status,created_at,published_at").eq("status", "on_sale").eq("category_id", product.category_id).neq("id", id).limit(4)).data
        : [];
      return {
        product: publicProduct(product),
        creator: creator ? { id: creator.id, nickname: creator.nickname, avatarUrl: creator.avatar_url, official: creator.role === "admin" } : null,
        category: category ?? null,
        owned: Boolean(entitlement),
        entitlement: entitlement ?? null,
        favorited: Boolean(favorite),
        files: files.map((file) => ({ name: file.name || "资源文件", size: Number(file.size || 0), mime: file.mime || "application/octet-stream" })),
        content: entitlement ? (product.content ?? null) : null,
        related: (related ?? []).map((row) => publicProduct(row as Record<string, unknown>)),
        settings,
      };
    }

    if (view === "categories") {
      const { data } = await db.from("store_categories").select("id,slug,name,description,sort").eq("active", true).order("sort");
      return { items: data ?? [] };
    }

    if (!me) throw new ApiError(401, "请先登录");

    if (view === "wallet") return walletView(me);

    if (view === "ledger") {
      const page = Math.max(1, Number(p.get("page") || 1) || 1);
      const limit = Math.min(50, Math.max(1, Number(p.get("limit") || 20) || 20));
      const { data, count } = await db.from("store_ledger").select("id,bucket,delta,balance_after,kind,ref_type,ref_id,note,created_at", { count: "exact" })
        .eq("user_id", me).order("created_at", { ascending: false }).range((page - 1) * limit, page * limit - 1);
      return { items: (data ?? []).map(ledgerView), total: count ?? 0, page, hasMore: (count ?? 0) > page * limit };
    }

    if (view === "orders" || view === "order") {
      let query = db.from("store_orders")
        .select("id,order_no,status,subtotal_points,discount_points,total_points,points_per_yuan,created_at,paid_at,delivered_at,refunded_at,store_order_items(id,product_id,title,price_points,quantity,snapshot,store_delivery_tasks(status,last_error))", { count: "exact" })
        .eq("buyer_id", me);
      if (view === "order") query = query.eq("id", uuid(p.get("id"), "订单"));
      const { data, error, count } = await query.order("created_at", { ascending: false }).limit(view === "order" ? 1 : 30);
      dbError(error);
      if (view === "order") {
        if (!data?.length) throw new ApiError(404, "订单不存在");
        const { data: refunds } = await db.from("store_refunds").select("id,refund_no,status,amount_points,reason,created_at,completed_at").eq("order_id", data[0].id).order("created_at", { ascending: false });
        return { order: orderView(data[0] as Record<string, unknown>), refunds: refunds ?? [] };
      }
      return { items: (data ?? []).map((row) => orderView(row as Record<string, unknown>)), total: count ?? 0 };
    }

    if (view === "entitlements") {
      const { data, error } = await db.from("store_entitlements")
        .select("id,product_id,order_id,status,granted_at,download_count,last_download_at,store_products(id,title,cover_url,kind,delivery_type,files,content)")
        .eq("user_id", me).eq("status", "active").order("granted_at", { ascending: false });
      dbError(error);
      const items = await Promise.all((data ?? []).map(async (row: Record<string, unknown>) => {
        const product = row.store_products as Record<string, unknown> | null;
        const files = product && (product.delivery_type === "file" || product.delivery_type === "text")
          ? await signedProductFiles(product.files, 300)
          : [];
        return {
          id: row.id, productId: row.product_id, orderId: row.order_id, grantedAt: row.granted_at,
          downloadCount: Number(row.download_count || 0), lastDownloadAt: row.last_download_at,
          product: product ? { id: product.id, title: product.title, coverUrl: product.cover_url, kind: product.kind, deliveryType: product.delivery_type, content: product.content ?? null } : null,
          files,
        };
      }));
      return { items };
    }

    if (view === "recharges") {
      const [{ data: rows }, { data: channels }] = await Promise.all([
        db.from("store_recharge_orders").select("id,order_no,amount_cents,points,status,channel_id,external_txn_id,submitted_at,reviewed_at,review_note,expires_at,created_at,store_payment_channels(name,kind)").eq("user_id", me).order("created_at", { ascending: false }).limit(30),
        db.from("store_payment_channels").select("id,name,kind,qr_path,account_info,instructions,min_cents,max_cents,sort,version").eq("active", true).order("sort"),
      ]);
      const withQr = await Promise.all((channels ?? []).map(async (row: Record<string, unknown>) => {
        let qrUrl: string | null = null;
        if (typeof row.qr_path === "string" && row.qr_path) {
          const { data } = await db.storage.from("store-products").createSignedUrl(row.qr_path, 600);
          qrUrl = data?.signedUrl ?? null;
        }
        return { ...row, qrUrl, qr_path: undefined };
      }));
      return { items: rows ?? [], channels: withQr, settings };
    }

    if (view === "accounts") {
      const { data } = await db.from("store_payout_accounts").select("id,kind,account_name,account_masked,status,created_at").eq("user_id", me).eq("status", "active").order("created_at", { ascending: false });
      return { items: data ?? [] };
    }

    if (view === "favorites") {
      const { data } = await db.from("store_favorites").select("created_at,store_products(id,creator_id,category_id,title,summary,cover_url,kind,price_points,compare_points,delivery_type,featured,stock,purchase_limit,version,status,created_at,published_at)").eq("user_id", me).order("created_at", { ascending: false }).limit(50);
      return { items: (data ?? []).map((row: Record<string, unknown>) => ({ createdAt: row.created_at, product: row.store_products ? publicProduct(row.store_products as Record<string, unknown>) : null })) };
    }

    if (view === "creator") {
      // 到期收益先转可结算：创作者中心展示的必须是可提现的真实余额，
      // 不能等到用户点提现才在函数里释放。
      await db.rpc("store_release_earnings");
      const [{ data: creator }, { data: products }, { data: earnings }, { data: withdrawals }, { data: accounts }] = await Promise.all([
        db.from("store_creators").select("user_id,display_name,status,bio,joined_at,approved_at").eq("user_id", me).maybeSingle(),
        db.from("store_products").select("id,title,summary,cover_url,kind,price_points,status,stock,featured,version,purchase_limit,created_at,published_at").eq("creator_id", me).order("created_at", { ascending: false }).limit(50),
        db.from("store_creator_earnings").select("amount_points,status,available_at,created_at").eq("creator_id", me),
        db.from("store_withdrawals").select("id,withdrawal_no,points,fee_points,net_points,cny_cents,status,created_at,paid_at,review_note").eq("creator_id", me).order("created_at", { ascending: false }).limit(30),
        db.from("store_payout_accounts").select("id,kind,account_name,account_masked").eq("user_id", me).eq("status", "active"),
      ]);
      const summary = { pending: 0, available: 0, frozen: 0, paid: 0, refunded: 0 };
      for (const row of earnings ?? []) {
        const key = String(row.status) as keyof typeof summary;
        if (key in summary) summary[key] += Number(row.amount_points || 0);
      }
      const { count: sales } = await db.from("store_order_items").select("id", { count: "exact", head: true }).eq("creator_id", me);
      return {
        creator: creator ?? { user_id: me, display_name: null, status: "none", bio: null, joined_at: null, approved_at: null },
        products: (products ?? []).map((row) => publicProduct(row as Record<string, unknown>)),
        earnings: summary,
        sales: sales ?? 0,
        withdrawals: withdrawals ?? [],
        accounts: accounts ?? [],
        settings,
      };
    }

    throw new ApiError(400, "未知的商城视图");
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req);
    const me = user!.id;
    const db = adminClient();
    const body = await jsonBody(req);
    const action = String(body.action || "");
    const settings = await storeSettings();

    if (action === "purchase") {
      const productId = uuid(body.productId, "商品");
      const idempotencyKey = textField(body.idempotencyKey, "请求标识", 8, 80);
      // 自购会把「充值积分」洗成「可提现收益」，真实资金开启后是套现通道，
      // 因此无论金额多少都禁止购买自己发布的商品。
      const { data: owner } = await db.from("store_products").select("creator_id").eq("id", productId).maybeSingle();
      if (owner?.creator_id === me) throw new ApiError(400, "不能购买自己发布的商品");
      if (!settings.realFundsEnabled && settings.mode === "test") {
        // 测试模式仍走完整积分账本，但不涉及任何真实收款。
      }
      const { data: orderId, error } = await db.rpc("store_purchase", { p_user: me, p_product: productId, p_idem: idempotencyKey });
      if (error) throw new ApiError(400, error.message.replace(/^.*?:\s*/, ""));
      const { data: order } = await db.from("store_orders")
        .select("id,order_no,status,subtotal_points,discount_points,total_points,points_per_yuan,created_at,paid_at,delivered_at,refunded_at,store_order_items(id,product_id,title,price_points,quantity,snapshot,store_delivery_tasks(status,last_error))")
        .eq("id", orderId).maybeSingle();
      return { order: order ? orderView(order as Record<string, unknown>) : null, wallet: await walletView(me) };
    }

    if (action === "favorite") {
      const productId = uuid(body.productId, "商品");
      if (body.value === false) await db.from("store_favorites").delete().eq("user_id", me).eq("product_id", productId);
      else await db.from("store_favorites").upsert({ user_id: me, product_id: productId }, { onConflict: "user_id,product_id", ignoreDuplicates: true });
      return { favorited: body.value !== false };
    }

    if (action === "recharge_create") {
      const amountCents = intField(body.amountCents, "充值金额", settings.minRechargeCents, settings.maxRechargeCents);
      const channelId = uuid(body.channelId, "支付渠道");
      const { data: channel } = await db.from("store_payment_channels").select("id,name,kind,version,active,min_cents,max_cents,expires_at,account_info").eq("id", channelId).maybeSingle();
      if (!channel || !channel.active) throw new ApiError(400, "该支付渠道当前不可用");
      if (channel.expires_at && new Date(channel.expires_at).getTime() < Date.now()) throw new ApiError(400, "该支付渠道已过期，请刷新后重试");
      if (amountCents < Number(channel.min_cents) || amountCents > Number(channel.max_cents)) throw new ApiError(400, "金额超出该渠道限额");
      if (settings.mode === "test" && settings.realFundsEnabled) throw new ApiError(503, "运营模式配置异常，已暂停充值");
      const points = yuanCentsToPoints(amountCents, settings.pointsPerYuan);
      if (points <= 0) throw new ApiError(400, "充值金额过小");
      const orderNo = `RC${Date.now()}${Math.floor(Math.random() * 900 + 100)}`;
      const { data: created, error } = await db.from("store_recharge_orders").insert({
        order_no: orderNo, user_id: me, amount_cents: amountCents, points,
        exchange_version: settings.exchangeVersion, points_per_yuan: settings.pointsPerYuan,
        channel_id: channel.id, channel_version: channel.version,
        channel_snapshot: { name: channel.name, kind: channel.kind, accountInfo: channel.account_info },
        status: "pending_payment", expires_at: new Date(Date.now() + 30 * 60_000).toISOString(),
      }).select("id,order_no,amount_cents,points,status,expires_at,channel_id").single();
      dbError(error);
      return { recharge: created, testMode: settings.mode === "test" || !settings.realFundsEnabled };
    }

    if (action === "recharge_submit") {
      const id = uuid(body.id, "充值单");
      const externalTxnId = textField(body.externalTxnId, "外部交易号", 3, 80);
      const proofPath = optionalText(body.proofPath, 300);
      if (proofPath && !proofPath.startsWith(`${me}/`)) throw new ApiError(400, "凭证路径无效");
      const { data: row } = await db.from("store_recharge_orders").select("id,user_id,status,expires_at").eq("id", id).maybeSingle();
      if (!row || row.user_id !== me) throw new ApiError(404, "充值单不存在");
      if (!["pending_payment", "need_more"].includes(String(row.status))) throw new ApiError(400, "该充值单已提交或已结束");
      if (row.expires_at && new Date(row.expires_at).getTime() < Date.now()) {
        await db.from("store_recharge_orders").update({ status: "expired" }).eq("id", id);
        throw new ApiError(400, "充值单已过期，请重新创建");
      }
      const { error } = await db.from("store_recharge_orders").update({
        status: "submitted", external_txn_id: externalTxnId, proof_path: proofPath,
        submitted_at: new Date().toISOString(),
      }).eq("id", id).eq("status", row.status);
      dbError(error);
      return { submitted: true };
    }

    if (action === "recharge_cancel") {
      const id = uuid(body.id, "充值单");
      const { error } = await db.from("store_recharge_orders").update({ status: "canceled" }).eq("id", id).eq("user_id", me).in("status", ["pending_payment", "need_more"]);
      dbError(error);
      return { canceled: true };
    }

    if (action === "refund_request") {
      const orderId = uuid(body.orderId, "订单");
      const reason = textField(body.reason, "退款原因", 3, 300);
      const { data: order } = await db.from("store_orders").select("id,buyer_id,status,total_points").eq("id", orderId).maybeSingle();
      if (!order || order.buyer_id !== me) throw new ApiError(404, "订单不存在");
      if (!["paid", "delivered", "delivery_failed"].includes(String(order.status))) throw new ApiError(400, "当前订单状态不能申请退款");
      const { data: existing } = await db.from("store_refunds").select("id").eq("order_id", orderId).in("status", ["pending", "approved"]).maybeSingle();
      if (existing) throw new ApiError(409, "该订单已有退款申请正在处理");
      const refundNo = `RF${Date.now()}${Math.floor(Math.random() * 900 + 100)}`;
      const { data: created, error } = await db.from("store_refunds").insert({
        refund_no: refundNo, order_id: orderId, user_id: me, amount_points: order.total_points, reason, status: "pending",
      }).select("id,refund_no,status,amount_points,created_at").single();
      dbError(error);
      return { refund: created };
    }

    if (action === "creator_apply") {
      const displayName = textField(body.displayName, "创作者名称", 2, 24);
      const bio = optionalText(body.bio, 200);
      const { error } = await db.from("store_creators").upsert({ user_id: me, display_name: displayName, bio, status: "pending" }, { onConflict: "user_id" });
      dbError(error);
      return { status: "pending" };
    }

    if (action === "product_save") {
      const id = body.id ? uuid(body.id, "商品") : null;
      const { data: creator } = await db.from("store_creators").select("status").eq("user_id", me).maybeSingle();
      const { data: profile } = await db.from("profiles").select("role").eq("id", me).maybeSingle();
      const staff = profile?.role === "admin";
      if (!staff && creator?.status !== "approved") throw new ApiError(403, "请先通过创作者入驻审核");
      const title = textField(body.title, "商品标题", 2, 60);
      const summary = optionalText(body.summary, 200);
      const description = optionalText(body.description, 8000);
      const kind = ["digital", "tool", "membership", "free", "third_party"].includes(String(body.kind)) ? String(body.kind) : "digital";
      const pricePoints = intField(body.pricePoints, "价格", 0, 100_000_000);
      const deliveryType = ["text", "file", "link", "membership", "external"].includes(String(body.deliveryType)) ? String(body.deliveryType) : "text";
      const categoryId = body.categoryId ? uuid(body.categoryId, "分类") : null;
      const files = Array.isArray(body.files) ? body.files.slice(0, 30).map((raw) => {
        const file = raw as { name?: unknown; size?: unknown; mime?: unknown; path?: unknown };
        const path = typeof file.path === "string" ? file.path.replace(/^\/+/, "") : "";
        if (!path.startsWith(`store-products/${me}/`)) throw new ApiError(400, "资源文件路径无效");
        return {
          name: String(file.name || "资源文件").slice(0, 120),
          size: Number(file.size || 0),
          mime: String(file.mime || "application/octet-stream").slice(0, 80),
          path,
        };
      }) : [];
      if (deliveryType === "file" && !files.length) throw new ApiError(400, "文件交付商品至少需要上传一个文件");
      const preview = body.preview && typeof body.preview === "object" ? body.preview as Record<string, unknown> : {};
      const payload = {
        creator_id: me, category_id: categoryId, title, summary, description, content: optionalText(body.content, 20000), kind, price_points: pricePoints,
        delivery_type: deliveryType, files, preview: { text: optionalText(preview.text, 4000), images: Array.isArray(preview.images) ? preview.images.slice(0, 6).filter((x) => typeof x === "string") : [] },
        license: optionalText(body.license, 2000), after_sales: optionalText(body.afterSales, 1000),
        update_notes: optionalText(body.updateNotes, 1000), cover_url: optionalText(body.coverUrl, 1200),
        external_url: deliveryType === "external" ? optionalText(body.externalUrl, 1200) : null,
        stock: body.stock === null || body.stock === "" || body.stock === undefined ? null : intField(body.stock, "库存", 0, 1_000_000),
        purchase_limit: body.purchaseLimit ? intField(body.purchaseLimit, "限购", 1, 99) : 1,
        status: staff ? "on_sale" : "draft",
        published_at: staff ? new Date().toISOString() : null,
      };
      if (id) {
        const { data: existing } = await db.from("store_products").select("id,creator_id,version").eq("id", id).maybeSingle();
        if (!existing || (existing.creator_id !== me && !staff)) throw new ApiError(403, "无权编辑该商品");
        if (existing.version !== Number(body.version || existing.version)) throw new ApiError(409, "商品已被修改，请刷新后重试");
        const { error } = await db.from("store_products").update(payload).eq("id", id).eq("version", existing.version);
        dbError(error);
        return { id, status: payload.status };
      }
      const { data: created, error } = await db.from("store_products").insert(payload).select("id,status").single();
      dbError(error);
      return { id: created?.id, status: created?.status };
    }

    if (action === "product_submit" || action === "product_offline") {
      const id = uuid(body.id, "商品");
      const { data: row } = await db.from("store_products").select("id,creator_id,status").eq("id", id).maybeSingle();
      if (!row || (row.creator_id !== me && (await db.from("profiles").select("role").eq("id", me).maybeSingle()).data?.role !== "admin")) throw new ApiError(403, "无权操作该商品");
      const status = action === "product_submit" ? "pending" : "off_sale";
      const { error } = await db.from("store_products").update({ status }).eq("id", id);
      dbError(error);
      return { status };
    }

    if (action === "payout_account_save") {
      const kind = ["wechat", "alipay", "bank"].includes(String(body.kind)) ? String(body.kind) : "";
      if (!kind) throw new ApiError(400, "收款方式无效");
      const accountName = textField(body.accountName, "收款人姓名", 2, 40);
      const accountNo = textField(body.accountNo, "收款账号", 4, 80);
      const masked = accountNumberMask(kind, accountNo);
      const hash = createHash("sha256").update(`${kind}:${accountNo}`).digest("hex");
      const enc = encryptAccount(accountNo);
      if (!enc) throw new ApiError(503, "结算加密密钥未配置，暂不能绑定收款账户");
      const { data: created, error } = await db.from("store_payout_accounts").upsert({
        user_id: me, kind, account_name: accountName, account_masked: masked,
        account_hash: hash, account_enc: enc, status: "active", updated_at: new Date().toISOString(),
      }, { onConflict: "user_id,kind,account_hash" }).select("id,kind,account_name,account_masked").single();
      // 表上没有 (user_id,kind,account_hash) 唯一约束时，upsert 会报错；改为插入前查重。
      if (error) {
        const { data: existing } = await db.from("store_payout_accounts").select("id").eq("user_id", me).eq("account_hash", hash).maybeSingle();
        if (existing) return { account: { id: existing.id, kind, accountName, masked } };
        const { data: inserted, error: insertError } = await db.from("store_payout_accounts").insert({
          user_id: me, kind, account_name: accountName, account_masked: masked,
          account_hash: hash, account_enc: enc, status: "active",
        }).select("id,kind,account_name,account_masked").single();
        dbError(insertError);
        return { account: inserted };
      }
      return { account: created };
    }

    if (action === "withdraw_request") {
      const points = intField(body.points, "提现积分", settings.minWithdrawPoints, 1_000_000_000);
      const accountId = uuid(body.accountId, "收款账户");
      const idempotencyKey = textField(body.idempotencyKey, "请求标识", 8, 80);
      const { data: withdrawalId, error } = await db.rpc("store_withdraw_request", {
        p_user: me, p_points: points, p_account: accountId, p_idem: idempotencyKey,
      });
      if (error) throw new ApiError(400, error.message.replace(/^.*?:\s*/, ""));
      return { withdrawalId };
    }

    throw new ApiError(400, "未知的商城操作");
  });
}
