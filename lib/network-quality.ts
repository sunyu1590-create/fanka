export type NetworkQualityKind = "normal" | "slow" | "offline" | "timeout" | "unavailable";

export type NetworkQualityResult = {
  kind: NetworkQualityKind;
  latencyMs: number | null;
};

export function medianLatency(samples: number[]): number | null {
  const sorted = [...samples].filter((value) => Number.isFinite(value) && value >= 0).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const middle = Math.floor(sorted.length / 2);
  return Math.round(sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2);
}

export function classifyNetworkQuality(input: {
  samples: number[];
  failureCount: number;
  timeoutCount: number;
  offline?: boolean;
  latencyThresholdMs: number;
}): NetworkQualityResult {
  if (input.offline) return { kind: "offline", latencyMs: null };
  const latencyMs = medianLatency(input.samples);
  if (latencyMs !== null) {
    return { kind: latencyMs >= input.latencyThresholdMs ? "slow" : "normal", latencyMs };
  }
  if (input.timeoutCount > 0 && input.timeoutCount === input.failureCount) {
    return { kind: "timeout", latencyMs: null };
  }
  return { kind: "unavailable", latencyMs: null };
}
