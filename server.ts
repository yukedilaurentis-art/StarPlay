import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import ytSearchModule, { type VideoSearchResult } from 'yt-search';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ytSearch =
  typeof ytSearchModule === 'function'
    ? ytSearchModule
    : (ytSearchModule as unknown as { default: typeof ytSearchModule }).default;

export interface VideoItem {
  id: string;
  title: string;
  artist: string;
  duration: number;
  durationFormatted: string;
  thumbnail: string;
  category: string;
  ago?: string;
  isLive?: boolean;
  playsCount?: number;
}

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

function norm(s: string): string {
  return (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function isBlocked(text: string): boolean {
  const n = norm(text);
  return BLOCKED_TERMS.some((b) => n.includes(b));
}

function isStarStableVideo(title: string, author: string): boolean {
  const n = norm(`${title} ${author}`);
  return SSO_TERMS.some((term) => n.includes(term));
}

function scorePortuguese(title: string, author: string): number {
  const raw = `${title} ${author}`;
  const n = norm(raw);
  let score = 0;
  if (PT_ACCENT_REGEX.test(title)) score += 4;
  if (PT_ACCENT_REGEX.test(author)) score += 2;
  if (/\b(pt-?br|brasil|br|portugues)\b/.test(n)) score += 5;
  for (const w of PT_WORDS) {
    if (n.includes(w)) score += 2;
  }
  for (const w of EN_ONLY_WORDS) {
    if (n.includes(w)) score -= 2.5;
  }
  return score;
}

function isEnglishQuery(query: string): boolean {
  const raw = query || '';
  const n = norm(raw);
  if (PT_ACCENT_REGEX.test(raw)) return false;

  let ptHits = 0;
  let enHits = 0;
  for (const w of PT_WORDS) {
    if (n.includes(w)) ptHits++;
  }
  for (const w of EN_ONLY_WORDS) {
    if (n.includes(w.trim())) enHits++;
  }
  if (ptHits > 0) return false;
  return enHits >= 1;
}

function parseDurationToSeconds(label: string): number {
  if (!label) return 240;
  const parts = label.split(':').map((p) => parseInt(p, 10));
  if (parts.some((n) => isNaN(n))) return 240;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 240;
}

function parseAgoRank(ago?: string): number {
  const n = norm(ago || '');
  if (!n) return 999999;
  const numMatch = n.match(/(\d+)/);
  const value = numMatch ? parseInt(numMatch[1], 10) : 1;
  if (n.includes('min') || n.includes('seg') || n.includes('sec')) return value;
  if (n.includes('hour') || n.includes('hora') || /\bh\b/.test(n)) return value * 60;
  if (n.includes('day') || n.includes('dia')) return value * 60 * 24;
  if (n.includes('week') || n.includes('semana')) return value * 60 * 24 * 7;
  if (n.includes('month') || n.includes('mes')) return value * 60 * 24 * 30;
  if (n.includes('year') || n.includes('ano')) return value * 60 * 24 * 365;
  return 999999;
}

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function dedupeVideos(videos: VideoItem[]): VideoItem[] {
  const seen = new Set<string>();
  const out: VideoItem[] = [];
  for (const v of videos) {
    if (!v.id || seen.has(v.id)) continue;
    seen.add(v.id);
    out.push(v);
  }
  return out;
}

interface RawYTVideo {
  videoId: string;
  title: string;
  author: string;
  duration: number;
  durationFormatted: string;
  thumbnail: string;
  ago: string;
  isLive: boolean;
  playsCount?: number;
}

function parseViewCount(viewText?: string): number | undefined {
  if (!viewText) return undefined;
  const digits = viewText.replace(/[^\d]/g, '');
  const num = parseInt(digits, 10);
  return Number.isFinite(num) && num > 0 ? num : undefined;
}

function extractVideoRenderer(vr: any): RawYTVideo | null {
  if (!vr || !vr.videoId) return null;
  const title = (vr.title?.runs || []).map((r: any) => r.text).join('').trim();
  if (!title) return null;
  const author = vr.ownerText?.runs?.[0]?.text || 'Canal SSO';
  const lengthStr = vr.lengthText?.simpleText || '';
  const ago = vr.publishedTimeText?.simpleText || '';
  const hasLiveBadge = Array.isArray(vr.badges)
    ? vr.badges.some((b: any) => {
        const mbr = b?.metadataBadgeRenderer;
        const label = String(mbr?.label || '');
        return mbr?.style === 'BADGE_STYLE_TYPE_LIVE_NOW' || /\b(live|ao vivo)\b/i.test(label);
      })
    : false;
  const hasLiveOverlay = Array.isArray(vr.thumbnailOverlays)
    ? vr.thumbnailOverlays.some(
        (o: any) => o?.thumbnailOverlayTimeStatusRenderer?.style === 'LIVE'
      )
    : false;
  const isLive = hasLiveBadge || hasLiveOverlay;
  if (!lengthStr && !isLive) return null;

  const viewText =
    vr.viewCountText?.simpleText ||
    (vr.viewCountText?.runs || []).map((r: any) => r.text).join('') ||
    '';

  return {
    videoId: vr.videoId,
    title,
    author,
    duration: isLive ? 0 : parseDurationToSeconds(lengthStr),
    durationFormatted: isLive ? 'AO VIVO' : lengthStr,
    thumbnail: `https://i.ytimg.com/vi/${vr.videoId}/hqdefault.jpg`,
    ago,
    isLive,
    playsCount: parseViewCount(viewText),
  };
}

/**
 * Direct localized YouTube search using pt-BR/BR headers so YouTube returns
 * real Portuguese Star Stable Online videos without English auto-translation.
 */
async function fetchYouTubeDirect(
  query: string,
  lang: 'pt' | 'en' = 'pt',
  timeoutMs = 7500,
  extraSp?: string
): Promise<RawYTVideo[]> {
  const hl = lang === 'pt' ? 'pt-BR' : 'en';
  const gl = lang === 'pt' ? 'BR' : 'US';
  const acceptLang = lang === 'pt' ? 'pt-BR,pt;q=0.9' : 'en-US,en;q=0.9';
  const spParam = extraSp ? `&sp=${extraSp}` : '';
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(
    query
  )}${spParam}&hl=${hl}&gl=${gl}&persist_hl=1&persist_gl=1`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'Accept-Language': acceptLang,
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Cookie: `PREF=hl=${hl}&gl=${gl}`,
      },
    });
    if (!res.ok) return [];
    const html = await res.text();
    const match =
      html.match(/var ytInitialData = (\{.*?\});<\/script>/s) ||
      html.match(/window\["ytInitialData"\]\s*=\s*(\{.*?\});/s);
    if (!match) return [];
    const data = JSON.parse(match[1]);
    const contents =
      data.contents?.twoColumnSearchResultsRenderer?.primaryContents
        ?.sectionListRenderer?.contents || [];

    const videos: RawYTVideo[] = [];
    for (const sec of contents) {
      const items = sec.itemSectionRenderer?.contents || [];
      for (const item of items) {
        const parsed = extractVideoRenderer(item.videoRenderer);
        if (parsed) videos.push(parsed);
      }
    }
    return videos;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

interface YouTubeSearchPage {
  videos: RawYTVideo[];
  continuationToken: string | null;
  apiKey: string | null;
  clientVersion: string;
}

function findContinuationToken(node: any): string | null {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (let i = node.length - 1; i >= 0; i--) {
      const found = findContinuationToken(node[i]);
      if (found) return found;
    }
    return null;
  }
  const directToken =
    node?.continuationItemRenderer?.continuationEndpoint?.continuationCommand?.token;
  if (typeof directToken === 'string' && directToken.length > 0) {
    return directToken;
  }
  for (const key of Object.keys(node)) {
    if (key === 'contents' || key === 'continuationItems' || key === 'onResponseReceivedCommands' || key === 'appendContinuationItemsAction') {
      const found = findContinuationToken(node[key]);
      if (found) return found;
    }
  }
  return null;
}

async function fetchYouTubeSearchPage(
  query: string,
  lang: 'pt' | 'en' = 'pt',
  timeoutMs = 8000
): Promise<YouTubeSearchPage> {
  const hl = lang === 'pt' ? 'pt-BR' : 'en';
  const gl = lang === 'pt' ? 'BR' : 'US';
  const acceptLang = lang === 'pt' ? 'pt-BR,pt;q=0.9' : 'en-US,en;q=0.9';
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(
    query
  )}&hl=${hl}&gl=${gl}&persist_hl=1&persist_gl=1`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'Accept-Language': acceptLang,
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Cookie: `PREF=hl=${hl}&gl=${gl}`,
      },
    });
    if (!res.ok) {
      return { videos: [], continuationToken: null, apiKey: null, clientVersion: '2.20241201.00.00' };
    }
    const html = await res.text();
    const apiKeyMatch = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/);
    const verMatch = html.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/);
    const match =
      html.match(/var ytInitialData = (\{.*?\});<\/script>/s) ||
      html.match(/window\["ytInitialData"\]\s*=\s*(\{.*?\});/s);
    if (!match) {
      return {
        videos: [],
        continuationToken: null,
        apiKey: apiKeyMatch?.[1] || null,
        clientVersion: verMatch?.[1] || '2.20241201.00.00',
      };
    }

    const data = JSON.parse(match[1]);
    const contents =
      data.contents?.twoColumnSearchResultsRenderer?.primaryContents
        ?.sectionListRenderer?.contents || [];

    const videos: RawYTVideo[] = [];
    for (const sec of contents) {
      const items = sec.itemSectionRenderer?.contents || [];
      for (const item of items) {
        const parsed = extractVideoRenderer(item.videoRenderer);
        if (parsed) videos.push(parsed);
      }
    }

    return {
      videos,
      continuationToken: findContinuationToken(contents),
      apiKey: apiKeyMatch?.[1] || null,
      clientVersion: verMatch?.[1] || '2.20241201.00.00',
    };
  } catch {
    return { videos: [], continuationToken: null, apiKey: null, clientVersion: '2.20241201.00.00' };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchYouTubeContinuation(
  continuationToken: string,
  apiKey: string,
  clientVersion: string,
  lang: 'pt' | 'en' = 'pt',
  timeoutMs = 8000
): Promise<{ videos: RawYTVideo[]; nextToken: string | null; ok: boolean }> {
  const hl = lang === 'pt' ? 'pt-BR' : 'en';
  const gl = lang === 'pt' ? 'BR' : 'US';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(`https://www.youtube.com/youtubei/v1/search?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'Accept-Language': lang === 'pt' ? 'pt-BR,pt;q=0.9' : 'en-US,en;q=0.9',
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      },
      body: JSON.stringify({
        context: {
          client: {
            clientName: 'WEB',
            clientVersion,
            hl,
            gl,
          },
        },
        continuation: continuationToken,
      }),
    });

    if (!res.ok) {
      return { videos: [], nextToken: null, ok: false };
    }

    const data = await res.json();
    const commands = Array.isArray(data?.onResponseReceivedCommands)
      ? data.onResponseReceivedCommands
      : [];

    const videos: RawYTVideo[] = [];
    let nextToken: string | null = null;

    for (const cmd of commands) {
      const cItems = cmd?.appendContinuationItemsAction?.continuationItems || [];
      for (const cItem of cItems) {
        const inner = cItem?.itemSectionRenderer?.contents || [];
        for (const item of inner) {
          const parsed = extractVideoRenderer(item?.videoRenderer);
          if (parsed) videos.push(parsed);
        }
        const tok =
          cItem?.continuationItemRenderer?.continuationEndpoint?.continuationCommand?.token;
        if (typeof tok === 'string' && tok.length > 0) {
          nextToken = tok;
        }
      }
    }

    return { videos, nextToken, ok: true };
  } catch {
    return { videos: [], nextToken: null, ok: false };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchYouTubeChannelInfo(
  channelName: string,
  timeoutMs = 7500
): Promise<{
  channel: { id: string; name: string; avatar: string; subscribers: string };
  videos: VideoItem[];
}> {
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(
    channelName
  )}&hl=pt-BR&gl=BR&persist_hl=1&persist_gl=1`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let foundChannel: { id: string; name: string; avatar: string; subscribers: string } | null = null;
  const rawVideos: RawYTVideo[] = [];

  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'Accept-Language': 'pt-BR,pt;q=0.9',
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Cookie: 'PREF=hl=pt-BR&gl=BR',
      },
    });
    if (res.ok) {
      const html = await res.text();
      const match = html.match(/var ytInitialData = (\{.*?\});<\/script>/);
      if (match) {
        const data = JSON.parse(match[1]);
        const contents =
          data.contents?.twoColumnSearchResultsRenderer?.primaryContents
            ?.sectionListRenderer?.contents || [];
        const keyNorm = norm(channelName);

        for (const sec of contents) {
          const items = sec.itemSectionRenderer?.contents || [];
          for (const item of items) {
            const cr = item.channelRenderer;
            if (cr && !foundChannel) {
              const name = cr.title?.simpleText || channelName;
              const nameNorm = norm(name);
              const thumbUrl = cr.thumbnail?.thumbnails?.slice(-1)?.[0]?.url || '';
              const avatar = thumbUrl.startsWith('//') ? `https:${thumbUrl}` : thumbUrl;
              const subs =
                cr.videoCountText?.simpleText ||
                cr.subscriberCountText?.simpleText ||
                'Criador do YouTube';
              if (nameNorm.includes(keyNorm) || keyNorm.includes(nameNorm) || !foundChannel) {
                foundChannel = {
                  id: cr.channelId || name,
                  name,
                  avatar,
                  subscribers: subs,
                };
              }
            }
            const vr = extractVideoRenderer(item.videoRenderer);
            if (vr && !isBlocked(`${vr.title} ${vr.author}`)) {
              rawVideos.push(vr);
            }
          }
        }
      }
    }
  } catch {
    // fallback handled below
  } finally {
    clearTimeout(timer);
  }

  const keyNorm = norm(channelName);
  const exactVideos = rawVideos.filter((v) => {
    const an = norm(v.author);
    return an && (an.includes(keyNorm) || keyNorm.includes(an));
  });
  const selected = (exactVideos.length >= 3 ? exactVideos : rawVideos).slice(0, 20);
  const mapped: VideoItem[] = dedupeVideos(
    selected.map((v) => ({
      id: v.videoId,
      title: v.title,
      artist: v.author || foundChannel?.name || channelName,
      duration: v.duration,
      durationFormatted: v.durationFormatted,
      thumbnail: v.thumbnail,
      category: 'Canal',
      ago: v.ago,
      isLive: v.isLive,
      playsCount: v.playsCount,
    }))
  );

  return {
    channel: foundChannel || {
      id: channelName,
      name: mapped[0]?.artist || channelName,
      avatar: mapped[0]?.thumbnail || '',
      subscribers: 'Criador do YouTube',
    },
    videos: mapped,
  };
}

