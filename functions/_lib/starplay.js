// StarPlay backend for Cloudflare Pages Functions.
// Port of server.ts (Express + yt-search) to Workers-compatible fetch only.
// The term lists / filters below are copied verbatim from server.ts so the
// SSO + Portuguese curation behaves the same as the Render version.

const BLOCKED_TERMS = [
  'aposta', 'cassino', 'tigrinho', 'betano', 'bet365', 'proibidao',
  'suno', 'udio', 'gerado por ia', 'ia gerado', 'ai generated',
  'racismo', 'homofobia', 'transfobia', 'intolerancia', 'bolsonaro',
];
const SSO_TERMS = [
  'star stable', 'starstable', 'sso', 'jorvik', 'starshine',
  'soul rider', 'soul riders', 'dark rider', 'dark riders',
  'moorland', 'valedale', 'fort pinta', 'firgrove', 'silverglade',
  'epona', 'mistfall', 'dundull', 'golden hills', 'goldenhills',
  'dino valley', 'vale do dinossauro', 'pandoria', 'aideen',
  'galopante', 'galloper', 'star rider', 'star coins',
  'hollow woods', 'baronesa', 'baroness', 'steves farm',
  'jorvik stable', 'estabulo de jorvik',
];
const PT_WORDS = [
  'como', 'novo', 'novos', 'nova', 'novas', 'meu', 'minha', 'meus', 'minhas',
  'para', 'com', 'sem', 'mais', 'melhor', 'melhores', 'todas', 'todos', 'tudo',
  'guia', 'dicas', 'dica', 'corrida', 'corridas', 'campeonato', 'campeonatos',
  'missao', 'missoes', 'historia', 'historias', 'cavalo', 'cavalos', 'raca', 'racas',
  'roupa', 'roupas', 'equipamento', 'equipamentos', 'atualizacao', 'atualizacoes',
  'novidade', 'novidades', 'brasil', 'brasileiro', 'brasileira', 'portugues',
  'ptbr', 'pt-br', 'sso br', 'jogando', 'episodio', 'final', 'parte', 'onde',
  'qual', 'quais', 'quando', 'aqui', 'agora', 'segredo', 'segredos', 'atalho',
  'atalhos', 'natal', 'inverno', 'festa', 'festival', 'musica', 'musicas', 'trilha',
  'sonora', 'antigo', 'antiga', 'colecao', 'comprando', 'treinando', 'mostrando',
  'vale a pena', 'reagindo', 'testando', 'serie', 'temporada', 'clube', 'pelagem',
  'pelagens', 'animacao', 'animacoes', 'chegou', 'virando', 'comecando', 'zero',
  'salve', 'codigos', 'codigo', 'gratis', 'dinheiro', 'loja', 'looks', 'combinacoes',
  'estabulo', 'ilha', 'jogo', 'bom', 'fica', 'queda', 'bruxa', 'menina', 'salvar',
  'salvando', 'busca', 'cidade', 'mundo', 'passeio', 'rotina', 'desafio', 'ep1', 'ep ',
  'ha ', 'completo', 'completa', 'fazendo', 'consegui', 'desbloqueando', 'evento',
];
const EN_ONLY_WORDS = [
  'the ', 'how to', 'buying ', 'new horse', 'best ', 'all breeds', 'update ',
  'updates', 'tips ', 'tricks', 'championship', 'racing ', 'quest ', 'quests',
  'outfit ', 'outfits', 'spoilers', 'review', 'training ', 'episode ', 'part ',
  'official', 'trailer', 'why ', 'what ', 'when ', 'where ', 'with ', 'my ',
  'our ', 'your ', 'from ', 'into ', 'about ', 'everything', 'ranking',
  'tier list', 'comparison', 'worth it', 'honest', 'reacting', 'playing ',
  'finally', 'first time', 'getting ', 'new horses', 'horse museum', 'better sso',
  'reshade', 'shader', 'week in my life', 'ruined their own', 'longplay',
  'no commentary', 'arrived', 'beginner', 'guide to', 'redeem your', 'horses on sale',
  'buying my new', 'show jumping', 'snowstorm', 'realistic', 'westphalian',
];
const PT_ACCENT_REGEX = /[ãõçáéíóúâêôà]/i;

