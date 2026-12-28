import { fetchYouTubeSearchPage, isBlocked, dedupeVideos, norm, json } from '../_lib/starplay.js';
export async function onRequestGet(context) {
  const name = (new URL(context.request.url).searchParams.get('name') || '').trim();
  if (!name || isBlocked(name)) return json({ channel: null, videos: [] });
  try {
    const page = await fetchYouTubeSearchPage(name, 'pt', 8000);
    const key = norm(name);
    const found = page.channels.find((c) => { const n = norm(c.name); return n.includes(key) || key.includes(n); }) || page.channels[0] || null;
    const raw = page.videos.filter((v) => !isBlocked(`${v.title} ${v.author}`));
    const exact = raw.filter((v) => { const a = norm(v.author); return a && (a.includes(key) || key.includes(a)); });
    const selected = (exact.length >= 3 ? exact : raw).slice(0, 20);
    const videos = dedupeVideos(selected.map((v) => ({ id: v.videoId, title: v.title,
      artist: v.author || found?.name || name, duration: v.duration,
      durationFormatted: v.durationFormatted, thumbnail: v.thumbnail, category: 'Canal',
      ago: v.ago, isLive: v.isLive, playsCount: v.playsCount })));
    return json({ channel: found || { id: name, name: videos[0]?.artist || name,
      avatar: videos[0]?.thumbnail || '', subscribers: 'Criador do YouTube' }, videos });
  } catch { return json({ channel: null, videos: [] }); }
}
