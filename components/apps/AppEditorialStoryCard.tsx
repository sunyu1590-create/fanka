"use client";

import Link from "next/link";
import { AppImage } from "./AppImage";
import { IpArrowRight, IpSparkles } from "./IconParkIcons";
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
  const accent = story.accent || "#D4AF37";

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
      style={{ ["--story-accent" as string]: accent }}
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
      <div className="apc-story-top">
        <span className="apc-story-kicker">
          <IpSparkles size={11} />
          {story.kicker}
        </span>
        <span className="apc-story-count">{story.itemCount} 款应用</span>
      </div>

      <div className="apc-story-main">
        <div className="apc-story-copy">
          <h3>{story.title}</h3>
          {story.subtitle && <p>{story.subtitle}</p>}
        </div>
        {story.previewApps.length > 0 && (
          <div className="apc-story-mosaic" aria-hidden="true">
            {story.previewApps.slice(0, 3).map((app, idx) => (
              <div key={app.id} className={`apc-story-mosaic-tile is-${idx}`}>
                <AppImage
                  src={app.iconUrl}
                  alt={app.name}
                  squircle
                  fallbackSize={22}
                  style={{ width: "100%", height: "100%", borderRadius: 16, objectFit: "cover" }}
                />
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="apc-story-foot">
        <div className="apc-story-icons" aria-hidden="true">
          {story.previewApps.slice(0, 3).map((app) => (
            <AppImage
              key={app.id}
              src={app.iconUrl}
              alt={app.name}
              squircle
              fallbackSize={12}
              style={{ width: 28, height: 28, borderRadius: 8, objectFit: "cover" }}
            />
          ))}
        </div>
        <span className="apc-story-names">
          {story.previewApps.slice(0, 2).map((a) => a.name).join(" · ")}
          {story.itemCount > 2 ? " 等" : ""}
        </span>
        <span className="apc-story-cta">
          探索专题 <IpArrowRight size={12} />
        </span>
      </div>
    </Link>
  );
}