async function searchYouTubeLocalized(
  query: string,
  lang: 'pt' | 'en' = 'pt',
  timeoutMs = 7500
): Promise<RawYTVideo[]> {
  const direct = await fetchYouTubeDirect(query, lang, timeoutMs);
  if (direct.length > 0) return direct;

  // Fallback to yt-search only if direct HTML scrape fails
  try {
    const res = await new Promise<{ videos: VideoSearchResult[] }>((resolve) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve({ videos: [] });
        }
      }, timeoutMs);
      ytSearch({ query, hl: lang === 'pt' ? 'pt' : 'en', gl: lang === 'pt' ? 'BR' : 'US' })
        .then((r) => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            resolve({ videos: r?.videos || [] });
          }
        })
        .catch(() => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            resolve({ videos: [] });
          }
        });
    });

    return (res.videos || []).map((v) => ({
      videoId: v.videoId,
      title: v.title,
      author: v.author?.name || 'Canal SSO',
      duration: v.seconds || 240,
      durationFormatted: v.timestamp || '04:00',
      thumbnail: v.thumbnail || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
      ago: v.ago || '',
      isLive: false,
    }));
  } catch {
    return [];
  }
}

const SSO_SECTIONS: { key: string; title: string; queries: string[]; preferPt: boolean }[] = [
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

function mapSearchVideos(
  rawVideos: RawYTVideo[],
  category: string,
  preferPortuguese: boolean,
  requireSso = true
): VideoItem[] {
  const filtered = rawVideos.filter((v) => {
    if (!v.videoId || !v.title) return false;
    if (isBlocked(`${v.title} ${v.author}`)) return false;
    if (requireSso && !isStarStableVideo(v.title, v.author)) return false;
    return true;
  });

  if (preferPortuguese) {
    const scored = filtered.map((v) => ({
      video: v,
      score: scorePortuguese(v.title, v.author),
    }));

    // Strongly keep Portuguese SSO videos first
    const ptVideos = scored.filter((item) => item.score >= 1).sort((a, b) => b.score - a.score);
    const neutral = scored.filter((item) => item.score === 0);
    const others = scored.filter((item) => item.score < 0).sort((a, b) => b.score - a.score);

    const combined =
      ptVideos.length >= 6
        ? ptVideos
        : ptVideos.length + neutral.length >= 6
          ? [...ptVideos, ...neutral]
          : [...ptVideos, ...neutral, ...others];

    return dedupeVideos(
      combined.map(({ video: v }) => ({
        id: v.videoId,
        title: v.title,
        artist: v.author || 'Canal SSO',
        duration: v.duration,
        durationFormatted: v.durationFormatted,
        thumbnail: v.thumbnail,
        category,
        ago: v.ago,
        isLive: v.isLive,
        playsCount: v.playsCount,
      }))
    );
  }

  return dedupeVideos(
    filtered.map((v) => ({
      id: v.videoId,
      title: v.title,
      artist: v.author || 'Canal SSO',
      duration: v.duration,
      durationFormatted: v.durationFormatted,
      thumbnail: v.thumbnail,
      category,
      ago: v.ago,
      isLive: v.isLive,
      playsCount: v.playsCount,
    }))
  );
}

let cachedPool: { key: string; title: string; videos: VideoItem[] }[] | null = null;
const sectionPoolCache = new Map<string, VideoItem[]>();
let lastCacheTime = 0;
let warmingPromise: Promise<{ key: string; title: string; videos: VideoItem[] }[]> | null = null;
const CACHE_TTL_MS = 10 * 60 * 1000;
const CHANNEL_CACHE_TTL_MS = 10 * 60 * 1000;
const channelLatestCache = new Map<string, { video: VideoItem | null; timestamp: number }>();

async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let nextIndex = 0;

  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const idx = nextIndex++;
      if (idx >= items.length) break;
      results[idx] = await worker(items[idx], idx);
    }
  });

  await Promise.all(workers);
  return results;
}

