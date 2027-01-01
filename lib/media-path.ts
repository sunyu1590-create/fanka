export const POST_IMAGE_BUCKET = "post-covers";
export const POST_VIDEO_BUCKET = "post-videos";

export function isVideoMediaPath(path: string) {
  return /\.(?:mp4|webm|mov|m4v|m3u8)(?:\?.*)?$/i.test(path);
}

export function isAudioMediaPath(path: string) {
  return /\.(?:m4a|mp3|aac|ogg|wav|webm)$/i.test(path);
}

export function isLivePhotoMotionPath(path: string) {
  return /-motion\.(?:mp4|mov|webm|m4v)(?:\?.*)?$/i.test(path);
}

export function mediaBucketForPath(path: string) {
  return isVideoMediaPath(path) || isAudioMediaPath(path) ? POST_VIDEO_BUCKET : POST_IMAGE_BUCKET;
}

export function splitPostMediaPaths(paths: readonly string[]) {
  return {
    images: paths.filter((path) => !isVideoMediaPath(path)),
    videos: paths.filter(isVideoMediaPath),
  };
}
