import { AppDomainError as ApiError } from "./errors.ts";

export type AppStatus =
  | "draft"
  | "pending_review"
  | "approved"
  | "rejected"
  | "published"
  | "unlisted"
  | "suspended"
  | "archived";

export type VersionStatus =
  | "draft"
  | "pending_review"
  | "approved"
  | "rejected"
  | "published"
  | "recalled";

export type RevisionStatus =
  | "draft"
  | "pending_review"
  | "approved"
  | "rejected"
  | "withdrawn";

const APP_TRANSITIONS: Record<AppStatus, ReadonlySet<AppStatus>> = {
  draft: new Set(["pending_review", "archived"]),
  pending_review: new Set(["approved", "rejected", "draft"]),
  approved: new Set(["published", "unlisted", "pending_review", "suspended"]),
  rejected: new Set(["draft", "pending_review", "archived"]),
  published: new Set(["unlisted", "suspended", "archived"]),
  unlisted: new Set(["published", "suspended", "archived"]),
  suspended: new Set(["published", "unlisted", "archived"]),
  archived: new Set(["draft"]),
};

const VERSION_TRANSITIONS: Record<VersionStatus, ReadonlySet<VersionStatus>> = {
  draft: new Set(["pending_review"]),
  pending_review: new Set(["approved", "rejected", "draft"]),
  approved: new Set(["published", "recalled"]),
  rejected: new Set(["draft", "pending_review"]),
  published: new Set(["recalled"]),
  recalled: new Set([]),
};

const REVISION_TRANSITIONS: Record<RevisionStatus, ReadonlySet<RevisionStatus>> = {
  draft: new Set(["pending_review", "withdrawn"]),
  pending_review: new Set(["approved", "rejected", "withdrawn"]),
  approved: new Set([]),
  rejected: new Set(["draft", "pending_review", "withdrawn"]),
  withdrawn: new Set(["draft"]),
};

export function assertAppTransition(from: AppStatus, to: AppStatus) {
  if (from === to) return;
  if (!APP_TRANSITIONS[from]?.has(to)) {
    throw new ApiError(409, `不允许的应用状态转换：${from} -> ${to}`, {
      code: "invalid_state_transition",
      details: { entity: "app", from, to },
    });
  }
}

export function assertVersionTransition(from: VersionStatus, to: VersionStatus) {
  if (from === to) return;
  if (!VERSION_TRANSITIONS[from]?.has(to)) {
    throw new ApiError(409, `不允许的版本状态转换：${from} -> ${to}`, {
      code: "invalid_state_transition",
      details: { entity: "version", from, to },
    });
  }
}

export function assertRevisionTransition(from: RevisionStatus, to: RevisionStatus) {
  if (from === to) return;
  if (!REVISION_TRANSITIONS[from]?.has(to)) {
    throw new ApiError(409, `不允许的修订状态转换：${from} -> ${to}`, {
      code: "invalid_state_transition",
      details: { entity: "revision", from, to },
    });
  }
}
