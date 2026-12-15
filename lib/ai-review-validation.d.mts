export type ReviewDecision = "PASS" | "REVIEW" | "REJECT" | "REJECT_QUALITY";

export type QualityIssue = { quote: string; problem: string; fix: string };

export type ValidatedAiReview = {
  decision: ReviewDecision;
  legacyDecision: "approve" | "review";
  riskLevel: "clear" | "low" | "medium" | "high" | "uncertain";
  riskTypes: string[];
  reason: string;
  reasonCode: string;
  evidence: string[];
  evidenceValidated: boolean;
  degraded: boolean;
  policyVersion: string;
  qualityScore: number | null;
  qualityIssues: QualityIssue[];
  revisionSample: string | null;
  qualityRejectIncomplete: boolean;
  minReasonChars: number;
};
export function validateAiReview(output: string, body: string, options?: {
  policyVersion?: string;
  qualityGate?: boolean;
  minReasonChars?: number;
  minSampleChars?: number;
  maxQualityScore?: number;
}): ValidatedAiReview;
export function meaningfulCharCount(value: string): number;
export const ENFORCED_CATEGORIES: Set<string>;
