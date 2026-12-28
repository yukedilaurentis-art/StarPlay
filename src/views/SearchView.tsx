import React, { useState, useRef, useMemo, useEffect, useCallback } from 'react';
import { usePlayer } from '../context/PlayerContext';
import { Track } from '../types';
import { AddToPlaylistModal } from '../components/modals/AddToPlaylistModal';
import { VoiceSearchModal } from '../components/modals/VoiceSearchModal';
import { FixedScreenHeader } from '../components/navigation/FixedScreenHeader';
import { ScrollToTopButton } from '../components/navigation/ScrollToTopButton';
import { VideoCardLarge, VideoCardLargeSkeleton } from '../components/VideoCardLarge';
import {
  Search,
  X,
  Mic,
  Send,
  Plus,
  ListMusic,
  Clock,
  RotateCcw,
} from 'lucide-react';

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: any) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

function getSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

const STOP_WORDS = new Set([
  'para', 'como', 'mais', 'sobre', 'entre', 'depois', 'antes', 'muito', 'muita',
  'esse', 'essa', 'isso', 'este', 'esta', 'isto', 'aqui', 'onde', 'quando',
  'porque', 'porquê', 'quem', 'qual', 'quais', 'todo', 'toda', 'todos', 'todas',
  'pode', 'fazer', 'feito', 'video', 'vídeo', 'canal', 'oficial', 'official',
  'audio', 'áudio', 'full', 'part', 'parte', 'episodio', 'episódio', 'cortes',
  'corte', 'live', 'lives', 'shorts', 'short', 'feat', 'with', 'from', 'that',
  'this', 'your', 'just', 'like', 'into', 'than', 'them', 'they', 'have', 'will',
  'music', 'musica', 'música', 'musicas', 'músicas', 'playlist', 'playlists',
  'youtube', 'novo', 'nova', 'novos', 'novas', 'hoje', 'melhor', 'melhores',
  'guia', 'completo', 'completa', 'clip', 'clipe', 'lyric', 'lyrics', 'hd', '4k',
]);

function extractKeywords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !STOP_WORDS.has(w) && !/^\d+$/.test(w));
}

