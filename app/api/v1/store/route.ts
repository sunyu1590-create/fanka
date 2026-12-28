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
import { StoreCurrencyError } from "@/lib/store-currency";
import { rankStoreRecommendations } from "@/lib/store-recommendations";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const MAX_PAGE = 24;

function storeErrorText(message: string) {
  return message.replaceAll("积分", "黑卡币");
}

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

function validateHttpUrl(raw: string, fieldName: string) {
  try {
    const url = new URL(raw);
    if ((url.protocol !== "https:" && url.protocol !== "http:") || url.username || url.password) {
      throw new Error("invalid");
    }
    return url.toString();
  } catch {
    throw new ApiError(400, `${fieldName}须为有效的 HTTP/HTTPS 地址`);
  }
}

function storageObjectPath(value: unknown, bucket: string, ownerId: string) {
  if (typeof value !== "string" || !value) return null;
  let path = value;
  const prefix = `${bucket}/`;
  if (path.startsWith(prefix)) path = path.slice(prefix.length);
  if (path.startsWith("http://") || path.startsWith("https://")) {
    try {
      const url = new URL(path);
      const markers = [`/storage/v1/object/sign/${bucket}/`, `/storage/v1/object/public/${bucket}/`];
      const marker = markers.find((candidate) => url.pathname.includes(candidate));
      if (!marker) return null;
      path = decodeURIComponent(url.pathname.slice(url.pathname.indexOf(marker) + marker.length));
    } catch {
      return null;
    }
  }
  if (!path.startsWith(`${ownerId}/`) || path.split("/").some((part) => !part || part === "." || part === "..")) return null;
  return path;
}

