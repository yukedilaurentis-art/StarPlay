import { fetchYouTubeDirect, mapSearchVideos, dedupeVideos, shuffleArray, isBlocked, json } from '../_lib/starplay.js';
export async function onRequestPost(context) {
  try {
    const body = await context.request.json().catch(() => ({}));
    const followed = (Array.isArray(body.followedChannels) ? body.followedChannels : [])
      .map((c) => String(c || '').trim()).filter(Boolean).slice(0, 6);
    const counts = body.channelCounts && typeof body.channelCounts === 'object' ? body.channelCounts : {};
    const ranked = Object.entries(counts).sort((a, b) => Number(b[1]) - Number(a[1]))
      .map(([n]) => n).filter((n) => n && !isBlocked(n));
    const targets = [...new Set([...followed, ...ranked])].slice(0, 4);
    let fromChannels = [];
    if (targets.length) {
      const results = await Promise.all(targets.map(async (ch) =>
        mapSearchVideos(await fetchYouTubeDirect(`${ch} star stable online`, 'pt', 8000), 'Dos seus canais', true, false).slice(0, 6)));
      fromChannels = shuffleArray(dedupeVideos(results.flat())).slice(0, 16);
    }
    return json({ fromChannels });
  } catch { return json({ fromChannels: [] }); }
}
