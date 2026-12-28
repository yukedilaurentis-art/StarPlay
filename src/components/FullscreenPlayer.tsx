import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  ChevronLeft,
  ChevronUp,
  ChevronDown,
  MoreHorizontal,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  RotateCcw,
  RotateCw,
  Heart,
  Moon,
  Clock,
  ListMusic,
  Tv,
  Headphones,
  X,
  BatteryCharging,
  PictureInPicture2,
  Share2,
  Download,
  FolderPlus,
  Check,
  Loader2,
} from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { PlaybackRate, Track } from '../types';
import { SmartThumbnail, prefetchThumbnails } from './common/SmartThumbnail';
import { QueueDrawer } from './player/QueueDrawer';
import { SleepTimerModal } from './modals/SleepTimerModal';
import { AddToPlaylistModal } from './modals/AddToPlaylistModal';
import { ShareModal } from './modals/ShareModal';
import { extractYouTubeId } from '../utils/youtube';

const SAVEFROM_URL = 'https://pt1.savefrom.net/1-how-to-download-youtube-video-10Yu.html';

function formatTime(seconds: number): string {
  if (isNaN(seconds) || seconds < 0) return '00:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

export const FullscreenPlayer: React.FC = () => {
  const {
    currentTrack,
    isPlaying,
    currentTime,
    duration,
    playbackRate,
    mode,
    isAmoledSaver,
    isFullscreenOpen,
    sleepTimerRemaining,
    queue,
    settings,
    playTrack,
    togglePlay,
    seekTo,
    nextTrack,
    prevTrack,
    setPlaybackRate,
    setMode,
    toggleAmoledSaver,
    setIsFullscreenOpen,
    toggleFavorite,
    isFavorite,
  } = usePlayer();

  const isLight = settings.theme === 'light';
  const isAmoledPro = settings.theme === 'amoled';

  const [showQueueDrawer, setShowQueueDrawer] = useState<boolean>(false);
  const [showSleepModal, setShowSleepModal] = useState<boolean>(false);
  const [showSpeedModal, setShowSpeedModal] = useState<boolean>(false);
  const [showPlaylistModal, setShowPlaylistModal] = useState<boolean>(false);
  const [showShareModal, setShowShareModal] = useState<boolean>(false);
  const [showMoreMenu, setShowMoreMenu] = useState<boolean>(false);
  const [localClock, setLocalClock] = useState<string>('');
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Related infinite horizontal suggestions
  const [showRelated, setShowRelated] = useState<boolean>(false);
  const [relatedTracks, setRelatedTracks] = useState<Track[]>([]);
  const [relatedToken, setRelatedToken] = useState<string | null>(null);
  const [relatedHasMore, setRelatedHasMore] = useState<boolean>(false);
  const [relatedLoading, setRelatedLoading] = useState<boolean>(false);
  const [relatedLoadingMore, setRelatedLoadingMore] = useState<boolean>(false);
  const relatedScrollRef = useRef<HTMLDivElement | null>(null);
  const relatedRequestIdRef = useRef<number>(0);
  const relatedLoadingRef = useRef<boolean>(false);
  const lastRelatedTrackIdRef = useRef<string | null>(null);

  // Smooth open/close transition & zero-re-render drag-down to minimize
  const [shouldRender, setShouldRender] = useState<boolean>(false);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const dragYRef = useRef<number>(0);
  const dragStartYRef = useRef<number>(0);
  const dragStartXRef = useRef<number>(0);
  const dragStartTimeRef = useRef<number>(0);
  const dragLockedRef = useRef<'none' | 'vertical' | 'ignore'>('none');
  const activeGestureRef = useRef<'pointer' | 'touch' | null>(null);
  const frameRafRef = useRef<number | null>(null);
  const releaseTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
      toastTimerRef.current = null;
    }, 2400);
  }, []);

  useEffect(() => {
    const onExternalToast = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      if (typeof detail === 'string' && detail) showToast(detail);
    };
    window.addEventListener('starplay-toast', onExternalToast);
    return () => {
      window.removeEventListener('starplay-toast', onExternalToast);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, [showToast]);

  const emitPlayerSync = useCallback(() => {
    window.dispatchEvent(new CustomEvent('starplay-player-sync'));
  }, []);

  const measureUnscaledStageRect = useCallback(() => {
    const stage = stageRef.current || document.getElementById('starplay-media-stage');
    const scroller = scrollContainerRef.current;
    if (!stage || !scroller) return null;
    let left = 0;
    let top = 0;
    let el: HTMLElement | null = stage;
    while (el && el !== scroller) {
      left += el.offsetLeft;
      top += el.offsetTop;
      el = el.offsetParent as HTMLElement | null;
    }
    top -= scroller.scrollTop;
    left -= scroller.scrollLeft;
    return { left, top, width: stage.offsetWidth, height: stage.offsetHeight };
  }, []);

  // Synchronously paint sheet, backdrop, and single video shell in the same frame
  const applySheetTransform = useCallback(
    (ty: number, scale: number, sheetOpacity: number, radiusPx: number, backdropOpacity: number) => {
      const sheet = scrollContainerRef.current;
      const backdrop = backdropRef.current;
      const ytShell = document.getElementById('starplay-yt-shell');

      if (sheet) {
        sheet.style.transform = `translate3d(0px, ${ty}px, 0px) scale(${scale})`;
        sheet.style.opacity = String(sheetOpacity);
        sheet.style.borderRadius = radiusPx > 0 ? `${radiusPx}px` : '0px';
      }

      if (backdrop) {
        backdrop.style.opacity = String(backdropOpacity);
      }

      if (ytShell && mode === 'video' && !isAmoledSaver) {
        let baseLeft = parseFloat(ytShell.dataset.baseLeft || 'NaN');
        let baseTop = parseFloat(ytShell.dataset.baseTop || 'NaN');
        if (Number.isNaN(baseLeft) || Number.isNaN(baseTop)) {
          const rect = measureUnscaledStageRect();
          if (rect && rect.width > 0 && rect.height > 0) {
            baseLeft = rect.left;
            baseTop = rect.top;
            ytShell.dataset.baseLeft = String(baseLeft);
            ytShell.dataset.baseTop = String(baseTop);
            ytShell.dataset.baseWidth = String(rect.width);
            ytShell.dataset.baseHeight = String(rect.height);
            ytShell.style.position = 'fixed';
            ytShell.style.left = `${baseLeft}px`;
            ytShell.style.top = `${baseTop}px`;
            ytShell.style.width = `${rect.width}px`;
            ytShell.style.height = `${rect.height}px`;
            ytShell.style.borderRadius = '1.5rem';
            ytShell.style.overflow = 'hidden';
            ytShell.style.zIndex = '55';
            ytShell.style.visibility = 'visible';
          }
        }
        if (!Number.isNaN(baseLeft) && !Number.isNaN(baseTop)) {
          const originX = window.innerWidth / 2;
          const originY = 0;
          const dx = (originX - baseLeft) * (1 - scale);
          const dy = (originY - baseTop) * (1 - scale) + ty;
          ytShell.style.transformOrigin = '0 0';
          ytShell.style.transform = `translate3d(${dx}px, ${dy}px, 0px) scale(${scale})`;
          ytShell.style.opacity = String(sheetOpacity);
        }
      }
    },
    [measureUnscaledStageRect, mode, isAmoledSaver]
  );

  const setAnimationState = useCallback(
    (state: 'idle' | 'arrastando' | 'soltando') => {
      const sheet = scrollContainerRef.current;
      const backdrop = backdropRef.current;
      const ytShell = document.getElementById('starplay-yt-shell');

      const toggle = (el: HTMLElement | null) => {
        if (!el) return;
        el.classList.remove('arrastando', 'soltando');
        if (state !== 'idle') el.classList.add(state);
      };

      toggle(sheet);
      toggle(backdrop);
      toggle(ytShell);
      if (ytShell) {
        if (state === 'idle' && isFullscreenOpen && mode === 'video' && !isAmoledSaver) {
          ytShell.style.pointerEvents = 'auto';
        } else {
          ytShell.style.pointerEvents = 'none';
        }
      }
    },
    [isFullscreenOpen, mode, isAmoledSaver]
  );

  const clearTimers = useCallback(() => {
    if (frameRafRef.current !== null) {
      cancelAnimationFrame(frameRafRef.current);
      frameRafRef.current = null;
    }
    if (releaseTimerRef.current !== null) {
      window.clearTimeout(releaseTimerRef.current);
      releaseTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearTimers();
  }, [clearTimers]);

  useEffect(() => {
    if (isFullscreenOpen && currentTrack) {
      clearTimers();
      setShouldRender(true);
      dragYRef.current = 0;
      dragLockedRef.current = 'none';
      activeGestureRef.current = null;

      const raf1 = requestAnimationFrame(() => {
        emitPlayerSync();
        setAnimationState('arrastando');
        applySheetTransform(44, 0.93, 0, 28, 0);

        frameRafRef.current = requestAnimationFrame(() => {
          setAnimationState('soltando');
          applySheetTransform(0, 1, 1, 0, 1);

          releaseTimerRef.current = window.setTimeout(() => {
            setAnimationState('idle');
            emitPlayerSync();
            releaseTimerRef.current = null;
          }, 330);
        });
      });

      return () => cancelAnimationFrame(raf1);
    } else if (shouldRender) {
      clearTimers();
      setShowQueueDrawer(false);
      setShowSleepModal(false);
      setShowSpeedModal(false);
      setShowPlaylistModal(false);
      setShowShareModal(false);
      setShowMoreMenu(false);

      setAnimationState('soltando');
      const exitY = Math.max(220, window.innerHeight * 0.42);
      applySheetTransform(exitY, 0.92, 0, 28, 0);

      releaseTimerRef.current = window.setTimeout(() => {
        setAnimationState('idle');
        setShouldRender(false);
        dragYRef.current = 0;
        releaseTimerRef.current = null;
      }, 330);
    }
  }, [isFullscreenOpen, Boolean(currentTrack)]);

  // Lock body scroll while fullscreen player is visible so background stays put
  useEffect(() => {
    if (!shouldRender || !isFullscreenOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [shouldRender, isFullscreenOpen]);

  // Clock for AMOLED battery saver screen
  useEffect(() => {
    if (!isAmoledSaver) return;
    const updateTime = () => {
      const d = new Date();
      setLocalClock(d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, [isAmoledSaver]);

  // Reset related list when track changes
  useEffect(() => {
    if (!currentTrack) return;
    if (lastRelatedTrackIdRef.current !== currentTrack.id) {
      lastRelatedTrackIdRef.current = currentTrack.id;
      relatedRequestIdRef.current += 1;
      relatedLoadingRef.current = false;
      setRelatedTracks([]);
      setRelatedToken(null);
      setRelatedHasMore(false);
      setRelatedLoading(false);
      setRelatedLoadingMore(false);
    }
  }, [currentTrack?.id]);

  const buildRelatedQuery = useCallback((track: Track) => {
    const artist = (track.artist || '').trim();
    const cleanTitle = (track.title || '').replace(/[()\[\]|]/g, ' ').trim();
    const titleWords = cleanTitle.split(/\s+/).slice(0, 4).join(' ');
    if (artist && !/youtube|canal sso/i.test(artist)) {
      return `${artist} ${titleWords}`.trim();
    }
    return titleWords || 'Star Stable Online';
  }, []);

  const fetchRelatedPage = useCallback(
    async (track: Track, token: string | null) => {
      if (relatedLoadingRef.current) return;
      relatedLoadingRef.current = true;
      const reqId = ++relatedRequestIdRef.current;
      if (token) setRelatedLoadingMore(true);
      else setRelatedLoading(true);

      try {
        const params = new URLSearchParams({
          q: buildRelatedQuery(track),
          limit: '18',
        });
        if (token) params.set('token', token);
        const res = await fetch(`/api/search?${params.toString()}`, { cache: 'no-store' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (relatedRequestIdRef.current !== reqId) return;

        const incoming: Track[] = Array.isArray(data.videos) ? data.videos : [];
        const filtered = incoming.filter((item) => item?.id && item.id !== track.id);

        setRelatedTracks((prev) => {
          const seen = new Set(prev.map((t) => t.id));
          const additions = filtered.filter((t) => !seen.has(t.id));
          if (additions.length > 0) prefetchThumbnails(additions, 'small');
          return token ? [...prev, ...additions] : additions;
        });

        const nextTok = typeof data.nextToken === 'string' && data.nextToken ? data.nextToken : null;
        setRelatedToken(nextTok);
        setRelatedHasMore(Boolean(data.hasMore) && Boolean(nextTok));
      } catch {
        if (relatedRequestIdRef.current === reqId) {
          setRelatedHasMore(false);
        }
      } finally {
        if (relatedRequestIdRef.current === reqId) {
          relatedLoadingRef.current = false;
          setRelatedLoading(false);
          setRelatedLoadingMore(false);
        }
      }
    },
    [buildRelatedQuery]
  );

  // Fetch initial related videos when expanded
  useEffect(() => {
    if (!showRelated || !currentTrack) return;
    if (relatedTracks.length === 0 && !relatedLoadingRef.current) {
      void fetchRelatedPage(currentTrack, null);
    }
    emitPlayerSync();
  }, [showRelated, currentTrack, relatedTracks.length, fetchRelatedPage, emitPlayerSync]);

  const handleRelatedScroll = () => {
    const el = relatedScrollRef.current;
    if (!el || !currentTrack || !relatedHasMore || !relatedToken || relatedLoadingRef.current) return;
    if (el.scrollLeft + el.clientWidth >= el.scrollWidth - 220) {
      void fetchRelatedPage(currentTrack, relatedToken);
    }
  };

  const canStartDrag = (target: EventTarget | null): boolean => {
    if (
      showQueueDrawer ||
      showSleepModal ||
      showSpeedModal ||
      showPlaylistModal ||
      showShareModal ||
      showMoreMenu
    ) {
      return false;
    }
    const scroller = scrollContainerRef.current;
    if (scroller && scroller.scrollTop > 2) return false;
    if (target instanceof HTMLElement) {
      if (target.closest('input, button, a, select, textarea, [data-no-drag="true"]')) {
        return false;
      }
    }
    return true;
  };

  const beginDrag = (
    kind: 'pointer' | 'touch',
    clientX: number,
    clientY: number,
    target: EventTarget | null
  ) => {
    if (activeGestureRef.current && activeGestureRef.current !== kind) return;
    if (!canStartDrag(target)) {
      dragLockedRef.current = 'ignore';
      return;
    }
    activeGestureRef.current = kind;
    dragStartYRef.current = clientY;
    dragStartXRef.current = clientX;
    dragStartTimeRef.current = performance.now();
    dragYRef.current = 0;
    dragLockedRef.current = 'none';
  };

  const moveDrag = (kind: 'pointer' | 'touch', clientX: number, clientY: number) => {
    if (activeGestureRef.current !== kind || dragLockedRef.current === 'ignore') return;
    const dy = clientY - dragStartYRef.current;
    const dx = clientX - dragStartXRef.current;

    if (dragLockedRef.current === 'none') {
      if (Math.abs(dy) < 8 && Math.abs(dx) < 8) return;
      if (dy > 0 && Math.abs(dy) > Math.abs(dx) * 1.15) {
        dragLockedRef.current = 'vertical';
        clearTimers();
        setAnimationState('arrastando');
      } else {
        dragLockedRef.current = 'ignore';
        return;
      }
    }

    if (dragLockedRef.current === 'vertical') {
      const clamped = Math.max(0, dy);
      dragYRef.current = clamped;
      if (frameRafRef.current !== null) cancelAnimationFrame(frameRafRef.current);
      frameRafRef.current = requestAnimationFrame(() => {
        frameRafRef.current = null;
        const p = Math.min(1, dragYRef.current / 380);
        const scale = Math.max(0.9, 1 - p * 0.1);
        const opacity = Math.max(0.28, 1 - p * 0.62);
        const radius = Math.min(28, p * 28);
        const bgOpacity = Math.max(0, 1 - p * 0.9);
        applySheetTransform(dragYRef.current, scale, opacity, radius, bgOpacity);
      });
    }
  };

  const endDrag = (kind: 'pointer' | 'touch') => {
    if (activeGestureRef.current !== kind) return;
    activeGestureRef.current = null;

    if (dragLockedRef.current === 'vertical') {
      if (frameRafRef.current !== null) {
        cancelAnimationFrame(frameRafRef.current);
        frameRafRef.current = null;
      }
      const finalY = dragYRef.current;
      const elapsed = Math.max(1, performance.now() - dragStartTimeRef.current);
      const velocity = finalY / elapsed;

      if (finalY > 110 || (finalY > 55 && velocity > 0.55)) {
        setIsFullscreenOpen(false);
      } else {
        dragYRef.current = 0;
        setAnimationState('soltando');
        applySheetTransform(0, 1, 1, 0, 1);
        releaseTimerRef.current = window.setTimeout(() => {
          setAnimationState('idle');
          emitPlayerSync();
          releaseTimerRef.current = null;
        }, 330);
      }
    }
    dragLockedRef.current = 'none';
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    beginDrag('pointer', e.clientX, e.clientY, e.target);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    moveDrag('pointer', e.clientX, e.clientY);
  };

  const handlePointerUp = () => {
    endDrag('pointer');
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    beginDrag('touch', e.touches[0].clientX, e.touches[0].clientY, e.target);
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    moveDrag('touch', e.touches[0].clientX, e.touches[0].clientY);
  };

  const handleTouchEnd = () => {
    endDrag('touch');
  };

  const handleSaveClick = () => {
    if (!currentTrack) return;
    const validId = extractYouTubeId(currentTrack.id);
    const watchUrl = validId ? `https://www.youtube.com/watch?v=${validId}` : '';
    if (watchUrl) {
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(watchUrl).catch(() => {});
      }
      showToast('Link copiado! Cole no SaveFrom.');
    }
    setShowMoreMenu(false);
  };

  if (!shouldRender || !currentTrack) {
    return null;
  }

  const safeDuration = duration > 0 ? duration : 240;
  const progressPercent = Math.min(100, Math.max(0, (currentTime / safeDuration) * 100));
  const isFavorited = isFavorite(currentTrack.id);
  const sleepMinBadge =
    sleepTimerRemaining !== null ? Math.max(1, Math.ceil(sleepTimerRemaining / 60)) : null;

  const handleSliderChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    seekTo(parseFloat(e.target.value));
  };

  // AMOLED Battery Saver Screen Mode
  if (isAmoledSaver) {
    return (
      <div
        className="fixed inset-0 z-[70] bg-black text-zinc-500 flex flex-col justify-between px-8 pt-[calc(env(safe-area-inset-top,0px)+1.5rem)] pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] select-none"
        onClick={toggleAmoledSaver}
      >
        <div className="flex items-center justify-between text-xs text-zinc-600 font-mono tracking-widest uppercase">
          <div className="flex items-center gap-2">
            <BatteryCharging className="w-3.5 h-3.5 text-zinc-600" />
            <span>ECONOMIA AMOLED</span>
          </div>
          <span>{localClock}</span>
        </div>

        <div className="flex flex-col items-center justify-center text-center my-auto">
          <span className="text-6xl font-light tracking-tighter text-zinc-700 font-mono mb-6">
            {localClock}
          </span>
          <span className="text-sm font-medium text-zinc-400 max-w-xs truncate mb-1">
            {currentTrack.title}
          </span>
          <span className="text-xs text-zinc-600 tracking-wide">{currentTrack.artist}</span>

          <div
            className="flex items-center gap-8 mt-10"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={prevTrack}
              aria-label="Anterior"
              className="p-3 text-zinc-600 hover:text-zinc-300 transition-colors"
            >
              <SkipBack className="w-6 h-6" />
            </button>
            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? 'Pausar' : 'Reproduzir'}
              className="w-14 h-14 rounded-full border border-zinc-800 flex items-center justify-center text-zinc-300 hover:text-white hover:border-zinc-700 transition-colors"
            >
              {isPlaying ? (
                <Pause className="w-6 h-6 fill-current" />
              ) : (
                <Play className="w-6 h-6 fill-current translate-x-[1.5px]" />
              )}
            </button>
            <button
              type="button"
              onClick={nextTrack}
              aria-label="Próxima"
              className="p-3 text-zinc-600 hover:text-zinc-300 transition-colors"
            >
              <SkipForward className="w-6 h-6" />
            </button>
          </div>
        </div>

        <div className="text-center text-[11px] text-zinc-700 uppercase tracking-widest">
          Toque na tela para sair
        </div>
      </div>
    );
  }

  const titleClass = isLight ? 'text-slate-900' : 'text-white';
  const mutedClass = isLight ? 'text-slate-500' : 'text-zinc-400';
  const sheetBgClass = isLight ? 'bg-slate-50 text-slate-900' : 'bg-black text-white';

  return (
    <>
      <div ref={backdropRef} className="starplay-backdrop" aria-hidden="true" />
      <div
        id="starplay-player-scroll"
        ref={scrollContainerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        className={`starplay-sheet fixed inset-0 z-50 h-[100dvh] overflow-y-auto overflow-x-hidden selection:bg-purple-600 selection:text-white ${sheetBgClass}`}
        style={{
          backgroundColor: isLight ? '#f4f6fa' : '#000000',
          pointerEvents: isFullscreenOpen ? 'auto' : 'none',
        }}
      >
        {/* AMOLED Pro local volumetric glow layer inside player sheet */}
        {isAmoledPro && (
          <div aria-hidden="true" className="amoled-ambient-layer is-local">
            <div className="amoled-glow amoled-glow-top-right" />
            <div className="amoled-glow amoled-glow-mid-left" />
            <div className="amoled-glow amoled-glow-bottom-right" />
            <div className="amoled-grain" />
          </div>
        )}

        {/* Branco subtle accent glow */}
        {isLight && (
          <div aria-hidden="true" className="absolute inset-0 overflow-hidden pointer-events-none">
            <div
              className="absolute -top-24 -right-24 w-80 h-80 rounded-full blur-3xl opacity-20"
              style={{ backgroundColor: 'var(--accent)' }}
            />
            <div
              className="absolute -bottom-24 -left-24 w-80 h-80 rounded-full blur-3xl opacity-15"
              style={{ backgroundColor: 'var(--accent)' }}
            />
          </div>
        )}

        {/* Subtle drag handle indicator at very top */}
        <div
          aria-hidden="true"
          className={`fixed top-[calc(env(safe-area-inset-top,0px)+0.55rem)] left-1/2 -translate-x-1/2 w-10 h-1 rounded-full z-20 pointer-events-none ${
            isLight ? 'bg-slate-900/20' : 'bg-white/25'
          }`}
        />

        {/* Toast notification */}
        {toastMsg && (
          <div className="fixed top-[calc(env(safe-area-inset-top,0px)+4.5rem)] left-1/2 -translate-x-1/2 z-[80] liquid-glass px-4 py-2 rounded-full text-xs font-semibold flex items-center gap-1.5 shadow-xl pointer-events-none whitespace-nowrap">
            <Check className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
            <span>{toastMsg}</span>
          </div>
        )}

        {/* Responsive Player Shell */}
        <div className="relative z-10 min-h-full w-full max-w-2xl mx-auto flex flex-col pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-[calc(env(safe-area-inset-top,0px)+1.5rem)] pb-[calc(env(safe-area-inset-bottom,0px)+1.25rem)]">
          {/* 1. Player Header */}
          <header
            id="starplay-player-header"
            className="flex items-center justify-between gap-3 py-2 shrink-0"
          >
            <button
              type="button"
              onClick={() => setIsFullscreenOpen(false)}
              aria-label="Minimizar player"
              className="liquid-glass-btn w-10 h-10 rounded-full flex items-center justify-center shrink-0"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            {/* Compact Audio / Video Switcher */}
            <div className="liquid-glass flex items-center p-0.5 rounded-full shrink-0">
              <button
                type="button"
                onClick={() => setMode('audio')}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all ${
                  mode === 'audio'
                    ? 'liquid-glass-btn-active'
                    : isLight
                    ? 'text-slate-600 hover:text-slate-900 border border-transparent'
                    : 'text-zinc-300 hover:text-white border border-transparent'
                }`}
              >
                <Headphones className="w-3.5 h-3.5" />
                <span>Áudio</span>
              </button>
              <button
                type="button"
                onClick={() => setMode('video')}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all ${
                  mode === 'video'
                    ? 'liquid-glass-btn-active'
                    : isLight
                    ? 'text-slate-600 hover:text-slate-900 border border-transparent'
                    : 'text-zinc-300 hover:text-white border border-transparent'
                }`}
              >
                <Tv className="w-3.5 h-3.5" />
                <span>Vídeo</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowMoreMenu(true)}
              aria-label="Mais opções"
              className="liquid-glass-btn w-10 h-10 rounded-full flex items-center justify-center relative shrink-0"
            >
              <MoreHorizontal className="w-5 h-5" />
              {sleepMinBadge !== null && (
                <span
                  className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border border-black"
                  style={{ backgroundColor: 'var(--accent)' }}
                />
              )}
            </button>
          </header>

          {/* 2. Main Centered Playback Stage (Shared container for Video & Audio) */}
          <section className="flex-1 flex flex-col items-center justify-center py-4 min-h-[220px]">
            <div
              id="starplay-media-stage"
              ref={stageRef}
              className={`w-full aspect-video rounded-3xl overflow-hidden relative shadow-2xl shrink-0 border ${
                isLight ? 'bg-zinc-200 border-slate-900/10' : 'bg-zinc-950 border-white/10'
              }`}
            >
              {/* Transparent shield activated only while dragging so iframe never steals touches */}
              <div className="starplay-video-shield" aria-hidden="true" />

              {mode === 'audio' ? (
                <button
                  type="button"
                  onClick={togglePlay}
                  aria-label={isPlaying ? 'Pausar' : 'Reproduzir'}
                  className="relative w-full h-full block group focus:outline-none"
                >
                  <SmartThumbnail
                    src={currentTrack.thumbnail}
                    highResSrc={currentTrack.highResThumbnail}
                    videoId={currentTrack.id}
                    alt={currentTrack.title}
                    size="large"
                    priority
                  />

                  <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/15 to-transparent pointer-events-none" />

                  {!isPlaying && (
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                      <div className="liquid-glass-btn-active w-14 h-14 rounded-full flex items-center justify-center shadow-xl">
                        <Play className="w-6 h-6 fill-white text-white translate-x-[1.5px]" />
                      </div>
                    </div>
                  )}

                  {isPlaying && (
                    <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-end gap-1 h-5 pointer-events-none">
                      {[55, 90, 65, 100, 75, 85, 50].map((h, i) => (
                        <span
                          key={i}
                          className="w-1 rounded-full animate-pulse"
                          style={{
                            height: `${Math.round(h * 0.2)}px`,
                            backgroundColor: 'var(--accent)',
                            animationDelay: `${i * 90}ms`,
                          }}
                        />
                      ))}
                    </div>
                  )}
                </button>
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-black">
                  <div className="liquid-glass-btn-active w-14 h-14 rounded-full flex items-center justify-center">
                    <Play className="w-6 h-6 fill-white text-white translate-x-[1.5px]" />
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* 3–5. Track Info + Seek Bar + Exact 5 Main Controls + Related Toggle */}
          <section className="w-full shrink-0 space-y-3">
            <div className="glass-panel rounded-3xl p-4 sm:p-5 space-y-4">
              {/* Track Title, Artist & Favorite */}
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <h1 className={`text-lg sm:text-xl font-bold tracking-tight truncate leading-snug ${titleClass}`}>
                    {currentTrack.title}
                  </h1>
                  <p className={`text-xs sm:text-sm font-medium truncate mt-0.5 ${mutedClass}`}>
                    {currentTrack.artist}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => toggleFavorite(currentTrack)}
                  aria-label={isFavorited ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}
                  className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                    isFavorited ? 'liquid-glass-btn-active text-pink-500' : 'liquid-glass-btn'
                  }`}
                >
                  <Heart className={`w-5 h-5 ${isFavorited ? 'fill-current text-pink-500' : ''}`} />
                </button>
              </div>

              {/* Seek Bar */}
              <div className="space-y-1.5">
                <input
                  type="range"
                  min={0}
                  max={safeDuration}
                  step={0.5}
                  value={Math.min(currentTime, safeDuration)}
                  onChange={handleSliderChange}
                  aria-label="Posição da reprodução"
                  className="starplay-seek w-full"
                  style={{
                    background: `linear-gradient(to right, var(--accent) ${progressPercent}%, ${
                      isLight ? 'rgba(15,23,42,0.16)' : 'rgba(255,255,255,0.16)'
                    } ${progressPercent}%)`,
                  }}
                />
                <div className={`flex justify-between text-[11px] sm:text-xs font-mono tabular-nums ${mutedClass}`}>
                  <span>{formatTime(currentTime)}</span>
                  <span>{formatTime(safeDuration)}</span>
                </div>
              </div>

              {/* Exact 5 Main Controls: prevTrack, -10s, togglePlay, +10s, nextTrack */}
              <div className="flex items-center justify-between px-1 sm:px-4 pt-0.5">
                <button
                  type="button"
                  onClick={prevTrack}
                  aria-label="Faixa anterior"
                  className="liquid-glass-btn w-11 h-11 rounded-full flex items-center justify-center"
                >
                  <SkipBack className="w-5 h-5 fill-current" />
                </button>

                <button
                  type="button"
                  onClick={() => seekTo(Math.max(0, currentTime - 10))}
                  aria-label="Voltar 10 segundos"
                  className="liquid-glass-btn w-11 h-11 rounded-full flex flex-col items-center justify-center"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span className="text-[9px] font-mono leading-none mt-0.5">10</span>
                </button>

                <button
                  type="button"
                  onClick={togglePlay}
                  aria-label={isPlaying ? 'Pausar' : 'Reproduzir'}
                  className="liquid-glass-btn-active w-16 h-16 rounded-full flex items-center justify-center"
                >
                  {isPlaying ? (
                    <Pause className="w-7 h-7 fill-current" />
                  ) : (
                    <Play className="w-7 h-7 fill-current translate-x-[1.5px]" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => seekTo(Math.min(safeDuration, currentTime + 10))}
                  aria-label="Avançar 10 segundos"
                  className="liquid-glass-btn w-11 h-11 rounded-full flex flex-col items-center justify-center"
                >
                  <RotateCw className="w-4 h-4" />
                  <span className="text-[9px] font-mono leading-none mt-0.5">10</span>
                </button>

                <button
                  type="button"
                  onClick={nextTrack}
                  aria-label="Próxima faixa"
                  className="liquid-glass-btn w-11 h-11 rounded-full flex items-center justify-center"
                >
                  <SkipForward className="w-5 h-5 fill-current" />
                </button>
              </div>
            </div>

            {/* Single ^/v toggle button for infinite horizontal related suggestions */}
            <div className="flex flex-col items-center gap-3">
              <button
                type="button"
                onClick={() => setShowRelated((v) => !v)}
                aria-expanded={showRelated}
                aria-label={showRelated ? 'Ocultar sugestões' : 'Mostrar sugestões relacionadas'}
                className="liquid-glass-btn w-10 h-7 rounded-full flex items-center justify-center"
              >
                {showRelated ? (
                  <ChevronDown className="w-4 h-4" />
                ) : (
                  <ChevronUp className="w-4 h-4" />
                )}
              </button>

              {showRelated && (
                <div
                  data-no-drag="true"
                  ref={relatedScrollRef}
                  onScroll={handleRelatedScroll}
                  className="w-full flex items-start gap-3 overflow-x-auto no-scrollbar pb-1"
                >
                  {relatedLoading && relatedTracks.length === 0 ? (
                    Array.from({ length: 4 }).map((_, i) => (
                      <div key={`rel-sk-${i}`} className="w-40 shrink-0 space-y-2 animate-pulse">
                        <div
                          className={`aspect-video w-full rounded-xl ${
                            isLight ? 'bg-slate-900/10' : 'bg-white/10'
                          }`}
                        />
                        <div
                          className={`h-3 w-11/12 rounded ${
                            isLight ? 'bg-slate-900/10' : 'bg-white/10'
                          }`}
                        />
                        <div
                          className={`h-2.5 w-2/3 rounded ${
                            isLight ? 'bg-slate-900/5' : 'bg-white/5'
                          }`}
                        />
                      </div>
                    ))
                  ) : relatedTracks.length > 0 ? (
                    <>
                      {relatedTracks.map((track) => (
                        <button
                          key={track.id}
                          type="button"
                          onClick={() => playTrack(track, [track, ...relatedTracks], { openFullscreen: true })}
                          className="w-40 shrink-0 text-left group active:scale-[0.98] transition-transform"
                        >
                          <div className="relative aspect-video w-full rounded-xl overflow-hidden bg-zinc-900 border border-white/10 mb-1.5">
                            <SmartThumbnail
                              src={track.thumbnail}
                              highResSrc={track.highResThumbnail}
                              videoId={track.id}
                              alt={track.title}
                              size="small"
                            />
                            {track.durationFormatted && (
                              <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/80 text-[9px] font-mono text-white">
                                {track.durationFormatted}
                              </span>
                            )}
                          </div>
                          <p className={`text-xs font-semibold line-clamp-2 leading-snug ${titleClass}`}>
                            {track.title}
                          </p>
                          <p className={`text-[10px] truncate mt-0.5 ${mutedClass}`}>{track.artist}</p>
                        </button>
                      ))}

                      {relatedLoadingMore && (
                        <div className="w-16 h-24 shrink-0 flex items-center justify-center">
                          <Loader2 className="w-5 h-5 animate-spin opacity-70" />
                        </div>
                      )}
                    </>
                  ) : (
                    <div className={`w-full text-center py-4 text-xs ${mutedClass}`}>
                      Sem sugestões no momento
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>
        </div>

        {/* 3-Dots (...) Menu with exact 8 real options in order */}
        {showMoreMenu && (
          <div
            className="fixed inset-0 z-[70] bg-black/65 backdrop-blur-sm flex items-end justify-center sm:items-center sm:p-4 animate-fade-in"
            onClick={() => setShowMoreMenu(false)}
          >
            <div
              className={`rounded-t-3xl sm:rounded-3xl p-4 pb-[calc(env(safe-area-inset-bottom,0px)+1.25rem)] max-w-sm w-full space-y-1.5 border shadow-2xl max-h-[85dvh] overflow-y-auto no-scrollbar ${
                isLight
                  ? 'bg-white/95 border-slate-900/10 text-slate-900'
                  : 'bg-zinc-950/95 border-white/15 text-white'
              }`}
              onClick={(e) => e.stopPropagation()}
            >
              <div
                className={`flex items-center justify-between pb-2.5 mb-1 border-b ${
                  isLight ? 'border-slate-900/10' : 'border-white/10'
                }`}
              >
                <h3 className="text-sm font-bold">Opções</h3>
                <button
                  type="button"
                  onClick={() => setShowMoreMenu(false)}
                  aria-label="Fechar menu"
                  className="liquid-glass-btn w-8 h-8 rounded-full flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* 1. Velocidade */}
              <button
                type="button"
                onClick={() => {
                  setShowMoreMenu(false);
                  setShowSpeedModal(true);
                }}
                className="liquid-glass-btn w-full flex items-center justify-between px-4 py-3 rounded-2xl text-sm font-medium"
              >
                <span className="flex items-center gap-3">
                  <Clock className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                  <span>Velocidade</span>
                </span>
                <span className={`text-xs font-mono ${mutedClass}`}>{playbackRate}x</span>
              </button>

              {/* 2. Fila de reprodução */}
              <button
                type="button"
                onClick={() => {
                  setShowMoreMenu(false);
                  setShowQueueDrawer(true);
                }}
                className="liquid-glass-btn w-full flex items-center justify-between px-4 py-3 rounded-2xl text-sm font-medium"
              >
                <span className="flex items-center gap-3">
                  <ListMusic className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                  <span>Fila de reprodução</span>
                </span>
                <span className={`text-xs font-mono ${mutedClass}`}>{queue.length}</span>
              </button>

              {/* 3. Picture-in-Picture (Janela flutuante) */}
              <button
                type="button"
                onClick={() => {
                  setShowMoreMenu(false);
                  window.dispatchEvent(new CustomEvent('starplay-request-pip'));
                }}
                className="liquid-glass-btn w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-sm font-medium"
              >
                <PictureInPicture2 className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                <span>Picture-in-Picture (Janela flutuante)</span>
              </button>

              {/* 4. Temporizador de Sono */}
              <button
                type="button"
                onClick={() => {
                  setShowMoreMenu(false);
                  setShowSleepModal(true);
                }}
                className="liquid-glass-btn w-full flex items-center justify-between px-4 py-3 rounded-2xl text-sm font-medium"
              >
                <span className="flex items-center gap-3">
                  <Moon className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                  <span>Temporizador de Sono</span>
                </span>
                {sleepMinBadge !== null && (
                  <span className={`text-xs font-mono ${mutedClass}`}>{sleepMinBadge}m</span>
                )}
              </button>

              {/* 5. Economia AMOLED */}
              <button
                type="button"
                onClick={() => {
                  setShowMoreMenu(false);
                  toggleAmoledSaver();
                }}
                className="liquid-glass-btn w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-sm font-medium"
              >
                <BatteryCharging className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                <span>Economia AMOLED</span>
              </button>

              {/* 6. Adicionar à Playlist */}
              <button
                type="button"
                onClick={() => {
                  setShowMoreMenu(false);
                  setShowPlaylistModal(true);
                }}
                className="liquid-glass-btn w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-sm font-medium"
              >
                <FolderPlus className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                <span>Adicionar à Playlist</span>
              </button>

              {/* 7. Compartilhar */}
              <button
                type="button"
                onClick={() => {
                  setShowMoreMenu(false);
                  setShowShareModal(true);
                }}
                className="liquid-glass-btn w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-sm font-medium"
              >
                <Share2 className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                <span>Compartilhar</span>
              </button>

              {/* 8. Salvar */}
              <a
                href={SAVEFROM_URL}
                target="_blank"
                rel="noopener noreferrer"
                onClick={handleSaveClick}
                className="liquid-glass-btn w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-sm font-medium"
              >
                <Download className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                <span>Salvar</span>
              </a>
            </div>
          </div>
        )}

        {/* Speed Modal */}
        {showSpeedModal && (
          <div
            className="fixed inset-0 z-[75] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
            onClick={() => setShowSpeedModal(false)}
          >
            <div
              className={`rounded-3xl p-5 max-w-xs w-full border shadow-2xl ${
                isLight
                  ? 'bg-white/95 border-slate-900/10 text-slate-900'
                  : 'bg-zinc-950/95 border-white/15 text-white'
              }`}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-base font-bold">Velocidade</h3>
                <button
                  type="button"
                  onClick={() => setShowSpeedModal(false)}
                  aria-label="Fechar"
                  className="liquid-glass-btn w-8 h-8 rounded-full flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-5 gap-2">
                {([0.75, 1, 1.25, 1.5, 2] as PlaybackRate[]).map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => {
                      setPlaybackRate(rate);
                      setShowSpeedModal(false);
                    }}
                    className={`py-2 text-xs font-mono rounded-xl ${
                      playbackRate === rate ? 'liquid-glass-btn-active font-bold' : 'liquid-glass-btn'
                    }`}
                  >
                    {rate}x
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Queue Drawer */}
        <QueueDrawer isOpen={showQueueDrawer} onClose={() => setShowQueueDrawer(false)} />

        {/* Sleep Timer Modal */}
        <SleepTimerModal isOpen={showSleepModal} onClose={() => setShowSleepModal(false)} />

        {/* Add to Playlist Modal */}
        <AddToPlaylistModal
          track={currentTrack}
          isOpen={showPlaylistModal}
          onClose={() => setShowPlaylistModal(false)}
        />

        {/* Share Modal */}
        <ShareModal
          track={currentTrack}
          isOpen={showShareModal}
          onClose={() => setShowShareModal(false)}
        />
      </div>
    </>
  );
};
