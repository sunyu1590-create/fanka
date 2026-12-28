import dns from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import net from "node:net";

export type SafeFetchErrorCode =
  | "invalid_url"
  | "invalid_protocol"
  | "credentials_forbidden"
  | "blocked_host"
  | "blocked_ip"
  | "dns_failed"
  | "too_many_redirects"
  | "invalid_redirect"
  | "timeout"
  | "too_large"
  | "network_error";

export class SafeFetchError extends Error {
  readonly code: SafeFetchErrorCode;

  constructor(code: SafeFetchErrorCode, message: string) {
    super(message);
    this.name = "SafeFetchError";
    this.code = code;
  }
}

export interface SafeFetchInit {
  method?: string;
  headers?: Record<string, string>;
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
}

export interface SafeFetchResponse {
  status: number;
  headers: Headers;
  url: string;
  readBytes: () => Promise<Buffer>;
  text: () => Promise<string>;
  close: () => void;
}

const DEFAULT_TIMEOUT_MS = 8000;
const DEFAULT_MAX_BYTES = 8 * 1024 * 1024;
const DEFAULT_MAX_REDIRECTS = 3;

const CONTROL_OR_SPACE_RE = /[\u0000-\u001f\u007f\s]/;
const NON_CANONICAL_NUMERIC_HOST_RE = /^(?:0x[0-9a-f]+|0[0-7]+|\d+)(?:\.(?:0x[0-9a-f]+|0[0-7]+|\d+))*$/i;
const STRICT_IPV4_RE = /^(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){3}$/;

function isPrivateIpv4Octets(a: number, b: number, c: number, d: number): boolean {
  if (
    !Number.isInteger(a) || !Number.isInteger(b) || !Number.isInteger(c) || !Number.isInteger(d) ||
    a < 0 || a > 255 || b < 0 || b > 255 || c < 0 || c > 255 || d < 0 || d > 255
  ) {
    return true;
  }
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10
  if (a === 127) return true; // 127.0.0.0/8
  if (a === 169 && b === 254) return true; // 169.254.0.0/16
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15
  if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24
  if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24
  if (a >= 224) return true; // 224.0.0.0/4 multicast & 240.0.0.0/4 reserved
  return false;
}

function parseIpv6Hextets(raw: string): number[] | null {
  if (!raw || raw.includes("%")) return null;
  const lower = raw.toLowerCase();
  const dblIdx = lower.indexOf("::");
  if (dblIdx !== -1 && lower.indexOf("::", dblIdx + 1) !== -1) return null;

  const parseSide = (side: string): number[] | null => {
    if (!side) return [];
    const tokens = side.split(":");
    const out: number[] = [];
    for (let i = 0; i < tokens.length; i += 1) {
      const tok = tokens[i];
      if (!tok) return null;
      if (tok.includes(".")) {
        if (i !== tokens.length - 1 || !STRICT_IPV4_RE.test(tok)) return null;
        const octets = tok.split(".").map(Number);
        if (octets.some((n) => n < 0 || n > 255)) return null;
        out.push((octets[0] << 8) | octets[1], (octets[2] << 8) | octets[3]);
      } else {
        if (!/^[0-9a-f]{1,4}$/.test(tok)) return null;
        out.push(Number.parseInt(tok, 16));
      }
    }
    return out;
  };

  if (dblIdx === -1) {
    const parts = parseSide(lower);
    return parts && parts.length === 8 ? parts : null;
  }

  const left = parseSide(lower.slice(0, dblIdx));
  const right = parseSide(lower.slice(dblIdx + 2));
  if (!left || !right || left.length + right.length >= 8) return null;
  return [...left, ...new Array<number>(8 - left.length - right.length).fill(0), ...right];
}

function ipv4FromHextets(hi: number, lo: number): [number, number, number, number] {
  return [(hi >>> 8) & 0xff, hi & 0xff, (lo >>> 8) & 0xff, lo & 0xff];
}

/**
 * Returns true if the given IPv4/IPv6 address belongs to a private, loopback,
 * link-local, multicast, documentation, carrier-grade NAT, or otherwise reserved range.
 */
