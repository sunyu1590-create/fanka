"use client";

import { useEffect } from "react";
import { IpClose, IpShield, IpHistory, IpBookOpen, IpRefresh } from "./IconParkIcons";

type AppGuideModalProps = {
  open: boolean;
  onClose: () => void;
};

const GUIDE_SECTIONS = [
  {
    icon: "shield",
    title: "渠道与安全",
    items: [
      { label: "平台托管", desc: "由黑卡托管并完成基础检测，提供 SHA-256 校验码。" },
      { label: "开源直链", desc: "直连 GitHub 仓库或 Release 官方地址，可在仓库核验源码。" },
      { label: "外链获取", desc: "由外部站点提供，下载前请留意域名与文件来源。" },
    ],
  },
  {
    icon: "history",
    title: "版本与日志",
    items: [
      { label: "日志折叠", desc: "较长的更新日志默认收起，点击即可展开完整内容。" },
      { label: "更新提醒", desc: "收藏或订阅后，应用发布新版本时将收到站内提醒。" },
    ],
  },
  {
    icon: "book",
    title: "评测与关联",
    items: [
      { label: "自动聚合", desc: "发帖时选择对应应用，帖子会自动出现在该应用详情页。" },
      { label: "分类筛选", desc: "关联内容达到多篇时，可按全部、评测、教程快速切换。" },
    ],
  },
  {
    icon: "refresh",
    title: "同步与分享",
    items: [
      { label: "GitHub 同步", desc: "关联仓库的应用可在开发者菜单一键检测最新 Release 版本。" },
      { label: "清单分享", desc: "收藏页右上角支持复制文字清单或生成黑金 PNG 海报。" },
    ],
  },
] as const;

export default function AppGuideModal({ open, onClose }: AppGuideModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="说明"
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 999,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 20,
        background: "var(--apps-guide-backdrop, rgba(0,0,0,0.58))",
        backdropFilter: "blur(10px)",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: 460,
          maxHeight: "82vh",
          overflowY: "auto",
          borderRadius: 20,
          padding: "24px 22px",
          background: "var(--apps-surface, #111317)",
          border: "none",
          boxShadow: "var(--apps-guide-shadow)",
          display: "grid",
          gap: 20,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <h2 style={{ margin: 0, fontSize: 17, fontWeight: 600, color: "var(--apps-ink, #f5f5f7)" }}>
            说明
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭说明"
            style={{
              width: 30,
              height: 30,
              borderRadius: 999,
              border: "1px solid var(--apps-line, rgba(255,255,255,0.1))",
              background: "transparent",
              color: "var(--apps-ink-2, #a1a1aa)",
              display: "grid",
              placeItems: "center",
              cursor: "pointer",
            }}
          >
            <IpClose size={14} />
          </button>
        </div>

        <div style={{ display: "grid", gap: 18 }}>
          {GUIDE_SECTIONS.map((sec) => (
            <section key={sec.title} style={{ display: "grid", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--apps-gold, #d4af37)", fontSize: 13, fontWeight: 600 }}>
                {sec.icon === "shield" && <IpShield size={14} />}
                {sec.icon === "history" && <IpHistory size={14} />}
                {sec.icon === "book" && <IpBookOpen size={14} />}
                {sec.icon === "refresh" && <IpRefresh size={14} />}
                <span>{sec.title}</span>
              </div>
              <div style={{ display: "grid", gap: 8, paddingLeft: 2 }}>
                {sec.items.map((item) => (
                  <div key={item.label} style={{ display: "grid", gap: 2 }}>
                    <span style={{ fontSize: 13, color: "var(--apps-ink, #f5f5f7)", fontWeight: 500 }}>{item.label}</span>
                    <span style={{ fontSize: 12.5, color: "var(--apps-ink-3, #8e8e93)", lineHeight: 1.55 }}>{item.desc}</span>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
