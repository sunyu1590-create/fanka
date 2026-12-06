type MasonryPost = {
  title?: string | null;
  body?: string | null;
  image?: string | null;
  images?: (string | null | undefined)[];
  thumbnailImages?: (string | null | undefined)[];
  video?: string | null;
  videos?: (string | null | undefined)[];
  imageSizes?: ({ width: number; height: number } | null)[];
};

/** Initial height estimate from the first displayed asset's metadata and visible text. */
export function estimateContentCardHeight(post: MasonryPost, columnWidth: number) {
  const hasImage = Boolean(post.thumbnailImages?.some(Boolean) || post.image || post.images?.some(Boolean) || post.video || post.videos?.some(Boolean));
  const size = post.imageSizes?.[0];
  const ratio = size && size.width > 0 && size.height > 0
    ? Math.max(0.45, Math.min(size.width / size.height, 2.4))
    : 0.8;
  const charsPerLine = Math.max(16, columnWidth / 8.2);
  const titleLines = Math.max(1, Math.min(3, Math.ceil((post.title || "").length / charsPerLine)));
  if (hasImage) return Math.min(760, Math.max(150, columnWidth / ratio)) + 58 + titleLines * 17;
  const bodyLength = (post.body || "").replace(/[#*_`>\[\]()!~-]/g, "").slice(0, 220).length;
  const bodyLines = Math.max(2, Math.min(7, Math.ceil(bodyLength / Math.max(18, columnWidth / 7.2))));
  return 34 + titleLines * 23 + bodyLines * 19 + 54;
}

export function displayedMediaRatio(post: MasonryPost) {
  const size = post.imageSizes?.[0];
  if (!size || size.width <= 0 || size.height <= 0) return 0.8;
  return Math.max(0.45, Math.min(size.width / size.height, 2.4));
}