export const SSO_SECTIONS = [
  {
    key: 'forYou',
    title: 'Para você',
    queries: [
      'star stable online brasil',
      'star stable online pt br jogando',
      'star stable online portugues gameplay',
    ],
    preferPt: true,
  },
  {
    key: 'emAlta',
    title: 'Em Alta em Jorvik',
    queries: [
      'star stable online atualizacao novidades',
      'star stable online brasil novo video',
      'star stable online semana atualizacao pt br',
    ],
    preferPt: true,
  },
  {
    key: 'campeonatos',
    title: 'Campeonatos & Corridas',
    queries: [
      'star stable online campeonato corrida',
      'star stable online corrida dicas atalhos',
      'star stable campeonato pt br',
    ],
    preferPt: true,
  },
  {
    key: 'missoes',
    title: 'Missões & Lore de Jorvik',
    queries: [
      'star stable online missoes pt br',
      'star stable online missao principal historia',
      'star stable historia jorvik soul riders pt br',
    ],
    preferPt: true,
  },
  {
    key: 'cavalos',
    title: 'Cavalos, Raças & Spoilers',
    queries: [
      'star stable online comprando novo cavalo',
      'star stable online cavalos novos pt br',
      'star stable online racas pelagens brasil',
    ],
    preferPt: true,
  },
  {
    key: 'eventos',
    title: 'Eventos & Festivais',
    queries: [
      'star stable online halloween natal evento',
      'star stable online festival inverno pt br',
      'star stable online evento festival equestre',
    ],
    preferPt: true,
  },
  {
    key: 'looks',
    title: 'Looks, Roupas & Equipamentos',
    queries: [
      'star stable online looks roupas equipamentos',
      'star stable online comprando roupas pt br',
      'star stable online outfits brasil',
    ],
    preferPt: true,
  },
  {
    key: 'nostalgia',
    title: 'Nostalgia & Starshine Legacy',
    queries: [
      'star stable online antigo nostalgia pt br',
      'starshine legacy star stable portugues',
      'star stable historia antiga brasil',
    ],
    preferPt: true,
  },
  {
    key: 'horseMuseum',
    title: 'Museu dos Cavalos & Coleção',
    queries: [
      'star stable online todos os meus cavalos',
      'star stable online colecao de cavalos pt br',
      'star stable online mostrando meus cavalos',
    ],
    preferPt: true,
  },
  {
    key: 'betterSso',
    title: 'Melhorias & Otimizações',
    queries: [
      'star stable online dicas iniciantes pt br',
      'star stable online graficos configuracoes',
      'star stable online como ganhar dinheiro star coins',
    ],
    preferPt: true,
  },
  {
    key: 'trilha',
    title: 'Trilha Sonora & Músicas de Jorvik',
    queries: [
      'star stable online trilha sonora musicas jorvik',
      'star stable online soundtrack moorland',
      'star stable online lisa peterson musica',
    ],
    preferPt: false,
  },
];
export const FOR_YOU_ROTATION_QUERIES = [
  'star stable online brasil gameplay',
  'star stable online pt br atualizacao',
  'star stable online cavalos novos brasil',
  'star stable online campeonato corrida pt br',
  'star stable online missoes historia pt br',
  'star stable online roupas looks brasil',
  'star stable online evento festival pt br',
  'star stable online nostalgia starshine',
  'star stable online colecao de cavalos',
  'star stable online dicas segredos pt br',
];