export function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = String(ip || "").trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!normalized || normalized.includes("%")) return true;

  const family = net.isIP(normalized);
  if (family === 4) {
    if (!STRICT_IPV4_RE.test(normalized)) return true;
    const [a, b, c, d] = normalized.split(".").map(Number);
    return isPrivateIpv4Octets(a, b, c, d);
  }

  if (family === 6) {
    const h = parseIpv6Hextets(normalized);
    if (!h) return true;
    const [h0, h1, h2, h3, h4, h5, h6, h7] = h;
    // :: unspecified & ::1 loopback
    if (h0 === 0 && h1 === 0 && h2 === 0 && h3 === 0 && h4 === 0 && h5 === 0) {
      if (h6 === 0 && (h7 === 0 || h7 === 1)) return true;
      // Deprecated IPv4-compatible ::/96
      return isPrivateIpv4Octets(...ipv4FromHextets(h6, h7));
    }
    // IPv4-mapped ::ffff:0:0/96 (both dotted ::ffff:a.b.c.d and hex ::ffff:7f00:1)
    if (h0 === 0 && h1 === 0 && h2 === 0 && h3 === 0 && h4 === 0 && h5 === 0xffff) {
      return isPrivateIpv4Octets(...ipv4FromHextets(h6, h7));
    }
    // IPv4-translated ::ffff:0:0:0/96 (RFC 2765)
    if (h0 === 0 && h1 === 0 && h2 === 0 && h3 === 0 && h4 === 0xffff && h5 === 0) {
      return true;
    }
    // NAT64 local-use prefix 64:ff9b:1::/48 (RFC 8215)
    if (h0 === 0x0064 && h1 === 0xff9b && h2 === 0x0001) {
      return true;
    }
    // NAT64 well-known prefix 64:ff9b::/96
    if (h0 === 0x0064 && h1 === 0xff9b && h2 === 0 && h3 === 0 && h4 === 0 && h5 === 0) {
      return isPrivateIpv4Octets(...ipv4FromHextets(h6, h7));
    }
    // Discard-only prefix 100::/64 (RFC 6666)
    if (h0 === 0x0100 && h1 === 0 && h2 === 0 && h3 === 0) {
      return true;
    }
    // 6to4 2002::/16 embedded IPv4
    if (h0 === 0x2002) {
      return isPrivateIpv4Octets(...ipv4FromHextets(h1, h2));
    }
    // Teredo 2001:0000::/32
    if (h0 === 0x2001 && h1 === 0x0000) return true;
    // Benchmarking 2001:2::/48 (RFC 5180)
    if (h0 === 0x2001 && h1 === 0x0002 && h2 === 0) return true;
    // Documentation 2001:db8::/32 & 3fff::/20 (RFC 9637)
    if (h0 === 0x2001 && h1 === 0x0db8) return true;
    if (h0 === 0x3fff && (h1 & 0xf000) === 0) return true;
    // Unique local fc00::/7
    if ((h0 & 0xfe00) === 0xfc00) return true;
    // Link-local fe80::/10 & deprecated site-local fec0::/10
    if ((h0 & 0xffc0) === 0xfe80 || (h0 & 0xffc0) === 0xfec0) return true;
    // Multicast ff00::/8
    if ((h0 & 0xff00) === 0xff00) return true;
    return false;
  }

  return true;
}

