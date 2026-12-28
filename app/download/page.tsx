import type { Metadata } from 'next';
import Link from 'next/link';
import { readFile } from 'node:fs/promises';
import { headers } from 'next/headers';
import { AlertTriangle, CheckCircle2, Download, Globe, Monitor, Smartphone } from 'lucide-react';
import AdSlot from '@/components/AdSlot';
import styles from './download.module.css';

export const dynamic = 'force-dynamic';

type Release = {
  label: string;
  version: string;
  code?: number;
  file: string;
  size: number;
  sha256?: string;
  min_sdk?: number;
  platform?: string;
  updated?: string;
  frozen?: boolean;
  notes?: string[];
};

type Manifest = {
  updated_at?: string;
  native?: Release;
  lite?: Release;
  windows?: Release;
};

type ReleaseKind = 'native' | 'lite' | 'windows';

export const metadata: Metadata = {
  title: '下载黑卡 HEIKA',
  description: '黑卡 HEIKA 客户端下载：Android 安卓端、Windows 电脑端与网页端。',
};

const ANDROID_NAMES: Record<number, string> = {
  21: '5.0', 22: '5.1', 23: '6.0', 24: '7.0', 25: '7.1', 26: '8.0',
  27: '8.1', 28: '9', 29: '10', 30: '11', 31: '12', 32: '12L', 33: '13',
  34: '14', 35: '15', 36: '16',
};

const sizeLabel = (bytes: number) =>
  !Number.isFinite(bytes) || bytes <= 0
    ? ''
    : bytes >= 1024 * 1024
      ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
      : `${Math.max(1, Math.round(bytes / 1024))} KB`;

const androidLabel = (sdk?: number) => (sdk ? `Android ${ANDROID_NAMES[sdk] || sdk}+` : 'Android');

