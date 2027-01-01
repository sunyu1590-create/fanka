export const MAX_COMMENT_REFERENCES = 3;
export const MAX_REFERENCE_LABEL_LENGTH = 24;
export const MAX_LINK_LABEL_LENGTH = 18;

export type CommentSegment =
  | { type: "text"; text: string }
  | { type: "post"; id: string; title: string; href: string }
  | { type: "app"; slug: string; name: string; href: string }
  | { type: "link"; url: string; label: string; raw: string; isInternal: boolean };

export type CommentReference = {
  kind: "post" | "app";
  key: string;
  raw: string;
  label: string;
};

const TLD_ALLOWLIST =
  "com|cn|cloud|net|org|io|app|dev|me|ai|co|cc|tv|top|xyz|vip|info|site|online|store|tech|blog|wiki|gov|edu|hk|tw|jp|kr|uk|de|fr|ru|gg|sh|fm|ly|be|gl|to|la|pro|link|page|so|im|id|us|eu|pub|fun|life|work|club|world";

const POST_ID_RE =
  /^(?:[1-9]\d{0,18}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
const NUMERIC_ID_RE = /^[1-9]\d{0,18}$/;
const APP_SLUG_RE = /^[a-zA-Z0-9_-]{1,80}$/;

const REF_TOKEN_SOURCE = "\\[\\[(post|app):([a-zA-Z0-9_-]{1,80})\\|([^\\]|\\r\\n]{1,80})\\]\\]";
const INTERNAL_ID_SOURCE =
  "(?:[1-9]\\d{0,18}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})";
const AUTO_LINK_SOURCE = [
  "https?:\\/\\/[^\\s<>\"'\\u3002\\uff0c\\uff1b\\uff01\\uff1f\\uff09\\u3011\\u300b]+",
  `(?<![a-zA-Z0-9_/.:-])\\/(?:p\\/${INTERNAL_ID_SOURCE}|posts\\/${INTERNAL_ID_SOURCE}|apps\\/[a-zA-Z0-9_-]{1,80}|videos(?:\\?[^\\s<>\"'\\u3002\\uff0c\\uff1b\\uff01\\uff1f\\uff09\\u3011\\u300b]*)?|ai(?:\\/[^\\s<>\"'\\u3002\\uff0c\\uff1b\\uff01\\uff1f\\uff09\\u3011\\u300b]*)?|series(?:\\/[^\\s<>\"'\\u3002\\uff0c\\uff1b\\uff01\\uff1f\\uff09\\u3011\\u300b]*)?)(?![a-zA-Z0-9_-])`,
  `(?<![a-zA-Z0-9_@./:-])(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\\.)+(?:${TLD_ALLOWLIST})(?![a-zA-Z0-9_-]|\\.[a-zA-Z0-9])(?::\\d{1,5})?(?:[/?#][^\\s<>\"'\\u3002\\uff0c\\uff1b\\uff01\\uff1f\\uff09\\u3011\\u300b]*)?`,
].join("|");

const TRAILING_PUNCT_RE = /[.,)\]>!?;\u3002\uff0c\uff09\u3011\u300b]+$/;

function truncateCodePoints(value: string, maxLen: number): string {
  const chars = Array.from(value);
  if (chars.length <= maxLen) return value;
  if (maxLen <= 1) return chars.slice(0, maxLen).join("");
  return `${chars.slice(0, maxLen - 1).join("").trim()}…`;
}

