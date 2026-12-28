import React, { useEffect, useState, useRef, useCallback } from 'react';
import {
  Play,
  Plus,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Flame,
  Trophy,
  BookOpen,
  Sparkle,
  Shirt,
  History,
  Users,
  Music2,
  Layers,
  Sliders,
  Compass,
  Radio,
  RotateCcw,
} from 'lucide-react';
import { Track, HomeSection } from '../types';
import { usePlayer } from '../context/PlayerContext';
import {
  HomeCollapsibleHeader,
  HomeFilter,
  useYouTubeHeaderVisibility,
} from '../components/navigation/HomeCollapsibleHeader';
import { ScrollToTopButton } from '../components/navigation/ScrollToTopButton';
import { VideoCardLarge, VideoCardLargeSkeleton } from '../components/VideoCardLarge';
import { SmartThumbnail } from '../components/common/SmartThumbnail';

const CATEGORY_ICONS: Record<string, React.ElementType> = {
  forYou: Compass,
  emAlta: Flame,
  campeonatos: Trophy,
  missoes: BookOpen,
  cavalos: Sparkle,
  eventos: Sparkles,
  looks: Shirt,
  nostalgia: History,
  clas: Users,
  horseMuseum: Layers,
  betterSso: Sliders,
  trilha: Music2,
};

const HOME_CACHE_KEY = 'starplay_home_cache_v2';

function readCachedHomeSections(): HomeSection[] {
  try {
    const raw = localStorage.getItem(HOME_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (s): s is HomeSection =>
        Boolean(s && typeof s.key === 'string' && Array.isArray(s.videos) && s.videos.length > 0)
    );
  } catch {
    return [];
  }
}

function mergeHomeSections(prev: HomeSection[], incoming: HomeSection[]): HomeSection[] {
  const prevByKey = new Map<string, HomeSection>();
  for (const s of prev) {
    if (s?.key && Array.isArray(s.videos) && s.videos.length > 0) {
      prevByKey.set(s.key, s);
    }
  }

  const merged: HomeSection[] = [];
  const seenKeys = new Set<string>();

  for (const sec of incoming) {
    if (!sec?.key) continue;
    seenKeys.add(sec.key);
    const validVideos = Array.isArray(sec.videos) ? sec.videos.filter((v) => Boolean(v?.id)) : [];
    if (validVideos.length > 0) {
      merged.push({ ...sec, videos: validVideos });
    } else if (prevByKey.has(sec.key)) {
      merged.push(prevByKey.get(sec.key)!);
    }
  }

  for (const [key, sec] of prevByKey.entries()) {
    if (!seenKeys.has(key)) {
      merged.push(sec);
    }
  }

  return merged.filter((s) => s.videos.length > 0);
}

function getChannelCounts(history: Track[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const item of history) {
    const artist = (item.artist || '').trim();
    if (!artist) continue;
    counts[artist] = (counts[artist] || 0) + 1;
  }
  return counts;
}

function getMostWatchedChannel(history: Track[]): string | null {
  const counts = getChannelCounts(history);
  let topArtist: string | null = null;
  let topCount = 0;
  for (const [artist, count] of Object.entries(counts)) {
    if (count > topCount) {
      topCount = count;
      topArtist = artist;
    }
  }
  return topArtist;
}

function buildEnrichedSections(
  rawSections: HomeSection[],
  history: Track[],
  favorites: Track[]
): HomeSection[] {
  const sections = rawSections.map((s) =>
    s.key === 'forYou' ? { ...s, title: 'Para você' } : { ...s }
  );

  const forYouIndex = sections.findIndex((s) => s.key === 'forYou');
  if (forYouIndex >= 0) {
    const baseVideos = sections[forYouIndex].videos || [];
    const seenIds = new Set<string>();
    const combined: Track[] = [];

    for (const item of [...history, ...favorites, ...baseVideos]) {
      if (!item?.id || seenIds.has(item.id)) continue;
      seenIds.add(item.id);
      combined.push(item);
      if (combined.length >= 12) break;
    }

    sections[forYouIndex] = {
      ...sections[forYouIndex],
      title: 'Para você',
      videos: combined,
    };
  }

  return sections;
}

interface HomeViewProps {
  active?: boolean;
}

