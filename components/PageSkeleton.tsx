/**
 * 路由级首屏多变体扫光骨架（纯展示组件，无客户端状态依赖）。
 * 配合 app/skeletons.css 对齐真实页面结构，避免白屏与水合跳变。
 */
export type PageSkeletonVariant =
  | "feed"
  | "apps"
  | "video"
  | "detail"
  | "profile"
  | "messages"
  | "search"
  | "explore";

export default function PageSkeleton({ variant = "feed" }: { variant?: PageSkeletonVariant }) {
  return (
    <div className={`hsk-page hsk-${variant}`} role="status" aria-live="polite" aria-label="页面加载中">
      {variant === "feed" && (
        <>
          <div className="hsk-row-between">
            <span className="hsk-shimmer hsk-bar hsk-w-120px" />
            <div className="hsk-row">
              <span className="hsk-shimmer hsk-pill hsk-w-72px" />
              <span className="hsk-shimmer hsk-circle-btn" />
            </div>
          </div>
          <div className="hsk-chips">
            <span className="hsk-shimmer hsk-pill hsk-w-72px" />
            <span className="hsk-shimmer hsk-pill hsk-w-96px" />
            <span className="hsk-shimmer hsk-pill hsk-w-72px" />
            <span className="hsk-shimmer hsk-pill hsk-w-96px" />
          </div>
          <span className="hsk-shimmer hsk-hero hsk-w-100" />
          <div className="hsk-grid">
            {Array.from({ length: 8 }).map((_, i) => (
              <div className="hsk-card" key={i}>
                <i className="hsk-shimmer hsk-thumb" />
                <i className={`hsk-shimmer hsk-line ${i % 2 === 0 ? "hsk-w-85" : "hsk-w-70"}`} />
                <div className="hsk-row">
                  <i className="hsk-shimmer hsk-avatar-sm" />
                  <i className="hsk-shimmer hsk-line-sm hsk-w-45" />
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {variant === "apps" && (
        <>
          <div className="hsk-row-between">
            <span className="hsk-shimmer hsk-bar-lg hsk-w-120px" />
            <span className="hsk-shimmer hsk-pill hsk-w-96px" />
          </div>
          <div className="hsk-chips">
            <span className="hsk-shimmer hsk-pill hsk-w-72px" />
            <span className="hsk-shimmer hsk-pill hsk-w-96px" />
            <span className="hsk-shimmer hsk-pill hsk-w-72px" />
            <span className="hsk-shimmer hsk-pill hsk-w-72px" />
          </div>
          <span className="hsk-shimmer hsk-apps-banner hsk-w-100" />
          <div className="hsk-apps-list">
            {Array.from({ length: 6 }).map((_, i) => (
              <div className="hsk-app-row" key={i}>
                <i className="hsk-shimmer hsk-icon-sq" />
                <div className="hsk-stack">
                  <i className={`hsk-shimmer hsk-line-title ${i % 2 === 0 ? "hsk-w-55" : "hsk-w-65"}`} />
                  <i className="hsk-shimmer hsk-line-sm hsk-w-85" />
                </div>
                <i className="hsk-shimmer hsk-app-cta" />
              </div>
            ))}
          </div>
        </>
      )}

      {variant === "video" && (
        <div className="hsk-video-shell">
          <div className="hsk-video-stage">
            <span className="hsk-shimmer hsk-video-stage-bg" />
            <div className="hsk-video-rail">
              <span className="hsk-shimmer hsk-avatar" />
              <span className="hsk-shimmer hsk-circle-btn" />
              <span className="hsk-shimmer hsk-circle-btn" />
              <span className="hsk-shimmer hsk-circle-btn" />
            </div>
            <div className="hsk-video-overlay">
              <span className="hsk-shimmer hsk-line-title hsk-w-45" />
              <span className="hsk-shimmer hsk-line hsk-w-85" />
              <span className="hsk-shimmer hsk-line-sm hsk-w-65" />
            </div>
          </div>
          <div className="hsk-video-side">
            {Array.from({ length: 5 }).map((_, i) => (
              <div className="hsk-video-mini" key={i}>
                <i className="hsk-shimmer hsk-video-mini-thumb" />
                <div className="hsk-stack">
                  <i className="hsk-shimmer hsk-line hsk-w-92" />
                  <i className="hsk-shimmer hsk-line-sm hsk-w-55" />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {variant === "detail" && (
        <>
          <div className="hsk-row-between">
            <span className="hsk-shimmer hsk-circle-btn" />
            <span className="hsk-shimmer hsk-bar hsk-w-120px" />
            <span className="hsk-shimmer hsk-circle-btn" />
          </div>
          <span className="hsk-shimmer hsk-detail-media" />
          <div className="hsk-detail-body">
            <span className="hsk-shimmer hsk-bar-lg hsk-w-75" />
            <div className="hsk-row">
              <span className="hsk-shimmer hsk-avatar" />
              <div className="hsk-stack">
                <span className="hsk-shimmer hsk-line hsk-w-35" />
                <span className="hsk-shimmer hsk-line-sm hsk-w-25" />
              </div>
              <span className="hsk-shimmer hsk-pill hsk-w-72px" />
            </div>
            <span className="hsk-shimmer hsk-line hsk-w-100" />
            <span className="hsk-shimmer hsk-line hsk-w-92" />
            <span className="hsk-shimmer hsk-line hsk-w-85" />
            <span className="hsk-shimmer hsk-line hsk-w-65" />
          </div>
          {Array.from({ length: 2 }).map((_, i) => (
            <div className="hsk-comment" key={i}>
              <span className="hsk-shimmer hsk-avatar-sm" />
              <div className="hsk-stack">
                <span className="hsk-shimmer hsk-line hsk-w-35" />
                <span className="hsk-shimmer hsk-line-sm hsk-w-85" />
              </div>
            </div>
          ))}
        </>
      )}

      {variant === "profile" && (
        <>
          <span className="hsk-shimmer hsk-profile-cover" />
          <div className="hsk-profile-head">
            <span className="hsk-shimmer hsk-avatar-lg" />
            <div className="hsk-stack">
              <span className="hsk-shimmer hsk-bar hsk-w-45" />
              <span className="hsk-shimmer hsk-line-sm hsk-w-35" />
            </div>
            <span className="hsk-shimmer hsk-pill hsk-w-72px" />
          </div>
          <span className="hsk-shimmer hsk-line hsk-w-70" />
          <div className="hsk-profile-stats">
            <span className="hsk-shimmer hsk-pill hsk-w-72px" />
            <span className="hsk-shimmer hsk-pill hsk-w-72px" />
            <span className="hsk-shimmer hsk-pill hsk-w-72px" />
          </div>
          <div className="hsk-profile-tabs">
            <span className="hsk-shimmer hsk-pill hsk-w-72px" />
            <span className="hsk-shimmer hsk-pill hsk-w-72px" />
            <span className="hsk-shimmer hsk-pill hsk-w-72px" />
          </div>
          <div className="hsk-grid">
            {Array.from({ length: 6 }).map((_, i) => (
              <div className="hsk-card" key={i}>
                <i className="hsk-shimmer hsk-thumb" />
                <i className="hsk-shimmer hsk-line hsk-w-75" />
              </div>
            ))}
          </div>
        </>
      )}

      {variant === "messages" && (
        <>
          <div className="hsk-row-between">
            <span className="hsk-shimmer hsk-bar-lg hsk-w-96px" />
            <span className="hsk-shimmer hsk-circle-btn" />
          </div>
          <div className="hsk-msg-shell">
            <div className="hsk-msg-list">
              <span className="hsk-shimmer hsk-search-input" />
              {Array.from({ length: 6 }).map((_, i) => (
                <div className="hsk-msg-item" key={i}>
                  <i className="hsk-shimmer hsk-avatar" />
                  <div className="hsk-stack">
                    <i className={`hsk-shimmer hsk-line-title ${i % 2 === 0 ? "hsk-w-45" : "hsk-w-55"}`} />
                    <i className="hsk-shimmer hsk-line-sm hsk-w-85" />
                  </div>
                  <i className="hsk-shimmer hsk-line-sm hsk-w-15" />
                </div>
              ))}
            </div>
            <div className="hsk-msg-pane">
              <div className="hsk-row">
                <i className="hsk-shimmer hsk-avatar" />
                <i className="hsk-shimmer hsk-line-title hsk-w-35" />
              </div>
              <i className="hsk-shimmer hsk-bubble hsk-w-55" />
              <i className="hsk-shimmer hsk-bubble hsk-bubble-right hsk-w-45" />
              <i className="hsk-shimmer hsk-bubble hsk-w-65" />
              <i className="hsk-shimmer hsk-bubble hsk-bubble-right hsk-w-35" />
            </div>
          </div>
        </>
      )}

      {variant === "search" && (
        <>
          <div className="hsk-row">
            <span className="hsk-shimmer hsk-circle-btn" />
            <span className="hsk-shimmer hsk-search-input" />
          </div>
          <div className="hsk-chips">
            <span className="hsk-shimmer hsk-pill hsk-w-72px" />
            <span className="hsk-shimmer hsk-pill hsk-w-96px" />
            <span className="hsk-shimmer hsk-pill hsk-w-72px" />
            <span className="hsk-shimmer hsk-pill hsk-w-120px" />
          </div>
          <div className="hsk-search-grid">
            {Array.from({ length: 6 }).map((_, i) => (
              <div className="hsk-search-row" key={i}>
                <i className="hsk-shimmer hsk-icon-sq" />
                <div className="hsk-stack">
                  <i className="hsk-shimmer hsk-line-title hsk-w-65" />
                  <i className="hsk-shimmer hsk-line-sm hsk-w-45" />
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {variant === "explore" && (
        <>
          <div className="hsk-row-between">
            <span className="hsk-shimmer hsk-bar-lg hsk-w-120px" />
            <div className="hsk-row">
              <span className="hsk-shimmer hsk-pill hsk-w-72px" />
              <span className="hsk-shimmer hsk-pill hsk-w-72px" />
            </div>
          </div>
          <div className="hsk-bento">
            <span className="hsk-shimmer hsk-bento-tile-lg" />
            <span className="hsk-shimmer hsk-bento-tile" />
            <span className="hsk-shimmer hsk-bento-tile" />
            <span className="hsk-shimmer hsk-bento-tile" />
            <span className="hsk-shimmer hsk-bento-tile" />
          </div>
          <div className="hsk-grid">
            {Array.from({ length: 4 }).map((_, i) => (
              <div className="hsk-card" key={i}>
                <i className="hsk-shimmer hsk-thumb" />
                <i className="hsk-shimmer hsk-line hsk-w-70" />
              </div>
            ))}
          </div>
        </>
      )}

      <span className="hsk-sr">正在加载内容…</span>
    </div>
  );
}
