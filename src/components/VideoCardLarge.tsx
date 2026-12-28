import React from 'react';
import { Play } from 'lucide-react';
import { Track } from '../types';
import { SmartThumbnail } from './common/SmartThumbnail';

interface VideoCardLargeProps {
  track: Track;
  isCurrent: boolean;
  isPlaying: boolean;
  isLight: boolean;
  onPlay: () => void;
  onChannelClick: () => void;
  actions?: React.ReactNode;
}

export const VideoCardLarge: React.FC<VideoCardLargeProps> = React.memo(({
  track,
  isCurrent,
  isPlaying,
  isLight,
  onPlay,
  onChannelClick,
  actions,
}) => {
  const mutedText = isLight ? 'text-slate-500' : 'text-zinc-400';

  return (
    <div
      onClick={onPlay}
      className="group cursor-pointer transition-transform active:scale-[0.98] w-full"
    >
      <div className="relative aspect-video w-full rounded-2xl overflow-hidden bg-zinc-900 border border-white/15 mb-2.5 shadow-lg">
        <SmartThumbnail
          src={track.thumbnail}
          highResSrc={track.highResThumbnail}
          videoId={track.id}
          alt={track.title}
          size="medium"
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

      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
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
              onChannelClick();
            }}
            className={`text-xs truncate mt-1 hover:underline text-left max-w-full ${mutedText}`}
          >
            {track.artist}
          </button>
        </div>

        {actions && (
          <div
            className="flex items-center gap-0.5 shrink-0 -mr-1"
            onClick={(e) => e.stopPropagation()}
          >
            {actions}
          </div>
        )}
      </div>
    </div>
  );
});

export const VideoCardLargeSkeleton: React.FC<{ isLight?: boolean }> = ({ isLight = false }) => {
  const thumbBg = isLight ? 'bg-slate-900/10' : 'bg-zinc-900/70';
  const lineBg = isLight ? 'bg-slate-900/10' : 'bg-zinc-900/70';
  const lineSoft = isLight ? 'bg-slate-900/5' : 'bg-zinc-900/45';

  return (
    <div className="w-full animate-pulse">
      <div className={`aspect-video w-full rounded-2xl mb-2.5 ${thumbBg}`} />
      <div className="space-y-2">
        <div className={`h-3.5 w-11/12 rounded-md ${lineBg}`} />
        <div className={`h-3 w-2/5 rounded-md ${lineSoft}`} />
      </div>
    </div>
  );
};