async function fetchSectionVideos(sec: (typeof SSO_SECTIONS)[number]): Promise<VideoItem[]> {
  const shuffledQueries = shuffleArray(sec.queries);
  const lang: 'pt' | 'en' = sec.preferPt ? 'pt' : 'en';

  // First query (1 request per section initially to avoid YouTube rate-limiting bursts)
  let raw = await searchYouTubeLocalized(shuffledQueries[0], lang, 8000);
  let poolVideos = mapSearchVideos(raw, sec.title, sec.preferPt, true);

  // If fewer than 10 videos, run a second distinct query for this section
  if (poolVideos.length < 10 && shuffledQueries[1]) {
    const secondRaw = await searchYouTubeLocalized(shuffledQueries[1], lang, 8000);
    poolVideos = dedupeVideos([
      ...poolVideos,
      ...mapSearchVideos(secondRaw, sec.title, sec.preferPt, true),
    ]);
  }

  // If still fewer than 6 videos, broaden with the third query or topic-based PT SSO search
  if (poolVideos.length < 6) {
    const fallbackQuery =
      shuffledQueries[2] || `star stable online ${sec.title.split('&')[0].trim()}`;
    const extraRaw = await searchYouTubeLocalized(fallbackQuery, 'pt', 8000);
    poolVideos = dedupeVideos([
      ...poolVideos,
      ...mapSearchVideos(extraRaw, sec.title, sec.preferPt, true),
    ]);
  }

  // Final relaxed check (still Star Stable Online + blocked-terms filtered) if strict language filter yielded too few
  if (poolVideos.length < 6) {
    const relaxedRaw = await searchYouTubeLocalized(
      `star stable ${sec.title.split('&')[0].trim()}`,
      'pt',
      7500
    );
    poolVideos = dedupeVideos([
      ...poolVideos,
      ...mapSearchVideos(relaxedRaw, sec.title, false, true),
    ]);
  }

  return poolVideos.slice(0, 24);
}

