import type { Metadata } from "next";
import Community from "@/components/Community";

export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ id: string }> };

const parseId = (raw: string) => decodeURIComponent(raw || "").replace(/^series:/, "").trim().slice(0, 64);

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const seriesId = parseId(id);
  return {
    title: seriesId ? "合集 · HEIKA" : "合集 · HEIKA",
    description: "黑卡 HEIKA 合集：连载、教程与资源整理。",
  };
}

export default async function SeriesDetailPage({ params }: PageProps) {
  const { id } = await params;
  return <Community initialSeriesId={parseId(id)} />;
}
