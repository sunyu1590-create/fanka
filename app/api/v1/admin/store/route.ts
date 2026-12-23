import { randomBytes } from "node:crypto";
import { NextRequest } from "next/server";
import {
  ApiError, dbError, jsonBody, respond, textField, uuid,
} from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { requirePermission } from "@/lib/server/require-permission";
import { requireReauth } from "@/lib/server/reauth";
import { recordModerationAudit } from "@/lib/server/moderation-audit";
import { storeSettings, setStoreSetting } from "@/lib/server/store";

export const dynamic = "force-dynamic";
export const revalidate = 0;

function storeErrorText(message: string) {
  return message.replaceAll("积分", "黑卡币");
}

function intField(value: unknown, name: string, min: number, max: number) {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) throw new ApiError(400, `${name}须为 ${min}-${max} 的整数`);
  return parsed;
}

async function profileMap(ids: string[]) {
  const db = adminClient();
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return new Map<string, { id: string; nickname: string; avatar_url: string | null }>();
  const { data } = await db.from("profiles").select("id,nickname,avatar_url").in("id", unique);
  return new Map((data ?? []).map((row) => [row.id, row]));
}

export async function GET(req: NextRequest) {
  return respond(async () => {
    await requirePermission(req, "store.read");
    const db = adminClient();
    const p = req.nextUrl.searchParams;
    const view = p.get("view") || "overview";

    if (view === "overview") {
      const since = new Date(Date.now() - 7 * 86400_000).toISOString();
      const [{ data: orders }, { data: wallets }, { data: earnings }, { data: recharges }, { data: refunds }, { data: withdrawals }, { count: pendingStoreReports }, settings] = await Promise.all([
        db.from("store_orders").select("id,buyer_id,status,total_points,created_at,paid_at").gte("created_at", since).order("created_at", { ascending: false }).limit(500),
        db.from("store_wallet_accounts").select("paid_points,gift_points"),
        db.from("store_creator_earnings").select("amount_points,status"),
        db.from("store_recharge_orders").select("amount_cents,points,status,created_at").order("created_at", { ascending: false }).limit(500),
        db.from("store_refunds").select("id,status").in("status", ["pending", "approved"]),
        db.from("store_withdrawals").select("points,net_points,status").in("status", ["pending", "approved", "paying", "unknown"]),
        db.from("store_product_reports").select("id", { count: "exact", head: true }).in("status", ["pending", "reviewing"]),
        storeSettings(),
      ]);
      const paidOrders = (orders ?? []).filter((row) => ["paid", "delivering", "delivered", "delivery_failed", "refunding", "refunded"].includes(row.status));
      const revenuePoints = paidOrders.reduce((sum, row) => sum + Number(row.total_points || 0), 0);
      const walletPaid = (wallets ?? []).reduce((sum, row) => sum + Number(row.paid_points || 0), 0);
      const walletGift = (wallets ?? []).reduce((sum, row) => sum + Number(row.gift_points || 0), 0);
      const earning = { pending: 0, available: 0, frozen: 0, paid: 0, refunded: 0 };
      for (const row of earnings ?? []) {
        const key = String(row.status) as keyof typeof earning;
        if (key in earning) earning[key] += Number(row.amount_points || 0);
      }
      const approvedRecharge = (recharges ?? []).filter((row) => row.status === "approved");
      const cashCents = approvedRecharge.reduce((sum, row) => sum + Number(row.amount_cents || 0), 0);
      const rechargePoints = approvedRecharge.reduce((sum, row) => sum + Number(row.points || 0), 0);
      const days: Array<{ date: string; orders: number; points: number; cashCents: number }> = [];
      for (let i = 6; i >= 0; i -= 1) {
        const date = new Date(Date.now() - i * 86400_000).toISOString().slice(0, 10);
        days.push({
          date,
          orders: paidOrders.filter((row) => String(row.created_at).slice(0, 10) === date).length,
          points: paidOrders.filter((row) => String(row.created_at).slice(0, 10) === date).reduce((s, row) => s + Number(row.total_points || 0), 0),
          cashCents: approvedRecharge.filter((row) => String(row.created_at).slice(0, 10) === date).reduce((s, row) => s + Number(row.amount_cents || 0), 0),
        });
      }
      const recent = (orders ?? []).slice(0, 8);
      const recentProfiles = await profileMap(recent.map((row) => row.buyer_id));
      return {
        settings,
        metrics: {
          orders7d: paidOrders.length,
          revenuePoints,
          cashCents,
          rechargePoints,
          walletPaid,
          walletGift,
          totalLiability: walletPaid + walletGift,
          platformFee: paidOrders.reduce((sum, row) => sum + Math.floor(Number(row.total_points || 0) * settings.platformFeeBps / 10000), 0),
          pendingRecharges: (recharges ?? []).filter((row) => ["submitted", "need_more"].includes(row.status)).length,
          pendingRefunds: (refunds ?? []).length,
          pendingStoreReports: pendingStoreReports ?? 0,
          pendingWithdrawals: (withdrawals ?? []).length,
          pendingWithdrawalPoints: (withdrawals ?? []).reduce((sum, row) => sum + Number(row.points || 0), 0),
          earnings: earning,
        },
        days,
        recentOrders: recent.map((row) => ({ id: row.id, status: row.status, points: row.total_points, createdAt: row.created_at, buyer: recentProfiles.get(row.buyer_id)?.nickname ?? row.buyer_id.slice(0, 8) })),
        notice: "统计口径：黑卡币为站内商品计价单位，cashCents 为已确认充值金额（分）；测试模式不代表真实现金收入。",
      };
    }

    if (view === "products") {
      const status = p.get("status") || "all";
      const q = (p.get("q") || "").trim();
      let query = db.from("store_products").select("id,creator_id,category_id,title,summary,cover_url,kind,price_points,status,featured,featured_sort,stock,version,created_at,published_at", { count: "exact" });
      if (status !== "all") query = query.eq("status", status);
      if (q) query = query.ilike("title", `%${q.replace(/[%_]/g, "")}%`);
      const { data, count, error } = await query.order("created_at", { ascending: false }).limit(100);
      dbError(error);
      const profiles = await profileMap((data ?? []).map((row) => row.creator_id));
      return { items: (data ?? []).map((row) => ({ ...row, creator: profiles.get(row.creator_id)?.nickname ?? row.creator_id.slice(0, 8) })), total: count ?? 0 };
    }

    if (view === "orders") {
      const status = p.get("status") || "all";
      const q = (p.get("q") || "").trim();
      let query = db.from("store_orders").select("id,order_no,buyer_id,status,subtotal_points,total_points,paid_used,gift_used,created_at,paid_at,delivered_at,refunded_at", { count: "exact" });
      if (status !== "all") query = query.eq("status", status);
      if (q) {
        const safeOrderQ = q.replace(/[%,_().\"\\*]/g, "");
        if (safeOrderQ) query = query.ilike("order_no", `%${safeOrderQ}%`);
      }
      const { data, count, error } = await query.order("created_at", { ascending: false }).limit(100);
      dbError(error);
      const ids = (data ?? []).map((row) => row.id);
      const { data: items } = ids.length ? await db.from("store_order_items").select("id,order_id,product_id,title,price_points,creator_id,platform_fee_points,creator_points").in("order_id", ids) : { data: [] };
      const profiles = await profileMap([...(data ?? []).map((row) => row.buyer_id), ...(items ?? []).map((row) => row.creator_id)]);
      return {
        items: (data ?? []).map((row) => ({
          ...row,
          buyer: profiles.get(row.buyer_id)?.nickname ?? row.buyer_id.slice(0, 8),
          items: (items ?? []).filter((item) => item.order_id === row.id).map((item) => ({ ...item, creator: profiles.get(item.creator_id)?.nickname ?? item.creator_id.slice(0, 8) })),
        })),
        total: count ?? 0,
      };
    }

    if (view === "recharges") {
      const status = p.get("status") || "all";
      let query = db.from("store_recharge_orders").select("id,order_no,user_id,amount_cents,points,status,channel_id,channel_version,channel_snapshot,external_txn_id,proof_path,submitted_at,reviewed_at,review_note,expires_at,created_at", { count: "exact" });
      if (status !== "all") query = query.eq("status", status);
      const { data, count, error } = await query.order("created_at", { ascending: false }).limit(100);
      dbError(error);
      const profiles = await profileMap((data ?? []).map((row) => row.user_id));
      const items = await Promise.all((data ?? []).map(async (row) => {
        let proofUrl: string | null = null;
        if (row.proof_path) {
          const { data: signed } = await db.storage.from("store-proofs").createSignedUrl(row.proof_path, 600);
          proofUrl = signed?.signedUrl ?? null;
        }
        return { ...row, proof_path: undefined, proofUrl, user: profiles.get(row.user_id)?.nickname ?? row.user_id.slice(0, 8), uid: row.user_id };
      }));
      return { items, total: count ?? 0 };
    }

    if (view === "refunds") {
      const { data, error } = await db.from("store_refunds").select("id,refund_no,order_id,user_id,amount_points,paid_points,gift_points,request_type,reason,status,reviewed_at,review_note,created_at,completed_at").order("created_at", { ascending: false }).limit(100);
      dbError(error);
      const orderIds = [...new Set((data ?? []).map((row) => row.order_id))];
      const [profiles, { data: orders }] = await Promise.all([
        profileMap((data ?? []).map((row) => row.user_id)),
        orderIds.length ? db.from("store_orders").select("id,order_no,total_points,status").in("id", orderIds) : Promise.resolve({ data: [] }),
      ]);
      const orderMap = new Map((orders ?? []).map((row) => [row.id, row]));
      return { items: (data ?? []).map((row) => ({
        ...row,
        user: profiles.get(row.user_id)?.nickname ?? row.user_id.slice(0, 8),
        order: orderMap.get(row.order_id) ? {
          id: row.order_id, orderNo: orderMap.get(row.order_id)?.order_no,
          orderStatus: orderMap.get(row.order_id)?.status, totalPoints: orderMap.get(row.order_id)?.total_points,
        } : null,
      })) };
    }

    if (view === "reviews") {
      const status = ["pending", "visible", "hidden"].includes(p.get("status") || "") ? p.get("status")! : "pending";
      const { data, count, error } = await db.from("store_product_reviews")
        .select("id,product_id,user_id,rating,body,status,review_note,created_at,reviewed_at", { count: "exact" })
        .eq("status", status).order("created_at", { ascending: false }).limit(100);
      dbError(error);
      const productIds = [...new Set((data ?? []).map((row) => row.product_id))];
      const [profiles, { data: products }] = await Promise.all([
        profileMap((data ?? []).map((row) => row.user_id)),
        productIds.length ? db.from("store_products").select("id,title,status").in("id", productIds) : Promise.resolve({ data: [] }),
      ]);
      const productMap = new Map((products ?? []).map((row) => [row.id, row]));
      return { items: (data ?? []).map((row) => ({ ...row, user: profiles.get(row.user_id)?.nickname ?? row.user_id.slice(0, 8), product: productMap.get(row.product_id) ?? null })), total: count ?? 0 };
    }

    if (view === "reports") {
      const status = ["pending", "reviewing", "resolved", "dismissed"].includes(p.get("status") || "") ? p.get("status")! : "pending";
      const { data, count, error } = await db.from("store_product_reports")
        .select("id,product_id,user_id,reason,body,evidence_paths,status,resolution,created_at,reviewed_at", { count: "exact" })
        .eq("status", status).order("created_at", { ascending: false }).limit(100);
      dbError(error);
      const productIds = [...new Set((data ?? []).map((row) => row.product_id))];
      const [profiles, { data: products }] = await Promise.all([
        profileMap((data ?? []).map((row) => row.user_id)),
        productIds.length ? db.from("store_products").select("id,title,status,creator_id").in("id", productIds) : Promise.resolve({ data: [] }),
      ]);
      const productMap = new Map((products ?? []).map((row) => [row.id, row]));
      const items = await Promise.all((data ?? []).map(async (row) => {
        const paths = Array.isArray(row.evidence_paths) ? row.evidence_paths.filter((path): path is string => typeof path === "string" && path.startsWith(`${row.user_id}/report-`)).slice(0, 4) : [];
        const evidence = await Promise.all(paths.map(async (path) => {
          const { data: signed } = await db.storage.from("store-proofs").createSignedUrl(path, 600);
          return signed?.signedUrl ? { name: path.split("/").at(-1) || "图片凭证", url: signed.signedUrl } : null;
        }));
        return { ...row, evidence_paths: undefined, evidence: evidence.filter(Boolean), user: profiles.get(row.user_id)?.nickname ?? row.user_id.slice(0, 8), product: productMap.get(row.product_id) ?? null };
      }));
      return { items, total: count ?? 0 };
    }

    if (view === "creators") {
      const { data: creators } = await db.from("store_creators").select("user_id,display_name,status,bio,joined_at,approved_at").order("joined_at", { ascending: false }).limit(100);
      const profiles = await profileMap((creators ?? []).map((row) => row.user_id));
      const { data: products } = await db.from("store_products").select("creator_id,id,status,price_points").limit(1000);
      const { data: earnings } = await db.from("store_creator_earnings").select("creator_id,amount_points,status").limit(5000);
      return {
        items: (creators ?? []).map((row) => ({
          ...row,
          user: profiles.get(row.user_id)?.nickname ?? row.user_id.slice(0, 8),
          productCount: (products ?? []).filter((p2) => p2.creator_id === row.user_id).length,
          onSaleCount: (products ?? []).filter((p2) => p2.creator_id === row.user_id && p2.status === "on_sale").length,
          available: (earnings ?? []).filter((e) => e.creator_id === row.user_id && e.status === "available").reduce((s, e) => s + Number(e.amount_points || 0), 0),
          pending: (earnings ?? []).filter((e) => e.creator_id === row.user_id && e.status === "pending").reduce((s, e) => s + Number(e.amount_points || 0), 0),
        })),
      };
    }

    if (view === "withdrawals") {
      const { data, error } = await db.from("store_withdrawals").select("id,withdrawal_no,creator_id,points,fee_points,net_points,cny_cents,status,account_snapshot,reviewed_at,paid_txn_id,paid_at,review_note,created_at").order("created_at", { ascending: false }).limit(100);
      dbError(error);
      const profiles = await profileMap((data ?? []).map((row) => row.creator_id));
      return { items: (data ?? []).map((row) => ({ ...row, creator: profiles.get(row.creator_id)?.nickname ?? row.creator_id.slice(0, 8) })) };
    }

    if (view === "channels") {
      const { data } = await db.from("store_payment_channels").select("id,name,kind,qr_path,account_info,instructions,min_cents,max_cents,active,sort,version,expires_at").order("sort");
      const items = await Promise.all((data ?? []).map(async (row) => {
        let qrUrl: string | null = null;
        if (row.qr_path) {
          const { data: signed } = await db.storage.from("store-products").createSignedUrl(row.qr_path, 600);
          qrUrl = signed?.signedUrl ?? null;
        }
        return { ...row, qrUrl };
      }));
      return { items };
    }

    if (view === "settings") return { settings: await storeSettings() };

    if (view === "audit") {
      const { data } = await db.from("moderation_audit_logs").select("id,actor_id,action,target_type,target_id,reason,details,created_at").like("action", "store.%").order("created_at", { ascending: false }).limit(100);
      const profiles = await profileMap((data ?? []).map((row) => row.actor_id));
      return { items: (data ?? []).map((row) => ({ ...row, actor: profiles.get(row.actor_id)?.nickname ?? row.actor_id.slice(0, 8) })) };
    }

    if (view === "reconcile") {
      const [{ data: wallets }, { data: ledger }] = await Promise.all([
        db.from("store_wallet_accounts").select("user_id,paid_points,gift_points"),
        db.from("store_ledger").select("user_id,bucket,balance_after,created_at").order("created_at", { ascending: false }).limit(20000),
      ]);
      const latest = new Map<string, number>();
      for (const row of ledger ?? []) {
        const key = `${row.user_id}:${row.bucket}`;
        if (!latest.has(key)) latest.set(key, Number(row.balance_after || 0));
      }
      const issues = (wallets ?? []).map((row) => {
        const paid = latest.get(`${row.user_id}:paid`) ?? 0;
        const gift = latest.get(`${row.user_id}:gift`) ?? 0;
        return { userId: row.user_id, walletPaid: Number(row.paid_points), ledgerPaid: paid, walletGift: Number(row.gift_points), ledgerGift: gift, diff: (Number(row.paid_points) - paid) + (Number(row.gift_points) - gift) };
      }).filter((row) => row.diff !== 0);
      return { checked: (wallets ?? []).length, issues };
    }

    throw new ApiError(400, "未知的商城管理视图");
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const body = await jsonBody(req);
    const action = String(body.action || "");
    const fundActions = new Set(["recharge_review", "refund_review", "withdrawal_review", "manual_recharge", "adjust_points", "settings_update"]);
    const { user } = fundActions.has(action)
      ? await requirePermission(req, "store.funds")
      : await requirePermission(req, "store.manage");
    const me = user.id;
    const db = adminClient();

    const audit = (targetType: string, targetId: string | null, reason: string | null, details: Record<string, unknown>) =>
      recordModerationAudit(db, { actorId: me, action: `store.${action}`, targetType, targetId, reason, details });

    if (action === "product_review") {
      const id = uuid(body.id, "商品");
      const raw = String(body.decision || "");
      // 只接受明确的通过/驳回；拼错的动作不能静默变成「驳回」。
      if (raw !== "approve" && raw !== "reject") throw new ApiError(400, "审核动作无效");
      const decision = raw === "approve" ? "on_sale" : "rejected";
      const note = textField(body.note, "审核说明", 2, 500);
      const { error } = await db.from("store_products").update({ status: decision, review_note: note, published_at: decision === "on_sale" ? new Date().toISOString() : null }).eq("id", id);
      dbError(error);
      await audit("store_product", id, note, { decision });
      return { status: decision };
    }

    if (action === "product_review_moderate") {
      const id = uuid(body.id, "商品评价");
      const decision = String(body.decision || "");
      if (!['visible', 'hidden'].includes(decision)) throw new ApiError(400, "评价处理动作无效");
      const note = textField(body.note, "处理说明", 2, 500);
      const { data: updated, error } = await db.from("store_product_reviews")
        .update({ status: decision, review_note: note, reviewed_by: me, reviewed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq("id", id).in("status", ["pending", "visible", "hidden"]).select("id").maybeSingle();
      dbError(error);
      if (!updated) throw new ApiError(409, "评价状态已变化，请刷新后重新处理");
      await audit("store_product_review", id, note, { decision });
      return { status: decision };
    }

    if (action === "product_report_resolve") {
      const id = uuid(body.id, "商品举报");
      const decision = String(body.decision || "");
      if (!['reviewing', 'resolved', 'dismissed'].includes(decision)) throw new ApiError(400, "举报处理动作无效");
      const note = textField(body.note, "处理说明", 2, 500);
      const { data: updated, error } = await db.from("store_product_reports")
        .update({ status: decision, resolution: note, reviewed_by: me, reviewed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq("id", id).in("status", ["pending", "reviewing"]).select("id").maybeSingle();
      dbError(error);
      if (!updated) throw new ApiError(409, "举报状态已变化，请刷新后重新处理");
      await audit("store_product_report", id, note, { decision });
      return { status: decision };
    }

    if (action === "product_feature") {
      const id = uuid(body.id, "商品");
      const { error } = await db.from("store_products").update({ featured: Boolean(body.value), featured_sort: Number(body.sort || 0) }).eq("id", id);
      dbError(error);
      await audit("store_product", id, "首页精选位调整", { featured: Boolean(body.value) });
      return { featured: Boolean(body.value) };
    }

    if (action === "recharge_review") {
      requireReauth(req, me);
      const id = uuid(body.id, "充值单");
      const decision = String(body.decision || "");
      const note = textField(body.note, "审核说明", 2, 500);
      if (decision === "approve") {
        const { error } = await db.rpc("store_recharge_approve", { p_id: id, p_admin: me, p_note: note });
        if (error) throw new ApiError(400, storeErrorText(error.message.replace(/^.*?:\s*/, "")));
      } else if (["reject", "need_more", "amount_mismatch", "refund"].includes(decision)) {
        const status = decision === "reject" ? "rejected" : decision === "need_more" ? "need_more" : decision === "amount_mismatch" ? "amount_mismatch" : "refund_pending";
        const { data: row } = await db.from("store_recharge_orders").select("status").eq("id", id).maybeSingle();
        if (!row) throw new ApiError(404, "充值单不存在");
        if (row.status === "approved") throw new ApiError(409, "已入账充值单不能直接驳回，请走退款流程");
        const { data: updated, error } = await db.from("store_recharge_orders")
          .update({ status, reviewed_by: me, reviewed_at: new Date().toISOString(), review_note: note })
          .eq("id", id).in("status", ["submitted", "need_more"]).select("id").maybeSingle();
        dbError(error);
        if (!updated) throw new ApiError(409, "充值单状态已变化，请刷新后重新处理");
      } else throw new ApiError(400, "审核动作无效");
      await audit("store_recharge", id, note, { decision });
      return { ok: true };
    }

    if (action === "manual_recharge") {
      requireReauth(req, me);
      const userId = uuid(body.userId, "用户");
      const amountCents = intField(body.amountCents, "到账金额", 1, 100_000_00);
      const channel = textField(body.channel, "收款渠道", 2, 40);
      const externalTxnId = textField(body.externalTxnId, "外部交易号", 3, 80);
      const reason = textField(body.reason, "补录原因", 3, 300);
      const orderNo = `MR${Date.now()}${randomBytes(4).toString("hex").toUpperCase()}`;
      const { data: created, error } = await db.rpc("store_manual_recharge_approve", {
        p_user: userId,
        p_admin: me,
        p_amount_cents: amountCents,
        p_external_txn_id: externalTxnId,
        p_channel: channel,
        p_reason: reason,
        p_order_no: orderNo,
      });
      if (error) throw new ApiError(400, storeErrorText(error.message.replace(/^.*?:\s*/, "")));
      const result = Array.isArray(created) ? created[0] : created;
      if (!result?.recharge_id) throw new ApiError(500, "人工充值结果未返回，请查询交易号后再重试");
      await audit("store_recharge", result.recharge_id, reason, { userId, amountCents, points: Number(result.points), channel, externalTxnId });
      return { rechargeId: result.recharge_id, points: Number(result.points) };
    }

    if (action === "refund_review") {
      requireReauth(req, me);
      const id = uuid(body.id, "退款单");
      const decision = String(body.decision || "");
      const note = textField(body.note, "处理说明", 2, 500);
      if (decision === "approve") {
        const { error } = await db.rpc("store_refund_complete", { p_refund: id, p_admin: me, p_note: note });
        if (error) throw new ApiError(400, storeErrorText(error.message.replace(/^.*?:\s*/, "")));
      } else if (decision === "reject") {
        const { data: updated, error } = await db.from("store_refunds")
          .update({ status: "rejected", reviewed_by: me, reviewed_at: new Date().toISOString(), review_note: note })
          .eq("id", id).eq("status", "pending").select("id").maybeSingle();
        dbError(error);
        if (!updated) throw new ApiError(409, "退款单状态已变化，请刷新后重新处理");
      } else throw new ApiError(400, "审核动作无效");
      await audit("store_refund", id, note, { decision });
      return { ok: true };
    }

    if (action === "creator_review") {
      const userId = uuid(body.userId, "创作者");
      const decision = String(body.decision || "");
      if (!["approved", "suspended", "pending"].includes(decision)) throw new ApiError(400, "审核动作无效");
      const note = textField(body.note, "审核说明", 2, 500);
      const { error } = await db.from("store_creators").upsert({
        user_id: userId, status: decision, approved_at: decision === "approved" ? new Date().toISOString() : null, approved_by: decision === "approved" ? me : null,
      }, { onConflict: "user_id" });
      dbError(error);
      await audit("store_creator", userId, note, { decision });
      return { status: decision };
    }

    if (action === "withdrawal_review") {
      requireReauth(req, me);
      const id = uuid(body.id, "提现单");
      const decision = String(body.decision || "");
      const note = textField(body.note, "处理说明", 2, 500);
      const txn = typeof body.txn === "string" ? body.txn.trim().slice(0, 80) : null;
      // 状态机要求先审核通过再付款；提前拦下，给出可执行的提示，
      // 而不是把数据库的通用报错直接抛给运营。
      const { data: current } = await db.from("store_withdrawals").select("status").eq("id", id).maybeSingle();
      if (!current) throw new ApiError(404, "提现单不存在");
      if (decision === "paid" && ["pending", "unknown"].includes(String(current.status))) {
        throw new ApiError(400, "请先审核通过，再确认已付款");
      }
      const { error } = await db.rpc("store_withdraw_settle", { p_id: id, p_admin: me, p_status: decision, p_txn: txn, p_note: note });
      if (error) throw new ApiError(400, storeErrorText(error.message.replace(/^.*?:\s*/, "")));
      await audit("store_withdrawal", id, note, { decision, txn });
      return { status: decision };
    }

    if (action === "settings_update") {
      requireReauth(req, me);
      const key = String(body.key || "");
      const raw = body.value;
      const settings = await storeSettings();
      if (["points_per_yuan", "pointsPerYuan", "exchange_version", "exchangeVersion"].includes(key)) {
        throw new ApiError(400, "黑卡币兑换比例为固定规则，不能在此修改");
      }
      let value: unknown = raw;
      const realFundsApproved = process.env.STORE_REAL_FUNDS_APPROVED === "true";
      if (key === "mode") {
        if (!["test", "self", "creator"].includes(String(raw))) throw new ApiError(400, "运营模式无效");
        if (raw !== "test" && !realFundsApproved) throw new ApiError(403, "真实资金运营需完成合规授权并在服务端开启 STORE_REAL_FUNDS_APPROVED");
      }
      if (key === "real_funds_enabled") {
        if (raw === true && !realFundsApproved) throw new ApiError(403, "真实资金需完成合规授权并在服务端开启 STORE_REAL_FUNDS_APPROVED");
        value = Boolean(raw);
      }
      if (["platform_fee_bps", "settlement_days", "min_withdraw_points", "min_recharge_cents", "max_recharge_cents"].includes(key)) {
        const parsed = Number(raw);
        if (!Number.isInteger(parsed) || parsed < 0) throw new ApiError(400, "配置值必须为整数");
        if (key === "platform_fee_bps" && parsed > 10000) throw new ApiError(400, "服务费率不能超过 100%");
        value = parsed;
      }
      await setStoreSetting(key, value, me);
      await audit("store_settings", key, "商城配置更新", { before: settings, after: value });
      return { key, value };
    }

    if (action === "channel_save") {
      const id = body.id ? uuid(body.id, "渠道") : null;
      const name = textField(body.name, "渠道名称", 2, 40);
      const kind = ["wechat", "alipay", "bank"].includes(String(body.kind)) ? String(body.kind) : "wechat";
      const qrPath = typeof body.qrPath === "string" && body.qrPath.trim() ? body.qrPath.trim().slice(0, 300) : null;
      if (qrPath && !qrPath.startsWith("store-products/") && !/^[0-9a-f-]{36}\//i.test(qrPath)) throw new ApiError(400, "二维码路径无效");
      const payload = {
        name, kind, qr_path: qrPath,
        account_info: typeof body.accountInfo === "string" ? body.accountInfo.trim().slice(0, 300) : null,
        instructions: typeof body.instructions === "string" ? body.instructions.trim().slice(0, 500) : null,
        min_cents: intField(body.minCents ?? 500, "最小金额", 1, 10_000_000),
        max_cents: intField(body.maxCents ?? 100000, "最大金额", 1, 10_000_000),
        active: Boolean(body.active), sort: Number(body.sort || 0),
        expires_at: typeof body.expiresAt === "string" && body.expiresAt ? new Date(body.expiresAt).toISOString() : null,
        updated_at: new Date().toISOString(),
      };
      if (payload.max_cents < payload.min_cents) throw new ApiError(400, "最大金额不能小于最小金额");
      if (id) {
        const { data: existing } = await db.from("store_payment_channels").select("version").eq("id", id).maybeSingle();
        if (!existing) throw new ApiError(404, "渠道不存在");
        const { error } = await db.from("store_payment_channels").update({ ...payload, version: Number(existing.version) + 1 }).eq("id", id);
        dbError(error);
      } else {
        const { error } = await db.from("store_payment_channels").insert(payload);
        dbError(error);
      }
      await audit("store_channel", id, "支付渠道配置", payload);
      return { ok: true };
    }

    if (action === "adjust_points") {
      requireReauth(req, me);
      const userId = uuid(body.userId, "用户");
      const bucket = body.bucket === "gift" ? "gift" : "paid";
      const delta = intField(body.delta, "调整黑卡币", -1_000_000_000, 1_000_000_000);
      if (!delta) throw new ApiError(400, "调整黑卡币不能为 0");
      const reason = textField(body.reason, "调整原因", 3, 300);
      const idem = `adjust:${Date.now()}:${randomBytes(6).toString("hex")}`;
      const { data: balance, error } = await db.rpc("store_wallet_apply", {
        p_user: userId, p_bucket: bucket, p_delta: delta, p_kind: "adjust",
        p_ref_type: "manual", p_ref_id: me, p_idem: idem, p_note: reason, p_actor: me,
      });
      if (error) throw new ApiError(400, storeErrorText(error.message.replace(/^.*?:\s*/, "")));
      await audit("store_wallet", userId, reason, { bucket, delta, balance });
      return { balance };
    }

    throw new ApiError(400, "未知的商城管理操作");
  });
}
