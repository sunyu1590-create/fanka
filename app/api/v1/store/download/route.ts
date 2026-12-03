import { NextRequest } from "next/server";
import { ApiError, context, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * 已购资源下载：服务端校验权益，签发 60 秒短期地址并计数。
 * 不返回存储桶公开地址，也不能通过商品 ID 绕过购买。
 */
export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req);
    const db = adminClient();
    const entitlementId = req.nextUrl.searchParams.get("entitlement") || "";
    const index = Number(req.nextUrl.searchParams.get("index") || 0);
    if (!/^[0-9a-f-]{36}$/i.test(entitlementId)) throw new ApiError(400, "权益编号无效");
    const { data: entitlement } = await db.from("store_entitlements")
      .select("id,user_id,product_id,status,download_count,store_products(id,title,files,delivery_type,status)")
      .eq("id", entitlementId).maybeSingle();
    if (!entitlement || entitlement.user_id !== user!.id || entitlement.status !== "active") throw new ApiError(403, "你没有该资源的访问权限");
    const product = entitlement.store_products as unknown as { id: string; title: string; files: unknown; delivery_type: string; status: string } | null;
    if (!product) throw new ApiError(404, "商品不存在");
    if (product.status === "rejected" || product.status === "sold_out") {
      // 已下架不自动剥夺已购权益；只有明确违规下架才停止分发。
      const { data: block } = await db.from("content_restrictions").select("id").eq("target_id", product.id).eq("active", true).maybeSingle();
      if (block) throw new ApiError(451, "该资源因合规原因已停止分发，请联系支持申请退款");
    }
    const files = Array.isArray(product.files) ? product.files : [];
    const file = files[index] as { path?: string; name?: string } | undefined;
    if (!file?.path) throw new ApiError(404, "该商品没有可下载文件");
    const { data: signed, error } = await db.storage.from("store-products").createSignedUrl(file.path, 60);
    if (error || !signed?.signedUrl) throw new ApiError(503, "下载地址生成失败，请稍后重试");
    await db.from("store_entitlements").update({
      download_count: Number(entitlement.download_count || 0) + 1,
      last_download_at: new Date().toISOString(),
    }).eq("id", entitlementId);
    // 只返回短期签名地址，由客户端在自己的标签页打开；不暴露存储桶。
    return { url: signed.signedUrl, name: file.name || "资源文件", expiresIn: 60 };
  });
}
