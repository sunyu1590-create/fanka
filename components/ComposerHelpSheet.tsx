"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, ChevronUp, HelpCircle, X } from "lucide-react";

const HELP_SECTIONS = [
  {
    id: "media",
    title: "图片与视频格式",
    body: "图片支持常见所有后缀（含 HEIC/AVIF/BMP/TIFF），自动转为 WebP；GIF 动图保持原格式；不支持原始 SVG。最多 9 张，长按或拖动调整顺序，点击设封面，上传中/失败可点 × 取消移除。视频支持 MP4 / WebM，时长不限，原片 ≤ 200 MB，服务端自动压制至 ≤ 40 MB。",
  },
  {
    id: "video-beta",
    title: "视频模式（Beta）",
    body: "仅上传视频不附带图片时，点开将进入黑卡抖音式沉浸视频流（无弹幕，支持上下滑切视频）。Beta 期间仅管理员、后台授权账号或兑换 HKV- 邀请码的用户可发布视频。填写标题后 AI 会自动尝试分类；无文字时需手动选择分类。",
  },
  {
    id: "editor",
    title: "写作、快捷键与外链",
    body: "支持 Markdown（**加粗** Ctrl+B、## 小标题、> 引用、- 列表、[链接](https://) Ctrl+K），可直接粘贴截图与富文本自动转 Markdown。正文中的站外链接点击时将先经过黑卡安全风险提示页。",
  },
  {
    id: "attachments",
    title: "附件与名额说明",
    body: "支持安装包、压缩包、PDF、文档等附件，最多 3 个，单个 ≤ 30 MB，合计 ≤ 50 MB。名额按账号与会员等级计算，管理员无上限。",
  },
  {
    id: "settings",
    title: "合集、求助帖、投票与审核",
    body: "合集可将系列文章归档连读，在「我的 → 作品管理」管理；求助帖达成 2 条有效评论（>6字且不同用户）后 24 小时自动删除，否则 72 小时删除并归档 30 天；投票支持单选 2–4 项；关联应用将在视频底条与帖子详情同步展示。发布时将自动完成分类与安全审核。",
  },
  {
    id: "ai-draft",
    title: "AI 创作工作台与草稿",
    body: "AI 工作台提供润色、扩写、提纲、标题与话题建议，结果先预览不覆盖原稿。草稿默认自动保存在本机，登录后同步云端。",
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
