"use client";

import { IpExternal, IpShield } from "./IconParkIcons";

export const REPOST_PLEDGE_ITEMS = [
  "完全免费，不设任何隐形收费或付费门槛",
  "保证提供官方原始直链，来源真实可查",
  "不对安装包/源码进行二次修改或植入内容",
  "严禁任何形式的转卖与倒卖",
] as const;

function formatPledgeDate(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    const m = String(iso).match(/^(\d{4}-\d{2}-\d{2})/);
    return m ? m[1] : null;
  }
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export default function RepostPledgeCard({
  compact = false,
  originalAuthor,
  originalUrl,
  signedAt,
  fallbackCreatedAt,
}: {
  compact?: boolean;
  originalAuthor?: string | null;
  originalUrl?: string | null;
  signedAt?: string | null;
  fallbackCreatedAt?: string | null;
}) {
  const signedDate = formatPledgeDate(signedAt) || formatPledgeDate(fallbackCreatedAt);
  const usedFallback = !formatPledgeDate(signedAt) && Boolean(formatPledgeDate(fallbackCreatedAt));
  return (
    <div
      className={`apps-repost-pledge${compact ? " is-compact" : ""}`}
      role="note"
      aria-label="黑卡搬运应用承诺"
    >
      <div className="apps-repost-pledge-head">
        <span className="apps-repost-pledge-title">
          <IpShield size={compact ? 13 : 14} color="var(--apps-gold)" />
          <strong>黑卡搬运应用承诺</strong>
        </span>
        {originalAuthor && (
          <span className="apps-repost-pledge-origin">
            原作者：{originalAuthor}
            {originalUrl ? (
              <a href={originalUrl} target="_blank" rel="noopener noreferrer" aria-label="打开官方源链接">
                <IpExternal size={11} />
              </a>
            ) : null}
          </span>
        )}
      </div>
      <ol className="apps-repost-pledge-list">
        {REPOST_PLEDGE_ITEMS.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ol>
      {signedDate && (
        <div className="apps-repost-pledge-foot">
          <span>
            承诺签署日期：{signedDate}
            {usedFallback ? "（收录时间）" : ""}
          </span>
        </div>
      )}
    </div>
  );
}
