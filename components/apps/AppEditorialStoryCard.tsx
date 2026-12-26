"use client";

import Link from "next/link";
import { AppImage } from "./AppImage";
import { IpArrowRight } from "./IconParkIcons";
import { cloudFetch } from "@/lib/cloud";

export type AppEditorialStory = {
  key: string;
  kicker: string;
  title: string;
  subtitle: string;
  coverUrl: string | null;
  accent: string;
  insertAfter: string;
  itemCount: number;
  previewApps: Array<{ id: string; slug: string; name: string; iconUrl: string | null }>;
};

export default function AppEditorialStoryCard({
  story,
  suffix = "",
  categorySlug = "",
}: {
  story: AppEditorialStory;
  suffix?: string;
  categorySlug?: string;
}) {
  const params = new URLSearchParams();
  if (categorySlug && categorySlug !== "all") params.set("category", categorySlug);
  if (suffix.includes("app=1")) params.set("app", "1");
  const qs = params.toString();
  const href = `/apps/stories/${encodeURIComponent(story.key)}${qs ? `?${qs}` : ""}`;

  const handleTrackClick = () => {
    void cloudFetch(`/api/v1/apps/stories/${encodeURIComponent(story.key)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event: "click" }),
    }).catch(() => undefined);
  };

  return (
    <Link
      href={href}
      className="apc-story-card"
      onClick={handleTrackClick}
      aria-label={`${story.kicker}：${story.title}`}
    >
      {story.coverUrl && (
        <img
          src={story.coverUrl}
          alt=""
          className="apc-story-bg-img"
          loading="lazy"
          aria-hidden="true"
        />
      )}
      <div className="apc-story-scrim" aria-hidden="true" />

      <div className="apc-story-body">
        <div className="apc-story-top">
          <span className="apc-story-kicker">{story.kicker}</span>
          <span className="apc-story-count">{story.itemCount} 款</span>
        </div>

        <div className="apc-story-copy">
          <h3>{story.title}</h3>
          {story.subtitle && <p>{story.subtitle}</p>}
        </div>

        {story.previewApps.length > 0 && (
          <div className="apc-story-shelf" aria-label="专题收录应用">
            {story.previewApps.slice(0, 3).map((app) => (
              <div key={app.id} className="apc-story-shelf-row">
                <AppImage
                  src={app.iconUrl}
                  alt={app.name}
                  squircle
                  skipVariant
                  fallbackSize={18}
                  style={{ width: 40, height: 40, borderRadius: 10, objectFit: "cover", flexShrink: 0 }}
                />
                <span className="apc-story-shelf-name">{app.name}</span>
                <IpArrowRight size={12} className="apc-story-shelf-chev" />
              </div>
            ))}
          </div>
        )}

        <div className="apc-story-foot">
          <span className="apc-story-foot-text">
            {story.previewApps.slice(0, 2).map((a) => a.name).join(" · ")}
            {story.itemCount > 2 ? ` 等 ${story.itemCount} 款` : ""}
          </span>
          <span className="apc-story-cta">
            查看专题 <IpArrowRight size={12} />
          </span>
        </div>
      </div>
    </Link>
  );
}
