import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  Track,
  Channel,
  PlaybackRate,
  RepeatMode,
  PlayerMode,
  SleepTimerOption,
  Playlist,
  UserSettings,
  AccentConfig,
  AppTheme,
} from '../types';
import { getAccentConfig, normalizeAccentId } from '../utils/accent';
import {
  auth,
  signInWithGoogle,
  checkGoogleRedirectResult,
  signInWithUsername,
  signUpWithUsername,
  claimInitialUsernameForGoogle,
  createPasswordForCurrentUser,
  changePasswordForCurrentUser,
  linkGoogleToCurrentUser,
  hasPasswordProvider,
  hasGoogleProvider,
  waitForPendingAuthSetup,
  logOutUser,
  getUserProfile,
  saveUserProfile,
  fetchUserPlaylists,
  savePlaylistToFirestore,
  deletePlaylistFromFirestore,
  fetchUserFavorites,
  saveFavoriteToFirestore,
  removeFavoriteFromFirestore,
  fetchUserHistory,
  saveHistoryToFirestore,
  clearUserHistoryInFirestore,
  fetchUserPrefsRemote,
  saveUserPrefsRemote,
  saveFollowedChannelsRemote,
  UserProfile,
} from '../services/firebase';
import { onAuthStateChanged, User as FirebaseUser } from 'firebase/auth';

export type AppTab = 'home' | 'search' | 'library' | 'settings';

interface PlayerContextType {
  currentTrack: Track | null;
  queue: Track[];
  queueIndex: number;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  playbackRate: PlaybackRate;
  mode: PlayerMode;
  repeatMode: RepeatMode;
  isShuffle: boolean;
  volume: number;
  isMuted: boolean;
  isAmoledSaver: boolean;
  isFullscreenOpen: boolean;
  sleepTimerOption: SleepTimerOption;
  sleepTimerMinutes: number | null;
  sleepTimerRemaining: number | null;
  favorites: Track[];
  history: Track[];
  playlists: Playlist[];
  settings: UserSettings;
  currentAccent: AccentConfig;
  firebaseUser: FirebaseUser | null;
  userProfile: UserProfile | null;
  authLoading: boolean;
  hasPassword: boolean;
  hasGoogle: boolean;
  needsUsernameSetup: boolean;
  googleRedirectError: string | null;
  clearGoogleRedirectError: () => void;

  // Navigation & overlays
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  isProfileScreenOpen: boolean;
  setIsProfileScreenOpen: (open: boolean) => void;

  // Search history
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  recentSearches: string[];
  addRecentSearch: (q: string) => void;
  removeRecentSearch: (q: string) => void;
  clearRecentSearches: () => void;

  // Channels & following
  followedChannels: Channel[];
  toggleFollowChannel: (ch: { id?: string; name: string; avatar?: string; subscribers?: string }) => void;
  isChannelFollowed: (channelName: string) => boolean;
  selectedChannelName: string | null;
  openChannelModal: (channelName: string) => void;
  closeChannelModal: () => void;

  // Player actions
  playTrack: (track: Track, newQueue?: Track[], options?: { openFullscreen?: boolean }) => void;
  togglePlay: () => void;
  seekTo: (seconds: number) => void;
  nextTrack: () => void;
  prevTrack: () => void;
  setPlaybackRate: (rate: PlaybackRate) => void;
  setMode: (mode: PlayerMode) => void;
  toggleRepeat: () => void;
  toggleShuffle: () => void;
  setVolume: (v: number) => void;
  toggleMute: () => void;
  toggleAmoledSaver: () => void;
  setIsFullscreenOpen: (open: boolean) => void;
  dismissPlayer: () => void;
  setSleepTimer: (opt: SleepTimerOption) => void;
  setSleepTimerMinutes: (minutes: number | null) => void;
  addToQueue: (track: Track) => void;
  removeFromQueue: (index: number) => void;
  reorderQueue: (fromIdx: number, toIdx: number) => void;
  clearQueue: () => void;
  toggleFavorite: (track: Track) => void;
  isFavorite: (trackId: string) => boolean;
  clearHistory: () => void;

  // Playlist CRUD
  createPlaylist: (
    title: string,
    description?: string,
    coverGradient?: string,
    coverImage?: string
  ) => Playlist;
  updatePlaylist: (
    playlistId: string,
    updates: Partial<Pick<Playlist, 'title' | 'description' | 'coverGradient' | 'coverImage'>>
  ) => void;
  renamePlaylist: (playlistId: string, newTitle: string) => void;
  deletePlaylist: (id: string) => void;
  addTrackToPlaylist: (playlistId: string, track: Track) => void;
  removeTrackFromPlaylist: (playlistId: string, trackId: string) => void;

