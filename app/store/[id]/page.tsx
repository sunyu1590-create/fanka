import type { Metadata } from "next";
import Community from "@/components/Community";

export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ id: string }> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  return { title: "商品 · HEIKA STORE", description: "HEIKA STORE 精选 AI 与数字资源。" };
}

export default async function StoreProductPage({ params }: PageProps) {
  const { id } = await params;
  const productId = decodeURIComponent(id || "").trim();
  return <Community initialStoreProductId={UUID.test(productId) ? productId : undefined} />;
}