async function fetchHomePool(): Promise<{ key: string; title: string; videos: VideoItem[] }[]> {
  if (warmingPromise) return warmingPromise;

  warmingPromise = (async () => {
    try {
      // Controlled concurrency (4 at a time) prevents YouTube from dropping/throttling requests
      const fetched = await runWithConcurrency(SSO_SECTIONS, 4, async (sec) => {
        const freshVideos = await fetchSectionVideos(sec);
        const previousVideos = sectionPoolCache.get(sec.key) || [];

        let merged: VideoItem[];
        if (freshVideos.length >= 6) {
          merged = dedupeVideos([...freshVideos, ...previousVideos]).slice(0, 28);
        } else if (freshVideos.length > 0) {
          merged = dedupeVideos([...freshVideos, ...previousVideos]).slice(0, 28);
        } else {
          merged = previousVideos;
        }

        if (merged.length > 0) {
          sectionPoolCache.set(sec.key, merged);
        }

        return { key: sec.key, title: sec.title, videos: merged };
      });

      // Build a shared Portuguese SSO fallback pool from all sections that succeeded
      const globalFallbackPool = dedupeVideos(fetched.flatMap((s) => s.videos));

      // Guarantee NO section is ever empty if we have at least some real SSO videos
      const finalized = fetched.map((sec) => {
        if (sec.videos.length >= 4 || globalFallbackPool.length === 0) {
          return sec;
        }
        const topicFill = shuffleArray(globalFallbackPool)
          .filter((v) => !sec.videos.some((existing) => existing.id === v.id))
          .slice(0, Math.max(0, 12 - sec.videos.length))
          .map((v) => ({ ...v, category: sec.title }));

        const filled = dedupeVideos([...sec.videos, ...topicFill]);
        if (filled.length > 0) {
          sectionPoolCache.set(sec.key, filled);
        }
        return { ...sec, videos: filled };
      });

      const populatedCount = finalized.filter((s) => s.videos.length > 0).length;
      if (populatedCount > 0) {
        cachedPool = finalized;
        // Only mark cache as fully fresh when every section has healthy results
        lastCacheTime = populatedCount === SSO_SECTIONS.length ? Date.now() : Date.now() - CACHE_TTL_MS + 30_000;
      }

      return finalized;
    } finally {
      warmingPromise = null;
    }
  })();

  return warmingPromise;
}

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json());