  updateSettings: (partial: Partial<UserSettings>) => void;
  updateProfile: (partial: Partial<UserProfile>) => Promise<void>;
  loginGoogle: () => Promise<void>;
  loginWithUsername: (username: string, password: string) => Promise<void>;
  registerWithUsername: (displayName: string, username: string, password: string) => Promise<void>;
  completeGoogleUsername: (displayName: string, username: string) => Promise<void>;
  createPassword: (newPassword: string) => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  linkGoogle: () => Promise<void>;
  refreshAuthProviders: () => void;
  logout: () => Promise<void>;
  setCurrentTime: (time: number) => void;
  setDuration: (dur: number) => void;
  setIsPlaying: (playing: boolean) => void;
}

const PlayerContext = createContext<PlayerContextType | null>(null);

const FAVORITES_KEY = 'starplay_favorites_v2';
const HISTORY_KEY = 'starplay_history_v2';
const PLAYLISTS_KEY = 'starplay_playlists_v2';
const SETTINGS_KEY = 'starplay_settings_v2';
const RECENT_SEARCHES_KEY = 'starplay_recent_searches_v2';
const FOLLOWED_CHANNELS_KEY = 'starplay_followed_channels_v2';

const DEFAULT_SETTINGS: UserSettings = {
  defaultMode: 'audio',
  autoPlayNext: true,
  strictFilter: true,
  theme: 'amoled',
  accentColor: 'roxo',
  animationSpeed: 'normal',
  contentTopic: '',
};

function normalizeThemeMode(raw?: unknown): AppTheme {
  if (raw === 'light') return 'light';
  if (raw === 'amoled_black' || raw === 'dark' || raw === 'amoled-pure') return 'amoled_black';
  return 'amoled';
}

function normalizePlaylist(raw: any): Playlist {
  const title = String(raw?.title || raw?.name || 'Playlist');
  const createdAt = typeof raw?.createdAt === 'number' ? raw.createdAt : Date.now();
  return {
    id: String(raw?.id || `pl-${createdAt}`),
    title,
    name: title,
    description: typeof raw?.description === 'string' ? raw.description : '',
    coverGradient: typeof raw?.coverGradient === 'string' && raw.coverGradient
      ? raw.coverGradient
      : 'from-violet-600 to-indigo-950',
    coverImage: typeof raw?.coverImage === 'string' ? raw.coverImage : '',
    tracks: Array.isArray(raw?.tracks) ? raw.tracks : [],
    createdAt,
    updatedAt: typeof raw?.updatedAt === 'number' ? raw.updatedAt : createdAt,
  };
}

