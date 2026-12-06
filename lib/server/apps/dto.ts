/**
 * 职责明确的读取模型（DTO）转换层：
 * 严格区分公共 DTO、开发者私有 DTO 与审核 DTO，禁止将整行数据库对象直接暴露给前端。
 */

export type PublicAppDto = {
  id: string;
  slug: string;
  name: string;
  subtitle: string | null;
  description: string | null;
  iconUrl: string | null;
  coverUrl: string | null;
  status: string;
  isOpenSource: boolean;
  repoUrl: string | null;
  license: string | null;
  pricingMode: string;
  officialWebsiteUrl: string | null;
  privacyPolicyUrl: string | null;
  permissionsSummary: string | null;
  featuresSummary: unknown[];
  currentVersionId: string | null;
  publishedAt: string | null;
};

export type DeveloperAppDto = PublicAppDto & {
  developerId: string;
  reviewStatus: string;
  revisionNo: number;
  pendingRevisionId: string | null;
  draftStep: number;
  suspendedReason: string | null;
  createdAt: string;
  updatedAt: string;
};

export function toPublicAppDto(row: Record<string, unknown>): PublicAppDto {
  return {
    id: String(row.id),
    slug: String(row.slug),
    name: String(row.name),
    subtitle: (row.subtitle as string | null) ?? null,
    description: (row.description as string | null) ?? null,
    iconUrl: (row.icon_url as string | null) ?? null,
    coverUrl: (row.cover_url as string | null) ?? null,
    status: String(row.status),
    isOpenSource: Boolean(row.is_open_source),
    repoUrl: (row.repo_url as string | null) ?? null,
    license: (row.license as string | null) ?? null,
    pricingMode: String(row.pricing_mode || "free"),
    officialWebsiteUrl: (row.official_website_url as string | null) ?? null,
    privacyPolicyUrl: (row.privacy_policy_url as string | null) ?? null,
    permissionsSummary: (row.permissions_summary as string | null) ?? null,
    featuresSummary: Array.isArray(row.features_summary) ? row.features_summary : [],
    currentVersionId: (row.current_version_id as string | null) ?? null,
    publishedAt: (row.published_at as string | null) ?? null,
  };
}

export function toDeveloperAppDto(row: Record<string, unknown>): DeveloperAppDto {
  return {
    ...toPublicAppDto(row),
    developerId: String(row.developer_id),
    reviewStatus: String(row.review_status || "none"),
    revisionNo: Number(row.revision_no || 1),
    pendingRevisionId: (row.pending_revision_id as string | null) ?? null,
    draftStep: Number(row.draft_step || 0),
    suspendedReason: (row.suspended_reason as string | null) ?? null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function toPublicDeveloperDto(row: Record<string, unknown> | null) {
  if (!row) return null;
  return {
    id: String(row.id),
    kind: String(row.kind || "individual"),
    displayName: String(row.display_name || ""),
    slug: String(row.slug || ""),
    bio: (row.bio as string | null) ?? null,
    avatarUrl: (row.avatar_url as string | null) ?? null,
    websiteUrl: (row.website_url as string | null) ?? null,
    verificationStatus: String(row.verification_status || "unverified"),
  };
}

export function toPublicChannelDto(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    channelType: String(row.channel_type),
    os: String(row.os),
    arch: String(row.arch),
    label: String(row.label),
    url: (row.url as string | null) ?? null,
    hostedFileId: (row.hosted_file_id as string | null) ?? null,
    wechatAppid: (row.wechat_appid as string | null) ?? null,
    wechatPath: (row.wechat_path as string | null) ?? null,
    priority: Number(row.priority || 100),
    availability: String(row.availability || "active"),
  };
}
