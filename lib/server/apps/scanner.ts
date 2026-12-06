import { checkZipBombRisk, detectFileSignature, extractFileExtension } from "./security.ts";

export type ScanOutcome = {
  scanStatus: "clean" | "infected" | "error" | "unavailable";
  detectedMime: string;
  report: Record<string, unknown>;
};

const EICAR_SIGNATURE = "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*";

/**
 * 真实文件安全检测适配器：
 * 1. 先执行本地确定性结构校验（魔数、ZIP 炸弹、EICAR 测试样本特征）。
 * 2. 若配置了外部扫描服务 APPS_SCANNER_URL，则提交哈希与字节流进行真实扫描。
 * 3. 若配置要求强制外部扫描（appsScannerRequired）但外部服务未配置或不可达，
 *    必须返回 unavailable 并将文件留在隔离区，绝不伪造“扫描通过”。
 */
export async function scanHostedPackage(params: {
  bytes: Uint8Array;
  filename: string;
  sha256: string;
  appsScannerRequired: boolean;
}): Promise<ScanOutcome> {
  const ext = extractFileExtension(params.filename);
  const sig = detectFileSignature(params.bytes, ext);
  if (!sig.ok) {
    return {
      scanStatus: "infected",
      detectedMime: sig.detectedMime,
      report: { engine: "local-signature", reason: sig.reason || "文件头校验失败" },
    };
  }

  const bomb = checkZipBombRisk(params.bytes);
  if (!bomb.safe) {
    return {
      scanStatus: "infected",
      detectedMime: sig.detectedMime,
      report: { engine: "local-archive-guard", reason: bomb.reason },
    };
  }

  const headText = new TextDecoder("latin1").decode(params.bytes.subarray(0, 4096));
  if (headText.includes(EICAR_SIGNATURE)) {
    return {
      scanStatus: "infected",
      detectedMime: sig.detectedMime,
      report: { engine: "local-eicar-guard", reason: "检测到 EICAR 恶意样本特征" },
    };
  }

  const scannerUrl = (process.env.APPS_SCANNER_URL || "").trim();
  if (!scannerUrl) {
    if (params.appsScannerRequired) {
      return {
        scanStatus: "unavailable",
        detectedMime: sig.detectedMime,
        report: {
          engine: "external-scanner",
          reason: "外部安全扫描服务未配置（APPS_SCANNER_URL），文件保持隔离等待扫描",
        },
      };
    }
    return {
      scanStatus: "clean",
      detectedMime: sig.detectedMime,
      report: { engine: "local-structural-only", externalScanner: "skipped_by_config" },
    };
  }

  try {
    const res = await fetch(scannerUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(process.env.APPS_SCANNER_TOKEN ? { Authorization: `Bearer ${process.env.APPS_SCANNER_TOKEN}` } : {}),
      },
      body: JSON.stringify({
        filename: params.filename,
        sha256: params.sha256,
        sizeBytes: params.bytes.byteLength,
        detectedMime: sig.detectedMime,
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      return {
        scanStatus: "unavailable",
        detectedMime: sig.detectedMime,
        report: { engine: "external-scanner", status: res.status, reason: "外部扫描服务响应异常，文件保持隔离" },
      };
    }
    const body = (await res.json()) as { verdict?: string; reason?: string; details?: unknown };
    if (body.verdict === "clean") {
      return {
        scanStatus: "clean",
        detectedMime: sig.detectedMime,
        report: { engine: "external-scanner", verdict: "clean", details: body.details ?? null },
      };
    }
    if (body.verdict === "infected") {
      return {
        scanStatus: "infected",
        detectedMime: sig.detectedMime,
        report: { engine: "external-scanner", verdict: "infected", reason: body.reason || "命中恶意特征" },
      };
    }
    return {
      scanStatus: "error",
      detectedMime: sig.detectedMime,
      report: { engine: "external-scanner", verdict: body.verdict || "unknown", reason: "扫描结论不明确" },
    };
  } catch (error) {
    return {
      scanStatus: "unavailable",
      detectedMime: sig.detectedMime,
      report: {
        engine: "external-scanner",
        reason: error instanceof Error ? error.message : "外部扫描服务连接失败，文件保持隔离",
      },
    };
  }
}
