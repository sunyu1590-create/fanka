import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ExternalLink, Lock, ShieldAlert, AlertTriangle } from "lucide-react";
import styles from "./link-warning.module.css";
import LinkProtectionGate from "@/components/LinkProtectionGate";

export const metadata: Metadata = {
  title: "即将离开黑卡 · 外部链接提示",
  robots: { index: false, follow: false },
};

type Props = { searchParams: Promise<{ u?: string; url?: string }> };

function parseTarget(raw: string | undefined) {
  if (!raw) return null;
  const value = raw.trim();
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (url.username || url.password) return null;
    return url;
  } catch {
    return null;
  }
}

export default async function LinkWarningPage({ searchParams }: Props) {
  const params = await searchParams;
  const target = parseTarget(params.u ?? params.url);
  const host = target?.hostname ?? "";
  const isHttps = target?.protocol === "https:";
  const decodedPath = target
    ? (() => {
        try {
          return decodeURI(target.pathname).slice(0, 96) || "/";
        } catch {
          return target.pathname.slice(0, 96) || "/";
        }
      })()
    : "/";

  return (
    <LinkProtectionGate
      href={target?.href ?? ""}
      host={host}
      fallback={(
        <main className={styles.page}>
          <div className={styles.card}>
            <p className={styles.lead}>正在确认外链保护设置…</p>
          </div>
        </main>
      )}
    >
    <main className={styles.page}>
      <div className={styles.ambientGlow} aria-hidden="true" />
      <div className={styles.card}>
        <div className={styles.header}>
          <span className={styles.mark} aria-hidden="true">
            <ShieldAlert size={22} />
          </span>
          <div className={styles.headerText}>
            <h1>即将离开黑卡</h1>
            <p className={styles.lead}>
              {target
                ? "接下来将前往站外地址，它不属于黑卡，也不受黑卡管理。"
                : "这个地址无效，或者不是可以打开的站外链接。"}
            </p>
          </div>
        </div>

        {target ? (
          <>
            <div className={styles.divider} />
            <div className={styles.target} title={target.href}>
              <div className={styles.hostRow}>
                <span
                  className={isHttps ? styles.secOk : styles.secWarn}
                  aria-label={isHttps ? "HTTPS 加密连接" : "非加密 HTTP 连接"}
                >
                  {isHttps ? <Lock size={13} /> : <AlertTriangle size={13} />}
                </span>
                <span className={styles.host}>{host}</span>
                <span className={isHttps ? styles.protoOk : styles.protoWarn}>
                  {isHttps ? "HTTPS" : "HTTP"}
                </span>
              </div>
              <small className={styles.path}>{decodedPath}</small>
            </div>

            <ul className={styles.risks}>
              <li>站外页面可能要求登录、付款或下载文件，请先确认来源可信。</li>
              <li>不要在任何站外页面输入黑卡账号、密码或恢复码。</li>
              <li>下载安装包、脚本或可执行文件前，请自行确认安全性。</li>
            </ul>

            <p className={styles.disclaimer}>
              继续访问即表示你理解并自行承担相关风险，黑卡不对站外内容负责。
            </p>

            <div className={styles.actions}>
              <a
                className={styles.primary}
                href={target.href}
                target="_blank"
                rel="nofollow noopener noreferrer"
              >
                <span>继续用浏览器打开</span>
                <ExternalLink size={15} />
              </a>
              <Link className={styles.secondary} href="/">
                <ArrowLeft size={15} />
                <span>留在黑卡</span>
              </Link>
            </div>
          </>
        ) : (
          <>
            <div className={styles.divider} />
            <div className={styles.actions}>
              <Link className={styles.primary} href="/">
                <ArrowLeft size={15} />
                <span>返回黑卡</span>
              </Link>
            </div>
          </>
        )}
      </div>
    </main>
    </LinkProtectionGate>
  );
}
