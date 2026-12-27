"use client";

import { IpExternal, IpShield } from "./IconParkIcons";

export const REPOST_PLEDGE_ITEMS = [
  "完全免费，不设任何隐形收费或付费门槛",
  "保证提供官方原始直链，来源真实可查",
  "不对安装包/源码进行二次修改或植入内容",
  "严禁任何形式的转卖与倒卖",
] as const;

export default function RepostPledgeCard({
  compact = false,
  originalAuthor,
  originalUrl,
}: {
  compact?: boolean;
  originalAuthor?: string | null;
  originalUrl?: string | null;
}) {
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
    </div>
  );
}