export function norm(s) {
  return (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}
export function isBlocked(text) {
  const n = norm(text);
  return BLOCKED_TERMS.some((b) => n.includes(b));
}
export function isStarStableVideo(title, author) {
  const n = norm(`${title} ${author}`);
  return SSO_TERMS.some((term) => n.includes(term));
}
function scorePortuguese(title, author) {
  const raw = `${title} ${author}`;
  const n = norm(raw);
  let score = 0;
  if (PT_ACCENT_REGEX.test(title)) score += 4;
  if (PT_ACCENT_REGEX.test(author)) score += 2;
  if (/\b(pt-?br|brasil|br|portugues)\b/.test(n)) score += 5;
  for (const w of PT_WORDS) if (n.includes(w)) score += 2;
  for (const w of EN_ONLY_WORDS) if (n.includes(w)) score -= 2.5;
  return score;
}
export function isEnglishQuery(query) {
  const raw = query || '';
  const n = norm(raw);
  if (PT_ACCENT_REGEX.test(raw)) return false;
  let ptHits = 0, enHits = 0;
  for (const w of PT_WORDS) if (n.includes(w)) ptHits++;
  for (const w of EN_ONLY_WORDS) if (n.includes(w.trim())) enHits++;
  if (ptHits > 0) return false;
  return enHits >= 1;
}
export function hasSsoTerm(q) {
  const n = norm(q);
  return SSO_TERMS.some((t) => n.includes(t));
}
function parseDurationToSeconds(label) {
  if (!label) return 240;
  const parts = label.split(':').map((p) => parseInt(p, 10));
  if (parts.some((n) => isNaN(n))) return 240;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 240;
}
export function parseAgoRank(ago) {
  const n = norm(ago || '');
  if (!n) return 999999;
  const m = n.match(/(\d+)/);
  const value = m ? parseInt(m[1], 10) : 1;
  if (n.includes('min') || n.includes('seg') || n.includes('sec')) return value;
  if (n.includes('hour') || n.includes('hora') || /\bh\b/.test(n)) return value * 60;
  if (n.includes('day') || n.includes('dia')) return value * 60 * 24;
  if (n.includes('week') || n.includes('semana')) return value * 60 * 24 * 7;
  if (n.includes('month') || n.includes('mes')) return value * 60 * 24 * 30;
  if (n.includes('year') || n.includes('ano')) return value * 60 * 24 * 365;
  return 999999;
}
export function shuffleArray(items) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
export function dedupeVideos(videos) {
  const seen = new Set();
  const out = [];
  for (const v of videos) {
    if (!v.id || seen.has(v.id)) continue;
    seen.add(v.id);
    out.push(v);
  }
  return out;
}
function parseViewCount(viewText) {
  if (!viewText) return undefined;
  const num = parseInt(viewText.replace(/[^\d]/g, ''), 10);
  return Number.isFinite(num) && num > 0 ? num : undefined;
}
function extractVideoRenderer(vr) {
  if (!vr || !vr.videoId) return null;
  const title = (vr.title?.runs || []).map((r) => r.text).join('').trim() ||
    vr.title?.simpleText || '';
  if (!title) return null;
  const author = vr.ownerText?.runs?.[0]?.text || vr.longBylineText?.runs?.[0]?.text || 'Canal SSO';
  const lengthStr = vr.lengthText?.simpleText || '';
  const ago = vr.publishedTimeText?.simpleText || '';
  const hasLiveBadge = Array.isArray(vr.badges)
    ? vr.badges.some((b) => {
        const mbr = b?.metadataBadgeRenderer;
        return mbr?.style === 'BADGE_STYLE_TYPE_LIVE_NOW' || /\b(live|ao vivo)\b/i.test(String(mbr?.label || ''));
      })
    : false;
  const hasLiveOverlay = Array.isArray(vr.thumbnailOverlays)
    ? vr.thumbnailOverlays.some((o) => o?.thumbnailOverlayTimeStatusRenderer?.style === 'LIVE')
    : false;
  const isLive = hasLiveBadge || hasLiveOverlay;
  if (!lengthStr && !isLive) return null;
  const viewText = vr.viewCountText?.simpleText ||
    (vr.viewCountText?.runs || []).map((r) => r.text).join('') || '';
  return {
    videoId: vr.videoId, title, author,
    duration: isLive ? 0 : parseDurationToSeconds(lengthStr),
    durationFormatted: isLive ? 'AO VIVO' : lengthStr,
    thumbnail: `https://i.ytimg.com/vi/${vr.videoId}/hqdefault.jpg`,
    ago, isLive, playsCount: parseViewCount(viewText),
  };
}

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

async function fetchWithTimeout(url, options = {}, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function parseSearchHtml(html) {
  const match = html.match(/var ytInitialData = (\{.*?\});<\/script>/s) ||
    html.match(/window\["ytInitialData"\]\s*=\s*(\{.*?\});/s);
  if (!match) return null;
  try { return JSON.parse(match[1]); } catch { return null; }
}
function searchContents(data) {
  return data?.contents?.twoColumnSearchResultsRenderer?.primaryContents
    ?.sectionListRenderer?.contents || [];
}
function videosFromContents(contents) {
  const videos = [];
  for (const sec of contents) {
    for (const item of sec.itemSectionRenderer?.contents || []) {
      const parsed = extractVideoRenderer(item.videoRenderer);
      if (parsed) videos.push(parsed);
    }
  }
  return videos;
}
function findContinuationToken(node) {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (let i = node.length - 1; i >= 0; i--) {
      const found = findContinuationToken(node[i]);
      if (found) return found;
    }
    return null;
  }
  const direct = node?.continuationItemRenderer?.continuationEndpoint?.continuationCommand?.token;
  if (typeof direct === 'string' && direct) return direct;
  for (const key of Object.keys(node)) {
    if (['contents', 'continuationItems', 'onResponseReceivedCommands', 'appendContinuationItemsAction'].includes(key)) {
      const found = findContinuationToken(node[key]);
      if (found) return found;
    }
  }
  return null;
}

export async function fetchYouTubeSearchPage(query, lang = 'pt', timeoutMs = 9000, extraSp) {
  const hl = lang === 'pt' ? 'pt-BR' : 'en';
  const gl = lang === 'pt' ? 'BR' : 'US';
  const sp = extraSp ? `&sp=${extraSp}` : '';
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}${sp}&hl=${hl}&gl=${gl}&persist_hl=1&persist_gl=1`;
  const empty = { videos: [], continuationToken: null, apiKey: null, clientVersion: '2.20241201.00.00', channels: [] };
  try {
    const res = await fetchWithTimeout(url, {
      headers: {
        'Accept-Language': lang === 'pt' ? 'pt-BR,pt;q=0.9' : 'en-US,en;q=0.9',
        'User-Agent': UA,
        Cookie: `PREF=hl=${hl}&gl=${gl}`,
      },
    }, timeoutMs);
    if (!res.ok) return empty;
    const html = await res.text();
    const apiKey = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/)?.[1] || null;
    const clientVersion = html.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/)?.[1] || empty.clientVersion;
    const data = parseSearchHtml(html);
    if (!data) return { ...empty, apiKey, clientVersion };
    const contents = searchContents(data);
    const channels = [];
    for (const sec of contents) {
      for (const item of sec.itemSectionRenderer?.contents || []) {
        const cr = item.channelRenderer;
        if (!cr) continue;
        const thumb = cr.thumbnail?.thumbnails?.slice(-1)?.[0]?.url || '';
        channels.push({
          id: cr.channelId || cr.title?.simpleText || '',
          name: cr.title?.simpleText || '',
          avatar: thumb.startsWith('//') ? `https:${thumb}` : thumb,
          subscribers: cr.videoCountText?.simpleText || cr.subscriberCountText?.simpleText || 'Criador do YouTube',
        });
      }
    }
    return {
      videos: videosFromContents(contents),
      continuationToken: findContinuationToken(contents),
      apiKey, clientVersion, channels,
    };
  } catch {
    return empty;
  }
}

export async function fetchYouTubeDirect(query, lang = 'pt', timeoutMs = 9000, extraSp) {
  const page = await fetchYouTubeSearchPage(query, lang, timeoutMs, extraSp);
  return page.videos;
}

export async function fetchYouTubeContinuation(token, apiKey, clientVersion, lang = 'pt', timeoutMs = 9000) {
  const hl = lang === 'pt' ? 'pt-BR' : 'en';
  const gl = lang === 'pt' ? 'BR' : 'US';
  try {
    const res = await fetchWithTimeout(
      `https://www.youtube.com/youtubei/v1/search?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept-Language': lang === 'pt' ? 'pt-BR,pt;q=0.9' : 'en-US,en;q=0.9',
          'User-Agent': UA,
        },
        body: JSON.stringify({
          context: { client: { clientName: 'WEB', clientVersion, hl, gl } },
          continuation: token,
        }),
      }, timeoutMs);
    if (!res.ok) return { videos: [], nextToken: null, ok: false };
    const data = await res.json();
    const videos = [];
    let nextToken = null;
    for (const cmd of data?.onResponseReceivedCommands || []) {
      for (const cItem of cmd?.appendContinuationItemsAction?.continuationItems || []) {
        for (const item of cItem?.itemSectionRenderer?.contents || []) {
          const parsed = extractVideoRenderer(item?.videoRenderer);
          if (parsed) videos.push(parsed);
        }
        const tok = cItem?.continuationItemRenderer?.continuationEndpoint?.continuationCommand?.token;
        if (typeof tok === 'string' && tok) nextToken = tok;
      }
    }
    return { videos, nextToken, ok: true };
  } catch {
    return { videos: [], nextToken: null, ok: false };
  }
}

