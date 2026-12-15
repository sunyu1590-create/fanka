export type ValidatedAiClassification = {
  applicable: boolean;
  reason: string;
  categoryId: string | null;
  tagIds: string[];
};
export function validateAiClassification(output: string, allowedCategoryIds: Array<string | number>, allowedTagIds: Array<string | number>): ValidatedAiClassification;

export type AiChannelRouteContext = {
  currentChannel: "community" | "ai";
  aiCategories: Array<{ id: string; name: string }>;
  aiTagIds: Array<number | string>;
  communityCategories: Array<{ id: string; name: string }>;
  communityTagIds: Array<number | string>;
};
export type ValidatedAiChannelRoute = {
  applied: boolean;
  channel: "community" | "ai" | null;
  contentType: string | null;
  categoryId: string | null;
  categoryName: string | null;
  tagIds: string[];
  reason: string;
  confidence: string;
};
export function validateAiChannelRoute(output: string, context: AiChannelRouteContext): ValidatedAiChannelRoute;
