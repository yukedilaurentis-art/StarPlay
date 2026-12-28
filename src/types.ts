export interface Track {
  id: string;
  title: string;
  artist: string;
  duration: number;
  durationFormatted: string;
  thumbnail: string;
  highResThumbnail?: string;
  category: string;
  tags?: string[];
  playsCount?: number;
  addedAt?: number;
  publishedAt?: string;
  publishedAgo?: string;
  ago?: string;
  url?: string;
  lyrics?: string[];
  isLive?: boolean;
}

export interface Channel {
  id: string;
  name: string;
  avatar?: string;
  subscribers?: string;
  followedAt?: number;
}

export type PlaybackRate = 0.75 | 1 | 1.25 | 1.5 | 2;
export type RepeatMode = 'off' | 'track' | 'queue';
export type PlayerMode = 'audio' | 'video';
export type SleepTimerOption = 'off' | '15' | '30' | '45' | '60' | '90' | '120' | 'track' | string;

export interface Playlist {
  id: string;
  title: string;
  /** Legacy alias kept optional for backward compatibility with older saved records */
  name?: string;
  description: string;
  coverGradient: string;
  coverImage?: string;
  tracks: Track[];
  createdAt: number;
  updatedAt: number;
}

export type AppTheme = 'amoled_black' | 'amoled' | 'light';
export type AccentColor = 'roxo' | 'rosa' | 'azul' | 'dourado' | 'verde' | 'vermelho';
export type AnimationSpeed = 'normal' | 'fast' | 'off';

export interface AccentConfig {
  id: AccentColor;
  name: string;
  hex: string;
  bgClass: string;
  borderClass: string;
  textClass: string;
  ringClass: string;
  glowClass: string;
}

export interface UserSettings {
  defaultMode: PlayerMode;
  autoPlayNext: boolean;
  strictFilter: boolean;
  theme: AppTheme;
  accentColor: AccentColor;
  animationSpeed?: AnimationSpeed;
  contentTopic?: string;
}

export interface ImagePosition {
  x: number;
  y: number;
  zoom: number;
}

export interface HomeSection {
  key: string;
  title: string;
  videos: Track[];
}
