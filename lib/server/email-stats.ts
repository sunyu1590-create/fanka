/** 业务时区（Asia/Shanghai）的自然日起点，供「今日邮件数」等统计统一口径。 */
export function shanghaiDayStartIso(date: Date = new Date()): string {
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
  return new Date(`${day}T00:00:00+08:00`).toISOString();
}

export function maskEmailAddress(email: string): string {
  if (!email) return "";
  const [local, domain] = email.split("@");
  if (!domain) return `${email.slice(0, 2)}***`;
  const visible = local.length <= 2 ? local[0] || "*" : local.slice(0, 2);
  return `${visible}***@${domain}`;
}