const dateLabel = (value?: string) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`;
};

const MANIFEST_CACHE_TTL_MS = 15_000;
let manifestCache: { value: Manifest | null; expiresAt: number } | null = null;

async function loadManifest(): Promise<Manifest | null> {
  const now = Date.now();
  if (manifestCache && now < manifestCache.expiresAt) {
    return manifestCache.value;
  }
  try {
    const raw = await readFile('/srv/dl/manifest.json', 'utf8');
    const parsed = JSON.parse(raw) as Manifest;
    manifestCache = { value: parsed, expiresAt: now + MANIFEST_CACHE_TTL_MS };
    return parsed;
  } catch {
    manifestCache = { value: null, expiresAt: now + 5_000 };
    return null;
  }
}

function badgeOf(kind: ReleaseKind) {
  if (kind === 'windows') return { text: 'Windows · 推荐', icon: <Monitor size={12} /> };
  if (kind === 'lite') return { text: '轻量版', icon: <Download size={12} /> };
  return { text: '原生版 · 推荐', icon: <CheckCircle2 size={12} /> };
}

function ReleaseCard({ release, primary, kind }: { release: Release; primary: boolean; kind: ReleaseKind }) {
  if (!release.file || !release.version) return null;
  const href = `/dl/${release.file}`;
  const badge = badgeOf(kind);
  const size = sizeLabel(release.size);
  const requirement = kind === 'windows' ? (release.platform || 'Windows 10 / 11（64 位）') : androidLabel(release.min_sdk);
  const ctaBase =
    kind === 'windows' ? '下载 Windows 版' : kind === 'lite' ? '下载轻量版' : '下载原生版';
  return (
    <section className={`${styles.card} ${primary ? styles.cardPrimary : ''}`}>
      <div className={styles.cardHead}>
        <div className={styles.version}>
          {release.version}
          {release.code ? <small>build {release.code}</small> : null}
        </div>
        <span className={`${styles.badge} ${primary ? '' : styles.badgeMuted}`}>
          {badge.icon}
          {badge.text}
        </span>
      </div>
      <div className={styles.meta}>
        {size ? <span><b>{size}</b></span> : null}
        {release.updated ? <span>{dateLabel(release.updated)}</span> : null}
        <span>{requirement}</span>
      </div>
      <a className={`${styles.download} ${primary ? '' : styles.downloadGhost}`} href={href} download>
        <Download size={17} />
        {size ? `${ctaBase}（${size}）` : ctaBase}
      </a>
      {release.notes?.length ? (
        <details className={styles.notes}>
          <summary>更新日志</summary>
          <ul>
            {release.notes.map((note) => <li key={note}>{note}</li>)}
          </ul>
        </details>
      ) : null}
    </section>
  );
}

export default async function DownloadPage() {
  const manifest = await loadManifest();
  const ua = (await headers()).get('user-agent') || '';
  const inWeChat = /MicroMessenger/i.test(ua);
  const onIOS = /iPhone|iPad|iPod/i.test(ua);
  const onWindows = /Windows/i.test(ua);
  const native = manifest?.native;
  const lite = manifest?.lite;
  const windows = manifest?.windows;

  const androidGroup = native || lite ? (
    <div className={styles.platformBlock}>
      <div className={styles.sectionTitle}><Smartphone size={13} />安卓端</div>
      {native ? <ReleaseCard release={native} primary={!onWindows} kind="native" /> : null}
      {lite ? <ReleaseCard release={lite} primary={false} kind="lite" /> : null}
    </div>
  ) : null;

  const windowsGroup = windows ? (
    <div className={styles.platformBlock}>
      <div className={styles.sectionTitle}><Monitor size={13} />电脑端</div>
      <ReleaseCard release={windows} primary={onWindows} kind="windows" />
    </div>
  ) : null;

  const webGroup = (
    <div className={styles.platformBlock}>
      <div className={styles.sectionTitle}><Globe size={13} />网页端</div>
      <section className={styles.card}>
        <div className={styles.cardHead}>
          <div className={styles.version}>
            黑卡网页版
            <small>免安装</small>
          </div>
          <span className={`${styles.badge} ${styles.badgeMuted}`}>
            <Globe size={12} />
            beta
          </span>
        </div>
        <Link className={`${styles.download} ${styles.downloadGhost}`} href="/">
          <Globe size={16} />
          直接访问
        </Link>
      </section>
    </div>
  );

  return (
    <main className={styles.page}>
      <div className={styles.wrap}>
        <div className={styles.top}>
          <Link href="/" className={styles.brand}>黑卡<span>HEIKA</span></Link>
          <Link href="/" className={styles.back}>返回首页</Link>
        </div>
        <div className={styles.hero}>
          <div className={styles.heroText}>
            <img className={styles.appIcon} src="/icons/heika-192.png" alt="黑卡应用图标" width={56} height={56} />
            <h1>下载黑卡</h1>
            <p>Android 与 Windows 客户端，账号多端同步。</p>
          </div>
          <figure className={styles.qr}>
            <img src="/qr-download.png" alt="扫码打开下载页" width={396} height={396} />
            <figcaption>扫码打开</figcaption>
          </figure>
        </div>

        {inWeChat ? (
          <div className={styles.notice}>
            <AlertTriangle size={16} />
            <span>请点右上角「···」在浏览器打开后下载。</span>
          </div>
        ) : null}
        {onIOS ? (
          <div className={styles.notice}>
            <AlertTriangle size={16} />
            <span>iOS 请直接<Link href="/" style={{ color: 'inherit', textDecoration: 'underline' }}>使用网页版</Link>。</span>
          </div>
        ) : null}

        {onWindows ? (
          <>
            {windowsGroup}
            {androidGroup}
          </>
        ) : (
          <>
            {androidGroup}
            {windowsGroup}
          </>
        )}

        {webGroup}

        <AdSlot slot="AD-07" surface="web" variant="banner" />

        <div className={styles.foldList}>
          <details className={styles.fold}>
            <summary>版本说明</summary>
            <ul className={styles.steps}>
              <li><b>安卓原生版</b>：完整原生体验。</li>
              <li><b>安卓轻量版</b>：体积小，适合旧设备与平板。</li>
              <li><b>Windows 版</b>：Tauri 2 + Rust，无边框自绘标题栏、官方图标、托盘未读角标与下载状态提示、Ctrl+K 全局搜索、Ctrl+Shift+H 唤起，支持 SHA-256 校验自动更新。</li>
            </ul>
          </details>
          <details className={styles.fold}>
            <summary>安装说明</summary>
            <ol className={styles.steps}>
              <li><b>Windows</b>：运行 .exe 完成安装；如遇 SmartScreen 提示，选「更多信息 → 仍要运行」。</li>
              <li><b>Android</b>：打开 APK 并允许安装未知来源应用。</li>
              <li>使用同一邮箱密码登录即可同步。</li>
            </ol>
          </details>
          {!onIOS ? (
            <details className={styles.fold}>
              <summary>网络提示</summary>
              <p className={styles.foldText}>服务器位于新加坡；直连中断可重新点击续传。</p>
            </details>
          ) : null}
          {windows?.sha256 || native?.sha256 || lite?.sha256 ? (
            <details className={styles.fold}>
              <summary>SHA-256 校验码</summary>
              <div className={styles.foldHashes}>
                {windows?.sha256 ? <div className={styles.hash}>Windows · {windows.sha256}</div> : null}
                {native?.sha256 ? <div className={styles.hash}>安卓原生版 · {native.sha256}</div> : null}
                {lite?.sha256 ? <div className={styles.hash}>安卓轻量版 · {lite.sha256}</div> : null}
              </div>
            </details>
          ) : null}
        </div>

        <div className={styles.footer}>
          <span>HEIKA · 黑卡</span>
          <span>{manifest?.updated_at ? `更新于 ${dateLabel(manifest.updated_at)}` : 'heika.cloud'}</span>
        </div>
      </div>
    </main>
  );
}