function extractRawAuthorityHost(trimmed: string): string {
  const schemeEnd = trimmed.indexOf("://");
  if (schemeEnd === -1) return "";
  const rest = trimmed.slice(schemeEnd + 3);
  const pathStart = rest.search(/[\\/?#]/);
  const authority = pathStart === -1 ? rest : rest.slice(0, pathStart);
  const atIdx = authority.lastIndexOf("@");
  const hostPort = atIdx === -1 ? authority : authority.slice(atIdx + 1);
  if (hostPort.startsWith("[")) {
    const closeIdx = hostPort.indexOf("]");
    return closeIdx === -1 ? hostPort : hostPort.slice(0, closeIdx + 1);
  }
  const colonIdx = hostPort.lastIndexOf(":");
  return colonIdx === -1 ? hostPort : hostPort.slice(0, colonIdx);
}

/**
 * Validates that raw input is a safe public HTTP/HTTPS URL before DNS resolution.
 */
export function assertSafeHttpUrl(raw: string): URL {
  if (typeof raw !== "string") {
    throw new SafeFetchError("invalid_url", "链接格式无效");
  }
  const trimmed = raw.replace(/^ +| +$/g, "");
  if (!trimmed || CONTROL_OR_SPACE_RE.test(trimmed)) {
    throw new SafeFetchError("invalid_url", "链接格式无效或包含非法字符");
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new SafeFetchError("invalid_url", "链接格式无效");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new SafeFetchError("invalid_protocol", "仅支持 HTTP/HTTPS 协议");
  }
  if (parsed.username || parsed.password) {
    throw new SafeFetchError("credentials_forbidden", "链接不得包含账号凭证");
  }

  const rawHost = extractRawAuthorityHost(trimmed).toLowerCase().replace(/\.+$/, "");
  if (rawHost && !rawHost.startsWith("[") && NON_CANONICAL_NUMERIC_HOST_RE.test(rawHost) && !STRICT_IPV4_RE.test(rawHost)) {
    throw new SafeFetchError("blocked_host", "不支持非标准 IP 地址写法");
  }

  const bareHost = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const hostNoTrail = bareHost.replace(/\.+$/, "");
  if (!hostNoTrail || hostNoTrail.includes("..")) {
    throw new SafeFetchError("blocked_host", "目标主机名无效");
  }

  const ipFamily = net.isIP(hostNoTrail);
  if (ipFamily === 4 || ipFamily === 6) {
    if (isPrivateOrReservedIp(hostNoTrail)) {
      throw new SafeFetchError("blocked_ip", "不允许访问内网或保留地址");
    }
    return parsed;
  }

  if (
    !hostNoTrail.includes(".") ||
    hostNoTrail === "localhost" ||
    hostNoTrail.endsWith(".localhost") ||
    hostNoTrail.endsWith(".local") ||
    hostNoTrail.endsWith(".internal")
  ) {
    throw new SafeFetchError("blocked_host", "不允许访问内网或本地主机名");
  }

  if (NON_CANONICAL_NUMERIC_HOST_RE.test(hostNoTrail)) {
    throw new SafeFetchError("blocked_host", "不支持非标准 IP 地址写法");
  }

  return parsed;
}

function toWebHeaders(rawHeaders: http.IncomingHttpHeaders): Headers {
  const headers = new Headers();
  for (const [key, value] of Object.entries(rawHeaders)) {
    if (value === undefined) continue;
    try {
      if (Array.isArray(value)) {
        for (const item of value) headers.append(key, item);
      } else {
        headers.set(key, value);
      }
    } catch {
      /* ignore invalid header */
    }
  }
  return headers;
}

function sanitizeRequestHeaders(headers?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!headers) return out;
  for (const [k, v] of Object.entries(headers)) {
    const lk = k.toLowerCase();
    // Prevent Host spoofing and decompression bombs
    if (lk === "host" || lk === "accept-encoding" || lk === "connection" || lk === "content-length") continue;
    out[k] = v;
  }
  return out;
}

async function resolvePinnedAddress(parsed: URL): Promise<{ host: string; address: string; family: 4 | 6 }> {
  const host = parsed.hostname.replace(/^\[|\]$/g, "").replace(/\.+$/, "");
  const ipFamily = net.isIP(host);
  if (ipFamily === 4 || ipFamily === 6) {
    if (isPrivateOrReservedIp(host)) {
      throw new SafeFetchError("blocked_ip", "不允许访问内网或保留地址");
    }
    return { host, address: host, family: ipFamily };
  }

  let records: { address: string; family: number }[];
  try {
    records = await dns.lookup(host, { all: true, verbatim: true });
  } catch {
    throw new SafeFetchError("dns_failed", "目标域名解析失败");
  }
  if (!records.length || records.some((r) => isPrivateOrReservedIp(r.address))) {
    throw new SafeFetchError("blocked_ip", "目标地址无法解析或指向内网/保留地址");
  }
  const chosen = records[0];
  return {
    host,
    address: chosen.address,
    family: chosen.family === 6 ? 6 : 4,
  };
}

function requestOnce(
  parsed: URL,
  pinned: { host: string; address: string; family: 4 | 6 },
  method: string,
  headers: Record<string, string>,
  timeoutMs: number,
  maxBytes: number,
): Promise<{ status: number; headers: Headers; readBytes: () => Promise<Buffer>; close: () => void }> {
  const isHttps = parsed.protocol === "https:";
  const transport = isHttps ? https : http;
  const port = parsed.port ? Number(parsed.port) : (isHttps ? 443 : 80);
  const pathWithQuery = `${parsed.pathname || "/"}${parsed.search}`;

  return new Promise((resolve, reject) => {
    let settled = false;
    let finished = false;
    let reqRef: http.ClientRequest | null = null;
    let resRef: http.IncomingMessage | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const clearTimer = () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    };

    const destroyAll = (err?: Error) => {
      clearTimer();
      finished = true;
      if (resRef && !resRef.destroyed) resRef.destroy();
      if (reqRef && !reqRef.destroyed) reqRef.destroy(err);
    };

    const lookup: http.RequestOptions["lookup"] = ((_hostname, opts, cb) => {
      if (typeof opts === "function") {
        (opts as (err: NodeJS.ErrnoException | null, address: string, family: number) => void)(null, pinned.address, pinned.family);
        return;
      }
      if (opts && (opts as { all?: boolean }).all) {
        (cb as unknown as (err: NodeJS.ErrnoException | null, addresses: Array<{ address: string; family: number }>) => void)(
          null,
          [{ address: pinned.address, family: pinned.family }],
        );
        return;
      }
      cb(null, pinned.address, pinned.family);
    }) as http.RequestOptions["lookup"];

    const reqOptions: https.RequestOptions = {
      protocol: parsed.protocol,
      hostname: pinned.host,
      port,
      path: pathWithQuery,
      method,
      headers,
      agent: false,
      lookup,
      ...(isHttps ? { servername: net.isIP(pinned.host) ? undefined : pinned.host, rejectUnauthorized: true } : {}),
    };

    const req = transport.request(reqOptions, (res) => {
      resRef = res;
      if (settled) {
        res.destroy();
        return;
      }
      settled = true;

      const status = res.statusCode || 0;
      const webHeaders = toWebHeaders(res.headers);
      let bodyPromise: Promise<Buffer> | null = null;

      const close = () => {
        if (!finished) {
          clearTimer();
          finished = true;
          res.resume();
          if (!res.destroyed) res.destroy();
          if (!req.destroyed) req.destroy();
        }
      };

      if (method === "HEAD" || status === 204 || status === 304) {
        close();
        resolve({ status, headers: webHeaders, readBytes: async () => Buffer.alloc(0), close });
        return;
      }

      const readBytes = (): Promise<Buffer> => {
        if (bodyPromise) return bodyPromise;
        bodyPromise = new Promise<Buffer>((resBody, rejBody) => {
          if (finished) {
            rejBody(new SafeFetchError("network_error", "连接已关闭"));
            return;
          }
          const contentLen = Number(webHeaders.get("content-length") || 0);
          if (Number.isFinite(contentLen) && contentLen > maxBytes) {
            destroyAll(new SafeFetchError("too_large", "响应体积超出限制"));
            rejBody(new SafeFetchError("too_large", "响应体积超出限制"));
            return;
          }
          const chunks: Buffer[] = [];
          let total = 0;
          let bodyDone = false;

          const fail = (err: Error) => {
            if (bodyDone) return;
            bodyDone = true;
            destroyAll(err);
            rejBody(err);
          };

          res.on("data", (chunk: Buffer | string) => {
            if (bodyDone) return;
            const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            total += buf.byteLength;
            if (total > maxBytes) {
              fail(new SafeFetchError("too_large", "响应体积超出限制"));
              return;
            }
            chunks.push(buf);
          });
          res.once("end", () => {
            if (bodyDone) return;
            bodyDone = true;
            clearTimer();
            finished = true;
            resBody(Buffer.concat(chunks));
          });
          res.once("error", (err) => {
            fail(err instanceof SafeFetchError ? err : new SafeFetchError("network_error", err.message || "响应读取失败"));
          });
          req.once("error", (err) => {
            fail(err instanceof SafeFetchError ? err : new SafeFetchError("network_error", err.message || "请求失败"));
          });
          res.once("aborted", () => {
            fail(new SafeFetchError("network_error", "响应连接中断"));
          });
          res.once("close", () => {
            if (!bodyDone && !res.complete) {
              fail(new SafeFetchError("network_error", "响应连接提前关闭"));
            }
          });
          res.resume();
        });
        return bodyPromise;
      };

      resolve({ status, headers: webHeaders, readBytes, close });
    });

    reqRef = req;
    timer = setTimeout(() => {
      const timeoutErr = new SafeFetchError("timeout", "请求超时");
      destroyAll(timeoutErr);
      if (!settled) {
        settled = true;
        reject(timeoutErr);
      }
    }, Math.max(200, timeoutMs));

    req.once("error", (err) => {
      clearTimer();
      finished = true;
      if (!settled) {
        settled = true;
        reject(err instanceof SafeFetchError ? err : new SafeFetchError("network_error", err.message || "网络请求失败"));
      }
    });

    req.end();
  });
}