function capitalizeWord(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

const SSO_FALLBACK_SUGGESTIONS = [
  'Campeonato Valedale',
  'Cavalos novos SSO',
  'Missões Soul Riders',
  'Looks Star Stable',
  'Trilha de Moorland',
  'Nostalgia Starshine',
];

const SEARCH_PAGE_SIZE = 12;

interface SearchPageResponse {
  videos: Track[];
  nextToken: string | null;
  hasMore: boolean;
}

async function fetchSearchPage(query: string, token?: string | null): Promise<SearchPageResponse> {
  const params = new URLSearchParams({
    q: query,
    limit: String(SEARCH_PAGE_SIZE),
  });
  if (token) params.set('token', token);
  const res = await fetch(`/api/search?${params.toString()}`, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const data = await res.json();
  return {
    videos: Array.isArray(data.videos) ? data.videos : [],
    nextToken: typeof data.nextToken === 'string' && data.nextToken ? data.nextToken : null,
    hasMore: Boolean(data.hasMore),
  };
}

interface SearchViewProps {
  active?: boolean;
}

export const SearchView: React.FC<SearchViewProps> = React.memo(({ active = true }) => {
  const {
    searchQuery,
    setSearchQuery,
    recentSearches,
    addRecentSearch,
    removeRecentSearch,
    clearRecentSearches,
    playTrack,
    addToQueue,
    currentAccent,
    settings,
    currentTrack,
    isPlaying,
    openChannelModal,
    playlists,
    history,
    favorites,
    followedChannels,
  } = usePlayer();

  const isLight = settings.theme === 'light';
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [isVoiceListening, setIsVoiceListening] = useState<boolean>(false);
  const [voiceLiveText, setVoiceLiveText] = useState<string>('');
  const [voiceError, setVoiceError] = useState<string>('');
  const [modalPlaylistTrack, setModalPlaylistTrack] = useState<Track | null>(null);
  const speechSupported = useMemo(() => Boolean(getSpeechRecognitionCtor()), []);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const voiceCancelledRef = useRef<boolean>(false);
  const voiceFinalRef = useRef<string>('');
  const voiceLatestRef = useRef<string>('');

  const [submittedQuery, setSubmittedQuery] = useState<string>('');
  const [hasSearched, setHasSearched] = useState<boolean>(false);
  const [searchResults, setSearchResults] = useState<Track[]>([]);
  const [nextToken, setNextToken] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState<boolean>(false);
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  const [searchError, setSearchError] = useState<boolean>(false);
  const [loadMoreError, setLoadMoreError] = useState<boolean>(false);

  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const resultsListRef = useRef<HTMLDivElement | null>(null);
  const loadingMoreRef = useRef<boolean>(false);
  const requestIdRef = useRef<number>(0);

  useEffect(() => {
    return () => {
      voiceCancelledRef.current = true;
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore cleanup error
      }
      recognitionRef.current = null;
    };
  }, []);

  // Sugestões dinâmicas baseadas em histórico, playlists, favoritas e canais seguidos
  const quickSuggestions = useMemo(() => {
    const scores = new Map<string, { label: string; score: number }>();

    const boost = (rawLabel: string, weight: number) => {
      const label = rawLabel.trim();
      if (!label || label.length < 3 || label.length > 34) return;
      const key = label.toLowerCase();
      if (STOP_WORDS.has(key)) return;
      const existing = scores.get(key);
      if (existing) {
        existing.score += weight;
      } else {
        scores.set(key, { label, score: weight });
      }
    };

    const ignoreCategory = (cat?: string) => {
      if (!cat) return true;
      const c = cat.toLowerCase().trim();
      return (
        !c ||
        c === 'youtube' ||
        c === 'youtube video' ||
        c === 'pesquisa starplay' ||
        c === 'música' ||
        c === 'musica' ||
        c === 'geral'
      );
    };

    history.slice(0, 30).forEach((track, idx) => {
      const recencyWeight = Math.max(1, 5 - Math.floor(idx / 6));
      if (track.artist && track.artist !== 'Canal SSO' && track.artist !== 'Canal do YouTube') {
        boost(track.artist, recencyWeight * 1.6);
      }
      if (!ignoreCategory(track.category)) {
        boost(track.category, recencyWeight * 1.2);
      }
      extractKeywords(track.title).slice(0, 3).forEach((kw) => {
        boost(capitalizeWord(kw), recencyWeight * 0.9);
      });
    });

    playlists.forEach((pl) => {
      const plTitle = pl.title || pl.name || '';
      if (plTitle.length >= 3 && plTitle.length <= 28) {
        boost(plTitle, 3.2);
      }
      pl.tracks.slice(0, 20).forEach((track) => {
        if (track.artist && track.artist !== 'Canal SSO' && track.artist !== 'Canal do YouTube') {
          boost(track.artist, 2.2);
        }
        if (!ignoreCategory(track.category)) {
          boost(track.category, 1.5);
        }
        extractKeywords(track.title).slice(0, 2).forEach((kw) => {
          boost(capitalizeWord(kw), 1.1);
        });
      });
    });

    favorites.slice(0, 15).forEach((track) => {
      if (track.artist && track.artist !== 'Canal SSO' && track.artist !== 'Canal do YouTube') {
        boost(track.artist, 1.8);
      }
      extractKeywords(track.title).slice(0, 2).forEach((kw) => {
        boost(capitalizeWord(kw), 0.8);
      });
    });

    followedChannels.slice(0, 10).forEach((ch) => {
      if (ch.name) boost(ch.name, 2.0);
    });

    const ranked = Array.from(scores.values())
      .sort((a, b) => b.score - a.score)
      .map((entry) => entry.label);

    const unique: string[] = [];
    const seen = new Set<string>();
    for (const label of ranked) {
      const k = label.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      unique.push(label);
      if (unique.length >= 8) break;
    }

    if (unique.length >= 4) return unique;

    for (const f of SSO_FALLBACK_SUGGESTIONS) {
      const k = f.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        unique.push(f);
      }
      if (unique.length >= 6) break;
    }

    return unique;
  }, [playlists, history, favorites, followedChannels]);

  const resetSearchState = useCallback(() => {
    requestIdRef.current++;
    loadingMoreRef.current = false;
    setSubmittedQuery('');
    setHasSearched(false);
    setSearchResults([]);
    setNextToken(null);
    setHasMore(false);
    setIsSearching(false);
    setIsLoadingMore(false);
    setSearchError(false);
    setLoadMoreError(false);
  }, []);

  const executeSearch = useCallback(
    async (rawQuery: string) => {
      const cleaned = rawQuery.trim();
      if (!cleaned) {
        resetSearchState();
        return;
      }

      const reqId = ++requestIdRef.current;
      loadingMoreRef.current = false;

      setSearchQuery(cleaned);
      setSubmittedQuery(cleaned);
      setHasSearched(true);
      setSearchResults([]);
      setNextToken(null);
      setHasMore(false);
      setIsSearching(true);
      setIsLoadingMore(false);
      setSearchError(false);
      setLoadMoreError(false);
      addRecentSearch(cleaned);
      inputRef.current?.blur();
      window.scrollTo({ top: 0, behavior: 'auto' });

      try {
        const page = await fetchSearchPage(cleaned);
        if (requestIdRef.current !== reqId) return;

        const seen = new Set<string>();
        const deduped = page.videos.filter((t) => {
          if (!t?.id || seen.has(t.id)) return false;
          seen.add(t.id);
          return true;
        });

        setSearchResults(deduped);
        setNextToken(page.nextToken);
        setHasMore(page.hasMore && Boolean(page.nextToken));
      } catch (err) {
        if (requestIdRef.current !== reqId) return;
        console.error('Search error:', err);
        setSearchResults([]);
        setNextToken(null);
        setHasMore(false);
        setSearchError(true);
      } finally {
        if (requestIdRef.current === reqId) {
          setIsSearching(false);
        }
      }
    },
    [addRecentSearch, resetSearchState, setSearchQuery]
  );

  const loadMoreResults = useCallback(async () => {
    if (!submittedQuery || !nextToken || !hasMore || loadingMoreRef.current || isSearching) {
      return;
    }

    const reqId = requestIdRef.current;
    loadingMoreRef.current = true;
    setIsLoadingMore(true);
    setLoadMoreError(false);

    try {
      const page = await fetchSearchPage(submittedQuery, nextToken);
      if (requestIdRef.current !== reqId) return;

      setSearchResults((prev) => {
        const seen = new Set(prev.map((t) => t.id));
        const additions = page.videos.filter((t) => t?.id && !seen.has(t.id));
        return additions.length > 0 ? [...prev, ...additions] : prev;
      });
      setNextToken(page.nextToken);
      setHasMore(page.hasMore && Boolean(page.nextToken));
    } catch {
      if (requestIdRef.current !== reqId) return;
      setLoadMoreError(true);
    } finally {
      if (requestIdRef.current === reqId) {
        loadingMoreRef.current = false;
        setIsLoadingMore(false);
      }
    }
  }, [submittedQuery, nextToken, hasMore, isSearching]);

  const handleInputChange = (value: string) => {
    setSearchQuery(value);
    if (!value.trim()) {
      resetSearchState();
    }
  };

  const handleClearSearch = () => {
    setSearchQuery('');
    resetSearchState();
    inputRef.current?.focus();
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void executeSearch(searchQuery);
  };

  const handleSuggestionClick = (q: string) => {
    void executeSearch(q);
  };

  const stopVoiceSearch = () => {
    voiceCancelledRef.current = true;
    setIsVoiceListening(false);
    setVoiceLiveText('');
    try {
      recognitionRef.current?.abort();
    } catch {
      // ignore abort error
    }
    recognitionRef.current = null;
  };

  const handleVoiceToggle = () => {
    setVoiceError('');

    if (isVoiceListening && recognitionRef.current) {
      stopVoiceSearch();
      return;
    }

    const SpeechRecognitionCtor = getSpeechRecognitionCtor();
    if (!SpeechRecognitionCtor) {
      setVoiceError('Seu navegador não suporta busca por voz.');
      return;
    }

    voiceCancelledRef.current = false;
    voiceFinalRef.current = '';
    voiceLatestRef.current = '';
    setVoiceLiveText('');

    const rec = new SpeechRecognitionCtor();
    rec.lang = 'pt-BR';
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;

    rec.onstart = () => {
      setIsVoiceListening(true);
      setVoiceError('');
    };

    rec.onresult = (event: any) => {
      let finalChunk = '';
      let interimChunk = '';
      const results = event?.results;
      if (results) {
        for (let i = 0; i < results.length; i++) {
          const trecho = results[i]?.[0]?.transcript || '';
          if (results[i]?.isFinal) {
            finalChunk += trecho;
          } else {
            interimChunk += trecho;
          }
        }
      }
      const combined = `${finalChunk}${interimChunk}`.trim();
      voiceFinalRef.current = finalChunk.trim();
      voiceLatestRef.current = combined;
      if (combined) {
        setVoiceLiveText(combined);
        setSearchQuery(combined);
      }
    };

    rec.onerror = (event: { error?: string }) => {
      const errCode = event?.error || '';
      if (errCode === 'aborted' && voiceCancelledRef.current) return;
      if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
        setVoiceError('Permita o microfone nas configurações do navegador pra usar a busca por voz.');
      } else if (errCode === 'no-speech') {
        setVoiceError('Não ouvi nada, tenta de novo.');
      } else if (errCode === 'audio-capture') {
        setVoiceError('Microfone não encontrado.');
      } else if (errCode && errCode !== 'aborted') {
        setVoiceError('Não foi possível usar a busca por voz agora.');
      }
      voiceCancelledRef.current = true;
      setIsVoiceListening(false);
      setVoiceLiveText('');
    };

    rec.onend = () => {
      recognitionRef.current = null;
      setIsVoiceListening(false);
      setVoiceLiveText('');
      if (voiceCancelledRef.current) return;
      const texto = (voiceFinalRef.current || voiceLatestRef.current).trim();
      if (texto) {
        void executeSearch(texto);
      }
    };

    recognitionRef.current = rec;
    try {
      rec.start();
    } catch {
      recognitionRef.current = null;
      setIsVoiceListening(false);
      setVoiceError('Não foi possível iniciar o microfone.');
    }
  };

  const showResults = hasSearched && Boolean(submittedQuery);

  // IntersectionObserver no sentinela do fim da lista (padrão igual ao "Para você")
  useEffect(() => {
    if (!active || !showResults || isSearching || !hasMore || loadMoreError) return;
    const node = loadMoreRef.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          void loadMoreResults();
        }
      },
      { rootMargin: '280px' }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [active, showResults, isSearching, hasMore, loadMoreError, loadMoreResults, searchResults.length]);

  const titleText = isLight ? 'text-slate-900' : 'text-white';
  const mutedText = isLight ? 'text-slate-500' : 'text-zinc-400';
  const cardHover = isLight ? 'hover:border-slate-900/20' : 'hover:border-white/25';

  return (
    <div className="pb-36 pt-[calc(5.25rem+env(safe-area-inset-top,0px))] w-full pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] space-y-5 select-none">
      <FixedScreenHeader title="Pesquisar" isLight={isLight} active={active} />

      <form onSubmit={handleSearchSubmit} className="space-y-1.5">
        <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl glass-panel focus-within:ring-2 focus-within:ring-violet-500 transition-shadow">
          <Search className={`w-5 h-5 shrink-0 pointer-events-none ${mutedText}`} />
          <input
            ref={inputRef}
            type="text"
            placeholder="Buscar vídeos, músicas ou link..."
            value={searchQuery}
            onChange={(e) => handleInputChange(e.target.value)}
            className={`flex-1 min-w-0 bg-transparent py-1 text-base focus:outline-none ${
              isLight
                ? 'text-slate-900 placeholder-slate-400'
                : 'text-white placeholder-zinc-500'
            }`}
          />
          <div className="flex items-center gap-1 shrink-0">
            {searchQuery && (
              <button
                type="button"
                onClick={handleClearSearch}
                className={`p-1.5 rounded-full ${mutedText} ${isLight ? 'hover:text-slate-900' : 'hover:text-white'}`}
                aria-label="Limpar busca"
              >
                <X className="w-4 h-4" />
              </button>
            )}
            {speechSupported && (
              <button
                type="button"
                onClick={handleVoiceToggle}
                className={`p-2 rounded-full transition-transform ${
                  isVoiceListening
                    ? 'bg-rose-500 text-white animate-pulse shadow-md'
                    : 'liquid-glass-btn'
                }`}
                title={isVoiceListening ? 'Parar escuta' : 'Pesquisa por voz'}
                aria-label={isVoiceListening ? 'Parar escuta' : 'Pesquisa por voz'}
              >
                <Mic className="w-4 h-4" />
              </button>
            )}
            <button
              type="submit"
              disabled={!searchQuery.trim()}
              className="liquid-glass-btn-active p-2 rounded-full disabled:opacity-40"
              title="Buscar"
              aria-label="Buscar"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
        </div>
        {isVoiceListening && (
          <p className="text-[11px] font-semibold px-1 text-rose-500 animate-pulse">
            Ouvindo... pode falar
          </p>
        )}
        {!isVoiceListening && voiceError && (
          <p className="text-[11px] px-1 text-rose-500">{voiceError}</p>
        )}
      </form>

      {!showResults && (
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          {quickSuggestions.map((item) => (
            <button
              key={`sug-${item}`}
              type="button"
              onClick={() => handleSuggestionClick(item)}
              className="liquid-glass-btn px-3.5 py-2 rounded-full text-xs font-semibold whitespace-nowrap"
            >
              {item}
            </button>
          ))}
        </div>
      )}

      {!showResults && recentSearches.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className={`text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 ${mutedText}`}>
              <Clock className="w-3.5 h-3.5" />
              Recentes
            </span>
            <button
              type="button"
              onClick={clearRecentSearches}
              className={`text-xs font-semibold hover:text-rose-500 ${mutedText}`}
            >
              Limpar
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            {recentSearches.map((q) => (
              <div
                key={q}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl glass-panel text-xs font-medium transition-colors ${
                  isLight ? 'text-slate-700' : 'text-zinc-200'
                } ${cardHover}`}
              >
                <span onClick={() => handleSuggestionClick(q)} className="cursor-pointer">
                  {q}
                </span>
                <button
                  type="button"
                  onClick={() => removeRecentSearch(q)}
                  className={`p-0.5 rounded ${mutedText} ${isLight ? 'hover:text-slate-900' : 'hover:text-white'}`}
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {showResults ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <span className={`text-xs font-bold uppercase tracking-wider ${mutedText}`}>
              Resultados
            </span>
            {isSearching && (
              <span className={`text-xs font-mono animate-pulse ${currentAccent.textClass}`}>
                Pesquisando...
              </span>
            )}
          </div>

          {isSearching ? (
            <div className="space-y-5">
              {[1, 2, 3, 4].map((n) => (
                <VideoCardLargeSkeleton key={n} isLight={isLight} />
              ))}
            </div>
          ) : searchResults.length > 0 ? (
            <div ref={resultsListRef} className="space-y-5">
              {searchResults.map((track) => (
                <VideoCardLarge
                  key={track.id}
                  track={track}
                  isCurrent={currentTrack?.id === track.id}
                  isPlaying={isPlaying}
                  isLight={isLight}
                  onPlay={() => playTrack(track, searchResults)}
                  onChannelClick={() => openChannelModal(track.artist)}
                  actions={
                    <>
                      <button
                        type="button"
                        onClick={() => addToQueue(track)}
                        title="Adicionar à fila"
                        aria-label="Adicionar à fila"
                        className="liquid-glass-btn w-9 h-9 rounded-full flex items-center justify-center"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setModalPlaylistTrack(track)}
                        title="Adicionar à playlist"
                        aria-label="Adicionar à playlist"
                        className="liquid-glass-btn w-9 h-9 rounded-full flex items-center justify-center"
                      >
                        <ListMusic className="w-4 h-4" />
                      </button>
                    </>
                  }
                />
              ))}

              {/* Esqueletos no fim enquanto a próxima página carrega */}
              {isLoadingMore && (
                <div className="space-y-5 pt-1">
                  {[1, 2].map((n) => (
                    <VideoCardLargeSkeleton key={`more-${n}`} isLight={isLight} />
                  ))}
                </div>
              )}

              {/* Botão discreto para tentar novamente sem perder resultados já carregados */}
              {loadMoreError && (
                <div className="flex justify-center pt-2 pb-1">
                  <button
                    type="button"
                    onClick={() => void loadMoreResults()}
                    className="liquid-glass-btn inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Tentar de novo</span>
                  </button>
                </div>
              )}

              {/* Sentinela invisível do IntersectionObserver */}
              {hasMore && !loadMoreError && (
                <div ref={loadMoreRef} className="h-4 w-full" aria-hidden="true" />
              )}
            </div>
          ) : searchError ? (
            <div className="text-center py-12 space-y-3 glass-panel rounded-3xl p-6">
              <Search className={`w-9 h-9 mx-auto ${mutedText}`} />
              <p className={`text-sm font-semibold ${titleText}`}>Não foi possível buscar agora</p>
              <button
                type="button"
                onClick={() => void executeSearch(submittedQuery)}
                className="liquid-glass-btn-active inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Tentar de novo</span>
              </button>
            </div>
          ) : (
            <div className="text-center py-12 space-y-2 glass-panel rounded-3xl p-6">
              <Search className={`w-9 h-9 mx-auto ${mutedText}`} />
              <p className={`text-sm font-semibold ${titleText}`}>Nenhum resultado</p>
            </div>
          )}
        </div>
      ) : recentSearches.length === 0 ? (
        <div className="text-center py-12 space-y-2 glass-panel rounded-3xl p-6">
          <Search className={`w-9 h-9 mx-auto ${mutedText}`} />
          <p className={`text-sm font-semibold ${titleText}`}>Pesquisar</p>
        </div>
      ) : null}

      <ScrollToTopButton
        enabled={active && showResults && searchResults.length >= 4}
        hasMiniPlayer={Boolean(currentTrack)}
        listRef={resultsListRef}
        itemCount={searchResults.length}
      />

      <VoiceSearchModal
        isOpen={isVoiceListening}
        liveText={voiceLiveText}
        onStop={stopVoiceSearch}
      />
      <AddToPlaylistModal
        track={modalPlaylistTrack}
        isOpen={!!modalPlaylistTrack}
        onClose={() => setModalPlaylistTrack(null)}
      />
    </div>
  );
});