app.get('/api/home-sections', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  try {
    const now = Date.now();
    const forceRefresh = req.query.refresh === '1';

    let pool = cachedPool;
    const isFresh =
      pool &&
      pool.length === SSO_SECTIONS.length &&
      pool.every((s) => s.videos.length >= 4) &&
      now - lastCacheTime < CACHE_TTL_MS;

    if (!pool || pool.some((s) => s.videos.length === 0)) {
      pool = await fetchHomePool();
    } else if (forceRefresh || !isFresh) {
      fetchHomePool().catch(() => {});
    }

    const shuffled = pool
      .map((sec) => {
        const cached = sectionPoolCache.get(sec.key) || [];
        const source = sec.videos.length > 0 ? sec.videos : cached;
        return {
          key: sec.key,
          title: sec.title,
          videos: shuffleArray(source).slice(0, 12),
        };
      })
      .filter((sec) => sec.videos.length > 0);

    res.json({ sections: shuffled });
  } catch {
    const fallback = SSO_SECTIONS.map((sec) => ({
      key: sec.key,
      title: sec.title,
      videos: shuffleArray(sectionPoolCache.get(sec.key) || []).slice(0, 12),
    })).filter((sec) => sec.videos.length > 0);
    res.json({ sections: fallback });
  }
});

