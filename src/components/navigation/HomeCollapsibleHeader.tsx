import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { RefreshCw } from 'lucide-react';

export type HomeFilter = 'all' | 'forYou' | 'fromChannels' | 'live';

const LIMIAR_ESCONDER = 8;
const LIMIAR_MOSTRAR = 4;

export function useYouTubeHeaderVisibility(active = true) {
  const [headerVisible, setHeaderVisible] = useState(true);
  const ultimoScrollRef = useRef(0);
  const tickingRef = useRef(false);

  useEffect(() => {
    if (!active) return;

    const getScrollY = () =>
      window.scrollY || document.documentElement.scrollTop || 0;

    ultimoScrollRef.current = getScrollY();
    if (ultimoScrollRef.current <= 40) {
      setHeaderVisible(true);
    }

    const onScroll = () => {
      if (tickingRef.current) return;
      tickingRef.current = true;
      window.requestAnimationFrame(() => {
        const atual = getScrollY();
        const delta = atual - ultimoScrollRef.current;

        if (atual <= 40) {
          setHeaderVisible(true);
        } else if (delta > LIMIAR_ESCONDER) {
          setHeaderVisible(false);
        } else if (delta < -LIMIAR_MOSTRAR) {
          setHeaderVisible(true);
        }

        ultimoScrollRef.current = atual;
        tickingRef.current = false;
      });
    };

    const onScrollTopEvent = () => {
      ultimoScrollRef.current = 0;
      setHeaderVisible(true);
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('starplay-home-scroll-top', onScrollTopEvent);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('starplay-home-scroll-top', onScrollTopEvent);
    };
  }, [active]);

  return headerVisible;
}

interface HomeCollapsibleHeaderProps {
  visible: boolean;
  isLight: boolean;
  isRefreshing: boolean;
  selectedFilter: HomeFilter;
  onSelectFilter: (filter: HomeFilter) => void;
  onRefresh: () => void;
  accentBgClass: string;
  logo: React.ReactNode;
  appName: string;
  active?: boolean;
}

export const HomeCollapsibleHeader: React.FC<HomeCollapsibleHeaderProps> = ({
  visible,
  isLight,
  isRefreshing,
  selectedFilter,
  onSelectFilter,
  onRefresh,
  accentBgClass,
  logo,
  appName,
  active = true,
}) => {
  if (!active) return null;

  const titleText = isLight ? 'text-slate-900' : 'text-white';

  const chips: Array<{ id: HomeFilter; label: string }> = [
    { id: 'all', label: 'Todos' },
    { id: 'forYou', label: 'Para você' },
    { id: 'fromChannels', label: 'Dos seus canais' },
    { id: 'live', label: 'Ao vivo' },
  ];

  return createPortal(
    <header
      className="app-fixed-header select-none transition-transform duration-300 ease-out will-change-transform"
      style={{
        transform: visible ? 'translateY(0)' : 'translateY(-100%)',
      }}
    >
      <div className="app-fixed-header-inner w-full pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] space-y-3">
        <div className="flex items-center justify-between">
          <div className="app-fixed-header-item flex items-center gap-3">
            {logo}
            <h1 className={`text-xl font-bold tracking-tight font-sans ${titleText}`}>
              {appName}
            </h1>
          </div>

          <button
            type="button"
            onClick={onRefresh}
            aria-label="Atualizar"
            className="app-fixed-header-item liquid-glass-btn min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center"
          >
            <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>

        <div className="app-fixed-header-item flex items-center gap-2 overflow-x-auto no-scrollbar">
          {chips.map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => onSelectFilter(chip.id)}
              className={`px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap ${
                selectedFilter === chip.id
                  ? 'liquid-glass-btn-active'
                  : 'liquid-glass-btn'
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>
      </div>
    </header>,
    document.body
  );
};