export const HomeView: React.FC<HomeViewProps> = React.memo(({ active = true }) => {
  const {
    playTrack,
    addToQueue,
    currentTrack,
    isPlaying,
    history,
    favorites,
    followedChannels,
    currentAccent,
    settings,
    openChannelModal,
  } = usePlayer();

  const isLight = settings.theme === 'light';
  const headerVisible = useYouTubeHeaderVisibility(active);

  const [rawSections, setRawSections] = useState<HomeSection[]>(() => readCachedHomeSections());
  const hasInitialCacheRef = useRef<boolean>(rawSections.length > 0);
  const [loading, setLoading] = useState<boolean>(() => rawSections.length === 0);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [selectedFilter, setSelectedFilter] = useState<HomeFilter>('all');
  const [recentChannelVideo, setRecentChannelVideo] = useState<Track | null>(null);
  const recentChannelLoadedForRef = useRef<string | null>(null);
  const [fromChannelsVideos, setFromChannelsVideos] = useState<Track[]>([]);
  const [loadingFromChannels, setLoadingFromChannels] = useState<boolean>(false);
  const [liveVideos, setLiveVideos] = useState<Track[]>([]);
  const [loadingLive, setLoadingLive] = useState<boolean>(false);
  const [liveFetched, setLiveFetched] = useState<boolean>(false);

  // Infinite scroll state for "Para você" tab
  const [forYouExtra, setForYouExtra] = useState<Track[]>([]);
  const [forYouPage, setForYouPage] = useState<number>(0);
  const [forYouHasMore, setForYouHasMore] = useState<boolean>(true);
  const [forYouLoadingMore, setForYouLoadingMore] = useState<boolean>(false);
  const [forYouLoadError, setForYouLoadError] = useState<boolean>(false);
  const forYouSentinelRef = useRef<HTMLDivElement | null>(null);
  const forYouListRef = useRef<HTMLDivElement | null>(null);
  const forYouLoadingRef = useRef<boolean>(false);

  const sectionRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const retryTimerRef = useRef<number | null>(null);

  const loadSections = useCallback(async (forceRefresh = false, isRetry = false) => {
    if (forceRefresh) setIsRefreshing(true);
    try {
      const res = await fetch(
        `/api/home-sections?t=${Date.now()}${forceRefresh ? '&refresh=1' : ''}`,
        { cache: 'no-store' }
      );
      if (!res.ok) throw new Error('Falha');
      const data = await res.json();
      const incoming = Array.isArray(data.sections) ? (data.sections as HomeSection[]) : [];

      setRawSections((prev) => {
        const merged = mergeHomeSections(prev, incoming);
        if (merged.length > 0) {
          try {
            localStorage.setItem(HOME_CACHE_KEY, JSON.stringify(merged));
          } catch {}
        }
        return merged;
      });

      const populatedIncoming = incoming.filter((s) => Array.isArray(s.videos) && s.videos.length > 0).length;
      if (populatedIncoming < 8 && !isRetry) {
        if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = window.setTimeout(() => {
          void loadSections(true, true);
        }, 2500);
      }
    } catch (err) {
      console.error('Erro ao carregar seções:', err);
      if (!isRetry) {
        if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = window.setTimeout(() => {
          void loadSections(false, true);
        }, 2500);
      }
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
    };
  }, []);

  const loadFromChannels = useCallback(
    async (forceRefresh = false) => {
      const channelCounts = getChannelCounts(history);
      const followedNames = followedChannels.map((c) => c.name).filter(Boolean);
      if (followedNames.length === 0 && Object.keys(channelCounts).length === 0) {
        setFromChannelsVideos([]);
        return;
      }

      setLoadingFromChannels(true);
      try {
        const res = await fetch('/api/recommendations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          cache: 'no-store',
          body: JSON.stringify({
            followedChannels: followedNames,
            channelCounts,
            refresh: forceRefresh,
          }),
        });
        if (!res.ok) return;
        const data = await res.json();
        if (Array.isArray(data.fromChannels)) {
          setFromChannelsVideos(data.fromChannels);
        }
      } catch {
        // ignore network warning
      } finally {
        setLoadingFromChannels(false);
      }
    },
    [followedChannels, history]
  );

  const loadLiveVideos = useCallback(async () => {
    setLoadingLive(true);
    try {
      const res = await fetch(`/api/live?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) throw new Error('Falha');
      const data = await res.json();
      setLiveVideos(Array.isArray(data.videos) ? data.videos.filter((t: Track) => Boolean(t.isLive)) : []);
    } catch {
      setLiveVideos([]);
    } finally {
      setLoadingLive(false);
      setLiveFetched(true);
    }
  }, []);

  // Initial load ONLY when there is no saved cache yet
  useEffect(() => {
    if (!hasInitialCacheRef.current) {
      void loadSections(false);
    }
  }, [loadSections]);

  // Listen for manual refresh triggered ONLY by the Atualizar button
  useEffect(() => {
    const onRefresh = () => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      void loadSections(true);
      void loadFromChannels(true);
      if (selectedFilter === 'live') {
        void loadLiveVideos();
      }
      const ch = getMostWatchedChannel(history);
      if (ch) {
        recentChannelLoadedForRef.current = ch;
        void fetch(`/api/channel-latest?channel=${encodeURIComponent(ch)}`, { cache: 'no-store' })
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
            if (d?.video) setRecentChannelVideo(d.video);
          })
          .catch(() => {});
      }
    };
    const onScrollTopOnly = () => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    window.addEventListener('starplay-refresh-home', onRefresh);
    window.addEventListener('starplay-home-scroll-top', onScrollTopOnly);
    return () => {
      window.removeEventListener('starplay-refresh-home', onRefresh);
      window.removeEventListener('starplay-home-scroll-top', onScrollTopOnly);
    };
  }, [loadSections, loadFromChannels, loadLiveVideos, selectedFilter, history]);

  // Load "Dos seus canais" only when user explicitly selects the chip and list is empty
  const fromChannelsLoadedRef = useRef<boolean>(false);
  useEffect(() => {
    if (selectedFilter === 'fromChannels' && !fromChannelsLoadedRef.current) {
      fromChannelsLoadedRef.current = true;
      void loadFromChannels(false);
    }
  }, [selectedFilter, loadFromChannels]);

  // Load real live streams when user selects "Ao vivo"
  useEffect(() => {
    if (selectedFilter === 'live' && !liveFetched) {
      void loadLiveVideos();
    }
  }, [selectedFilter, liveFetched, loadLiveVideos]);

  // Fetch featured recent video ONLY once on first appearance (never auto-refresh when watching videos)
  const mostWatchedChannel = getMostWatchedChannel(history);
  useEffect(() => {
    let isMounted = true;
    if (!mostWatchedChannel) return;
    if (recentChannelLoadedForRef.current !== null) return;
    recentChannelLoadedForRef.current = mostWatchedChannel;

    async function loadChannelLatest() {
      try {
        const res = await fetch(
          `/api/channel-latest?channel=${encodeURIComponent(mostWatchedChannel!)}`,
          { cache: 'no-store' }
        );
        if (!res.ok) return;
        const data = await res.json();
        if (isMounted && data.video) {
          setRecentChannelVideo(data.video);
        }
      } catch {}
    }

    loadChannelLatest();
    return () => {
      isMounted = false;
    };
  }, [mostWatchedChannel]);

  const sections = buildEnrichedSections(rawSections, history, favorites);

  const scrollRow = (key: string, direction: 'left' | 'right') => {
    const el = sectionRefs.current[key];
    if (el) {
      const scrollAmount = direction === 'left' ? -380 : 380;
      el.scrollBy({ left: scrollAmount, behavior: 'smooth' });
    }
  };

  const fallbackFromHistory = mostWatchedChannel
    ? history.find((t) => (t.artist || '').trim() === mostWatchedChannel) || null
    : null;

  const featuredTrack: Track | null =
    recentChannelVideo ||
    fallbackFromHistory ||
    (sections.length > 0 && sections[0].videos.length > 0 ? sections[0].videos[0] : null);

  const handleManualRefresh = () => {
    window.dispatchEvent(new CustomEvent('starplay-refresh-home'));
  };

  const titleText = isLight ? 'text-slate-900' : 'text-white';
  const mutedText = isLight ? 'text-slate-500' : 'text-zinc-400';

  const renderVideoCard = (track: Track, list: Track[], keyPrefix: string, idx: number, wide = false) => {
    const isCurrent = currentTrack?.id === track.id;
    return (
      <div
        key={`${keyPrefix}-${track.id}-${idx}`}
        onClick={() => playTrack(track, list)}
        className={`group cursor-pointer transition-transform active:scale-[0.98] ${
          wide ? 'w-full' : 'shrink-0 w-60 sm:w-64'
        }`}
      >
        <div className="relative aspect-video w-full rounded-2xl overflow-hidden bg-zinc-900 border border-white/15 mb-2.5 shadow-lg">
          <SmartThumbnail
            src={track.thumbnail}
            highResSrc={track.highResThumbnail}
            videoId={track.id}
            alt={track.title}
            size={wide ? 'medium' : 'small'}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
          />

          <div
            className={`absolute bottom-2 right-2 backdrop-blur-sm text-white text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded-md ${
              track.isLive ? 'bg-rose-600 font-bold' : 'bg-black/80'
            }`}
          >
            {track.durationFormatted}
          </div>

          <div
            className={`absolute inset-0 bg-black/40 flex items-center justify-center transition-opacity ${
              isCurrent ? 'opacity-100 bg-black/60' : 'opacity-0 group-hover:opacity-100'
            }`}
          >
            <div
              className="w-11 h-11 rounded-full bg-white text-black flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform"
              style={{ backgroundColor: 'var(--accent)', color: '#ffffff' }}
            >
              {isCurrent && isPlaying ? (
                <div className="flex items-end gap-1 h-4">
                  <span className="w-1 bg-white h-4 animate-pulse" />
                  <span className="w-1 bg-white h-2 animate-pulse delay-75" />
                  <span className="w-1 bg-white h-3 animate-pulse delay-150" />
                </div>
              ) : (
                <Play className="w-5 h-5 fill-current ml-0.5" />
              )}
            </div>
          </div>
        </div>

        <h3
          className={`text-sm font-semibold tracking-tight line-clamp-2 leading-snug transition-colors ${
            isCurrent ? 'font-bold' : 'group-hover:opacity-80'
          }`}
          style={isCurrent ? { color: 'var(--accent)' } : undefined}
        >
          {track.title}
        </h3>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            openChannelModal(track.artist);
          }}
          className={`text-xs truncate mt-1 hover:underline text-left max-w-full ${mutedText}`}
        >
          {track.artist}
        </button>
      </div>
    );
  };

  const forYouSection = sections.find((s) => s.key === 'forYou');
  const forYouAllVideos = React.useMemo(() => {
    const base = forYouSection?.videos || [];
    const seen = new Set<string>();
    const combined: Track[] = [];
    for (const item of [...base, ...forYouExtra]) {
      if (!item?.id || seen.has(item.id)) continue;
      seen.add(item.id);
      combined.push(item);
    }
    return combined;
  }, [forYouSection, forYouExtra]);

  const loadMoreForYou = useCallback(async () => {
    if (!forYouHasMore || forYouLoadingRef.current) return;
    forYouLoadingRef.current = true;
    setForYouLoadingMore(true);
    setForYouLoadError(false);

    try {
      const excludeIds = forYouAllVideos.map((v) => v.id);
      const res = await fetch('/api/for-you-more', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({ page: forYouPage, excludeIds }),
      });
      if (!res.ok) throw new Error('Falha');
      const data = await res.json();
      const incoming: Track[] = Array.isArray(data.videos) ? data.videos : [];

      if (incoming.length > 0) {
        setForYouExtra((prev) => {
          const seen = new Set(prev.map((t) => t.id));
          const additions = incoming.filter((t) => t?.id && !seen.has(t.id));
          return additions.length > 0 ? [...prev, ...additions] : prev;
        });
      }
      setForYouPage((p) => (typeof data.nextPage === 'number' ? data.nextPage : p + 1));
      setForYouHasMore(Boolean(data.hasMore));
    } catch {
      setForYouLoadError(true);
    } finally {
      forYouLoadingRef.current = false;
      setForYouLoadingMore(false);
    }
  }, [forYouAllVideos, forYouHasMore, forYouPage]);

  useEffect(() => {
    if (!active || selectedFilter !== 'forYou' || !forYouHasMore || forYouLoadError) return;
    const node = forYouSentinelRef.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          void loadMoreForYou();
        }
      },
      { rootMargin: '280px' }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [active, selectedFilter, forYouHasMore, forYouLoadError, loadMoreForYou, forYouAllVideos.length]);

  return (
    <div className="pb-36 pt-[calc(8.75rem+env(safe-area-inset-top,0px))] w-full pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]">
      <HomeCollapsibleHeader
        active={active}
        visible={headerVisible}
        isLight={isLight}
        isRefreshing={isRefreshing}
        selectedFilter={selectedFilter}
        onSelectFilter={setSelectedFilter}
        onRefresh={handleManualRefresh}
        accentBgClass={currentAccent.bgClass}
        appName="Star Play"
        logo={
          <div className="w-8 h-8 rounded-xl overflow-hidden bg-black/60 border border-white/20 shadow-md shrink-0">
            <img
              src="/starplay_icon.png"
              alt="Star Play"
              loading="eager"
              decoding="sync"
              draggable={false}
              className="w-full h-full object-cover block"
            />
          </div>
        }
      />

      {/* ALL TAB */}
      {selectedFilter === 'all' && (
        <>
          {/* Hero Featured Card: Always labeled "Recente" */}
          {featuredTrack && (
            <section
              aria-label="Recente"
              className="relative rounded-3xl overflow-hidden mb-8 border border-white/20 bg-zinc-950 group shadow-2xl"
            >
              <div className="aspect-[16/10] w-full relative overflow-hidden">
                <SmartThumbnail
                  src={featuredTrack.thumbnail}
                  highResSrc={featuredTrack.highResThumbnail}
                  videoId={featuredTrack.id}
                  alt={featuredTrack.title}
                  size="large"
                  priority
                  className="w-full h-full object-cover group-hover:scale-102 transition-transform duration-700 brightness-[0.75]"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-transparent" />
                <div className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/35 to-transparent" />

                <div className="absolute bottom-4 left-4 right-4 max-w-xl">
                  <span className="text-[11px] font-semibold text-purple-400 tracking-wider uppercase mb-1 block">
                    Recente
                  </span>
                  <h2 className="text-lg sm:text-xl font-extrabold text-white tracking-tight leading-tight mb-3 line-clamp-2">
                    {featuredTrack.title}
                  </h2>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => playTrack(featuredTrack, sections[0]?.videos || [featuredTrack])}
                      className="liquid-glass-btn-active flex items-center gap-2 px-5 py-2.5 font-semibold text-xs rounded-full !text-white !bg-white/25 !border-white/40"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      <span>Reproduzir</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => addToQueue(featuredTrack)}
                      className="liquid-glass-btn flex items-center gap-1.5 px-4 py-2.5 font-medium text-xs rounded-full !text-white !bg-white/12 !border-white/25"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Fila</span>
                    </button>
                  </div>
                </div>
              </div>
            </section>
          )}

          {loading && (
            <div className="space-y-8 animate-pulse">
              {[1, 2, 3].map((n) => (
                <div key={n} className="space-y-3">
                  <div className="h-5 w-44 bg-zinc-900/60 rounded-lg" />
                  <div className="flex gap-4 overflow-hidden">
                    {[1, 2].map((c) => (
                      <div key={c} className="w-60 h-40 bg-zinc-900/60 rounded-2xl shrink-0" />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-9">
            {/* Followed / Watched Channels row when available */}
            {fromChannelsVideos.length > 0 && (
              <section className="relative">
                <div className="flex items-center justify-between mb-3.5">
                  <div className="flex items-center gap-2">
                    <Radio className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                    <h2 className={`text-lg font-bold tracking-tight ${titleText}`}>
                      Dos seus canais
                    </h2>
                  </div>
                </div>
                <div className="flex items-start gap-4 overflow-x-auto no-scrollbar scroll-smooth pb-2">
                  {fromChannelsVideos.slice(0, 12).map((track, idx) =>
                    renderVideoCard(track, fromChannelsVideos, 'from-ch', idx)
                  )}
                </div>
              </section>
            )}

            {sections
              .filter((sec) => Array.isArray(sec.videos) && sec.videos.length > 0)
              .map((sec) => {
              const Icon = CATEGORY_ICONS[sec.key] || Music2;
              return (
                <section key={sec.key} className="relative">
                  <div className="flex items-center justify-between mb-3.5">
                    <div className="flex items-center gap-2">
                      <Icon className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                      <h2 className={`text-lg font-bold tracking-tight ${titleText}`}>
                        {sec.title}
                      </h2>
                    </div>

                    <div className="hidden sm:flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => scrollRow(sec.key, 'left')}
                        aria-label="Rolar para esquerda"
                        className="liquid-glass-btn w-8 h-8 rounded-full flex items-center justify-center"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => scrollRow(sec.key, 'right')}
                        aria-label="Rolar para direita"
                        className="liquid-glass-btn w-8 h-8 rounded-full flex items-center justify-center"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div
                    ref={(el) => {
                      sectionRefs.current[sec.key] = el;
                    }}
                    className="flex items-start gap-4 overflow-x-auto no-scrollbar scroll-smooth pb-2"
                  >
                    {sec.videos.map((track, idx) =>
                      renderVideoCard(track, sec.videos, sec.key, idx)
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        </>
      )}

      {/* PARA VOCÊ TAB */}
      {selectedFilter === 'forYou' && (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <Compass className="w-4 h-4" style={{ color: 'var(--accent)' }} />
            <h2 className={`text-lg font-bold tracking-tight ${titleText}`}>Para você</h2>
          </div>
          {forYouAllVideos.length > 0 ? (
            <div ref={forYouListRef} className="space-y-5">
              {forYouAllVideos.map((track) => (
                <VideoCardLarge
                  key={track.id}
                  track={track}
                  isCurrent={currentTrack?.id === track.id}
                  isPlaying={isPlaying}
                  isLight={isLight}
                  onPlay={() => playTrack(track, forYouAllVideos)}
                  onChannelClick={() => openChannelModal(track.artist)}
                />
              ))}

              {forYouLoadingMore && (
                <div className="space-y-5 pt-1">
                  {[1, 2].map((n) => (
                    <VideoCardLargeSkeleton key={`fy-sk-${n}`} isLight={isLight} />
                  ))}
                </div>
              )}

              {forYouLoadError && (
                <div className="flex justify-center pt-2 pb-1">
                  <button
                    type="button"
                    onClick={() => void loadMoreForYou()}
                    className="liquid-glass-btn inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Tentar de novo</span>
                  </button>
                </div>
              )}

              {forYouHasMore && !forYouLoadError && (
                <div ref={forYouSentinelRef} className="h-4 w-full" aria-hidden="true" />
              )}
            </div>
          ) : (
            <div className="space-y-5">
              {[1, 2, 3].map((n) => (
                <VideoCardLargeSkeleton key={n} isLight={isLight} />
              ))}
            </div>
          )}
        </div>
      )}

      {/* DOS SEUS CANAIS TAB */}
      {selectedFilter === 'fromChannels' && (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <Radio className="w-4 h-4" style={{ color: 'var(--accent)' }} />
            <h2 className={`text-lg font-bold tracking-tight ${titleText}`}>Dos seus canais</h2>
          </div>

          {loadingFromChannels ? (
            <div className="py-14 flex flex-col items-center justify-center gap-3">
              <div className={`w-8 h-8 border-2 border-t-transparent rounded-full animate-spin ${currentAccent.borderClass}`} />
            </div>
          ) : fromChannelsVideos.length > 0 ? (
            <div className="space-y-5">
              {fromChannelsVideos.map((track, idx) =>
                renderVideoCard(track, fromChannelsVideos, 'fch-tab', idx, true)
              )}
            </div>
          ) : (
            <div className="text-center py-14 glass-panel rounded-3xl p-6 space-y-2">
              <Radio className={`w-9 h-9 mx-auto ${mutedText}`} />
              <p className={`text-sm font-semibold ${titleText}`}>Nenhum canal seguido ainda</p>
            </div>
          )}
        </div>
      )}

      {/* AO VIVO TAB (real live streams only) */}
      {selectedFilter === 'live' && (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
            <h2 className={`text-lg font-bold tracking-tight ${titleText}`}>Ao vivo</h2>
          </div>

          {loadingLive ? (
            <div className="py-14 flex flex-col items-center justify-center gap-3">
              <div className={`w-8 h-8 border-2 border-t-transparent rounded-full animate-spin ${currentAccent.borderClass}`} />
            </div>
          ) : liveVideos.length > 0 ? (
            <div className="space-y-5">
              {liveVideos.map((track, idx) =>
                renderVideoCard(track, liveVideos, 'live-tab', idx, true)
              )}
            </div>
          ) : (
            <div className="text-center py-14 glass-panel rounded-3xl p-6 space-y-2">
              <Radio className={`w-9 h-9 mx-auto ${mutedText}`} />
              <p className={`text-sm font-semibold ${titleText}`}>Nenhuma transmissão ao vivo agora</p>
            </div>
          )}
        </div>
      )}

      <ScrollToTopButton
        enabled={active && selectedFilter === 'forYou' && forYouAllVideos.length >= 4}
        hasMiniPlayer={Boolean(currentTrack)}
        listRef={forYouListRef}
        itemCount={forYouAllVideos.length}
      />
    </div>
  );
});
