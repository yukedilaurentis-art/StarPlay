import { SSO_SECTIONS, fetchYouTubeDirect, mapSearchVideos, dedupeVideos, shuffleArray, cachedJson } from '../_lib/starplay.js';

async function fetchSection(sec) {
  const lang = sec.preferPt ? 'pt' : 'en';
  const queries = shuffleArray(sec.queries);
  let videos = mapSearchVideos(await fetchYouTubeDirect(queries[0], lang, 9000), sec.title, sec.preferPt, true);
  if (videos.length < 10 && queries[1]) {
    videos = dedupeVideos([...videos, ...mapSearchVideos(await fetchYouTubeDirect(queries[1], lang, 9000), sec.title, sec.preferPt, true)]);
  }
  if (videos.length < 6 && queries[2]) {
    videos = dedupeVideos([...videos, ...mapSearchVideos(await fetchYouTubeDirect(queries[2], 'pt', 9000), sec.title, sec.preferPt, true)]);
  }
  return { key: sec.key, title: sec.title, videos: videos.slice(0, 24) };
}

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const refresh = url.searchParams.get('refresh') === '1';
  const producer = async () => {
    // 4 at a time, same as server.ts, to avoid YouTube throttling bursts.
    const sections = new Array(SSO_SECTIONS.length);
    let next = 0;
    await Promise.all(Array.from({ length: 4 }, async () => {
      while (next < SSO_SECTIONS.length) {
        const i = next++;
        sections[i] = await fetchSection(SSO_SECTIONS[i]);
      }
    }));
    const pool = dedupeVideos(sections.flatMap((s) => s.videos));
    const finalized = sections.map((sec) => {
      if (sec.videos.length >= 4 || pool.length === 0) return sec;
      const fill = shuffleArray(pool)
        .filter((v) => !sec.videos.some((e) => e.id === v.id))
        .slice(0, Math.max(0, 12 - sec.videos.length))
        .map((v) => ({ ...v, category: sec.title }));
      return { ...sec, videos: dedupeVideos([...sec.videos, ...fill]) };
    });
    return { sections: finalized
      .map((s) => ({ ...s, videos: shuffleArray(s.videos).slice(0, 12) }))
      .filter((s) => s.videos.length > 0) };
  };
  if (refresh) {
    const { json } = await import('../_lib/starplay.js');
    return json(await producer());
  }
  return cachedJson('home-sections-v1', 600, producer);
}
