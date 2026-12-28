import React, { useState, useRef } from 'react';
import { Play, Pause, SkipForward, Maximize2, X, Music } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { SmartThumbnail } from './common/SmartThumbnail';

export const MiniPlayer: React.FC = () => {
  const {
    currentTrack,
    isPlaying,
    currentTime,
    duration,
    togglePlay,
    nextTrack,
    dismissPlayer,
    setIsFullscreenOpen,
    isFullscreenOpen,
  } = usePlayer();

  const [dragOffset, setDragOffset] = useState<number>(0);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [isDismissing, setIsDismissing] = useState<boolean>(false);
  const startXRef = useRef<number>(0);
  const hasMovedRef = useRef<boolean>(false);

  if (!currentTrack || isFullscreenOpen) {
    return null;
  }

  const progressPercent = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  const handleTouchStart = (e: React.TouchEvent | React.MouseEvent) => {
    const clientX = 'touches' in e ? e.touches[0].clientX : (e as React.MouseEvent).clientX;
    startXRef.current = clientX;
    hasMovedRef.current = false;
    setIsDragging(true);
  };

  const handleTouchMove = (e: React.TouchEvent | React.MouseEvent) => {
    if (!isDragging) return;
    const clientX = 'touches' in e ? e.touches[0].clientX : (e as React.MouseEvent).clientX;
    const diff = clientX - startXRef.current;
    if (Math.abs(diff) > 6) {
      hasMovedRef.current = true;
    }
    setDragOffset(diff);
  };

  const handleTouchEnd = () => {
    if (!isDragging) return;
    setIsDragging(false);

    if (Math.abs(dragOffset) > 80) {
      setIsDismissing(true);
      const direction = dragOffset > 0 ? 350 : -350;
      setDragOffset(direction);
      setTimeout(() => {
        dismissPlayer();
        setDragOffset(0);
        setIsDismissing(false);
      }, 200);
    } else {
      setDragOffset(0);
    }
  };

  const handlePillClick = (e: React.MouseEvent) => {
    if (hasMovedRef.current) {
      e.stopPropagation();
      return;
    }
    setIsFullscreenOpen(true);
  };

  const opacity = Math.max(0.2, 1 - Math.abs(dragOffset) / 250);

  return (
    <aside
      aria-label="Tocador em reprodução"
      className="fixed bottom-[calc(max(1rem,env(safe-area-inset-bottom,0px))+4.25rem)] left-3 right-3 max-w-[360px] mx-auto z-[45] select-none"
      style={{
        transform: `translateX(${dragOffset}px)`,
        opacity: isDismissing ? 0 : opacity,
        transition: isDragging ? 'none' : 'transform 0.25s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.2s ease',
      }}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onMouseDown={handleTouchStart}
      onMouseMove={handleTouchMove}
      onMouseUp={handleTouchEnd}
    >
      <div
        onClick={handlePillClick}
        className="liquid-glass relative flex items-center justify-between py-1.5 pl-2 pr-2.5 rounded-[26px] cursor-pointer group overflow-hidden"
      >
        {/* Left: Thumbnail & Title Info */}
        <div className="flex items-center gap-2.5 min-w-0 flex-1 pr-2">
          <div className="relative w-9 h-9 shrink-0 rounded-[12px] overflow-hidden bg-zinc-900 border border-white/15 shadow-sm">
            {currentTrack.thumbnail || currentTrack.id ? (
              <SmartThumbnail
                src={currentTrack.thumbnail}
                highResSrc={currentTrack.highResThumbnail}
                videoId={currentTrack.id}
                alt={currentTrack.title}
                size="small"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-zinc-400">
                <Music className="w-4 h-4" />
              </div>
            )}
          </div>

          <div className="flex flex-col min-w-0">
            <span className="text-[13px] font-semibold tracking-tight truncate leading-tight group-hover:opacity-80 transition-opacity">
              {currentTrack.title}
            </span>
            <span className="text-[11px] text-zinc-400 light:text-zinc-600 tracking-tight truncate mt-0.5 leading-tight">
              {currentTrack.artist}
            </span>
          </div>
        </div>

        {/* Right: Neutral Translucent Controls */}
        <div
          className="flex items-center gap-1 shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Play/Pause */}
          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? 'Pausar' : 'Reproduzir'}
            className="liquid-glass-btn-active w-[40px] h-[40px] rounded-full flex items-center justify-center"
          >
            {isPlaying ? (
              <Pause className="w-4 h-4 fill-current" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" />
            )}
          </button>

          {/* Skip Next */}
          <button
            type="button"
            onClick={nextTrack}
            aria-label="Próxima faixa"
            className="liquid-glass-btn w-[38px] h-[38px] rounded-full flex items-center justify-center"
          >
            <SkipForward className="w-3.5 h-3.5" />
          </button>

          {/* Expand to Fullscreen (sm+) */}
          <button
            type="button"
            onClick={() => setIsFullscreenOpen(true)}
            aria-label="Abrir player em tela cheia"
            className="liquid-glass-btn hidden sm:flex w-[34px] h-[34px] rounded-full items-center justify-center"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>

          {/* Close (X) button */}
          <button
            type="button"
            onClick={dismissPlayer}
            aria-label="Fechar reprodutor"
            className="liquid-glass-btn w-7 h-7 rounded-full flex items-center justify-center ml-0.5"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Fine Progress Bar at Bottom */}
        <div className="absolute bottom-0 left-3 right-3 h-[2px] bg-white/15 rounded-full overflow-hidden">
          <div
            className="h-full transition-all duration-300 rounded-full"
            style={{
              width: `${progressPercent}%`,
              backgroundColor: 'var(--accent)',
            }}
          />
        </div>
      </div>
    </aside>
  );
};
