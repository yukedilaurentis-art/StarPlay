const YOUTUBE_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

export function isValidYouTubeId(value?: string | null): value is string {
  return Boolean(value && YOUTUBE_ID_REGEX.test(value.trim()));
}

export function extractYouTubeId(input?: string | null): string | null {
  if (!input || typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (YOUTUBE_ID_REGEX.test(trimmed)) {
    return trimmed;
  }

  const patterns = [
    /(?:ytimg|youtube)\.com\/vi(?:_webp)?\/([a-zA-Z0-9_-]{11})(?:[/?#]|$)/i,
    /[?&]v=([a-zA-Z0-9_-]{11})(?:[&#]|$)/i,
    /youtu\.be\/([a-zA-Z0-9_-]{11})(?:[/?#]|$)/i,
    /youtube\.com\/(?:embed|shorts|live|v)\/([a-zA-Z0-9_-]{11})(?:[/?#]|$)/i,
  ];

  for (const pattern of patterns) {
    const match = trimmed.match(pattern);
    if (match && match[1] && YOUTUBE_ID_REGEX.test(match[1])) {
      return match[1];
    }
  }

  return null;
}

export function buildYouTubeWatchUrl(videoId: string): string {
  const clean = extractYouTubeId(videoId);
  return clean ? `https://www.youtube.com/watch?v=${clean}` : '';
}