app.get('/api/channel-latest', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  try {
    const channel = String(req.query.channel || '').trim();
    if (!channel || isBlocked(channel)) {
      return res.json({ video: null });
    }

    const key = norm(channel);
    const cached = channelLatestCache.get(key);
    if (cached && Date.now() - cached.timestamp < CHANNEL_CACHE_TTL_MS) {
      return res.json({ video: cached.video });
    }

    const raw = await searchYouTubeLocalized(`${channel} star stable online`, 'pt', 7000);
    const candidates = raw.filter(
      (v) => v.videoId && !isBlocked(`${v.title} ${v.author}`) && isStarStableVideo(v.title, v.author)
    );

    const exactChannel = candidates.filter((v) => {
      const authorNorm = norm(v.author);
      return authorNorm && (authorNorm.includes(key) || key.includes(authorNorm));
    });

    const source = exactChannel.length > 0 ? exactChannel : candidates;
    source.sort((a, b) => parseAgoRank(a.ago) - parseAgoRank(b.ago));

    const best = source[0];
    const video: VideoItem | null = best
      ? {
          id: best.videoId,
          title: best.title,
          artist: best.author || channel,
          duration: best.duration,
          durationFormatted: best.durationFormatted,
          thumbnail: best.thumbnail,
          category: 'Recente',
          ago: best.ago,
        }
      : null;

    channelLatestCache.set(key, { video, timestamp: Date.now() });
    res.json({ video });
  } catch {
    res.json({ video: null });
  }
});

const SEARCH_PAGE_SIZE = 12;
const SEARCH_SESSION_TTL_MS = 15 * 60 * 1000;

interface SearchSession {
  q: string;
  ytQuery: string;
  lang: 'pt' | 'en';
  preferPt: boolean;
  apiKey: string | null;
  clientVersion: string;
  continuationToken: string | null;
  buffer: VideoItem[];
  seenIds: Set<string>;
  exhausted: boolean;
  updatedAt: number;
}

const searchSessions = new Map<string, SearchSession>();

function pruneSearchSessions() {
  const now = Date.now();
  for (const [id, session] of searchSessions.entries()) {
    if (now - session.updatedAt > SEARCH_SESSION_TTL_MS) {
      searchSessions.delete(id);
    }
  }
  if (searchSessions.size > 200) {
    const oldest = Array.from(searchSessions.entries()).sort((a, b) => a[1].updatedAt - b[1].updatedAt);
    for (const [id] of oldest.slice(0, searchSessions.size - 150)) {
      searchSessions.delete(id);
    }
  }
}

