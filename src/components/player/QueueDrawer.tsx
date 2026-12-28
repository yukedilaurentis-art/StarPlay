import React from 'react';
import { ChevronDown, ChevronUp, ListMusic, Trash2, X } from 'lucide-react';
import { usePlayer } from '../../context/PlayerContext';
import { SmartThumbnail } from '../common/SmartThumbnail';

interface QueueDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

export const QueueDrawer: React.FC<QueueDrawerProps> = ({ isOpen, onClose }) => {
  const {
    queue,
    queueIndex,
    currentTrack,
    playTrack,
    removeFromQueue,
    reorderQueue,
    clearQueue,
    settings,
  } = usePlayer();

  if (!isOpen) return null;

  const isLight = settings.theme === 'light';

  return (
    <div
      className="fixed inset-0 z-[75] bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        className={`w-full max-w-md max-h-[82dvh] flex flex-col rounded-t-3xl sm:rounded-3xl p-5 pb-[calc(env(safe-area-inset-bottom,0px)+1.25rem)] border shadow-2xl ${
          isLight
            ? 'bg-white/95 border-slate-900/10 text-slate-900'
            : 'bg-zinc-950/95 border-white/15 text-white'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={`flex items-center justify-between pb-3 mb-3 border-b ${
            isLight ? 'border-slate-900/10' : 'border-white/10'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <ListMusic className="w-5 h-5 shrink-0" style={{ color: 'var(--accent)' }} />
            <h3 className="text-base font-bold truncate">Fila de reprodução</h3>
            <span
              className={`text-xs font-mono shrink-0 ${
                isLight ? 'text-slate-500' : 'text-zinc-400'
              }`}
            >
              ({queue.length})
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {queue.length > 1 && (
              <button
                type="button"
                onClick={clearQueue}
                className="liquid-glass-btn px-3 py-1.5 rounded-full text-xs font-semibold"
              >
                Limpar
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar fila"
              className="liquid-glass-btn w-8 h-8 rounded-full flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto space-y-2 pr-0.5 flex-1 no-scrollbar">
          {queue.length === 0 ? (
            <div className="py-12 text-center">
              <p className={`text-sm ${isLight ? 'text-slate-500' : 'text-zinc-400'}`}>
                A fila está vazia
              </p>
            </div>
          ) : (
            queue.map((track, idx) => {
              const isCurrent = idx === queueIndex || (currentTrack?.id === track.id && idx === queueIndex);
              return (
                <div
                  key={`${track.id}-${idx}`}
                  className={`flex items-center gap-2.5 p-2 rounded-2xl border transition-colors ${
                    isCurrent
                      ? isLight
                        ? 'bg-slate-900/[0.06] border-slate-900/20'
                        : 'bg-white/[0.09] border-white/25'
                      : isLight
                      ? 'bg-slate-900/[0.02] border-slate-900/5 hover:bg-slate-900/[0.05]'
                      : 'bg-white/[0.03] border-white/10 hover:bg-white/[0.06]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => playTrack(track, queue, { openFullscreen: true })}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left"
                  >
                    <div className="w-16 aspect-video rounded-xl overflow-hidden bg-zinc-900 shrink-0">
                      <SmartThumbnail
                        src={track.thumbnail}
                        highResSrc={track.highResThumbnail}
                        videoId={track.id}
                        alt={track.title}
                        size="small"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p
                        className="text-xs font-semibold truncate"
                        style={isCurrent ? { color: 'var(--accent)' } : undefined}
                      >
                        {track.title}
                      </p>
                      <p
                        className={`text-[11px] truncate mt-0.5 ${
                          isLight ? 'text-slate-500' : 'text-zinc-400'
                        }`}
                      >
                        {track.artist}
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <div className="flex flex-col">
                      <button
                        type="button"
                        onClick={() => reorderQueue(idx, idx - 1)}
                        disabled={idx === 0}
                        aria-label="Mover para cima"
                        className="liquid-glass-btn w-7 h-6 rounded-t-lg flex items-center justify-center disabled:opacity-30"
                      >
                        <ChevronUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => reorderQueue(idx, idx + 1)}
                        disabled={idx === queue.length - 1}
                        aria-label="Mover para baixo"
                        className="liquid-glass-btn w-7 h-6 rounded-b-lg flex items-center justify-center disabled:opacity-30"
                      >
                        <ChevronDown className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => removeFromQueue(idx)}
                      aria-label="Remover da fila"
                      className="liquid-glass-btn w-8 h-8 rounded-full flex items-center justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
