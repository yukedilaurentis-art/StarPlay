import React, { useState } from 'react';
import { Moon, X } from 'lucide-react';
import { usePlayer } from '../../context/PlayerContext';

interface SleepTimerModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const PRESET_MINUTES = [15, 30, 45, 60, 90, 120];

export const SleepTimerModal: React.FC<SleepTimerModalProps> = ({ isOpen, onClose }) => {
  const {
    sleepTimerOption,
    sleepTimerMinutes,
    sleepTimerRemaining,
    setSleepTimer,
    setSleepTimerMinutes,
    settings,
  } = usePlayer();
  const [customMinutes, setCustomMinutes] = useState<string>('');

  if (!isOpen) return null;

  const isLight = settings.theme === 'light';
  const remainingMin =
    sleepTimerRemaining !== null ? Math.max(1, Math.ceil(sleepTimerRemaining / 60)) : null;

  const handleApplyCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseInt(customMinutes, 10);
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 300) return;
    setSleepTimerMinutes(parsed);
    setCustomMinutes('');
    onClose();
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
            <Moon className="w-5 h-5" style={{ color: 'var(--accent)' }} />
            <h3 className="text-base font-bold">Temporizador de Sono</h3>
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

        {sleepTimerOption !== 'off' && (
          <div
            className={`flex items-center justify-between px-3.5 py-2.5 rounded-2xl border ${
              isLight
                ? 'bg-slate-900/[0.04] border-slate-900/10'
                : 'bg-white/[0.06] border-white/12'
            }`}
          >
            <span className="text-xs font-semibold">
              {sleepTimerOption === 'track'
                ? 'Ativo: fim da faixa atual'
                : remainingMin !== null
                ? `Ativo: ${remainingMin} min restante${remainingMin > 1 ? 's' : ''}`
                : 'Temporizador ativo'}
            </span>
            <button
              type="button"
              onClick={() => {
                setSleepTimer('off');
                onClose();
              }}
              className="liquid-glass-btn px-3 py-1 rounded-full text-xs font-semibold"
            >
              Desativar
            </button>
          </div>
        )}

        <div className="grid grid-cols-3 gap-2">
          {PRESET_MINUTES.map((mins) => {
            const isActive = sleepTimerMinutes === mins;
            return (
              <button
                key={mins}
                type="button"
                onClick={() => {
                  setSleepTimerMinutes(mins);
                  onClose();
                }}
                className={`py-2.5 rounded-2xl text-sm font-semibold ${
                  isActive ? 'liquid-glass-btn-active' : 'liquid-glass-btn'
                }`}
              >
                {mins} min
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => {
            setSleepTimer('track');
            onClose();
          }}
          className={`w-full py-2.5 rounded-2xl text-sm font-semibold ${
            sleepTimerOption === 'track' ? 'liquid-glass-btn-active' : 'liquid-glass-btn'
          }`}
        >
          Fim da faixa atual
        </button>

        <form onSubmit={handleApplyCustom} className="flex items-center gap-2 pt-1">
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={300}
            value={customMinutes}
            onChange={(e) => setCustomMinutes(e.target.value)}
            placeholder="Personalizar (1–300 min)"
            className={`flex-1 min-w-0 px-3.5 py-2.5 rounded-2xl border focus:outline-none focus:ring-2 ${
              isLight
                ? 'bg-slate-100 border-slate-900/10 text-slate-900 placeholder-slate-400'
                : 'bg-white/5 border-white/15 text-white placeholder-zinc-500'
            }`}
          />
          <button
            type="submit"
            disabled={!customMinutes || Number(customMinutes) < 1 || Number(customMinutes) > 300}
            className="liquid-glass-btn-active px-4 py-2.5 rounded-2xl text-sm font-semibold disabled:opacity-40 shrink-0"
          >
            Definir
          </button>
        </form>
      </div>
    </div>
  );
};