function makeSessionId(): string {
  return `sp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

async function fillSearchSessionBuffer(session: SearchSession, targetCount: number): Promise<boolean> {
  // Fetch up to 2 continuation hops per request to keep scroll snappy while filtering duplicates/blocked
  let hops = 0;
  let hadError = false;

  while (session.buffer.length < targetCount && !session.exhausted && hops < 2) {
    if (!session.continuationToken || !session.apiKey) {
      session.exhausted = true;
      break;
    }
    hops++;
    const page = await fetchYouTubeContinuation(
      session.continuationToken,
      session.apiKey,
      session.clientVersion,
      session.lang,
      8000
    );

    if (!page.ok) {
      hadError = true;
      break;
    }

    const mapped = mapSearchVideos(page.videos, 'Pesquisa StarPlay', session.preferPt, true);
    let added = 0;
    for (const v of mapped) {
      if (!v.id || session.seenIds.has(v.id)) continue;
      session.seenIds.add(v.id);
      session.buffer.push(v);
      added++;
    }

    session.continuationToken = page.nextToken;
    if (!page.nextToken || (page.videos.length === 0 && added === 0)) {
      session.exhausted = true;
    }
  }

  return hadError;
}

app.get('/api/search', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  try {
    pruneSearchSessions();
    const q = String(req.query.q || '').trim();
    const token = String(req.query.token || '').trim();
    const pageSize = Math.min(20, Math.max(6, Number(req.query.limit) || SEARCH_PAGE_SIZE));

    if (!q || isBlocked(q)) {
      return res.json({ videos: [], nextToken: null, hasMore: false });
    }

    // Continuation page request
    if (token) {
      const session = searchSessions.get(token);
      if (!session || norm(session.q) !== norm(q)) {
        return res.status(410).json({ error: 'Sessão de busca expirada' });
      }
      session.updatedAt = Date.now();

      const hadError = await fillSearchSessionBuffer(session, pageSize);
      if (hadError && session.buffer.length === 0) {
        return res.status(502).json({ error: 'Falha ao carregar mais resultados' });
      }

      const videos = session.buffer.splice(0, pageSize);
      const hasMore = session.buffer.length > 0 || (!session.exhausted && Boolean(session.continuationToken && session.apiKey));

      return res.json({
        videos,
        nextToken: hasMore ? token : null,
        hasMore,
      });
    }

    // First page request
    const searchInEnglish = isEnglishQuery(q);
    const lang: 'pt' | 'en' = searchInEnglish ? 'en' : 'pt';
    const hasSsoTerm = SSO_TERMS.some((t) => norm(q).includes(t));
    const ytQuery = hasSsoTerm
      ? q
      : searchInEnglish
        ? `${q} star stable online`
        : `${q} star stable online brasil`;

    const firstPage = await fetchYouTubeSearchPage(ytQuery, lang, 8000);
    let mapped = mapSearchVideos(firstPage.videos, 'Pesquisa StarPlay', !searchInEnglish, true);

    if (!searchInEnglish && mapped.length < 6) {
      const broader = await searchYouTubeLocalized(
        hasSsoTerm ? `${q} pt br` : `${q} star stable`,
        'pt',
        6500
      );
      mapped = dedupeVideos([
        ...mapped,
        ...mapSearchVideos(broader, 'Pesquisa StarPlay', true, true),
      ]);
    }

    // Final fallback to yt-search only if direct scrape returned nothing
    if (mapped.length === 0) {
      const fallbackRaw = await searchYouTubeLocalized(ytQuery, lang, 7500);
      mapped = mapSearchVideos(fallbackRaw, 'Pesquisa StarPlay', !searchInEnglish, true);
    }

    const sessionId = makeSessionId();
    const seenIds = new Set<string>(mapped.map((v) => v.id));
    const session: SearchSession = {
      q,
      ytQuery,
      lang,
      preferPt: !searchInEnglish,
      apiKey: firstPage.apiKey,
      clientVersion: firstPage.clientVersion,
      continuationToken: firstPage.continuationToken,
      buffer: mapped,
      seenIds,
      exhausted: !firstPage.continuationToken || !firstPage.apiKey,
      updatedAt: Date.now(),
    };

    if (session.buffer.length < pageSize && !session.exhausted) {
      await fillSearchSessionBuffer(session, pageSize);
    }

    const videos = session.buffer.splice(0, pageSize);
    const hasMore = session.buffer.length > 0 || (!session.exhausted && Boolean(session.continuationToken && session.apiKey));

    if (hasMore) {
      searchSessions.set(sessionId, session);
    }

    return res.json({
      videos,
      nextToken: hasMore ? sessionId : null,
      hasMore,
    });
  } catch {
    res.status(500).json({ error: 'Falha na busca' });
  }
});

// Infinite scroll feed endpoint for Home "Para você" tab
const FOR_YOU_ROTATION_QUERIES = [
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

app.post('/api/for-you-more', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  try {
    const excludeArr: string[] = Array.isArray(req.body?.excludeIds)
      ? req.body.excludeIds.map((id: any) => String(id || '')).filter(Boolean)
      : [];
    const page = Math.max(0, Number(req.body?.page) || 0);
    const excludeSet = new Set<string>(excludeArr);

    if (page >= FOR_YOU_ROTATION_QUERIES.length) {
      return res.json({ videos: [], hasMore: false });
    }

    const query = FOR_YOU_ROTATION_QUERIES[page];
    const raw = await searchYouTubeLocalized(query, 'pt', 8000);
    const mapped = mapSearchVideos(raw, 'Para você', true, true)
      .filter((v) => v.id && !excludeSet.has(v.id));

    const videos = mapped.slice(0, SEARCH_PAGE_SIZE);
    const hasMore = page + 1 < FOR_YOU_ROTATION_QUERIES.length;

    return res.json({ videos, hasMore, nextPage: page + 1 });
  } catch {
    return res.status(502).json({ error: 'Falha ao carregar mais vídeos' });
  }
});

const channelPageCache = new Map<
  string,
  { channel: { id: string; name: string; avatar: string; subscribers: string }; videos: VideoItem[]; timestamp: number }
>();

app.get('/api/channel', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  try {
    const name = String(req.query.name || '').trim();
    if (!name || isBlocked(name)) {
      return res.json({ channel: null, videos: [] });
    }
    const key = norm(name);
    const cached = channelPageCache.get(key);
    if (cached && Date.now() - cached.timestamp < CHANNEL_CACHE_TTL_MS) {
      return res.json({ channel: cached.channel, videos: cached.videos });
    }

    const result = await fetchYouTubeChannelInfo(name, 7500);
    channelPageCache.set(key, { ...result, timestamp: Date.now() });
    res.json(result);
  } catch {
    res.json({ channel: null, videos: [] });
  }
});

// Real live Star Stable Online streams (returns empty array honestly if none are live)
app.get('/api/live', async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  try {
    const [ptRaw, globalRaw] = await Promise.all([
      fetchYouTubeDirect('star stable online ao vivo', 'pt', 7000, 'EgJAAQ%253D%253D'),
      fetchYouTubeDirect('star stable live', 'en', 7000, 'EgJAAQ%253D%253D'),
    ]);
    const liveOnly = [...ptRaw, ...globalRaw].filter(
      (v) => v.isLive && !isBlocked(`${v.title} ${v.author}`) && isStarStableVideo(v.title, v.author)
    );
    const videos: VideoItem[] = dedupeVideos(
      liveOnly.map((v) => ({
        id: v.videoId,
        title: v.title,
        artist: v.author || 'Canal SSO',
        duration: 0,
        durationFormatted: 'AO VIVO',
        thumbnail: v.thumbnail,
        category: 'Ao vivo',
        ago: v.ago,
        isLive: true,
        playsCount: v.playsCount,
      }))
    );
    res.json({ videos });
  } catch {
    res.json({ videos: [] });
  }
});

// Personalized "Dos seus canais" + "Para você" endpoint driven by followedChannels & history
app.post('/api/recommendations', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  try {
    const followedChannels: string[] = Array.isArray(req.body?.followedChannels)
      ? req.body.followedChannels.map((c: any) => String(c || '').trim()).filter(Boolean).slice(0, 6)
      : [];
    const channelCounts: Record<string, number> =
      req.body?.channelCounts && typeof req.body.channelCounts === 'object'
        ? req.body.channelCounts
        : {};

    const rankedTop = Object.entries(channelCounts)
      .sort((a, b) => Number(b[1]) - Number(a[1]))
      .map(([name]) => name)
      .filter((name) => name && !isBlocked(name));

    const targetChannels = Array.from(new Set([...followedChannels, ...rankedTop])).slice(0, 4);

    let fromChannels: VideoItem[] = [];
    if (targetChannels.length > 0) {
      const results = await Promise.all(
        targetChannels.map(async (ch) => {
          const raw = await searchYouTubeLocalized(`${ch} star stable online`, 'pt', 6500);
          return mapSearchVideos(raw, 'Dos seus canais', true, false).slice(0, 6);
        })
      );
      fromChannels = shuffleArray(dedupeVideos(results.flat())).slice(0, 16);
    }

    res.json({ fromChannels });
  } catch {
    res.json({ fromChannels: [] });
  }
});

async function start() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist/index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`StarPlay rodando na porta ${PORT}`);
    fetchHomePool().catch(() => {});
  });
}

start();
