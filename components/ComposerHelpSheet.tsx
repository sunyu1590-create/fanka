"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, ChevronUp, HelpCircle, X } from "lucide-react";

const HELP_SECTIONS = [
  {
    id: "media",
    title: "图片与视频格式",
    body: "图片支持常见所有后缀（含 HEIC/AVIF/BMP/TIFF），自动转为 WebP；GIF 动图保持原格式；不支持原始 SVG。上传中或失败可点 × 取消移除。视频支持 MP4 / WebM，时长不限，原片 ≤ 200 MB，服务端自动压制至 ≤ 40 MB 并生成封面。",
  },
  {
    id: "video-beta",
    title: "视频模式（Beta）",
    body: "仅上传视频不附带图片时，点开将进入黑卡抖音式沉浸视频流（无弹幕，支持上下滑切视频）。Beta 期间仅管理员、后台授权账号或兑换邀请码的用户可发布视频。填写标题后 AI 会自动尝试分类；无文字时需手动选择分类。",
  },
  {
    id: "links-apps",
    title: "链接与应用挂载",
    body: "可在正文插入外链（点击经由黑卡安全风险提示页），或直接绑定应用中心的已上架应用，在视频底条与评论抽屉顶部同步展示。",
  },
  {
    id: "editor",
    title: "写作与审核说明",
    body: "支持 Markdown（Ctrl+B 加粗、Ctrl+K 链接）与粘贴截图。最多上传 9 张图片，长按或拖动可调整顺序；点击缩略图可设封面。提交后将进入内容审核队列。",
  },
] as const;

export default function ComposerHelpSheet() {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState<string>("media");

  return (
    <>
      <button
        type="button"
        className="icon-button composer-help-trigger"
        aria-label="发布说明"
        title="发布说明"
        onClick={() => setOpen(true)}
      >
        <HelpCircle size={18} />
      </button>

      {open && typeof document !== "undefined" && createPortal(
        <div
          className="hk-poster-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="发布说明"
          onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}
        >
          <div className="hk-poster-sheet hk-jelly-expand" style={{ maxWidth: 420 }}>
            <header className="hk-poster-head">
              <strong>发布说明</strong>
              <button type="button" className="icon-button" aria-label="关闭" onClick={() => setOpen(false)}>
                <X size={18} />
              </button>
            </header>

            <div style={{ display: "grid", gap: 8, overflowY: "auto" }}>
              {HELP_SECTIONS.map((sec) => {
                const isOpen = expanded === sec.id;
                return (
                  <div
                    key={sec.id}
                    style={{
                      borderRadius: 12,
                      border: "1px solid var(--line, rgba(255,255,255,.1))",
                      background: "rgba(255,255,255,.03)",
                      overflow: "hidden",
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setExpanded(isOpen ? "" : sec.id)}
                      aria-expanded={isOpen}
                      style={{
                        width: "100%",
                        minHeight: 40,
                        padding: "0 12px",
                        border: 0,
                        background: "transparent",
                        color: "var(--ink)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        fontSize: 13,
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      <span>{sec.title}</span>
                      {isOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                    </button>
                    {isOpen && (
                      <p style={{ margin: 0, padding: "0 12px 12px", fontSize: 12.5, lineHeight: 1.6, opacity: 0.8 }}>
                        {sec.body}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
