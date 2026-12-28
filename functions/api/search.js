import { isBlocked, isEnglishQuery, hasSsoTerm, fetchYouTubeSearchPage, fetchYouTubeDirect, fetchYouTubeContinuation, mapSearchVideos, dedupeVideos, norm, json } from '../_lib/starplay.js';

// Stateless pagination: the opaque nextToken the frontend already handles
// carries the YouTube continuation + seen ids, so no server session needed.
function encodeToken(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let bin = '';
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function decodeToken(token) {
  try {
    const b64 = token.replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch { return null; }
}

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const q = (url.searchParams.get('q') || '').trim();
  const token = (url.searchParams.get('token') || '').trim();
  const pageSize = Math.min(20, Math.max(6, Number(url.searchParams.get('limit')) || 12));
  if (!q || isBlocked(q)) return json({ videos: [], nextToken: null, hasMore: false });

  try {
    if (token) {
      const session = decodeToken(token);
      if (!session || norm(session.q) !== norm(q)) {
        return json({ error: 'Sessão de busca expirada' }, 410);
      }
      const seen = new Set(session.seen || []);
      let buffer = session.buffer || [];
      let cont = session.cont, apiKey = session.key, ver = session.ver;
      let hops = 0, hadError = false;
      while (buffer.length < pageSize && cont && apiKey && hops < 2) {
        hops++;
        const page = await fetchYouTubeContinuation(cont, apiKey, ver, session.lang, 9000);
        if (!page.ok) { hadError = true; break; }
        for (const v of mapSearchVideos(page.videos, 'Pesquisa StarPlay', session.preferPt, true)) {
          if (!seen.has(v.id)) { seen.add(v.id); buffer.push(v); }
        }
        cont = page.nextToken;
        if (!cont) break;
      }
      if (hadError && buffer.length === 0) return json({ error: 'Falha ao carregar mais resultados' }, 502);
      const videos = buffer.slice(0, pageSize);
      const rest = buffer.slice(pageSize);
      const hasMore = rest.length > 0 || Boolean(cont && apiKey);
      return json({
        videos, hasMore,
        nextToken: hasMore ? encodeToken({ q, lang: session.lang, preferPt: session.preferPt, cont, key: apiKey, ver, buffer: rest, seen: [...seen].slice(-300) }) : null,
      });
    }

    const english = isEnglishQuery(q);
    const lang = english ? 'en' : 'pt';
    const sso = hasSsoTerm(q);
    const ytQuery = sso ? q : english ? `${q} star stable online` : `${q} star stable online brasil`;
    const first = await fetchYouTubeSearchPage(ytQuery, lang, 9000);
    let mapped = mapSearchVideos(first.videos, 'Pesquisa StarPlay', !english, true);
    if (!english && mapped.length < 6) {
      const broader = await fetchYouTubeDirect(sso ? `${q} pt br` : `${q} star stable`, 'pt', 8000);
      mapped = dedupeVideos([...mapped, ...mapSearchVideos(broader, 'Pesquisa StarPlay', true, true)]);
    }
    const seen = new Set(mapped.map((v) => v.id));
    let buffer = mapped, cont = first.continuationToken;
    let hops = 0;
    while (buffer.length < pageSize && cont && first.apiKey && hops < 2) {
      hops++;
      const page = await fetchYouTubeContinuation(cont, first.apiKey, first.clientVersion, lang, 9000);
      if (!page.ok) break;
      for (const v of mapSearchVideos(page.videos, 'Pesquisa StarPlay', !english, true)) {
        if (!seen.has(v.id)) { seen.add(v.id); buffer.push(v); }
      }
      cont = page.nextToken;
      if (!cont) break;
    }
    const videos = buffer.slice(0, pageSize);
    const rest = buffer.slice(pageSize);
    const hasMore = rest.length > 0 || Boolean(cont && first.apiKey);
    return json({
      videos, hasMore,
      nextToken: hasMore ? encodeToken({ q, lang, preferPt: !english, cont, key: first.apiKey, ver: first.clientVersion, buffer: rest, seen: [...seen].slice(-300) }) : null,
    });
  } catch {
    return json({ error: 'Falha na busca' }, 500);
  }
}
