/**
 * 路由级首屏骨架：在服务端页面加载期间给出与内容结构一致的占位，
 * 避免“白屏 → 突然整页出现”的跳变。纯展示组件，不依赖客户端状态。
 */
export default function PageSkeleton({ variant = "feed" }: { variant?: "feed" | "apps" }) {
  const cards = variant === "apps" ? 8 : 6;
  return (
    <div className={`hsk-page hsk-${variant}`} role="status" aria-live="polite" aria-label="页面加载中">
      <div className="hsk-top">
        <span className="hsk-bar hsk-w-120" />
        <span className="hsk-pill" />
        <span className="hsk-pill hsk-w-72" />
        <span className="hsk-pill hsk-w-40" />
      </div>
      <div className="hsk-hero" />
      <div className="hsk-grid">
        {Array.from({ length: cards }).map((_, index) => (
          <div className="hsk-card" key={index}>
            <i className="hsk-thumb" />
            <i className="hsk-line hsk-w-70" />
            <i className="hsk-line hsk-w-45" />
          </div>
        ))}
      </div>
      <span className="hsk-sr">正在加载内容…</span>
    </div>
  );
}
