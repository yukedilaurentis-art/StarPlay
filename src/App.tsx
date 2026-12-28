import React, { useEffect, useRef, useState } from 'react';
import { PlayerProvider, usePlayer, AppTab } from './context/PlayerContext';
import { YouTubeEngine } from './components/YouTubeEngine';
import { MiniPlayer } from './components/MiniPlayer';
import { FullscreenPlayer } from './components/FullscreenPlayer';
import { BottomNav } from './components/BottomNav';
import { ChannelModal } from './components/modals/ChannelModal';
import { UsernameSetupModal } from './components/modals/UsernameSetupModal';
import { HomeView } from './views/HomeView';
import { SearchView } from './views/SearchView';
import { LibraryView } from './views/LibraryView';
import { SettingsView } from './views/SettingsView';

declare global {
  interface Window {
    __starplayDismissSplash?: (immediate?: boolean) => void;
  }
}

function MainApp() {
  const { activeTab, selectedChannelName, closeChannelModal, settings } = usePlayer();
  const isLight = settings.theme === 'light';
  const isAmoledPro = settings.theme === 'amoled';

  const [visitedTabs, setVisitedTabs] = useState<Record<AppTab, boolean>>({
    home: true,
    search: false,
    library: false,
    settings: false,
  });
  const scrollPositionsRef = useRef<Record<AppTab, number>>({
    home: 0,
    search: 0,
    library: 0,
    settings: 0,
  });
  const prevTabRef = useRef<AppTab>(activeTab);

  // Signal splash exit after two frames once React has painted
  useEffect(() => {
    let raf2 = 0;
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        window.__starplayDismissSplash?.(false);
      });
    });
    return () => {
      window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
    };
  }, []);

  // Lazy-mount each tab on first visit and keep it mounted forever so switching is instant
  useEffect(() => {
    setVisitedTabs((prev) => (prev[activeTab] ? prev : { ...prev, [activeTab]: true }));
  }, [activeTab]);

  // Save outgoing tab scroll position and restore incoming tab scroll position smoothly
  useEffect(() => {
    const prevTab = prevTabRef.current;
    if (prevTab !== activeTab) {
      scrollPositionsRef.current[prevTab] = window.scrollY || document.documentElement.scrollTop || 0;
      prevTabRef.current = activeTab;
      const targetScroll = scrollPositionsRef.current[activeTab] || 0;
      window.requestAnimationFrame(() => {
        window.scrollTo({ top: targetScroll, behavior: 'auto' });
      });
    }
  }, [activeTab]);

  return (
    <div className="min-h-screen text-[var(--text-main)] flex flex-col relative selection:bg-purple-600 selection:text-white transition-colors duration-300">
      {/* Base full-bleed background layer */}
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 pointer-events-none"
        style={{ backgroundColor: isLight ? '#f4f6fa' : '#000000' }}
      />

      {/* AMOLED Pro: 3 diagonal volumetric glows + subtle film grain */}
      {isAmoledPro && (
        <div aria-hidden="true" className="amoled-ambient-layer">
          <div className="amoled-glow amoled-glow-top-right" />
          <div className="amoled-glow amoled-glow-mid-left" />
          <div className="amoled-glow amoled-glow-bottom-right" />
          <div className="amoled-grain" />
        </div>
      )}

      {/* Branco: subtle dual accent blurs */}
      {isLight && (
        <div aria-hidden="true" className="fixed inset-0 z-0 overflow-hidden pointer-events-none">
          <div
            className="absolute -top-24 -right-24 w-96 h-96 rounded-full blur-3xl opacity-20"
            style={{ backgroundColor: 'var(--accent)' }}
          />
          <div
            className="absolute -bottom-24 -left-24 w-96 h-96 rounded-full blur-3xl opacity-15"
            style={{ backgroundColor: 'var(--accent)' }}
          />
        </div>
      )}

      {/* Background/Foreground Synchronized YouTube Playback Engine */}
      <YouTubeEngine />

      {/* Kept-alive tab views: hidden via display:none when inactive, preserving state & scroll */}
      <main className="flex-1 w-full relative z-[1]">
        {visitedTabs.home && (
          <div
            className={activeTab === 'home' ? 'block tab-panel-active' : 'hidden'}
            aria-hidden={activeTab !== 'home'}
          >
            <HomeView active={activeTab === 'home'} />
          </div>
        )}
        {visitedTabs.search && (
          <div
            className={activeTab === 'search' ? 'block tab-panel-active' : 'hidden'}
            aria-hidden={activeTab !== 'search'}
          >
            <SearchView active={activeTab === 'search'} />
          </div>
        )}
        {visitedTabs.library && (
          <div
            className={activeTab === 'library' ? 'block tab-panel-active' : 'hidden'}
            aria-hidden={activeTab !== 'library'}
          >
            <LibraryView active={activeTab === 'library'} />
          </div>
        )}
        {visitedTabs.settings && (
          <div
            className={activeTab === 'settings' ? 'block tab-panel-active' : 'hidden'}
            aria-hidden={activeTab !== 'settings'}
          >
            <SettingsView active={activeTab === 'settings'} />
          </div>
        )}
      </main>

      {/* Channel Modal (Global) */}
      <ChannelModal
        channelName={selectedChannelName}
        isOpen={Boolean(selectedChannelName)}
        onClose={closeChannelModal}
      />

      {/* First-time Google @username Modal (Global) */}
      <UsernameSetupModal />

      {/* Floating Mini Player */}
      <MiniPlayer />

      {/* Fullscreen Player Modal */}
      <FullscreenPlayer />

      {/* Bottom blur strip (touch-blocking) + Floating Bottom Navigation Bar */}
      <BottomNav />
    </div>
  );
}

export default function App() {
  return (
    <PlayerProvider>
      <MainApp />
    </PlayerProvider>
  );
}
