import React, { useState } from 'react';
import { Check, Copy, ExternalLink, Share2, X } from 'lucide-react';
import { Track } from '../../types';
import { usePlayer } from '../../context/PlayerContext';
import { extractYouTubeId } from '../../utils/youtube';
import { SmartThumbnail } from '../common/SmartThumbnail';

interface ShareModalProps {
  track: Track | null;
  isOpen: boolean;
  onClose: () => void;
}

export const ShareModal: React.FC<ShareModalProps> = ({ track, isOpen, onClose }) => {
  const { settings } = usePlayer();
  const [copied, setCopied] = useState(false);

  if (!isOpen || !track) return null;

  const isLight = settings.theme === 'light';
  const validId = extractYouTubeId(track.id);
  const watchUrl = validId ? `https://www.youtube.com/watch?v=${validId}` : '';

  const handleCopy = async () => {
    if (!watchUrl) return;
    try {
      await navigator.clipboard.writeText(watchUrl);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = watchUrl;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
      } catch {}
      document.body.removeChild(textarea);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      className="fixed inset-0 z-[75] bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        className={`w-full max-w-sm rounded-t-3xl sm:rounded-3xl p-5 pb-[calc(env(safe-area-inset-bottom,0px)+1.25rem)] border shadow-2xl space-y-4 ${
          isLight
            ? 'bg-white/95 border-slate-900/10 text-slate-900'
            : 'bg-zinc-950/95 border-white/15 text-white'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={`flex items-center justify-between pb-3 border-b ${
            isLight ? 'border-slate-900/10' : 'border-white/10'
          }`}
        >
          <div className="flex items-center gap-2">
            <Share2 className="w-5 h-5" style={{ color: 'var(--accent)' }} />
            <h3 className="text-base font-bold">Compartilhar</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="liquid-glass-btn w-8 h-8 rounded-full flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="rounded-2xl overflow-hidden aspect-video w-full bg-zinc-900 border border-white/10">
          <SmartThumbnail
            src={track.thumbnail}
            highResSrc={track.highResThumbnail}
            videoId={validId || track.id}
            alt={track.title}
            size="medium"
          />
        </div>

        <div className="min-w-0">
          <p className="text-sm font-semibold line-clamp-2 leading-snug">{track.title}</p>
          <p className={`text-xs truncate mt-0.5 ${isLight ? 'text-slate-500' : 'text-zinc-400'}`}>
            {track.artist}
          </p>
        </div>

        {watchUrl ? (
          <>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={watchUrl}
                onFocus={(e) => e.currentTarget.select()}
                className={`flex-1 min-w-0 px-3 py-2.5 rounded-2xl border font-mono truncate ${
                  isLight
                    ? 'bg-slate-100 border-slate-900/10 text-slate-800'
                    : 'bg-white/5 border-white/15 text-zinc-200'
                }`}
              />
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="liquid-glass-btn-active px-3.5 py-2.5 rounded-2xl text-xs font-semibold flex items-center gap-1.5 shrink-0"
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Copiado!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span>Copiar</span>
                  </>
                )}
              </button>
            </div>

            <a
              href={watchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="liquid-glass-btn w-full py-2.5 rounded-2xl text-xs font-semibold flex items-center justify-center gap-2"
            >
              <ExternalLink className="w-4 h-4" />
              <span>Abrir no YouTube</span>
            </a>
          </>
        ) : (
          <p className={`text-xs text-center py-2 ${isLight ? 'text-slate-500' : 'text-zinc-400'}`}>
            Link inválido para compartilhamento.
          </p>
        )}
      </div>
    </div>
  );
};
