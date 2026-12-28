import { fetchYouTubeDirect, isBlocked, isStarStableVideo, parseAgoRank, norm, json } from '../_lib/starplay.js';
export async function onRequestGet(context) {
  const channel = (new URL(context.request.url).searchParams.get('channel') || '').trim();
  if (!channel || isBlocked(channel)) return json({ video: null });
  try {
    const raw = await fetchYouTubeDirect(`${channel} star stable online`, 'pt', 8000);
    const candidates = raw.filter((v) => v.videoId && !isBlocked(`${v.title} ${v.author}`) && isStarStableVideo(v.title, v.author));
    const key = norm(channel);
    const exact = candidates.filter((v) => { const a = norm(v.author); return a && (a.includes(key) || key.includes(a)); });
    const source = (exact.length ? exact : candidates).sort((a, b) => parseAgoRank(a.ago) - parseAgoRank(b.ago));
    const best = source[0];
    return json({ video: best ? { id: best.videoId, title: best.title, artist: best.author || channel,
      duration: best.duration, durationFormatted: best.durationFormatted, thumbnail: best.thumbnail,
      category: 'Recente', ago: best.ago } : null });
  } catch { return json({ video: null }); }
}
