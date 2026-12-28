import React, { useEffect, useRef } from 'react';
import { usePlayer } from '../context/PlayerContext';

declare global {
  interface Window {
    YT: any;
    onYouTubeIframeAPIReady: () => void;
    __starplay_seek?: (seconds: number) => void;
    __starplay_play_immediate?: (
      videoId: string,
      opts?: { muted?: boolean; volume?: number; playbackRate?: number }
    ) => void;
    __starplay_resume_immediate?: () => void;
    __starplay_pause_immediate?: () => void;
  }
}

let sharedAudioCtx: AudioContext | null = null;

/**
 * Unlocks media playback state synchronously inside a user tap gesture on iOS Safari / WebKit.
 */
function unlockAudioGesture(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume();
    }
    const buffer = sharedAudioCtx.createBuffer(1, 1, 22050);
    const source = sharedAudioCtx.createBufferSource();
    source.buffer = buffer;
    source.connect(sharedAudioCtx.destination);
    source.start(0);
  } catch {
    // Ignore audio context restrictions
  }
}

function hardenIframeAttributes(iframe: HTMLIFrameElement | null): void {
  if (!iframe) return;
  try {
    iframe.setAttribute(
      'allow',
      'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen'
    );
    iframe.setAttribute('playsinline', '1');
    iframe.setAttribute('webkit-playsinline', '1');
    iframe.setAttribute('allowfullscreen', 'true');
  } catch {
    // ignore
  }
}

