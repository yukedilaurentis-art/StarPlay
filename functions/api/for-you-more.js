import { FOR_YOU_ROTATION_QUERIES, fetchYouTubeDirect, mapSearchVideos, json } from '../_lib/starplay.js';
export async function onRequestPost(context) {
  try {
    const body = await context.request.json().catch(() => ({}));
    const exclude = new Set((Array.isArray(body.excludeIds) ? body.excludeIds : []).map(String));
    const page = Math.max(0, Number(body.page) || 0);
    if (page >= FOR_YOU_ROTATION_QUERIES.length) return json({ videos: [], hasMore: false });
    const raw = await fetchYouTubeDirect(FOR_YOU_ROTATION_QUERIES[page], 'pt', 9000);
    const videos = mapSearchVideos(raw, 'Para você', true, true)
      .filter((v) => v.id && !exclude.has(v.id)).slice(0, 12);
    return json({ videos, hasMore: page + 1 < FOR_YOU_ROTATION_QUERIES.length, nextPage: page + 1 });
  } catch { return json({ error: 'Falha ao carregar mais vídeos' }, 502); }
}
