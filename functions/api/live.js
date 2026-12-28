import { fetchYouTubeDirect, isBlocked, isStarStableVideo, dedupeVideos, cachedJson } from '../_lib/starplay.js';
export async function onRequestGet() {
  return cachedJson('live-v1', 300, async () => {
    const [ptRaw, globalRaw] = await Promise.all([
      fetchYouTubeDirect('star stable online ao vivo', 'pt', 8000, 'EgJAAQ%253D%253D'),
      fetchYouTubeDirect('star stable live', 'en', 8000, 'EgJAAQ%253D%253D'),
    ]);
    const videos = dedupeVideos([...ptRaw, ...globalRaw]
      .filter((v) => v.isLive && !isBlocked(`${v.title} ${v.author}`) && isStarStableVideo(v.title, v.author))
      .map((v) => ({ id: v.videoId, title: v.title, artist: v.author || 'Canal SSO', duration: 0,
        durationFormatted: 'AO VIVO', thumbnail: v.thumbnail, category: 'Ao vivo', ago: v.ago,
        isLive: true, playsCount: v.playsCount })));
    return { videos };
  });
}