export function mapSearchVideos(rawVideos, category, preferPortuguese, requireSso = true) {
  const filtered = rawVideos.filter((v) => {
    if (!v.videoId || !v.title) return false;
    if (isBlocked(`${v.title} ${v.author}`)) return false;
    if (requireSso && !isStarStableVideo(v.title, v.author)) return false;
    return true;
  });
  const toItem = (v) => ({
    id: v.videoId, title: v.title, artist: v.author || 'Canal SSO',
    duration: v.duration, durationFormatted: v.durationFormatted,
    thumbnail: v.thumbnail, category, ago: v.ago,
    isLive: v.isLive, playsCount: v.playsCount,
  });
  if (!preferPortuguese) return dedupeVideos(filtered.map(toItem));
  const scored = filtered.map((v) => ({ video: v, score: scorePortuguese(v.title, v.author) }));
  const pt = scored.filter((i) => i.score >= 1).sort((a, b) => b.score - a.score);
  const neutral = scored.filter((i) => i.score === 0);
  const others = scored.filter((i) => i.score < 0).sort((a, b) => b.score - a.score);
  const combined = pt.length >= 6 ? pt
    : pt.length + neutral.length >= 6 ? [...pt, ...neutral]
    : [...pt, ...neutral, ...others];
  return dedupeVideos(combined.map(({ video }) => toItem(video)));
}

export function json(data, status = 200, cacheSeconds = 0) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cacheSeconds > 0
        ? `public, max-age=${cacheSeconds}, s-maxage=${cacheSeconds}`
        : 'no-store, max-age=0',
    },
  });
}

// Edge cache helper: frontend sends ?t=...&cache:no-store, so key on a
// canonical URL to actually reuse home/live payloads across visitors and
// stay well under YouTube rate limits + Workers subrequest limits.
export async function cachedJson(cacheKey, ttlSeconds, producer) {
  let cache = null;
  try { cache = globalThis.caches?.default || null; } catch { cache = null; }
  const key = new Request(`https://starplay-cache.invalid/${cacheKey}`);
  if (cache) {
    try {
      const hit = await cache.match(key);
      if (hit) return hit;
    } catch { /* ignore */ }
  }
  const data = await producer();
  const res = json(data, 200, ttlSeconds);
  if (cache && data && JSON.stringify(data).length > 40) {
    try { await cache.put(key, res.clone()); } catch { /* ignore */ }
  }
  return res;
}