export const PlayerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [isProfileScreenOpen, setIsProfileScreenOpen] = useState<boolean>(false);

  const [currentTrack, setCurrentTrack] = useState<Track | null>(null);
  const [queue, setQueue] = useState<Track[]>([]);
  const [queueIndex, setQueueIndex] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(240);
  const [playbackRate, setPlaybackRate] = useState<PlaybackRate>(1);
  const [mode, setMode] = useState<PlayerMode>('audio');
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('off');
  const [isShuffle, setIsShuffle] = useState<boolean>(false);
  const [volume, setVolume] = useState<number>(100);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [isAmoledSaver, setIsAmoledSaver] = useState<boolean>(false);
  const [isFullscreenOpen, setIsFullscreenOpen] = useState<boolean>(false);
  const [sleepTimerOption, setSleepTimerOption] = useState<SleepTimerOption>('off');
  const [sleepTimerRemaining, setSleepTimerRemaining] = useState<number | null>(null);
  const pushedPlayerHistoryRef = useRef<boolean>(false);
  const closingFromPopstateRef = useRef<boolean>(false);

  // Sync device/browser Back button with fullscreen player so Back minimizes instead of leaving the app
  useEffect(() => {
    if (typeof window === 'undefined') return;

    if (isFullscreenOpen) {
      if (!pushedPlayerHistoryRef.current) {
        try {
          window.history.pushState({ ...(window.history.state || {}), starplayPlayer: true }, '');
          pushedPlayerHistoryRef.current = true;
        } catch {
          // ignore if history API is restricted in sandboxed iframe
        }
      }
    } else {
      if (closingFromPopstateRef.current) {
        closingFromPopstateRef.current = false;
        pushedPlayerHistoryRef.current = false;
      } else if (pushedPlayerHistoryRef.current) {
        pushedPlayerHistoryRef.current = false;
        try {
          if (window.history.state?.starplayPlayer) {
            window.history.back();
          }
        } catch {
          // ignore
        }
      }
    }
  }, [isFullscreenOpen]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPopState = () => {
      if (isFullscreenOpen) {
        closingFromPopstateRef.current = true;
        pushedPlayerHistoryRef.current = false;
        setIsFullscreenOpen(false);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [isFullscreenOpen]);

  // Search state
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedChannelName, setSelectedChannelName] = useState<string | null>(null);

  // Auth & Profile state
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const firebaseUserRef = useRef<FirebaseUser | null>(null);
  firebaseUserRef.current = firebaseUser;

  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [providerRefreshTick, setProviderRefreshTick] = useState<number>(0);
  const [googleRedirectError, setGoogleRedirectError] = useState<string | null>(null);
  const prefsHydratedForUidRef = useRef<string | null>(null);
  const prefsSaveTimerRef = useRef<number | null>(null);

  const hasPassword = useMemo(() => {
    void providerRefreshTick;
    return hasPasswordProvider(auth.currentUser || firebaseUser);
  }, [firebaseUser, providerRefreshTick]);

  const hasGoogle = useMemo(() => {
    void providerRefreshTick;
    return hasGoogleProvider(auth.currentUser || firebaseUser);
  }, [firebaseUser, providerRefreshTick]);

  const needsUsernameSetup = Boolean(
    firebaseUser && !authLoading && userProfile && (!userProfile.username || !userProfile.username.trim())
  );

  const refreshAuthProviders = useCallback(() => {
    setProviderRefreshTick((t) => t + 1);
    if (auth.currentUser) {
      setFirebaseUser(auth.currentUser);
    }
  }, []);

  const clearGoogleRedirectError = useCallback(() => {
    setGoogleRedirectError(null);
  }, []);

  const activeScope = firebaseUser?.uid || 'guest';

  const getScopedKey = (base: string, scope: string) => `${base}_${scope}`;

  const readScopedList = <T,>(base: string, scope: string): T[] => {
    try {
      const saved = localStorage.getItem(getScopedKey(base, scope));
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  };

  const [favorites, setFavorites] = useState<Track[]>(() => readScopedList<Track>(FAVORITES_KEY, 'guest'));
  const [history, setHistory] = useState<Track[]>(() => readScopedList<Track>(HISTORY_KEY, 'guest'));
  const [playlists, setPlaylists] = useState<Playlist[]>(() =>
    readScopedList<any>(PLAYLISTS_KEY, 'guest').map(normalizePlaylist)
  );
  const [recentSearches, setRecentSearches] = useState<string[]>(() =>
    readScopedList<string>(RECENT_SEARCHES_KEY, 'guest')
  );
  const [followedChannels, setFollowedChannels] = useState<Channel[]>(() => {
    try {
      const saved = localStorage.getItem(FOLLOWED_CHANNELS_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [settings, setSettings] = useState<UserSettings>(() => {
    try {
      const saved = localStorage.getItem(SETTINGS_KEY);
      if (!saved) return DEFAULT_SETTINGS;
      const parsed = JSON.parse(saved);
      return {
        ...DEFAULT_SETTINGS,
        ...parsed,
        theme: normalizeThemeMode(parsed?.theme ?? parsed?.mode),
        accentColor: normalizeAccentId(parsed?.accentColor ?? parsed?.accentColorId),
      };
    } catch {
      return DEFAULT_SETTINGS;
    }
  });

  const currentAccent = useMemo(() => getAccentConfig(settings.accentColor), [settings.accentColor]);

  // Check Google redirect result once on startup (for GitHub Pages / mobile fallback)
  useEffect(() => {
    let active = true;
    checkGoogleRedirectResult().then(({ error }) => {
      if (active && error) {
        setGoogleRedirectError(error);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Listen to Firebase Auth state (awaits pending signup transaction to avoid race condition)
  useEffect(() => {
    let cancelled = false;
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (user) {
        await waitForPendingAuthSetup();
      }
      if (cancelled) return;

      setFirebaseUser(user);
      setProviderRefreshTick((t) => t + 1);

      if (user) {
        setFavorites(readScopedList<Track>(FAVORITES_KEY, user.uid));
        setHistory(readScopedList<Track>(HISTORY_KEY, user.uid));
        setPlaylists(readScopedList<any>(PLAYLISTS_KEY, user.uid).map(normalizePlaylist));
        setRecentSearches(readScopedList<string>(RECENT_SEARCHES_KEY, user.uid));

        try {
          let profile = await getUserProfile(user.uid);
          if (!profile) {
            profile = {
              uid: user.uid,
              displayName: (user.displayName || '').slice(0, 100),
              username: '',
              photoURL: '',
              bio: '',
              bannerURL: '',
              createdAt: Date.now(),
            };
            profile = await saveUserProfile(user.uid, profile);
          }
          if (cancelled) return;
          setUserProfile(profile);

          const [cloudFavs, cloudHistory, cloudPlaylists, cloudPrefs] = await Promise.all([
            fetchUserFavorites(user.uid).catch(() => []),
            fetchUserHistory(user.uid).catch(() => []),
            fetchUserPlaylists(user.uid).catch(() => []),
            fetchUserPrefsRemote(user.uid),
          ]);
          if (cancelled) return;

          setFavorites(cloudFavs);
          setHistory(cloudHistory);
          setPlaylists(cloudPlaylists.map(normalizePlaylist));
          if (cloudPrefs) {
            if (Array.isArray(cloudPrefs.followedChannels)) {
              setFollowedChannels(cloudPrefs.followedChannels);
            }
            setSettings((prev) => ({
              ...prev,
              theme: cloudPrefs.theme ? normalizeThemeMode(cloudPrefs.theme) : prev.theme,
              accentColor: cloudPrefs.accentColor
                ? normalizeAccentId(cloudPrefs.accentColor)
                : prev.accentColor,
              animationSpeed:
                cloudPrefs.animationSpeed === 'fast' || cloudPrefs.animationSpeed === 'off'
                  ? cloudPrefs.animationSpeed
                  : cloudPrefs.animationSpeed === 'normal'
                  ? 'normal'
                  : prev.animationSpeed,
              defaultMode: cloudPrefs.defaultMode ?? prev.defaultMode,
              autoPlayNext:
                typeof cloudPrefs.autoPlayNext === 'boolean'
                  ? cloudPrefs.autoPlayNext
                  : prev.autoPlayNext,
              strictFilter:
                typeof cloudPrefs.strictFilter === 'boolean'
                  ? cloudPrefs.strictFilter
                  : prev.strictFilter,
              contentTopic:
                typeof cloudPrefs.contentTopic === 'string'
                  ? cloudPrefs.contentTopic
                  : prev.contentTopic,
            }));
          }
          prefsHydratedForUidRef.current = user.uid;
        } catch (err) {
          console.error('Erro ao sincronizar perfil do Firebase:', err);
        }
      } else {
        prefsHydratedForUidRef.current = null;
        setUserProfile(null);
        setFavorites(readScopedList<Track>(FAVORITES_KEY, 'guest'));
        setHistory(readScopedList<Track>(HISTORY_KEY, 'guest'));
        setPlaylists(readScopedList<any>(PLAYLISTS_KEY, 'guest').map(normalizePlaylist));
        setRecentSearches(readScopedList<string>(RECENT_SEARCHES_KEY, 'guest'));
      }
      if (!cancelled) {
        setAuthLoading(false);
      }
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  // Sync settings and theme on DOM
  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {}

    const root = document.documentElement;
    const body = document.body;
    const mode = normalizeThemeMode(settings.theme);
    const accent = normalizeAccentId(settings.accentColor);
    const dataTheme = mode === 'light' ? 'light' : mode === 'amoled_black' ? 'amoled-pure' : 'oled';
    const bgHex = mode === 'light' ? '#f4f6fa' : '#000000';

    root.setAttribute('data-theme', dataTheme);
    root.setAttribute('data-accent', accent);
    const animSpeed = settings.animationSpeed || 'normal';
    if (animSpeed === 'normal') {
      root.removeAttribute('data-anim-speed');
    } else {
      root.setAttribute('data-anim-speed', animSpeed);
    }
    root.style.backgroundColor = bgHex;
    body.style.backgroundColor = bgHex;

    root.classList.remove('dark', 'light');
    body.classList.remove('mode-light', 'mode-amoled-pure', 'mode-amoled');

    if (mode === 'light') {
      root.classList.add('light');
      body.classList.add('mode-light');
    } else if (mode === 'amoled_black') {
      root.classList.add('dark');
      body.classList.add('mode-amoled-pure');
    } else {
      root.classList.add('dark');
      body.classList.add('mode-amoled');
    }

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', bgHex);
    const metaScheme = document.querySelector('meta[name="color-scheme"]');
    if (metaScheme) metaScheme.setAttribute('content', mode === 'light' ? 'light' : 'dark');

    // Debounced remote sync of user preferences bound to uid
    const uid = firebaseUserRef.current?.uid;
    if (uid && prefsHydratedForUidRef.current === uid) {
      if (prefsSaveTimerRef.current) window.clearTimeout(prefsSaveTimerRef.current);
      prefsSaveTimerRef.current = window.setTimeout(() => {
        saveUserPrefsRemote(uid, {
          theme: settings.theme,
          accentColor: settings.accentColor,
          animationSpeed: settings.animationSpeed || 'normal',
          defaultMode: settings.defaultMode,
          autoPlayNext: settings.autoPlayNext,
          strictFilter: settings.strictFilter,
          contentTopic: settings.contentTopic || '',
        }).catch(() => {});
      }, 600);
    }

    return () => {
      if (prefsSaveTimerRef.current) {
        window.clearTimeout(prefsSaveTimerRef.current);
        prefsSaveTimerRef.current = null;
      }
    };
  }, [settings]);

  // Scoped localStorage backups
  useEffect(() => {
    if (authLoading) return;
    try {
      localStorage.setItem(getScopedKey(FAVORITES_KEY, activeScope), JSON.stringify(favorites));
    } catch {}
  }, [favorites, activeScope, authLoading]);

  useEffect(() => {
    if (authLoading) return;
    try {
      localStorage.setItem(getScopedKey(HISTORY_KEY, activeScope), JSON.stringify(history));
    } catch {}
  }, [history, activeScope, authLoading]);

  useEffect(() => {
    if (authLoading) return;
    try {
      localStorage.setItem(getScopedKey(PLAYLISTS_KEY, activeScope), JSON.stringify(playlists));
    } catch {}
  }, [playlists, activeScope, authLoading]);

  useEffect(() => {
    if (authLoading) return;
    try {
      localStorage.setItem(getScopedKey(RECENT_SEARCHES_KEY, activeScope), JSON.stringify(recentSearches));
    } catch {}
  }, [recentSearches, activeScope, authLoading]);

  useEffect(() => {
    try {
      localStorage.setItem(FOLLOWED_CHANNELS_KEY, JSON.stringify(followedChannels));
    } catch {}
  }, [followedChannels]);

  // Sleep timer countdown
  const timerIntervalRef = useRef<number | null>(null);

  useEffect(() => {
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }

    if (sleepTimerOption === 'off' || sleepTimerOption === 'track') {
      setSleepTimerRemaining(null);
      return;
    }

    const minutes = parseInt(sleepTimerOption, 10);
    if (!isNaN(minutes)) {
      setSleepTimerRemaining(minutes * 60);

      timerIntervalRef.current = window.setInterval(() => {
        setSleepTimerRemaining((prev) => {
          if (prev === null || prev <= 1) {
            if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
            setIsPlaying(false);
            setSleepTimerOption('off');
            return null;
          }
          return prev - 1;
        });
      }, 1000);
    }

    return () => {
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
    };
  }, [sleepTimerOption]);

  const loginGoogle = async () => {
    setGoogleRedirectError(null);
    await signInWithGoogle();
    refreshAuthProviders();
  };

  const loginWithUsername = async (username: string, password: string) => {
    await signInWithUsername(username, password);
    refreshAuthProviders();
  };

  const registerWithUsername = async (displayName: string, username: string, password: string) => {
    const { user, profile } = await signUpWithUsername(displayName, username, password);
    setFirebaseUser(user);
    setUserProfile(profile);
    prefsHydratedForUidRef.current = user.uid;
    refreshAuthProviders();
  };

  const completeGoogleUsername = async (displayName: string, username: string) => {
    const uid = auth.currentUser?.uid || firebaseUser?.uid;
    if (!uid) throw new Error('Usuário não autenticado.');
    const saved = await claimInitialUsernameForGoogle(uid, displayName, username);
    setUserProfile(saved);
    refreshAuthProviders();
  };

  const createPassword = async (newPassword: string) => {
    const username = userProfile?.username || '';
    await createPasswordForCurrentUser(newPassword, username);
    refreshAuthProviders();
  };

  const changePassword = async (currentPassword: string, newPassword: string) => {
    await changePasswordForCurrentUser(currentPassword, newPassword);
    refreshAuthProviders();
  };

  const linkGoogle = async () => {
    await linkGoogleToCurrentUser();
    refreshAuthProviders();
  };

  const logout = async () => {
    try {
      setIsProfileScreenOpen(false);
      await logOutUser();
      setProviderRefreshTick((t) => t + 1);
    } catch {}
  };

  const updateProfile = async (partial: Partial<UserProfile>) => {
    if (!firebaseUser) {
      throw new Error('Usuário não autenticado');
    }
    const base: UserProfile = userProfile || {
      uid: firebaseUser.uid,
      displayName: '',
      username: '',
      photoURL: '',
      bio: '',
      bannerURL: '',
      createdAt: Date.now(),
    };
    const previousUsername = base.username;
    const saved = await saveUserProfile(firebaseUser.uid, { ...base, ...partial, uid: firebaseUser.uid }, previousUsername);
    setUserProfile(saved);
  };

  // Search history helpers
  const addRecentSearch = useCallback((q: string) => {
    const cleaned = q.trim();
    if (!cleaned) return;
    setRecentSearches((prev) => {
      const filtered = prev.filter((item) => item.toLowerCase() !== cleaned.toLowerCase());
      return [cleaned, ...filtered].slice(0, 12);
    });
  }, []);

  const removeRecentSearch = useCallback((q: string) => {
    setRecentSearches((prev) => prev.filter((item) => item !== q));
  }, []);

  const clearRecentSearches = useCallback(() => {
    setRecentSearches([]);
  }, []);

  // Channel following helpers
  const toggleFollowChannel = useCallback(
    (ch: { id?: string; name: string; avatar?: string; subscribers?: string }) => {
      if (!ch.name) return;
      setFollowedChannels((prev) => {
        const exists = prev.some((c) => c.name.toLowerCase() === ch.name.toLowerCase());
        const next: Channel[] = exists
          ? prev.filter((c) => c.name.toLowerCase() !== ch.name.toLowerCase())
          : [
              ...prev,
              {
                id: ch.id || ch.name,
                name: ch.name,
                avatar: ch.avatar || '',
                subscribers: ch.subscribers || 'Criador do YouTube',
                followedAt: Date.now(),
              },
            ];
        const uid = firebaseUserRef.current?.uid;
        if (uid) {
          saveFollowedChannelsRemote(uid, next).catch(() => {});
        }
        return next;
      });
    },
    []
  );

  const isChannelFollowed = useCallback(
    (channelName: string) => {
      if (!channelName) return false;
      return followedChannels.some((c) => c.name.toLowerCase() === channelName.toLowerCase());
    },
    [followedChannels]
  );

  const openChannelModal = useCallback((channelName: string) => {
    if (channelName) setSelectedChannelName(channelName);
  }, []);

  const closeChannelModal = useCallback(() => {
    setSelectedChannelName(null);
  }, []);

  const playTrack = (
    track: Track,
    newQueue?: Track[],
    options?: { openFullscreen?: boolean }
  ) => {
    const shouldOpenFullscreen = options?.openFullscreen !== false;

    // Fire loadVideoById + unMute + playVideo synchronously INSIDE the user's tap gesture
    if (typeof window.__starplay_play_immediate === 'function') {
      window.__starplay_play_immediate(track.id, {
        muted: isMuted,
        volume,
        playbackRate,
      });
    }

    setCurrentTrack(track);
    setIsPlaying(true);
    setCurrentTime(0);
    setDuration(track.duration || 240);

    if (!currentTrack) {
      setMode(settings.defaultMode || 'audio');
    }

    if (shouldOpenFullscreen) {
      setIsFullscreenOpen(true);
    }

    setHistory((prev) => {
      const filtered = prev.filter((t) => t.id !== track.id);
      return [{ ...track, addedAt: Date.now() }, ...filtered].slice(0, 50);
    });

    if (firebaseUser) {
      saveHistoryToFirestore(firebaseUser.uid, track).catch(() => {});
    }

    if (newQueue && newQueue.length > 0) {
      setQueue(newQueue);
      const idx = newQueue.findIndex((t) => t.id === track.id);
      setQueueIndex(idx >= 0 ? idx : 0);
    } else if (queue.length === 0) {
      setQueue([track]);
      setQueueIndex(0);
    } else {
      const existingIdx = queue.findIndex((t) => t.id === track.id);
      if (existingIdx >= 0) {
        setQueueIndex(existingIdx);
      } else {
        const nextQueue = [...queue.slice(0, queueIndex + 1), track, ...queue.slice(queueIndex + 1)];
        setQueue(nextQueue);
        setQueueIndex(queueIndex + 1);
      }
    }
  };

  const togglePlay = () => {
    const next = !isPlaying;
    setIsPlaying(next);
    if (next) {
      window.__starplay_resume_immediate?.();
    } else {
      window.__starplay_pause_immediate?.();
    }
  };

  const seekTo = (seconds: number) => {
    setCurrentTime(seconds);
    if (typeof window.__starplay_seek === 'function') {
      window.__starplay_seek(seconds);
    }
  };

  const nextTrack = () => {
    if (repeatMode === 'track' && currentTrack) {
      seekTo(0);
      setIsPlaying(true);
      window.__starplay_resume_immediate?.();
      return;
    }
    if (sleepTimerOption === 'track') {
      setIsPlaying(false);
      setSleepTimerOption('off');
      return;
    }
    if (queue.length === 0) return;

    if (isShuffle) {
      const nextIdx = Math.floor(Math.random() * queue.length);
      const target = queue[nextIdx];
      setQueueIndex(nextIdx);
      setCurrentTrack(target);
      setCurrentTime(0);
      setIsPlaying(true);
      window.__starplay_play_immediate?.(target.id, { muted: isMuted, volume, playbackRate });
      return;
    }

    const nextIdx = queueIndex + 1;
    if (nextIdx < queue.length) {
      const target = queue[nextIdx];
      setQueueIndex(nextIdx);
      setCurrentTrack(target);
      setCurrentTime(0);
      setIsPlaying(true);
      window.__starplay_play_immediate?.(target.id, { muted: isMuted, volume, playbackRate });
    } else if (repeatMode === 'queue') {
      const target = queue[0];
      setQueueIndex(0);
      setCurrentTrack(target);
      setCurrentTime(0);
      setIsPlaying(true);
      window.__starplay_play_immediate?.(target.id, { muted: isMuted, volume, playbackRate });
    } else {
      setIsPlaying(false);
    }
  };

  const prevTrack = () => {
    if (currentTime > 4) {
      seekTo(0);
      return;
    }
    if (queue.length === 0) return;
    const prevIdx = queueIndex - 1;
    if (prevIdx >= 0) {
      const target = queue[prevIdx];
      setQueueIndex(prevIdx);
      setCurrentTrack(target);
      setCurrentTime(0);
      setIsPlaying(true);
      window.__starplay_play_immediate?.(target.id, { muted: isMuted, volume, playbackRate });
    } else {
      seekTo(0);
    }
  };

  const toggleRepeat = () => {
    setRepeatMode((prev) => (prev === 'off' ? 'queue' : prev === 'queue' ? 'track' : 'off'));
  };

  const toggleShuffle = () => setIsShuffle((prev) => !prev);
  const toggleMute = () => setIsMuted((prev) => !prev);
  const toggleAmoledSaver = () => setIsAmoledSaver((prev) => !prev);

  const dismissPlayer = () => {
    setIsPlaying(false);
    setCurrentTrack(null);
    setQueue([]);
    setQueueIndex(0);
    setIsFullscreenOpen(false);
    setIsAmoledSaver(false);
    if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
    setSleepTimerOption('off');
  };

  const setSleepTimer = (opt: SleepTimerOption) => setSleepTimerOption(opt);

  const setSleepTimerMinutes = (minutes: number | null) => {
    if (minutes === null || !Number.isFinite(minutes) || minutes <= 0) {
      setSleepTimerOption('off');
      return;
    }
    const clamped = Math.min(300, Math.max(1, Math.round(minutes)));
    setSleepTimerOption(String(clamped));
  };

  const sleepTimerMinutes = useMemo(() => {
    if (sleepTimerOption === 'off' || sleepTimerOption === 'track') return null;
    const parsed = parseInt(sleepTimerOption, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }, [sleepTimerOption]);

  const addToQueue = (track: Track) => {
    setQueue((prev) => [...prev, track]);
    if (!currentTrack) playTrack(track, [track], { openFullscreen: false });
  };

  const removeFromQueue = (index: number) => {
    setQueue((prev) => {
      const next = prev.filter((_, i) => i !== index);
      if (index === queueIndex) {
        if (next.length > 0) {
          const nextIdx = Math.min(queueIndex, next.length - 1);
          setQueueIndex(nextIdx);
          setCurrentTrack(next[nextIdx]);
        } else {
          dismissPlayer();
        }
      } else if (index < queueIndex) {
        setQueueIndex(queueIndex - 1);
      }
      return next;
    });
  };

  const reorderQueue = useCallback((fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx) return;
    setQueue((prev) => {
      if (fromIdx < 0 || toIdx < 0 || fromIdx >= prev.length || toIdx >= prev.length) {
        return prev;
      }
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
    setQueueIndex((cur) => {
      if (cur === fromIdx) return toIdx;
      if (fromIdx < cur && toIdx >= cur) return cur - 1;
      if (fromIdx > cur && toIdx <= cur) return cur + 1;
      return cur;
    });
  }, []);

  const clearQueue = () => {
    if (currentTrack) {
      setQueue([currentTrack]);
      setQueueIndex(0);
    } else {
      setQueue([]);
      setQueueIndex(0);
    }
  };

  const isFavorite = (trackId: string) => favorites.some((t) => t.id === trackId);

  const toggleFavorite = (track: Track) => {
    const isFav = isFavorite(track.id);
    setFavorites((prev) => {
      if (isFav) {
        return prev.filter((t) => t.id !== track.id);
      }
      return [{ ...track, addedAt: Date.now() }, ...prev];
    });

    if (firebaseUser) {
      if (isFav) {
        removeFavoriteFromFirestore(firebaseUser.uid, track.id).catch(() => {});
      } else {
        saveFavoriteToFirestore(firebaseUser.uid, track).catch(() => {});
      }
    }
  };

  const clearHistory = () => {
    setHistory([]);
    const uid = firebaseUserRef.current?.uid;
    if (uid) {
      clearUserHistoryInFirestore(uid).catch(() => {});
    }
  };

  // Rich Playlist CRUD
  const createPlaylist = useCallback(
    (
      title: string,
      description = '',
      coverGradient = 'from-violet-600 to-indigo-950',
      coverImage = ''
    ): Playlist => {
      const now = Date.now();
      const cleanTitle = title.trim() || 'Playlist';
      const newPl: Playlist = {
        id: `pl-${now}-${Math.random().toString(36).slice(2, 6)}`,
        title: cleanTitle,
        name: cleanTitle,
        description,
        coverGradient,
        coverImage: coverImage || '',
        tracks: [],
        createdAt: now,
        updatedAt: now,
      };
      setPlaylists((prev) => [newPl, ...prev]);
      const uid = firebaseUserRef.current?.uid;
      if (uid) {
        savePlaylistToFirestore(uid, newPl).catch((err) =>
          console.warn('Playlist create sync warning:', err)
        );
      }
      return newPl;
    },
    []
  );

  const updatePlaylist = useCallback(
    (
      playlistId: string,
      updates: Partial<Pick<Playlist, 'title' | 'description' | 'coverGradient' | 'coverImage'>>
    ) => {
      const uid = firebaseUserRef.current?.uid;
      setPlaylists((prev) =>
        prev.map((pl) => {
          if (pl.id === playlistId) {
            const nextTitle = updates.title !== undefined ? updates.title : pl.title;
            const updated: Playlist = {
              ...pl,
              ...updates,
              title: nextTitle,
              name: nextTitle,
              updatedAt: Date.now(),
            };
            if (uid) {
              savePlaylistToFirestore(uid, updated).catch((err) =>
                console.warn('Playlist update sync warning:', err)
              );
            }
            return updated;
          }
          return pl;
        })
      );
    },
    []
  );

  const renamePlaylist = useCallback((playlistId: string, newTitle: string) => {
    const uid = firebaseUserRef.current?.uid;
    setPlaylists((prev) =>
      prev.map((pl) => {
        if (pl.id === playlistId) {
          const updated: Playlist = {
            ...pl,
            title: newTitle,
            name: newTitle,
            updatedAt: Date.now(),
          };
          if (uid) {
            savePlaylistToFirestore(uid, updated).catch((err) =>
              console.warn('Playlist rename sync warning:', err)
            );
          }
          return updated;
        }
        return pl;
      })
    );
  }, []);

  const deletePlaylist = useCallback((id: string) => {
    setPlaylists((prev) => prev.filter((pl) => pl.id !== id));
    const uid = firebaseUserRef.current?.uid;
    if (uid) {
      deletePlaylistFromFirestore(id).catch((err) =>
        console.warn('Playlist delete sync warning:', err)
      );
    }
  }, []);

  const addTrackToPlaylist = useCallback((playlistId: string, track: Track) => {
    const uid = firebaseUserRef.current?.uid;
    setPlaylists((prev) =>
      prev.map((pl) => {
        if (pl.id === playlistId) {
          if (pl.tracks.some((t) => t.id === track.id)) return pl;
          const updated: Playlist = {
            ...pl,
            tracks: [...pl.tracks, track],
            updatedAt: Date.now(),
          };
          if (uid) {
            savePlaylistToFirestore(uid, updated).catch((err) =>
              console.warn('Playlist track add sync warning:', err)
            );
          }
          return updated;
        }
        return pl;
      })
    );
  }, []);

  const removeTrackFromPlaylist = useCallback((playlistId: string, trackId: string) => {
    const uid = firebaseUserRef.current?.uid;
    setPlaylists((prev) =>
      prev.map((pl) => {
        if (pl.id === playlistId) {
          const updated: Playlist = {
            ...pl,
            tracks: pl.tracks.filter((t) => t.id !== trackId),
            updatedAt: Date.now(),
          };
          if (uid) {
            savePlaylistToFirestore(uid, updated).catch((err) =>
              console.warn('Playlist track remove sync warning:', err)
            );
          }
          return updated;
        }
        return pl;
      })
    );
  }, []);

  const updateSettings = (partial: Partial<UserSettings>) => {
    setSettings((prev) => ({
      ...prev,
      ...partial,
      theme: partial.theme !== undefined ? normalizeThemeMode(partial.theme) : prev.theme,
      accentColor:
        partial.accentColor !== undefined ? normalizeAccentId(partial.accentColor) : prev.accentColor,
    }));
  };

  return (
    <PlayerContext.Provider
      value={{
        currentTrack,
        queue,
        queueIndex,
        isPlaying,
        currentTime,
        duration,
        playbackRate,
        mode,
        repeatMode,
        isShuffle,
        volume,
        isMuted,
        isAmoledSaver,
        isFullscreenOpen,
        sleepTimerOption,
        sleepTimerMinutes,
        sleepTimerRemaining,
        favorites,
        history,
        playlists,
        settings,
        currentAccent,
        firebaseUser,
        userProfile,
        authLoading,
        hasPassword,
        hasGoogle,
        needsUsernameSetup,
        googleRedirectError,
        clearGoogleRedirectError,

        activeTab,
        setActiveTab,
        isProfileScreenOpen,
        setIsProfileScreenOpen,

        searchQuery,
        setSearchQuery,
        recentSearches,
        addRecentSearch,
        removeRecentSearch,
        clearRecentSearches,

        followedChannels,
        toggleFollowChannel,
        isChannelFollowed,
        selectedChannelName,
        openChannelModal,
        closeChannelModal,

        playTrack,
        togglePlay,
        seekTo,
        nextTrack,
        prevTrack,
        setPlaybackRate,
        setMode,
        toggleRepeat,
        toggleShuffle,
        setVolume,
        toggleMute,
        toggleAmoledSaver,
        setIsFullscreenOpen,
        dismissPlayer,
        setSleepTimer,
        setSleepTimerMinutes,
        addToQueue,
        removeFromQueue,
        reorderQueue,
        clearQueue,
        toggleFavorite,
        isFavorite,
        clearHistory,
        createPlaylist,
        updatePlaylist,
        renamePlaylist,
        deletePlaylist,
        addTrackToPlaylist,
        removeTrackFromPlaylist,
        updateSettings,
        updateProfile,
        loginGoogle,
        loginWithUsername,
        registerWithUsername,
        completeGoogleUsername,
        createPassword,
        changePassword,
        linkGoogle,
        refreshAuthProviders,
        logout,
        setCurrentTime,
        setDuration,
        setIsPlaying,
      }}
    >
      {children}
    </PlayerContext.Provider>
  );
};

export const usePlayer = () => {
  const context = useContext(PlayerContext);
  if (!context) {
    throw new Error('usePlayer must be used within a PlayerProvider');
  }
  return context;
};