/**
 * SSRF-hardened HTTP(S) fetcher that resolves DNS once per hop, pins the socket
 * to the validated IP (preserving Host header & TLS SNI), handles redirects
 * manually with re-validation on every hop, and enforces strict timeout and
 * streaming byte limits.
 */
export async function safeFetch(inputUrl: string, init: SafeFetchInit = {}): Promise<SafeFetchResponse> {
  const method = (init.method || "GET").toUpperCase();
  const timeoutMs = init.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxBytes = init.maxBytes ?? DEFAULT_MAX_BYTES;
  const maxRedirects = Math.max(0, init.maxRedirects ?? DEFAULT_MAX_REDIRECTS);
  let reqHeaders = sanitizeRequestHeaders(init.headers);
  const deadline = Date.now() + Math.max(200, timeoutMs);

  let currentUrl = inputUrl;
  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const remainingBefore = deadline - Date.now();
    if (remainingBefore <= 0) {
      throw new SafeFetchError("timeout", "请求超时");
    }
    const parsed = assertSafeHttpUrl(currentUrl);
    const pinned = await resolvePinnedAddress(parsed);
    const remainingMs = deadline - Date.now();
    if (remainingMs <= 0) {
      throw new SafeFetchError("timeout", "请求超时");
    }
    const res = await requestOnce(parsed, pinned, method, reqHeaders, remainingMs, maxBytes);

    if (res.status >= 300 && res.status < 400) {
      if (maxRedirects === 0) {
        res.close();
        return {
          status: res.status,
          headers: res.headers,
          url: parsed.toString(),
          readBytes: async () => Buffer.alloc(0),
          text: async () => "",
          close: res.close,
        };
      }
      const location = res.headers.get("location");
      res.close();
      if (!location) {
        return {
          status: res.status,
          headers: res.headers,
          url: parsed.toString(),
          readBytes: async () => Buffer.alloc(0),
          text: async () => "",
          close: res.close,
        };
      }
      if (hop >= maxRedirects) {
        throw new SafeFetchError("too_many_redirects", "重定向次数过多");
      }
      try {
        const nextParsed = new URL(location, parsed);
        if (nextParsed.origin !== parsed.origin) {
          const stripped: Record<string, string> = {};
          for (const [k, v] of Object.entries(reqHeaders)) {
            const lk = k.toLowerCase();
            if (lk === "authorization" || lk === "cookie") continue;
            stripped[k] = v;
          }
          reqHeaders = stripped;
        }
        currentUrl = nextParsed.toString();
      } catch {
        throw new SafeFetchError("invalid_redirect", "重定向地址无效");
      }
      continue;
    }

    return {
      status: res.status,
      headers: res.headers,
      url: parsed.toString(),
      readBytes: res.readBytes,
      text: async () => (await res.readBytes()).toString("utf8"),
      close: res.close,
    };
  }

  throw new SafeFetchError("too_many_redirects", "重定向次数过多");
}
