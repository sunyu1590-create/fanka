import type { Metadata } from "next";
import Community from "@/components/Community";

export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ id: string }> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  return {
    title: UUID.test(id) ? "用户主页 · HEIKA" : "用户主页 · HEIKA",
    description: "黑卡 HEIKA 用户主页：公开作品与合集。",
  };
}

export default async function UserProfilePage({ params }: PageProps) {
  const { id } = await params;
  const userId = decodeURIComponent(id || "").trim();
  return <Community initialProfileId={UUID.test(userId) ? userId : undefined} />;
}
