import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUp } from 'lucide-react';

interface ScrollToTopButtonProps {
  enabled: boolean;
  hasMiniPlayer?: boolean;
  listRef?: React.RefObject<HTMLElement | null>;
  itemCount?: number;
}

const FALLBACK_SHOW_THRESHOLD = 1280;

export const ScrollToTopButton: React.FC<ScrollToTopButtonProps> = ({
  enabled,
  hasMiniPlayer = false,
  listRef,
  itemCount = 0,
}) => {
  const [visible, setVisible] = useState(false);
  const visibleRef = useRef(false);
  const showThresholdRef = useRef(FALLBACK_SHOW_THRESHOLD);

  useEffect(() => {
    if (!enabled) {
      visibleRef.current = false;
      setVisible(false);
      return;
    }

    const measureThreshold = () => {
      const listEl = listRef?.current;
      if (listEl && listEl.children.length >= 4) {
        const fourth = listEl.children[3] as HTMLElement;
        if (fourth) {
          const rect = fourth.getBoundingClientRect();
          const currentScroll = window.scrollY || document.documentElement.scrollTop || 0;
          const fourthBottom = rect.bottom + currentScroll;
          if (fourthBottom > 120) {
            showThresholdRef.current = fourthBottom;
            return;
          }
        }
      }
      showThresholdRef.current = FALLBACK_SHOW_THRESHOLD;
    };

    const updateVisibility = () => {
      const scrollTop = window.scrollY || document.documentElement.scrollTop || 0;
      const showAt = showThresholdRef.current;
      const hideAt = showAt * 0.85;

      if (scrollTop > showAt && !visibleRef.current) {
        visibleRef.current = true;
        setVisible(true);
      } else if (scrollTop < hideAt && visibleRef.current) {
        visibleRef.current = false;
        setVisible(false);
      }
    };

    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(() => {
        updateVisibility();
        ticking = false;
      });
    };

    const onResize = () => {
      measureThreshold();
      updateVisibility();
    };

    // Measure after layout settles when results appear or resize
    const raf = window.requestAnimationFrame(() => {
      measureThreshold();
      updateVisibility();
    });

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
    };
  }, [enabled, listRef, itemCount]);

  if (!enabled) return null;

  return createPortal(
    <button
      type="button"
      aria-label="Voltar ao topo"
      aria-hidden={!visible}
      tabIndex={visible ? 0 : -1}
      onClick={(e) => {
        e.stopPropagation();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }}
      className={`fixed right-5 z-[45] w-12 h-12 rounded-full bg-white text-slate-900 shadow-lg flex items-center justify-center transition-[opacity,transform] duration-200 ease-out active:scale-90 ${
        visible ? 'opacity-100 scale-100 pointer-events-auto' : 'opacity-0 scale-90 pointer-events-none'
      } ${
        hasMiniPlayer
          ? 'bottom-[calc(10.8rem+env(safe-area-inset-bottom,0px))]'
          : 'bottom-[calc(5.6rem+env(safe-area-inset-bottom,0px))]'
      }`}
    >
      <ArrowUp className="w-5 h-5" />
    </button>,
    document.body
  );
};
