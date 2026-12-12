/**
 * Automated Precheck Rule Engine (#16) for HEIKA Apps Center.
 * Evaluates app metadata, screenshots, package security, and distribution channels
 * before submission (Publish Studio) and during review (Admin Review Workbench).
 */

export type PrecheckItem = {
  id: string;
  label: string;
  status: "pass" | "warn" | "fail";
  detail: string;
};

export type PrecheckReport = {
  score: number;
  passed: number;
  warnings: number;
  failures: number;
  readyToSubmit: boolean;
  items: PrecheckItem[];
};

const FORBIDDEN_EXTENSIONS = /\.(bat|cmd|scr|vbs|pif|com|ps1|sh\.exe)$/i;
const SENSITIVE_TERMS = /(破解版|免激活|外挂|木马|盗号|私服|赌博|博彩)/i;

export function runAppPrecheck(input: {
  name?: string | null;
  tagline?: string | null;
  description?: string | null;
  iconUrl?: string | null;
  screenshots?: string[];
  channels?: { url?: string | null; channel_type?: string | null; channelType?: string | null; fileSha256?: string | null; file_sha256?: string | null }[];
  files?: { file_name?: string; size_bytes?: number; sha256?: string; scan_status?: string }[];
  license?: string | null;
}): PrecheckReport {
  const items: PrecheckItem[] = [];
  const name = (input.name || "").trim();
  const tagline = (input.tagline || "").trim();
  const description = (input.description || "").trim();
  const screenshots = (input.screenshots || []).filter((s) => Boolean(s && s.trim()));
  const channels = input.channels || [];
  const files = input.files || [];

  // 1. Name & Tagline completeness
  if (name.length >= 2 && tagline.length >= 6) {
    items.push({ id: "meta", label: "名称与一句话简介", status: "pass", detail: `名称「${name}」与简介完整` });
  } else {
    items.push({ id: "meta", label: "名称与一句话简介", status: "fail", detail: "应用名称至少 2 字，简介至少 6 字" });
  }

  // 2. Sensitive content screening
  const combinedText = `${name} ${tagline} ${description}`;
  const badMatch = combinedText.match(SENSITIVE_TERMS);
  if (badMatch) {
    items.push({ id: "sensitive", label: "合规与敏感词检测", status: "fail", detail: `检测到高风险违禁词「${badMatch[0]}」` });
  } else {
    items.push({ id: "sensitive", label: "合规与敏感词检测", status: "pass", detail: "未命中违禁与高风险关键词" });
  }

  // 3. Icon & Screenshots
  if (input.iconUrl && screenshots.length >= 2) {
    items.push({ id: "visuals", label: "图标与多图预览", status: "pass", detail: `已配置应用图标与 ${screenshots.length} 张展示截图` });
  } else if (screenshots.length >= 1 || input.iconUrl) {
    items.push({ id: "visuals", label: "图标与多图预览", status: "warn", detail: `建议同时提供图标与至少 2 张截图（当前 ${screenshots.length} 张）` });
  } else {
    items.push({ id: "visuals", label: "图标与多图预览", status: "fail", detail: "缺少应用图标或展示截图" });
  }

  // 4. Distribution channels & HTTPS link hygiene
  const validUrls = channels.filter((c) => {
    const u = (c.url || "").trim();
    return !u || /^https:\/\//i.test(u) || u.startsWith("/");
  });
  if (channels.length === 0 && files.length === 0) {
    items.push({ id: "channels", label: "分发渠道与链接校验", status: "fail", detail: "尚未配置任何下载渠道或托管安装包" });
  } else if (validUrls.length < channels.length) {
    items.push({ id: "channels", label: "分发渠道与链接校验", status: "warn", detail: "存在非 HTTPS 外部链接，建议升级为安全链接" });
  } else {
    items.push({ id: "channels", label: "分发渠道与链接校验", status: "pass", detail: `已校验 ${Math.max(channels.length, files.length)} 个安全分发入口` });
  }

  // 5. Package extension, size & SHA-256 integrity
  const badExt = files.find((f) => FORBIDDEN_EXTENSIONS.test(f.file_name || ""));
  const oversized = files.find((f) => Number(f.size_bytes || 0) > 1024 * 1024 * 1024);
  const infected = files.find((f) => f.scan_status === "infected");
  const hasSha = files.some((f) => Boolean(f.sha256)) || channels.some((c) => Boolean(c.fileSha256 || c.file_sha256));

  if (badExt || infected) {
    items.push({
      id: "package",
      label: "包体安全与完整性",
      status: "fail",
      detail: infected ? "安全扫描拦截到高风险文件" : `不允许上传高危脚本扩展名：${badExt?.file_name}`,
    });
  } else if (oversized) {
    items.push({ id: "package", label: "包体安全与完整性", status: "warn", detail: "单个安装包超过 1 GB，建议拆分或使用外部镜像" });
  } else if (hasSha) {
    items.push({ id: "package", label: "包体安全与完整性", status: "pass", detail: "已包含 SHA-256 完整性校验码且无高危扩展名" });
  } else {
    items.push({ id: "package", label: "包体安全与完整性", status: "warn", detail: "外链分发建议补充 SHA-256 校验值以便用户核验" });
  }

  const passed = items.filter((i) => i.status === "pass").length;
  const warnings = items.filter((i) => i.status === "warn").length;
  const failures = items.filter((i) => i.status === "fail").length;
  const score = Math.max(0, Math.min(100, Math.round(((passed * 1 + warnings * 0.6) / Math.max(1, items.length)) * 100)));

  return {
    score,
    passed,
    warnings,
    failures,
    readyToSubmit: failures === 0,
    items,
  };
}
