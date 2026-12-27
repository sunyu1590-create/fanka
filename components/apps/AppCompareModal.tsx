"use client";

import Link from "next/link";
import { stopBackdropScroll, useBodyScrollLock } from "@/lib/useBodyScrollLock";
import { AppImage } from "./AppImage";
import { IpCheck, IpClose, IpStar } from "./IconParkIcons";

export type CompareAppItem = {
  id: string;
  slug: string;
  name: string;
  tagline?: string;
  iconUrl?: string | null;
  categoryName?: string;
  isOpenSource?: boolean;
  license?: string | null;
  platforms?: string[];
  ratingAverage?: number;
  ratingCount?: number;
  acquisitionCount?: number;
  latestVersion?: string | null;
  pricingType?: string;
};

export default function AppCompareModal({
  open,
  items,
  suffix = "",
  onRemove,
  onClose,
}: {
  open: boolean;
  items: CompareAppItem[];
  suffix?: string;
  onRemove: (id: string) => void;
  onClose: () => void;
}) {
  useBodyScrollLock(open && items.length >= 2);
  if (!open || items.length < 2) return null;

  return (
    <div
      className="apps-cmdk-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="同类应用横向对比"
      style={{ overscrollBehavior: "contain" }}
      onWheel={stopBackdropScroll}
      onClick={onClose}
    >
      <div className="apps-compare-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="apps-compare-head">
          <div>
            <strong>同类应用横向对比（{items.length} 款）</strong>
            <small>按平台、开源协议、评分与版本活跃度直观决策</small>
          </div>
          <button type="button" className="apps-cmdk-close" onClick={onClose} aria-label="关闭对比">
            <IpClose size={14} />
          </button>
        </div>

        <div className="apps-compare-scroll">
          <table className="apps-compare-table">
            <thead>
              <tr>
                <th>维度</th>
                {items.map((item) => (
                  <th key={item.id}>
                    <div className="apps-compare-app-col">
                      <AppImage src={item.iconUrl} alt={item.name} squircle fallbackSize={18} style={{ width: 38, height: 38, objectFit: "cover" }} />
                      <div style={{ minWidth: 0 }}>
                        <Link href={`/apps/${encodeURIComponent(item.slug)}${suffix}`} style={{ color: "var(--apps-ink)", textDecoration: "none", fontWeight: 600 }}>
                          {item.name}
                        </Link>
                        <small style={{ display: "block", color: "var(--apps-ink-3)", fontWeight: 400 }}>{item.categoryName || "应用"}</small>
                      </div>
                      <button type="button" className="apps-compare-rm" onClick={() => onRemove(item.id)} aria-label={`移出 ${item.name}`}>
                        <IpClose size={11} />
                      </button>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>一句话定位</td>
                {items.map((item) => <td key={item.id}>{item.tagline || "—"}</td>)}
              </tr>
              <tr>
                <td>平台支持</td>
                {items.map((item) => (
                  <td key={item.id}>
                    <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                      {(item.platforms && item.platforms.length > 0 ? item.platforms : ["全平台"]).map((p) => (
                        <span key={p} className="apps-tag-pill">{p}</span>
                      ))}
                    </div>
                  </td>
                ))}
              </tr>
              <tr>
                <td>开源与协议</td>
                {items.map((item) => (
                  <td key={item.id}>
                    {item.isOpenSource ? (
                      <span className="apps-verify-badge"><IpCheck size={10} /> 开源 · {item.license || "MIT"}</span>
                    ) : (
                      <span>{item.license || "商业 / 免费闭源"}</span>
                    )}
                  </td>
                ))}
              </tr>
              <tr>
                <td>价格</td>
                {items.map((item) => <td key={item.id}>{item.pricingType === "paid" ? "付费解锁" : item.pricingType === "freemium" ? "免费 + 增值" : "免费获取"}</td>)}
              </tr>
              <tr>
                <td>用户评分</td>
                {items.map((item) => (
                  <td key={item.id} style={{ fontVariantNumeric: "tabular-nums" }}>
                    {item.ratingCount ? (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 4, color: "var(--apps-gold)" }}>
                        <IpStar size={12} color="var(--apps-gold)" fill="var(--apps-gold)" />
                        {(item.ratingAverage || 0).toFixed(1)}（{item.ratingCount}）
                      </span>
                    ) : "暂无评分"}
                  </td>
                ))}
              </tr>
              <tr>
                <td>累计获取</td>
                {items.map((item) => <td key={item.id} style={{ fontVariantNumeric: "tabular-nums" }}>{item.acquisitionCount || 0} 次</td>)}
              </tr>
              <tr>
                <td>最新版本</td>
                {items.map((item) => <td key={item.id} style={{ fontVariantNumeric: "tabular-nums" }}>{item.latestVersion ? `v${item.latestVersion}` : "最新"}</td>)}
              </tr>
              <tr>
                <td>操作</td>
                {items.map((item) => (
                  <td key={item.id}>
                    <Link href={`/apps/${encodeURIComponent(item.slug)}${suffix}`} className="apps-btn-primary" style={{ fontSize: 12, padding: "6px 12px" }}>
                      前往获取
                    </Link>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