async function productWithSignedCover(db: ReturnType<typeof adminClient>, row: Record<string, unknown>) {
  const creatorId = String(row.creator_id || "");
  const rawCover = typeof row.cover_url === "string" ? row.cover_url : null;
  const path = storageObjectPath(rawCover, "store-products", creatorId);
  const isStoreCover = Boolean(path?.startsWith(`${creatorId}/cover-`));
  const { data: signed } = isStoreCover && path
    ? await db.storage.from("store-products").createSignedUrl(path, 3600)
    : { data: null };
  return {
    ...publicProduct({ ...row, cover_url: isStoreCover ? signed?.signedUrl ?? null : rawCover }),
    coverPath: isStoreCover && path ? `store-products/${path}` : null,
  };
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
  const secret = (process.env.STORE_PAYOUT_SECRET || process.env.HEIKA_REAUTH_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (secret.length < 32) return null;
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

    if (view === "settings") return { settings };

    if (view === "home") {
      const [{ data: categories }, { data: featured }] = await Promise.all([
        db.from("store_categories").select("id,slug,name,description,sort").eq("active", true).order("sort").order("name"),
        db.from("store_products").select("id,creator_id,category_id,title,summary,cover_url,kind,price_points,compare_points,delivery_type,featured,stock,purchase_limit,version,status,created_at,published_at").eq("status", "on_sale").eq("featured", true).order("featured_sort").limit(6),
      ]);
      const page = Math.max(1, Number(p.get("page") || 1) || 1);
      const limit = Math.min(MAX_PAGE, Math.max(1, Number(p.get("limit") || 12) || 12));
      const category = p.get("category");
      const q = (p.get("q") || "").trim().slice(0, 40).replace(/[%,_()\\]/g, " ").replace(/\s+/g, " ").trim();
      const requestedSort = p.get("sort") || "featured";
      const sort = ["featured", "new", "price_asc", "price_desc"].includes(requestedSort) ? requestedSort : "featured";
      const requestedKind = p.get("kind") || "";
      const kind = ["digital", "tool", "membership", "free", "third_party"].includes(requestedKind) ? requestedKind : null;
      const minPrice = p.has("minPrice") ? intField(p.get("minPrice"), "最低价格", 0, 100_000_000) : null;
      const maxPrice = p.has("maxPrice") ? intField(p.get("maxPrice"), "最高价格", 0, 100_000_000) : null;
      if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) throw new ApiError(400, "最低价格不能高于最高价格");
      let query = db.from("store_products")
        .select("id,creator_id,category_id,title,summary,cover_url,kind,price_points,compare_points,delivery_type,featured,stock,purchase_limit,version,status,created_at,published_at", { count: "exact" })
        .eq("status", "on_sale");
      if (category && category !== "all") {
        const { data: cat } = await db.from("store_categories").select("id").eq("slug", category).maybeSingle();
        if (!cat?.id) throw new ApiError(404, "商品分类不存在");
        query = query.eq("category_id", cat.id);
      }
      if (q) query = query.or(`title.ilike.%${q}%,summary.ilike.%${q}%`);
      if (kind) query = query.eq("kind", kind);
      if (minPrice !== null) query = query.gte("price_points", minPrice);
      if (maxPrice !== null) query = query.lte("price_points", maxPrice);
      if (sort === "price_asc") query = query.order("price_points", { ascending: true });
      else if (sort === "price_desc") query = query.order("price_points", { ascending: false });
      else if (sort === "new") query = query.order("published_at", { ascending: false }).order("id", { ascending: false });
      else query = query.order("featured", { ascending: false }).order("featured_sort").order("published_at", { ascending: false }).order("id", { ascending: false });
      const from = (page - 1) * limit;
      const { data: products, count, error } = await query.range(from, from + limit - 1);
      dbError(error);
      const wantsRecommendations = (!category || category === "all") && !q && page === 1;
      const [{ data: recommendationCandidates }, { data: favoriteSignals }, wallet] = await Promise.all([
        wantsRecommendations
          ? db.from("store_products").select("id,creator_id,category_id,title,summary,cover_url,kind,price_points,compare_points,delivery_type,featured,stock,purchase_limit,version,status,created_at,published_at")
            .eq("status", "on_sale").order("featured", { ascending: false }).order("published_at", { ascending: false }).limit(80)
          : Promise.resolve({ data: [] }),
        wantsRecommendations && me
          ? db.from("store_favorites").select("product_id,store_products(category_id,creator_id)").eq("user_id", me).order("created_at", { ascending: false }).limit(20)
          : Promise.resolve({ data: [] }),
        me ? walletView(me) : Promise.resolve(null),
      ]);
      const favorites = favoriteSignals ?? [];
      const excluded = new Set([...(featured ?? []), ...(products ?? [])].map((row) => String(row.id)));
      const personalized = rankStoreRecommendations(
        (recommendationCandidates ?? []).map((row) => ({ ...row, categoryId: row.category_id, creatorId: row.creator_id, publishedAt: row.published_at })),
        {
          categoryIds: favorites.map((row: Record<string, unknown>) => {
            const related = row.store_products as Record<string, unknown> | null;
            return typeof related?.category_id === "string" ? related.category_id : "";
          }),
          creatorIds: favorites.map((row: Record<string, unknown>) => {
            const related = row.store_products as Record<string, unknown> | null;
            return typeof related?.creator_id === "string" ? related.creator_id : "";
          }),
          excludeIds: [...excluded],
        },
      );
      const visibleRows = [...(featured ?? []), ...(products ?? []), ...personalized];
      const creatorIds = [...new Set(visibleRows.map((row) => String(row.creator_id || "")).filter(Boolean))];
      const { data: creatorProfiles, error: creatorProfileError } = creatorIds.length
        ? await db.from("profiles").select("id,nickname").in("id", creatorIds)
        : { data: [], error: null };
      dbError(creatorProfileError);
      const creatorNames = new Map((creatorProfiles ?? []).map((profile) => [String(profile.id), String(profile.nickname || "黑卡创作者")]));
      const withCreatorName = async (row: Record<string, unknown>) => ({
        ...await productWithSignedCover(db, row), creatorName: creatorNames.get(String(row.creator_id || "")) || "黑卡创作者",
      });
      const [featuredItems, recommendationItems, productItems] = await Promise.all([
        Promise.all((featured ?? []).map(withCreatorName)),
        Promise.all(personalized.map((row) => withCreatorName(row as unknown as Record<string, unknown>))),
        Promise.all((products ?? []).map(withCreatorName)),
      ]);
      return {
        settings,
        categories: categories ?? [],
        featured: featuredItems,
        recommendations: recommendationItems,
        products: {
          items: productItems,
          total: count ?? 0, page, limit, hasMore: (count ?? 0) > from + limit,
        },
        wallet,
        signedIn: Boolean(me),
      };
    }

    if (view === "product") {
      const id = uuid(p.get("id"), "商品");
      const { data: row, error } = await db.from("store_products")
        .select("id,creator_id,category_id,title,summary,description,content,cover_url,kind,price_points,compare_points,delivery_type,files,preview,license,after_sales,update_notes,external_url,metadata,status,featured,stock,purchase_limit,version,created_at,published_at")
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
        me ? db.from("store_entitlements").select("id,status,granted_at,download_count,order_id").eq("user_id", me).eq("product_id", id).eq("status", "active").maybeSingle() : Promise.resolve({ data: null }),
        me ? db.from("store_favorites").select("product_id").eq("user_id", me).eq("product_id", id).maybeSingle() : Promise.resolve({ data: null }),
      ]);
      const metadata = product.metadata && typeof product.metadata === "object" ? product.metadata as Record<string, unknown> : {};
      const mediaSource = Array.isArray(metadata.gallery) ? metadata.gallery.slice(0, 10) as Array<Record<string, unknown>> : [];
      const gallery = await Promise.all(mediaSource.map(async (media) => {
        const path = typeof media.path === "string" ? media.path : "";
        if (!path.startsWith(`${product.creator_id}/media-`)) return null;
        const { data: signed } = await db.storage.from("store-products").createSignedUrl(path, 900);
        if (!signed?.signedUrl) return null;
        return {
          type: media.type === "video" ? "video" : "image",
          name: typeof media.name === "string" ? media.name.slice(0, 120) : "商品展示",
          url: signed.signedUrl,
        };
      }));
      const variantSource = Array.isArray(metadata.variants) ? metadata.variants.slice(0, 20) as Array<Record<string, unknown>> : [];
      const variants = variantSource.filter((variant) => variant.active !== false || isOwner || isStaff).map((variant) => ({
        id: String(variant.id || ""),
        name: String(variant.name || "规格").slice(0, 80),
        pricePoints: Number.isSafeInteger(Number(variant.pricePoints)) ? Number(variant.pricePoints) : Number(product.price_points || 0),
        stock: variant.stock === null || variant.stock === undefined ? null : Number(variant.stock),
        active: variant.active !== false,
      })).filter((variant) => variant.id && variant.pricePoints >= 0 && (variant.stock === null || variant.stock >= 0));
      const files = Array.isArray(product.files) ? product.files as Array<{ name?: string; size?: number; mime?: string }> : [];
      const related = product.category_id
        ? (await db.from("store_products").select("id,creator_id,category_id,title,summary,cover_url,kind,price_points,compare_points,delivery_type,featured,stock,purchase_limit,version,status,created_at,published_at").eq("status", "on_sale").eq("category_id", product.category_id).neq("id", id).limit(4)).data
        : [];
      let reviewRows: Array<Record<string, unknown>> = [];
      let myReview: Record<string, unknown> | null = null;
      const reviewReads = await Promise.all([
        db.from("store_product_reviews").select("id,user_id,rating,body,created_at").eq("product_id", id).eq("status", "visible").order("created_at", { ascending: false }).limit(8),
        me ? db.from("store_product_reviews").select("id,rating,body,status,created_at").eq("product_id", id).eq("user_id", me).maybeSingle() : Promise.resolve({ data: null, error: null }),
      ]);
      const missingReviewSchema = (error: { code?: string } | null) => Boolean(error && ["42P01", "PGRST205", "PGRST202"].includes(error.code || ""));
      if (reviewReads[0].error && !missingReviewSchema(reviewReads[0].error)) dbError(reviewReads[0].error);
      if (reviewReads[1].error && !missingReviewSchema(reviewReads[1].error)) dbError(reviewReads[1].error);
      reviewRows = (reviewReads[0].data ?? []) as Array<Record<string, unknown>>;
      myReview = (reviewReads[1].data ?? null) as Record<string, unknown> | null;
      const reviewUsers = [...new Set(reviewRows.map((review) => String(review.user_id)))];
      const { data: reviewProfiles } = reviewUsers.length
        ? await db.from("profiles").select("id,nickname").in("id", reviewUsers)
        : { data: [] };
      const reviewNames = new Map((reviewProfiles ?? []).map((profile) => [String(profile.id), String(profile.nickname || "黑卡用户")]));
      const reviewList = reviewRows.map((review) => ({
        id: review.id,
        nickname: reviewNames.get(String(review.user_id)) || "黑卡用户",
        rating: Number(review.rating),
        body: String(review.body || ""),
        createdAt: review.created_at,
      }));
      const ratingSummary = await db.rpc("store_product_review_summary", { p_product: id });
      if (ratingSummary.error && !missingReviewSchema(ratingSummary.error)) dbError(ratingSummary.error);
      const ratingRow = Array.isArray(ratingSummary.data) ? ratingSummary.data[0] : null;
      const ratingCount = Number(ratingRow?.review_count || 0);
      const ratingAverage = Number(ratingRow?.average_rating || 0);
      const entitlementOrder = entitlement?.order_id
        ? await db.from("store_orders").select("status").eq("id", entitlement.order_id).eq("buyer_id", me!).maybeSingle()
        : { data: null };
      const reviewEligible = Boolean(entitlement && ["delivered", "partially_refunded"].includes(String(entitlementOrder.data?.status)));
      return {
        product: await productWithSignedCover(db, product),
        creator: creator ? { id: creator.id, nickname: creator.nickname, avatarUrl: creator.avatar_url, official: creator.role === "admin" } : null,
        category: category ?? null,
        owned: Boolean(entitlement),
        entitlement: entitlement ?? null,
        favorited: Boolean(favorite),
        gallery: gallery.filter(Boolean),
        variants,
        reviewSummary: { average: ratingAverage, count: ratingCount },
        reviews: reviewList,
        myReview,
        canReview: reviewEligible,
        files: files.map((file) => ({ name: file.name || "资源文件", size: Number(file.size || 0), mime: file.mime || "application/octet-stream" })),
        content: entitlement ? (product.content ?? null) : null,
        related: await Promise.all((related ?? []).map((row) => productWithSignedCover(db, row as Record<string, unknown>))),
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
        .select("id,order_no,status,subtotal_points,discount_points,total_points,refunded_paid,refunded_gift,points_per_yuan,created_at,paid_at,delivered_at,refunded_at,store_order_items(id,product_id,title,price_points,quantity,snapshot,store_delivery_tasks(status,last_error))", { count: "exact" })
        .eq("buyer_id", me);
      if (view === "order") query = query.eq("id", uuid(p.get("id"), "订单"));
      const page = view === "order" ? 1 : Math.max(1, Number(p.get("page") || 1) || 1);
      const limit = view === "order" ? 1 : Math.min(30, Math.max(1, Number(p.get("limit") || 20) || 20));
      const requestedStatus = p.get("status") || "all";
      const orderStatuses = ["pending", "paid", "delivering", "delivered", "delivery_failed", "canceled", "refunding", "partially_refunded", "refunded"];
      const status = orderStatuses.includes(requestedStatus) ? requestedStatus : "all";
      if (view === "orders" && status !== "all") query = query.eq("status", status);
      const from = (page - 1) * limit;
      const { data, error, count } = await query.order("created_at", { ascending: false }).order("id", { ascending: false }).range(from, from + limit - 1);
      dbError(error);
      if (view === "order") {
        if (!data?.length) throw new ApiError(404, "订单不存在");
        const { data: refunds } = await db.from("store_refunds").select("id,refund_no,status,amount_points,paid_points,gift_points,request_type,reason,review_note,created_at,completed_at").eq("order_id", data[0].id).order("created_at", { ascending: false });
        return { order: orderView(data[0] as Record<string, unknown>), refunds: refunds ?? [] };
      }
      return { items: (data ?? []).map((row) => orderView(row as Record<string, unknown>)), total: count ?? 0, page, limit, hasMore: (count ?? 0) > from + limit };
    }

    if (view === "entitlements") {
      const { data, error } = await db.from("store_entitlements")
        .select("id,product_id,order_id,status,granted_at,download_count,last_download_at,store_products(id,creator_id,title,cover_url,kind,delivery_type,files,content)")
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
          product: product ? {
            id: product.id, title: product.title, coverUrl: (await productWithSignedCover(db, product)).coverUrl,
            kind: product.kind, deliveryType: product.delivery_type, content: product.content ?? null,
          } : null,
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
      return { items: await Promise.all((data ?? []).map(async (row: Record<string, unknown>) => ({
        createdAt: row.created_at,
        product: row.store_products ? await productWithSignedCover(db, row.store_products as Record<string, unknown>) : null,
      }))) };
    }

    if (view === "creator") {
      // 到期收益先转可结算：创作者中心展示的必须是可提现的真实余额，
      // 不能等到用户点提现才在函数里释放。
      await db.rpc("store_release_earnings");
      const [{ data: creator }, { data: products }, { data: earnings }, { data: withdrawals }, { data: accounts }] = await Promise.all([
        db.from("store_creators").select("user_id,display_name,status,bio,joined_at,approved_at").eq("user_id", me).maybeSingle(),
        db.from("store_products").select("id,creator_id,category_id,title,summary,description,content,cover_url,kind,price_points,compare_points,delivery_type,files,license,after_sales,update_notes,metadata,status,stock,featured,version,purchase_limit,created_at,published_at").eq("creator_id", me).order("created_at", { ascending: false }).limit(50),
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
        products: await Promise.all((products ?? []).map(async (row) => {
          const metadata = row.metadata && typeof row.metadata === "object" ? row.metadata as Record<string, unknown> : {};
          return {
            ...await productWithSignedCover(db, row as Record<string, unknown>),
            description: row.description ?? null,
            content: row.content ?? null,
            files: Array.isArray(row.files) ? row.files.slice(0, 30) : [],
            gallery: await Promise.all((Array.isArray(metadata.gallery) ? metadata.gallery.slice(0, 10) as Array<Record<string, unknown>> : []).map(async (media) => {
              const path = typeof media.path === "string" ? media.path : "";
              if (!path.startsWith(`${me}/media-`)) return null;
              const { data: signed } = await db.storage.from("store-products").createSignedUrl(path, 900);
              return signed?.signedUrl ? { ...media, url: signed.signedUrl } : null;
            })).then((items) => items.filter(Boolean)),
            variants: Array.isArray(metadata.variants) ? metadata.variants.slice(0, 20) : [],
          };
        })),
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

    if (action === "report_evidence_delete") {
      const path = typeof body.path === "string" ? body.path : "";
      if (!path.startsWith(`${me}/report-`) || path.slice(me.length + 1).includes("/")) throw new ApiError(400, "图片路径无效");
      const { data: referenced, error: referenceError } = await db.from("store_product_reports")
        .select("id").eq("user_id", me).contains("evidence_paths", [path]).limit(1);
      dbError(referenceError);
      if (referenced?.length) throw new ApiError(409, "该图片已作为举报凭证保存，不能移除");
      const { error } = await db.storage.from("store-proofs").remove([path]);
      dbError(error);
      return { deleted: true };
    }

    if (action === "review_submit") {
      const productId = uuid(body.productId, "商品");
      const rating = intField(body.rating, "评分", 1, 5);
      const reviewBody = textField(body.body, "评价内容", 3, 1000);
      const { data: entitlements, error: entitlementError } = await db.from("store_entitlements")
        .select("id,order_id").eq("user_id", me).eq("product_id", productId).eq("status", "active").limit(10);
      dbError(entitlementError);
      const orderIds = (entitlements ?? []).map((row) => row.order_id).filter(Boolean);
      const { data: deliveredOrders } = orderIds.length
        ? await db.from("store_orders").select("id").eq("buyer_id", me).in("id", orderIds).in("status", ["delivered", "partially_refunded"])
        : { data: [] };
      const eligibleEntitlement = (entitlements ?? []).find((row) => (deliveredOrders ?? []).some((order) => order.id === row.order_id));
      if (!eligibleEntitlement) throw new ApiError(403, "完成购买并收到商品后才能评价");
      const { data: review, error } = await db.from("store_product_reviews").upsert({
        product_id: productId, user_id: me, entitlement_id: eligibleEntitlement.id,
        rating, body: reviewBody, status: "pending", review_note: null, reviewed_by: null, reviewed_at: null,
        updated_at: new Date().toISOString(),
      }, { onConflict: "product_id,user_id" }).select("id,rating,body,status,created_at").single();
      dbError(error);
      return { review };
    }

    if (action === "product_report") {
      const productId = uuid(body.productId, "商品");
      const reason = ["misleading", "infringement", "unsafe", "scam", "other"].includes(String(body.reason)) ? String(body.reason) : "other";
      const reportBody = textField(body.body, "举报说明", 3, 1000);
      const evidencePaths = Array.isArray(body.evidencePaths) ? body.evidencePaths : [];
      if (evidencePaths.length > 4) throw new ApiError(400, "举报图片最多 4 张");
      const verifiedEvidence: string[] = [];
      for (const raw of evidencePaths) {
        if (typeof raw !== "string" || !raw.startsWith(`${me}/report-`) || raw.slice(me.length + 1).includes("/")) {
          throw new ApiError(400, "举报图片路径无效");
        }
        const { data: signed, error: evidenceError } = await db.storage.from("store-proofs").createSignedUrl(raw, 60);
        if (evidenceError || !signed?.signedUrl) throw new ApiError(400, "举报图片不存在或已失效，请重新上传");
        verifiedEvidence.push(raw);
      }
      const { data: report, error } = await db.rpc("store_product_report_submit", {
        p_user: me, p_product: productId, p_reason: reason, p_body: reportBody, p_evidence: verifiedEvidence,
      });
      if (error?.code === "23505") throw new ApiError(409, "你已提交该商品的举报，处理完成后可以再次反馈");
      if (error) throw new ApiError(400, storeErrorText(error.message.replace(/^.*?:\s*/, "")));
      return { report };
    }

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
      const variantId = typeof body.variantId === "string" && body.variantId.trim() ? body.variantId.trim().slice(0, 48) : null;
      const { data: orderId, error } = variantId
        ? await db.rpc("store_purchase_variant", { p_user: me, p_product: productId, p_idem: idempotencyKey, p_variant_id: variantId })
        : await db.rpc("store_purchase", { p_user: me, p_product: productId, p_idem: idempotencyKey });
      if (error) throw new ApiError(400, storeErrorText(error.message.replace(/^.*?:\s*/, "")));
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
      let points: number;
      try {
        points = yuanCentsToPoints(amountCents, settings.pointsPerYuan);
      } catch (cause) {
        if (cause instanceof StoreCurrencyError) throw new ApiError(400, cause.message);
        throw cause;
      }
      if (points <= 0) throw new ApiError(400, "充值金额过小");
      const orderNo = `RC${Date.now()}${randomBytes(4).toString("hex").toUpperCase()}`;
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
      if (proofPath) {
        const parts = proofPath.split("/");
        const validProofName = /^proof-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:-[^/\\]+)?$/i;
        if (
          parts.length !== 2 ||
          parts[0] !== me ||
          proofPath.includes("\\") ||
          parts.some((part) => !part || part === "." || part === ".." || part.includes("..")) ||
          !validProofName.test(parts[1])
        ) {
          throw new ApiError(400, "凭证路径无效");
        }
      }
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
      const requestType = ["refund", "delivery_issue", "billing_issue", "other"].includes(String(body.requestType)) ? String(body.requestType) : "refund";
      const amountPoints = intField(body.amountPoints, "申请金额", 1, 100_000_000);
      const { data: order } = await db.from("store_orders").select("id,buyer_id,status,total_points,refunded_paid,refunded_gift").eq("id", orderId).maybeSingle();
      if (!order || order.buyer_id !== me) throw new ApiError(404, "订单不存在");
      if (!["paid", "delivered", "delivery_failed", "partially_refunded"].includes(String(order.status))) throw new ApiError(400, "当前订单状态不能申请售后");
      const { data: completedRefunds, error: refundReadError } = await db.from("store_refunds").select("amount_points").eq("order_id", orderId).eq("status", "completed");
      dbError(refundReadError);
      const alreadyRefunded = (completedRefunds ?? []).reduce((sum, row) => sum + Number(row.amount_points || 0), 0);
      const remaining = Number(order.total_points) - alreadyRefunded;
      if (amountPoints > remaining) throw new ApiError(400, `申请金额不能超过剩余可退款的 ${remaining} 黑卡币`);
      const { data: existing, error: existingRefundError } = await db.from("store_refunds").select("id").eq("order_id", orderId).in("status", ["pending", "approved"]).maybeSingle();
      dbError(existingRefundError);
      if (existing) throw new ApiError(409, "该订单已有退款申请正在处理");
      const refundNo = `RF${Date.now()}${randomBytes(4).toString("hex").toUpperCase()}`;
      const { data: created, error } = await db.from("store_refunds").insert({
        refund_no: refundNo, order_id: orderId, user_id: me, amount_points: amountPoints, reason, request_type: requestType, status: "pending",
      }).select("id,refund_no,status,amount_points,created_at").single();
      if (error?.code === "23505") throw new ApiError(409, "该订单已有待处理的退款申请");
      dbError(error);
      return { refund: created };
    }

    if (action === "creator_apply") {
      const displayName = textField(body.displayName, "创作者名称", 2, 24);
      const bio = optionalText(body.bio, 200);
      const { data: existingCreator } = await db
        .from("store_creators")
        .select("status")
        .eq("user_id", me)
        .maybeSingle();
      if (existingCreator?.status === "suspended" || existingCreator?.status === "banned") {
        throw new ApiError(403, "当前创作者账号状态异常，暂无法重新申请");
      }
      if (existingCreator?.status === "approved") {
        throw new ApiError(409, "你已通过创作者入驻审核");
      }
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
      const { data: existing } = id
        ? await db.from("store_products").select("id,creator_id,version,metadata,files,cover_url").eq("id", id).maybeSingle()
        : { data: null };
      if (id) {
        if (!existing || (existing.creator_id !== me && !staff)) throw new ApiError(403, "无权编辑该商品");
        const version = intField(body.version, "版本号", 1, 1_000_000_000);
        if (existing.version !== version) throw new ApiError(409, "商品已被修改，请刷新后重试");
      }
      const title = textField(body.title, "商品标题", 2, 60);
      const summary = optionalText(body.summary, 200);
      const description = optionalText(body.description, 8000);
      const coverInput = Object.prototype.hasOwnProperty.call(body, "coverUrl")
        ? optionalText(body.coverUrl, 1200)
        : (typeof existing?.cover_url === "string" ? existing.cover_url : null);
      const assetOwnerId = existing ? String(existing.creator_id) : me;
      let coverUrl: string | null = null;
      if (coverInput) {
        const coverPath = storageObjectPath(coverInput, "store-products", assetOwnerId);
        if (coverPath) {
          if (!coverPath.startsWith(`${assetOwnerId}/cover-`)) throw new ApiError(400, "封面路径无效");
          const { data: signed, error: coverError } = await db.storage.from("store-products").createSignedUrl(coverPath, 60);
          if (coverError || !signed?.signedUrl) throw new ApiError(400, "封面文件不存在或已失效，请重新上传");
          coverUrl = `store-products/${coverPath}`;
        } else {
          coverUrl = validateHttpUrl(coverInput, "封面地址");
        }
      }
      const kind = ["digital", "tool", "membership", "free", "third_party"].includes(String(body.kind)) ? String(body.kind) : "digital";
      const pricePoints = intField(body.pricePoints, "价格", 0, 100_000_000);
      const deliveryType = ["text", "file", "link", "membership", "external"].includes(String(body.deliveryType)) ? String(body.deliveryType) : "text";
      const categoryId = body.categoryId ? uuid(body.categoryId, "分类") : null;
      const fileInput = Array.isArray(body.files) ? body.files : Array.isArray(existing?.files) ? existing.files : [];
      const files = fileInput.slice(0, 30).map((raw) => {
        const file = raw as { name?: unknown; size?: unknown; mime?: unknown; path?: unknown };
        const path = storageObjectPath(file.path, "store-products", assetOwnerId);
        if (!path || path.startsWith(`${assetOwnerId}/cover-`) || path.startsWith(`${assetOwnerId}/media-`)) throw new ApiError(400, "资源文件路径无效");
        return {
          name: String(file.name || "资源文件").slice(0, 120),
          size: Number(file.size || 0),
          mime: String(file.mime || "application/octet-stream").slice(0, 80),
          path,
        };
      });
      for (const file of files) {
        const { data: signed, error: fileError } = await db.storage.from("store-products").createSignedUrl(file.path, 60);
        if (fileError || !signed?.signedUrl) throw new ApiError(400, `资源文件“${file.name}”不存在或已失效，请重新上传`);
      }
      if (Array.isArray(body.files) && body.files.length > 30) throw new ApiError(400, "资源文件最多 30 个");
      if (deliveryType === "file" && !files.length) throw new ApiError(400, "文件交付商品至少需要上传一个文件");
      const currentMetadata = existing?.metadata && typeof existing.metadata === "object" ? existing.metadata as Record<string, unknown> : {};
      if (Array.isArray(body.gallery) && body.gallery.length > 10) throw new ApiError(400, "商品展示媒体最多 10 个");
      const galleryInput = Array.isArray(body.gallery) ? body.gallery.slice(0, 10) : Array.isArray(currentMetadata.gallery) ? currentMetadata.gallery.slice(0, 10) : [];
      const gallery = galleryInput.map((raw) => {
        const item = raw as { path?: unknown; name?: unknown; type?: unknown };
        const path = storageObjectPath(item.path, "store-products", assetOwnerId) || "";
        if (!path.startsWith(`${assetOwnerId}/media-`)) throw new ApiError(400, "展示媒体路径无效");
        const type = item.type === "video" ? "video" : item.type === "image" ? "image" : "";
        if (!type) throw new ApiError(400, "展示媒体类型无效");
        return { path, type, name: String(item.name || "商品展示").slice(0, 120) };
      });
      for (const media of gallery) {
        const { data: signed, error: mediaError } = await db.storage.from("store-products").createSignedUrl(media.path, 60);
        if (mediaError || !signed?.signedUrl) throw new ApiError(400, `展示媒体“${media.name}”不存在或已失效，请重新上传`);
      }
      if (Array.isArray(body.variants) && body.variants.length > 20) throw new ApiError(400, "商品规格最多 20 项");
      const variantsInput = Array.isArray(body.variants) ? body.variants.slice(0, 20) : Array.isArray(currentMetadata.variants) ? currentMetadata.variants.slice(0, 20) : [];
      const variantIds = new Set<string>();
      const variants = variantsInput.map((raw) => {
        const item = raw as { id?: unknown; name?: unknown; pricePoints?: unknown; stock?: unknown; active?: unknown };
        const variantId = typeof item.id === "string" && /^[a-zA-Z0-9_-]{1,48}$/.test(item.id) ? item.id : "";
        if (!variantId || variantIds.has(variantId)) throw new ApiError(400, "商品规格编号无效或重复");
        variantIds.add(variantId);
        const name = textField(item.name, "规格名称", 1, 80);
        const pricePoints = intField(item.pricePoints, "规格价格", 0, 100_000_000);
        const stock = item.stock === null || item.stock === "" || item.stock === undefined ? null : intField(item.stock, "规格库存", 0, 1_000_000);
        return { id: variantId, name, pricePoints, stock, active: item.active !== false };
      });
      if (variants.length > 0 && variants.every((item) => !item.active)) throw new ApiError(400, "至少保留一个可购买规格");
      const metadata = { ...currentMetadata, gallery, variants };
      const preview = body.preview && typeof body.preview === "object" ? body.preview as Record<string, unknown> : {};
      const previewImages = Array.isArray(preview.images)
        ? preview.images
            .slice(0, 6)
            .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
            .map((x) => validateHttpUrl(x.trim(), "预览图地址"))
        : [];
      const rawExternalUrl = deliveryType === "external" ? optionalText(body.externalUrl, 1200) : null;
      const externalUrl = rawExternalUrl ? validateHttpUrl(rawExternalUrl, "外部链接") : null;
      const payload = {
        creator_id: existing ? existing.creator_id : me, category_id: categoryId, title, summary, description, content: optionalText(body.content, 20000), kind, price_points: pricePoints,
        delivery_type: deliveryType, files, preview: { text: optionalText(preview.text, 4000), images: previewImages },
        license: optionalText(body.license, 2000), after_sales: optionalText(body.afterSales, 1000),
        update_notes: optionalText(body.updateNotes, 1000), cover_url: coverUrl,
        external_url: externalUrl,
        metadata,
        stock: body.stock === null || body.stock === "" || body.stock === undefined ? null : intField(body.stock, "库存", 0, 1_000_000),
        purchase_limit: body.purchaseLimit ? intField(body.purchaseLimit, "限购", 1, 99) : 1,
        status: staff ? "on_sale" : "draft",
        published_at: staff ? new Date().toISOString() : null,
      };
      if (id) {
        if (!existing) throw new ApiError(404, "商品不存在或已删除");
        const { data: updated, error } = await db.from("store_products").update(payload)
          .eq("id", id).eq("version", existing.version).select("id").maybeSingle();
        dbError(error);
        if (!updated) throw new ApiError(409, "商品已被其他操作修改，请刷新后重试");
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
      const points = intField(body.points, "提现黑卡币", settings.minWithdrawPoints, 1_000_000_000);
      const accountId = uuid(body.accountId, "收款账户");
      const idempotencyKey = textField(body.idempotencyKey, "请求标识", 8, 80);
      const { data: withdrawalId, error } = await db.rpc("store_withdraw_request", {
        p_user: me, p_points: points, p_account: accountId, p_idem: idempotencyKey,
      });
      if (error) throw new ApiError(400, storeErrorText(error.message.replace(/^.*?:\s*/, "")));
      return { withdrawalId };
    }

    throw new ApiError(400, "未知的商城操作");
  });
}