export const YouTubeEngine: React.FC = () => {
  const {
    currentTrack,
    isPlaying,
    playbackRate,
    volume,
    isMuted,
    duration,
    setCurrentTime,
    setDuration,
    setIsPlaying,
    nextTrack,
    mode,
    isFullscreenOpen,
    isAmoledSaver,
  } = usePlayer();

  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<any>(null);
  const isReadyRef = useRef<boolean>(false);
  const initializingRef = useRef<boolean>(false);
  const pollIntervalRef = useRef<number | null>(null);
  const retryTimersRef = useRef<number[]>([]);
  const pendingVideoRef = useRef<{
    id: string;
    muted: boolean;
    volume: number;
    playbackRate: number;
  } | null>(null);
  const lastImmediateLoadRef = useRef<{ id: string; at: number }>({ id: '', at: 0 });
  const tempMutedForAutoplayRef = useRef<boolean>(false);

  // Live refs so YouTube API callbacks never read stale closures
  const currentTrackIdRef = useRef<string | null>(currentTrack?.id || null);
  const isPlayingRef = useRef<boolean>(isPlaying);
  const playbackRateRef = useRef<number>(playbackRate);
  const volumeRef = useRef<number>(volume);
  const isMutedRef = useRef<boolean>(isMuted);
  const nextTrackRef = useRef(nextTrack);

  currentTrackIdRef.current = currentTrack?.id || null;
  isPlayingRef.current = isPlaying;
  playbackRateRef.current = playbackRate;
  volumeRef.current = volume;
  isMutedRef.current = isMuted;
  nextTrackRef.current = nextTrack;

  const clearRetryTimers = () => {
    for (const id of retryTimersRef.current) {
      window.clearTimeout(id);
    }
    retryTimersRef.current = [];
  };

  const applyVolumeAndRate = (
    target: any,
    muted: boolean,
    vol: number,
    rate: number
  ) => {
    try {
      target.setPlaybackRate(rate);
      if (muted) {
        target.mute();
      } else {
        target.unMute();
        target.setVolume(vol);
      }
    } catch {}
  };

  // Start watchdog retries so a video tapped once never sits stuck unstarted/cued
  const scheduleAutoplayWatchdog = (videoId: string) => {
    clearRetryTimers();
    const delays = [280, 750, 1450];

    delays.forEach((delay, idx) => {
      const tid = window.setTimeout(() => {
        const player = playerRef.current;
        if (!player || !isReadyRef.current) return;
        if (!isPlayingRef.current) return;
        if (currentTrackIdRef.current !== videoId && pendingVideoRef.current?.id !== videoId) {
          return;
        }

        try {
          const state = typeof player.getPlayerState === 'function' ? player.getPlayerState() : -1;
          // 1 = PLAYING, 3 = BUFFERING -> all good
          if (state === 1 || state === 3) {
            if (tempMutedForAutoplayRef.current && !isMutedRef.current) {
              tempMutedForAutoplayRef.current = false;
              player.unMute();
              player.setVolume(volumeRef.current);
            }
            return;
          }

          if (state === -1 || state === 5 || state === 2) {
            if (idx < 2) {
              if (!isMutedRef.current) {
                player.unMute();
                player.setVolume(volumeRef.current);
              }
              player.playVideo();
            } else {
              // Last fallback: if browser blocked unmuted autoplay, kick playback muted and unlock on next touch
              if (!isMutedRef.current) {
                tempMutedForAutoplayRef.current = true;
                player.mute();
              }
              player.playVideo();
            }
          }
        } catch {}
      }, delay);
      retryTimersRef.current.push(tid);
    });
  };

  const loadVideoOnPlayer = (
    videoId: string,
    opts?: { muted?: boolean; volume?: number; playbackRate?: number }
  ) => {
    const player = playerRef.current;
    if (!player || !isReadyRef.current || typeof player.loadVideoById !== 'function') {
      pendingVideoRef.current = {
        id: videoId,
        muted: opts?.muted ?? isMutedRef.current,
        volume: opts?.volume ?? volumeRef.current,
        playbackRate: opts?.playbackRate ?? playbackRateRef.current,
      };
      return false;
    }

    const muted = opts?.muted ?? isMutedRef.current;
    const vol = opts?.volume ?? volumeRef.current;
    const rate = opts?.playbackRate ?? playbackRateRef.current;

    pendingVideoRef.current = null;
    tempMutedForAutoplayRef.current = false;
    lastImmediateLoadRef.current = { id: videoId, at: Date.now() };

    try {
      hardenIframeAttributes(
        typeof player.getIframe === 'function' ? player.getIframe() : null
      );
      player.loadVideoById({ videoId, startSeconds: 0 });
      applyVolumeAndRate(player, muted, vol, rate);
      player.playVideo();
      scheduleAutoplayWatchdog(videoId);
      return true;
    } catch {
      return false;
    }
  };

  // Expose synchronous user-gesture bridge so taps call loadVideoById/playVideo immediately
  useEffect(() => {
    window.__starplay_play_immediate = (videoId, opts) => {
      if (!videoId) return;
      unlockAudioGesture();
      currentTrackIdRef.current = videoId;
      isPlayingRef.current = true;
      loadVideoOnPlayer(videoId, opts);
    };

    window.__starplay_resume_immediate = () => {
      unlockAudioGesture();
      isPlayingRef.current = true;
      const player = playerRef.current;
      if (!player || !isReadyRef.current) return;
      try {
        if (!isMutedRef.current) {
          tempMutedForAutoplayRef.current = false;
          player.unMute();
          player.setVolume(volumeRef.current);
        }
        player.playVideo();
      } catch {}
    };

    window.__starplay_pause_immediate = () => {
      isPlayingRef.current = false;
      clearRetryTimers();
      const player = playerRef.current;
      if (!player || !isReadyRef.current) return;
      try {
        player.pauseVideo();
      } catch {}
    };

    window.__starplay_seek = (newTime: number) => {
      const player = playerRef.current;
      if (player && isReadyRef.current && typeof player.seekTo === 'function') {
        try {
          player.seekTo(newTime, true);
        } catch {}
      }
    };

    return () => {
      clearRetryTimers();
      delete window.__starplay_play_immediate;
      delete window.__starplay_resume_immediate;
      delete window.__starplay_pause_immediate;
      delete window.__starplay_seek;
    };
  }, []);

  // Unmute automatically on the next user interaction if autoplay ever had to fall back to muted
  useEffect(() => {
    const unlockSound = () => {
      if (!tempMutedForAutoplayRef.current || isMutedRef.current) return;
      const player = playerRef.current;
      if (player && isReadyRef.current) {
        try {
          tempMutedForAutoplayRef.current = false;
          player.unMute();
          player.setVolume(volumeRef.current);
        } catch {}
      }
    };
    window.addEventListener('pointerdown', unlockSound, { passive: true, capture: true });
    return () => window.removeEventListener('pointerdown', unlockSound, { capture: true } as EventListenerOptions);
  }, []);

  // Listen for Picture-in-Picture requests from FullscreenPlayer menu
  useEffect(() => {
    const handleRequestPiP = async () => {
      const player = playerRef.current;
      const iframe = player && typeof player.getIframe === 'function' ? (player.getIframe() as HTMLIFrameElement | null) : null;
      const winAny = window as unknown as {
        documentPictureInPicture?: {
          requestWindow?: (opts?: { width?: number; height?: number }) => Promise<Window>;
        };
      };

      if (iframe && typeof iframe.requestFullscreen === 'function' && !winAny.documentPictureInPicture?.requestWindow) {
        try {
          if (document.pictureInPictureEnabled && typeof (iframe as unknown as { requestPictureInPicture?: () => Promise<void> }).requestPictureInPicture === 'function') {
            await (iframe as unknown as { requestPictureInPicture: () => Promise<void> }).requestPictureInPicture();
            return;
          }
        } catch {}
        window.dispatchEvent(
          new CustomEvent('starplay-toast', {
            detail: 'Janela flutuante indisponível neste navegador.',
          })
        );
        return;
      }

      if (winAny.documentPictureInPicture?.requestWindow && iframe) {
        try {
          const pipWin = await winAny.documentPictureInPicture.requestWindow({
            width: 400,
            height: 225,
          });
          pipWin.document.body.style.margin = '0';
          pipWin.document.body.style.background = '#000';
          const videoId = currentTrackIdRef.current;
          if (videoId) {
            const currentSec =
              player && typeof player.getCurrentTime === 'function'
                ? Math.floor(player.getCurrentTime() || 0)
                : 0;
            const pipFrame = pipWin.document.createElement('iframe');
            pipFrame.src = `https://www.youtube.com/embed/${videoId}?autoplay=1&start=${currentSec}&playsinline=1&rel=0`;
            pipFrame.allow = 'autoplay; encrypted-media; picture-in-picture';
            pipFrame.style.width = '100vw';
            pipFrame.style.height = '100vh';
            pipFrame.style.border = '0';
            pipWin.document.body.appendChild(pipFrame);
          }
          return;
        } catch {
          window.dispatchEvent(
            new CustomEvent('starplay-toast', {
              detail: 'Não foi possível abrir a janela flutuante.',
            })
          );
          return;
        }
      }

      window.dispatchEvent(
        new CustomEvent('starplay-toast', {
          detail: 'Janela flutuante indisponível neste navegador.',
        })
      );
    };

    window.addEventListener('starplay-request-pip', handleRequestPiP);
    return () => window.removeEventListener('starplay-request-pip', handleRequestPiP);
  }, []);

  // Load YouTube IFrame API script once AND pre-warm the single reusable player instance
  // so the very first user tap invokes loadVideoById() synchronously inside the tap gesture.
  useEffect(() => {
    const initPlayerOnce = () => {
      if (playerRef.current || initializingRef.current) return;
      const container = document.getElementById('starplay-yt-iframe');
      if (!container || !window.YT || !window.YT.Player) return;

      initializingRef.current = true;

      playerRef.current = new window.YT.Player('starplay-yt-iframe', {
        host: 'https://www.youtube.com',
        playerVars: {
          autoplay: 1,
          controls: 1,
          disablekb: 0,
          enablejsapi: 1,
          fs: 1,
          iv_load_policy: 3,
          modestbranding: 1,
          playsinline: 1,
          rel: 0,
          origin: window.location.origin,
        },
        events: {
          onReady: (event: any) => {
            isReadyRef.current = true;
            initializingRef.current = false;
            try {
              hardenIframeAttributes(
                typeof event.target.getIframe === 'function' ? event.target.getIframe() : null
              );
            } catch {}

            const pending = pendingVideoRef.current;
            const targetId = pending?.id || currentTrackIdRef.current;
            if (targetId && isPlayingRef.current) {
              loadVideoOnPlayer(targetId, {
                muted: pending?.muted ?? isMutedRef.current,
                volume: pending?.volume ?? volumeRef.current,
                playbackRate: pending?.playbackRate ?? playbackRateRef.current,
              });
            }
          },
          onStateChange: (event: any) => {
            const state = event.data;
            if (state === 0) {
              clearRetryTimers();
              nextTrackRef.current();
            } else if (state === 1) {
              clearRetryTimers();
              setIsPlaying(true);
              if (tempMutedForAutoplayRef.current && !isMutedRef.current) {
                try {
                  tempMutedForAutoplayRef.current = false;
                  event.target.unMute();
                  event.target.setVolume(volumeRef.current);
                } catch {}
              }
              try {
                const d = event.target.getDuration();
                if (d && d > 0) setDuration(d);
              } catch {}
            } else if (state === 2) {
              // Ignore brief spurious pause right after switching/loading a new video
              const elapsedSinceLoad = Date.now() - lastImmediateLoadRef.current.at;
              if (elapsedSinceLoad < 1400 && isPlayingRef.current) {
                try {
                  event.target.playVideo();
                } catch {}
                return;
              }
              setIsPlaying(false);
            } else if ((state === -1 || state === 5) && isPlayingRef.current) {
              const elapsedSinceLoad = Date.now() - lastImmediateLoadRef.current.at;
              if (elapsedSinceLoad < 3000) {
                try {
                  event.target.playVideo();
                } catch {}
              }
            }
          },
        },
      });
    };

    if (window.YT && window.YT.Player) {
      initPlayerOnce();
    } else {
      const existingScript = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
      const prevReady = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        if (typeof prevReady === 'function') {
          try {
            prevReady();
          } catch {}
        }
        initPlayerOnce();
      };
      if (!existingScript) {
        const tag = document.createElement('script');
        tag.src = 'https://www.youtube.com/iframe_api';
        const firstScriptTag = document.getElementsByTagName('script')[0];
        if (firstScriptTag && firstScriptTag.parentNode) {
          firstScriptTag.parentNode.insertBefore(tag, firstScriptTag);
        } else {
          document.head.appendChild(tag);
        }
      }
    }
  }, []);

  // Fallback load if currentTrack changed without going through __starplay_play_immediate
  useEffect(() => {
    if (!currentTrack) {
      clearRetryTimers();
      pendingVideoRef.current = null;
      lastImmediateLoadRef.current = { id: '', at: 0 };
      if (playerRef.current && isReadyRef.current) {
        try {
          playerRef.current.stopVideo();
        } catch {}
      }
      return;
    }

    const justLoaded =
      lastImmediateLoadRef.current.id === currentTrack.id &&
      Date.now() - lastImmediateLoadRef.current.at < 2000;
    if (justLoaded) {
      return;
    }

    loadVideoOnPlayer(currentTrack.id, {
      muted: isMutedRef.current,
      volume: volumeRef.current,
      playbackRate: playbackRateRef.current,
    });
  }, [currentTrack?.id]);

  // Handle Play / Pause sync
  useEffect(() => {
    if (!playerRef.current || !isReadyRef.current || !currentTrack) return;
    try {
      if (isPlaying) {
        playerRef.current.playVideo();
      } else {
        playerRef.current.pauseVideo();
      }
    } catch {}
  }, [isPlaying, Boolean(currentTrack)]);

  // Handle Playback rate sync
  useEffect(() => {
    if (!playerRef.current || !isReadyRef.current) return;
    try {
      playerRef.current.setPlaybackRate(playbackRate);
    } catch {}
  }, [playbackRate]);

  // Handle Volume & Mute sync
  useEffect(() => {
    if (!playerRef.current || !isReadyRef.current) return;
    try {
      if (isMuted) {
        playerRef.current.mute();
      } else {
        tempMutedForAutoplayRef.current = false;
        playerRef.current.unMute();
        playerRef.current.setVolume(volume);
      }
    } catch {}
  }, [volume, isMuted]);

  // High-precision time polling
  useEffect(() => {
    if (pollIntervalRef.current) {
      clearInterval(pollIntervalRef.current);
      pollIntervalRef.current = null;
    }

    if (isPlaying && currentTrack) {
      pollIntervalRef.current = window.setInterval(() => {
        const player = playerRef.current;
        if (player && isReadyRef.current && typeof player.getCurrentTime === 'function') {
          try {
            const time = player.getCurrentTime();
            if (typeof time === 'number' && !isNaN(time)) {
              setCurrentTime(time);
            }
            const dur = player.getDuration();
            if (typeof dur === 'number' && dur > 0 && dur !== duration) {
              setDuration(dur);
            }
          } catch {}
        }
      }, 400);
    }

    return () => {
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
      }
    };
  }, [isPlaying, duration, Boolean(currentTrack)]);

  const isVideoVisible = Boolean(
    currentTrack && mode === 'video' && isFullscreenOpen && !isAmoledSaver
  );

  // Lock the single authoritative YouTube iframe precisely onto #starplay-media-stage
  // using its unscaled layout coordinates so FullscreenPlayer can drive synchronized
  // drag/open/close transforms in the exact same requestAnimationFrame.
  // Never recreate, remove, or reload the iframe.
  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;

    let closeTimer: number | null = null;
    let rafId: number | null = null;
    let resizeObserver: ResizeObserver | null = null;

    const parkOffscreen = () => {
      wrapper.classList.remove('arrastando', 'soltando');
      wrapper.style.position = 'fixed';
      wrapper.style.top = '-9999px';
      wrapper.style.left = '-9999px';
      wrapper.style.width = '1px';
      wrapper.style.height = '1px';
      wrapper.style.opacity = '0';
      wrapper.style.visibility = 'hidden';
      wrapper.style.pointerEvents = 'none';
      wrapper.style.clipPath = '';
      wrapper.style.transform = '';
      wrapper.style.transformOrigin = '0 0';
      wrapper.style.transition = '';
      wrapper.style.zIndex = '-1';
      wrapper.dataset.baseLeft = '';
      wrapper.dataset.baseTop = '';
      wrapper.dataset.baseWidth = '';
      wrapper.dataset.baseHeight = '';
    };

    const measureUnscaledStage = (stage: HTMLElement, scroller: HTMLElement) => {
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
      return {
        left,
        top,
        width: stage.offsetWidth,
        height: stage.offsetHeight,
      };
    };

    const syncToStage = () => {
      const stage = document.getElementById('starplay-media-stage');
      const scroller = document.getElementById('starplay-player-scroll');
      if (!stage || !scroller) {
        parkOffscreen();
        return;
      }

      const rect = measureUnscaledStage(stage, scroller);
      if (rect.width <= 0 || rect.height <= 0) {
        parkOffscreen();
        return;
      }

      wrapper.dataset.baseLeft = String(rect.left);
      wrapper.dataset.baseTop = String(rect.top);
      wrapper.dataset.baseWidth = String(rect.width);
      wrapper.dataset.baseHeight = String(rect.height);

      // Compute clipping against header/viewport in unscaled coords
      const header = document.getElementById('starplay-player-header');
      let headerBottom = 0;
      if (header) {
        let hTop = 0;
        let hel: HTMLElement | null = header;
        while (hel && hel !== scroller) {
          hTop += hel.offsetTop;
          hel = hel.offsetParent as HTMLElement | null;
        }
        headerBottom = hTop + header.offsetHeight - scroller.scrollTop;
      }
      const clipTop = Math.max(0, headerBottom - rect.top);
      const clipBottom = Math.max(0, rect.top + rect.height - window.innerHeight);

      wrapper.style.position = 'fixed';
      wrapper.style.top = `${rect.top}px`;
      wrapper.style.left = `${rect.left}px`;
      wrapper.style.width = `${rect.width}px`;
      wrapper.style.height = `${rect.height}px`;
      wrapper.style.borderRadius = '1.5rem';
      wrapper.style.overflow = 'hidden';
      wrapper.style.zIndex = '55';
      wrapper.style.transformOrigin = '0 0';

      const hiddenByClip = clipTop >= rect.height || clipBottom >= rect.height;
      wrapper.style.visibility = hiddenByClip ? 'hidden' : 'visible';
      wrapper.style.clipPath =
        clipTop > 0 || clipBottom > 0
          ? `inset(${clipTop}px 0px ${clipBottom}px 0px round 1.5rem)`
          : '';

      const isAnimatingOrDragging =
        scroller.classList.contains('arrastando') ||
        scroller.classList.contains('soltando');

      if (!isAnimatingOrDragging) {
        wrapper.style.opacity = hiddenByClip ? '0' : '1';
        wrapper.style.pointerEvents = hiddenByClip ? 'none' : 'auto';
        wrapper.style.transform = 'translate3d(0px, 0px, 0px) scale(1)';
      } else {
        wrapper.style.pointerEvents = 'none';
      }
    };

    if (!isVideoVisible) {
      // If closing from fullscreen video mode (not switching to audio/amoled),
      // keep it animating out with the sheet for 320ms before parking with visibility: hidden.
      const scroller = document.getElementById('starplay-player-scroll');
      const shouldWaitForClose =
        currentTrack && mode === 'video' && !isAmoledSaver && scroller;
      if (shouldWaitForClose) {
        wrapper.style.pointerEvents = 'none';
        closeTimer = window.setTimeout(parkOffscreen, 340);
      } else {
        parkOffscreen();
      }
      return () => {
        if (closeTimer !== null) window.clearTimeout(closeTimer);
      };
    }

    const scheduleSync = () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(syncToStage);
    };

    syncToStage();
    const t1 = window.setTimeout(syncToStage, 40);
    const t2 = window.setTimeout(syncToStage, 180);
    const t3 = window.setTimeout(syncToStage, 350);

    const stageEl = document.getElementById('starplay-media-stage');
    if (stageEl && typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(scheduleSync);
      resizeObserver.observe(stageEl);
    }

    window.addEventListener('scroll', scheduleSync, { passive: true, capture: true });
    window.addEventListener('resize', scheduleSync, { passive: true });
    window.addEventListener('orientationchange', scheduleSync, { passive: true });
    window.addEventListener('starplay-player-sync', scheduleSync);

    return () => {
      if (closeTimer !== null) window.clearTimeout(closeTimer);
      if (rafId !== null) cancelAnimationFrame(rafId);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      if (resizeObserver) resizeObserver.disconnect();
      window.removeEventListener('scroll', scheduleSync, { capture: true } as EventListenerOptions);
      window.removeEventListener('resize', scheduleSync);
      window.removeEventListener('orientationchange', scheduleSync);
      window.removeEventListener('starplay-player-sync', scheduleSync);
    };
  }, [isVideoVisible, currentTrack?.id, mode, isAmoledSaver]);

  return (
    <div
      ref={wrapperRef}
      id="starplay-yt-shell"
      className="starplay-yt-wrapper fixed -top-[9999px] -left-[9999px] w-[1px] h-[1px] opacity-0 pointer-events-none bg-black"
      style={{ visibility: 'hidden' }}
    >
      <div id="starplay-yt-iframe" className="w-full h-full" />
    </div>
  );
};