export function cleanReferenceLabel(raw: string, maxLen = MAX_REFERENCE_LABEL_LENGTH): string {
  const cleaned = String(raw || "")
    .replace(/[\[\]|\r\n\t\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return truncateCodePoints(cleaned, maxLen);
}

export function formatPostReferenceToken(id: string, title: string): string {
  const cleanId = String(id || "").trim();
  const cleanTitle = cleanReferenceLabel(title, MAX_REFERENCE_LABEL_LENGTH) || "文章";
  return `[[post:${cleanId}|${cleanTitle}]]`;
}

export function formatAppReferenceToken(slug: string, name: string): string {
  const cleanSlug = String(slug || "").trim();
  const cleanName = cleanReferenceLabel(name, MAX_REFERENCE_LABEL_LENGTH) || cleanSlug || "应用";
  return `[[app:${cleanSlug}|${cleanName}]]`;
}

function isInternalHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  return host === "heika.cloud" || host === "www.heika.cloud" || host.endsWith(".heika.cloud");
}

function formatInternalPathLabel(pathWithQuery: string): string {
  const pathOnly = pathWithQuery.split("?")[0] || pathWithQuery;
  const postMatch = /^\/(?:p|posts)\/([^/?#]+)/i.exec(pathOnly);
  if (postMatch) {
    const id = postMatch[1];
    return NUMERIC_ID_RE.test(id) ? truncateCodePoints(`文章 #${id}`, MAX_LINK_LABEL_LENGTH) : "站内文章";
  }
  const appMatch = /^\/apps\/([^/?#]+)/i.exec(pathOnly);
  if (appMatch) {
    return truncateCodePoints(`应用 ${appMatch[1]}`, MAX_LINK_LABEL_LENGTH);
  }
  if (/^\/videos(?:[/?#]|$)/i.test(pathOnly)) return "站内视频";
  if (/^\/ai(?:[/?#]|$)/i.test(pathOnly)) return "AI 空间";
  if (/^\/series(?:[/?#]|$)/i.test(pathOnly)) return "站内合集";
  return truncateCodePoints(pathOnly, MAX_LINK_LABEL_LENGTH);
}

function buildLinkSegment(rawMatch: string): { segment: CommentSegment; trailing: string } {
  const trailingMatch = TRAILING_PUNCT_RE.exec(rawMatch);
  const trailing = trailingMatch ? trailingMatch[0] : "";
  const raw = trailing ? rawMatch.slice(0, -trailing.length) : rawMatch;
  if (!raw) return { segment: { type: "text", text: rawMatch }, trailing: "" };

  if (raw.startsWith("/")) {
    return {
      segment: {
        type: "link",
        url: raw,
        label: formatInternalPathLabel(raw),
        raw,
        isInternal: true,
      },
      trailing,
    };
  }

  const candidateUrl = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  let parsed: URL;
  try {
    parsed = new URL(candidateUrl);
  } catch {
    return { segment: { type: "text", text: rawMatch }, trailing: "" };
  }

  if ((parsed.protocol !== "http:" && parsed.protocol !== "https:") || parsed.username || parsed.password) {
    return { segment: { type: "text", text: rawMatch }, trailing: "" };
  }

  const host = parsed.hostname.toLowerCase().replace(/\.$/, "");
  if (!host || !host.includes(".")) {
    return { segment: { type: "text", text: rawMatch }, trailing: "" };
  }

  const shortHost = host.startsWith("www.") ? host.slice(4) : host;
  return {
    segment: {
      type: "link",
      url: candidateUrl,
      label: truncateCodePoints(shortHost, MAX_LINK_LABEL_LENGTH),
      raw,
      isInternal: isInternalHost(host),
    },
    trailing,
  };
}

function pushText(target: CommentSegment[], text: string) {
  if (!text) return;
  const last = target[target.length - 1];
  if (last && last.type === "text") {
    last.text += text;
  } else {
    target.push({ type: "text", text });
  }
}

function appendAutoLinks(target: CommentSegment[], plain: string) {
  if (!plain) return;
  const re = new RegExp(AUTO_LINK_SOURCE, "gi");
  let cursor = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(plain)) !== null) {
    const start = match.index;
    if (start > cursor) pushText(target, plain.slice(cursor, start));
    const { segment, trailing } = buildLinkSegment(match[0]);
    if (segment.type === "text") {
      pushText(target, segment.text);
    } else {
      target.push(segment);
      if (trailing) pushText(target, trailing);
    }
    cursor = start + match[0].length;
  }
  if (cursor < plain.length) pushText(target, plain.slice(cursor));
}

function parseValidReferenceToken(kindRaw: string, key: string, labelRaw: string, raw: string): CommentReference | null {
  const kind = kindRaw === "app" ? "app" : kindRaw === "post" ? "post" : null;
  if (!kind) return null;
  if (kind === "post" && !POST_ID_RE.test(key)) return null;
  if (kind === "app" && !APP_SLUG_RE.test(key)) return null;
  const label = cleanReferenceLabel(labelRaw, MAX_REFERENCE_LABEL_LENGTH);
  if (!label) return null;
  return { kind, key, raw, label };
}

export function extractCommentReferences(body: string): CommentReference[] {
  if (typeof body !== "string" || !body) return [];
  const re = new RegExp(REF_TOKEN_SOURCE, "g");
  const refs: CommentReference[] = [];
  let match: RegExpExecArray | null;
  while ((match = re.exec(body)) !== null) {
    const parsed = parseValidReferenceToken(match[1], match[2], match[3], match[0]);
    if (parsed) refs.push(parsed);
  }
  return refs;
}

export function countCommentReferences(body: string): number {
  return extractCommentReferences(body).length;
}

export function replaceCommentReferenceTokens(
  body: string,
  replacer: (ref: CommentReference) => string,
): string {
  if (typeof body !== "string" || !body) return "";
  const re = new RegExp(REF_TOKEN_SOURCE, "g");
  return body.replace(re, (raw, kindRaw: string, key: string, labelRaw: string) => {
    const parsed = parseValidReferenceToken(kindRaw, key, labelRaw, raw);
    if (!parsed) return raw;
    return replacer(parsed);
  });
}

export function parseCommentSegments(body: string): CommentSegment[] {
  if (typeof body !== "string" || !body) return [];
  const re = new RegExp(REF_TOKEN_SOURCE, "g");
  const segments: CommentSegment[] = [];
  let cursor = 0;
  let match: RegExpExecArray | null;

  while ((match = re.exec(body)) !== null) {
    const start = match.index;
    const parsed = parseValidReferenceToken(match[1], match[2], match[3], match[0]);
    if (!parsed) continue;
    if (start > cursor) appendAutoLinks(segments, body.slice(cursor, start));
    if (parsed.kind === "post") {
      segments.push({
        type: "post",
        id: parsed.key,
        title: parsed.label,
        href: `/p/${encodeURIComponent(parsed.key)}`,
      });
    } else {
      segments.push({
        type: "app",
        slug: parsed.key,
        name: parsed.label,
        href: `/apps/${encodeURIComponent(parsed.key)}`,
      });
    }
    cursor = start + match[0].length;
  }

  if (cursor < body.length) appendAutoLinks(segments, body.slice(cursor));
  return segments;
}

export function isSafeChatLinkToken(raw: string): boolean {
  const trimmed = String(raw || "").trim();
  if (!trimmed || /\s/.test(trimmed)) return false;
  const segments = parseCommentSegments(trimmed);
  return segments.length === 1 && segments[0].type === "link" && segments[0].raw === trimmed;
}
