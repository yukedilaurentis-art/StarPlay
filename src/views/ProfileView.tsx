import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeft,
  ChevronRight,
  Pencil,
  User as UserIcon,
  Crown,
  Play,
  History as HistoryIcon,
  Plus,
  Trash2,
  Shuffle,
  ListVideo,
  Heart,
  FolderPlus,
  Check,
  X,
  ImagePlus,
  Settings,
} from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { DEFAULT_IMAGE_POSITION } from '../services/firebase';
import { ImagePosition, Playlist } from '../types';
import { SmartThumbnail } from '../components/common/SmartThumbnail';

type ProfileTab = 'playlists' | 'history' | 'about';

interface ProfileViewProps {
  onBack: () => void;
  onEdit: () => void;
  onOpenAccountSettings: () => void;
}

function getImageStyle(pos?: ImagePosition): React.CSSProperties {
  const p = pos || DEFAULT_IMAGE_POSITION;
  return {
    objectPosition: `${p.x}% ${p.y}%`,
    transform: `scale(${p.zoom})`,
    transformOrigin: `${p.x}% ${p.y}%`,
  };
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  onBack,
  onEdit,
  onOpenAccountSettings,
}) => {
  const {
    firebaseUser,
    userProfile,
    playlists,
    history,
    favorites,
    settings,
    playTrack,
    createPlaylist,
    deletePlaylist,
    removeTrackFromPlaylist,
  } = usePlayer();

  const [activeTab, setActiveTab] = useState<ProfileTab>('playlists');
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [showCreateForm, setShowCreateForm] = useState<boolean>(false);
  const [newPlaylistName, setNewPlaylistName] = useState<string>('');

  const isLight = settings.theme === 'light';
  const isAmoledPro = settings.theme === 'amoled';

  // Lock background page scroll while profile overlay is active
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  const selectedPlaylist: Playlist | undefined = useMemo(
    () => playlists.find((p) => p.id === selectedPlaylistId),
    [playlists, selectedPlaylistId]
  );

  const memberYear = useMemo(() => {
    const ts = userProfile?.createdAt;
    if (!ts) return new Date().getFullYear();
    return new Date(ts).getFullYear();
  }, [userProfile?.createdAt]);

  const handleCreatePlaylist = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newPlaylistName.trim();
    if (!trimmed) return;
    createPlaylist(trimmed);
    setNewPlaylistName('');
    setShowCreateForm(false);
  };

  const handleShufflePlaylist = (pl: Playlist) => {
    if (pl.tracks.length === 0) return;
    const shuffled = [...pl.tracks].sort(() => Math.random() - 0.5);
    playTrack(shuffled[0], shuffled);
  };

  const displayName = userProfile?.displayName?.trim() || firebaseUser?.displayName?.trim() || '';
  const username = userProfile?.username?.trim() || '';
  const bio = userProfile?.bio?.trim() || '';
  const hasBanner = Boolean(userProfile?.bannerURL);
  const hasAvatar = Boolean(userProfile?.photoURL);
  const avatarInitial = (displayName || username || firebaseUser?.email || '')
    .replace(/^@/, '')
    .trim()
    .charAt(0)
    .toUpperCase();

  const content = (
    <div
      role="region"
      aria-label="Perfil"
      className={`fixed inset-0 z-[35] h-[100dvh] w-full overflow-y-auto overflow-x-hidden animate-[profileFade_200ms_ease-out] ${
        isLight ? 'bg-[#f4f6fa] text-slate-900' : 'bg-black text-white'
      }`}
    >
      <style>{`
        @keyframes profileFade {
          from { opacity: 0; transform: translateY(8px); }
          to { opacity: 1; transform: translateY(0); }
        }
      `}</style>

      {/* Background layer kept strictly behind content */}
      {isAmoledPro && (
        <div aria-hidden="true" className="fixed inset-0 z-0 pointer-events-none overflow-hidden">
          <div className="amoled-glow amoled-glow-top-right" />
          <div className="amoled-glow amoled-glow-mid-left" />
          <div className="amoled-glow amoled-glow-bottom-right" />
          <div className="amoled-grain" />
        </div>
      )}

      {isLight && (
        <div aria-hidden="true" className="fixed inset-0 z-0 pointer-events-none overflow-hidden">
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

      {/* Scrollable profile content with generous bottom clearance for MiniPlayer + BottomNav */}
      <div className="relative z-10 w-full min-h-full pb-[calc(12rem+env(safe-area-inset-bottom,0px))]">
        {/* Banner + Floating Action Buttons + Overlapping Avatar */}
        <div className="relative w-full">
          {/* Top action bar overlaid cleanly inside safe area */}
          <div className="flex items-center justify-between pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-[calc(env(safe-area-inset-top,0px)+1rem)] pb-2.5 relative z-20">
            <button
              type="button"
              onClick={() => {
                if (selectedPlaylist) {
                  setSelectedPlaylistId(null);
                } else {
                  onBack();
                }
              }}
              aria-label="Voltar"
              className="liquid-glass-btn w-10 h-10 rounded-full flex items-center justify-center shrink-0"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={onOpenAccountSettings}
              aria-label="Configurações da conta"
              className="liquid-glass-btn w-10 h-10 rounded-full flex items-center justify-center shrink-0"
            >
              <Settings className="w-5 h-5" />
            </button>
          </div>

          {/* Full proportional cover banner (never clipped to a strip) */}
          <div className="pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))]">
            <div
              onClick={hasBanner ? undefined : onEdit}
              className={`relative w-full h-44 sm:h-52 rounded-3xl overflow-hidden border ${
                isLight
                  ? 'bg-slate-200 border-slate-900/10'
                  : 'bg-zinc-900/90 border-white/10'
              } ${!hasBanner ? 'cursor-pointer' : ''}`}
            >
              {hasBanner ? (
                <img
                  src={userProfile?.bannerURL}
                  alt="Imagem de capa"
                  className="w-full h-full object-cover select-none block"
                  style={getImageStyle(userProfile?.bannerPosition)}
                  draggable={false}
                />
              ) : (
                <div
                  className="w-full h-full flex flex-col items-center justify-center gap-2 select-none"
                  style={{
                    background:
                      'linear-gradient(135deg, rgba(var(--accent-rgb), 0.35) 0%, rgba(var(--accent-rgb), 0.1) 55%, rgba(0, 0, 0, 0.25) 100%)',
                  }}
                >
                  <ImagePlus
                    className={`w-7 h-7 ${isLight ? 'text-slate-700/70' : 'text-white/70'}`}
                  />
                  <span
                    className={`text-xs font-semibold ${
                      isLight ? 'text-slate-700/80' : 'text-white/80'
                    }`}
                  >
                    Adicionar capa
                  </span>
                </div>
              )}
              {hasBanner && (
                <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent pointer-events-none" />
              )}
            </div>
          </div>

          {/* Overlapping Circular Avatar + Edit Profile button */}
          <div className="pl-[max(1.25rem,env(safe-area-inset-left))] pr-[max(1.25rem,env(safe-area-inset-right))] -mt-12 relative z-10 flex items-end justify-between gap-3">
            <button
              type="button"
              onClick={onEdit}
              aria-label="Editar foto de perfil"
              className="w-24 h-24 sm:w-28 sm:h-28 rounded-full overflow-hidden flex items-center justify-center shrink-0 transition-transform active:scale-95"
              style={{
                backgroundColor: isLight ? '#e2e8f0' : '#18181b',
                boxShadow: isLight ? '0 0 0 4px #f4f6fa' : '0 0 0 4px #000000',
                border: isLight ? '1px solid rgba(15,23,42,0.1)' : '1px solid rgba(255,255,255,0.16)',
              }}
            >
              {hasAvatar ? (
                <img
                  src={userProfile?.photoURL}
                  alt={displayName || username || 'Foto de perfil'}
                  className="w-full h-full object-cover select-none block"
                  style={getImageStyle(userProfile?.avatarPosition)}
                  draggable={false}
                />
              ) : avatarInitial ? (
                <div
                  className="w-full h-full flex items-center justify-center text-white text-3xl font-extrabold select-none"
                  style={{
                    background:
                      'linear-gradient(135deg, rgba(var(--accent-rgb), 0.9) 0%, rgba(var(--accent-rgb), 0.5) 100%)',
                  }}
                >
                  {avatarInitial}
                </div>
              ) : (
                <UserIcon className="w-10 h-10 text-zinc-400" />
              )}
            </button>

            <button
              type="button"
              onClick={onEdit}
              className="liquid-glass-btn px-4 py-2 rounded-full text-xs font-semibold flex items-center gap-1.5 mb-1.5 shrink-0"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>Editar perfil</span>
            </button>
          </div>
        </div>

        {/* Identity Section */}
        <div className="pl-[max(1.25rem,env(safe-area-inset-left))] pr-[max(1.25rem,env(safe-area-inset-right))] pt-3.5">
          <h1 className="text-2xl sm:text-[26px] font-extrabold tracking-tight leading-tight break-words">
            {displayName || (username ? `@${username}` : 'Meu Perfil')}
          </h1>

          {username && (
            <p
              className={`text-sm font-medium mt-0.5 ${
                isLight ? 'text-slate-600' : 'text-zinc-400'
              }`}
            >
              @{username}
            </p>
          )}

          {bio && (
            <p
              className={`text-sm whitespace-pre-wrap break-words mt-2.5 leading-relaxed ${
                isLight ? 'text-slate-700' : 'text-zinc-200'
              }`}
            >
              {bio}
            </p>
          )}

          <div
            className={`flex items-center gap-1.5 mt-2.5 text-xs ${
              isLight ? 'text-slate-600' : 'text-zinc-400'
            }`}
          >
            <Crown className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
            <span>Membro desde {memberYear}</span>
          </div>

          <div className={`h-px w-full my-4 ${isLight ? 'bg-slate-900/10' : 'bg-white/10'}`} />

          {/* Segmented Pill Tabs */}
          <div className="liquid-glass grid grid-cols-3 p-1 rounded-full">
            {(
              [
                { id: 'playlists' as ProfileTab, label: 'Playlists', icon: Play },
                { id: 'history' as ProfileTab, label: 'Histórico', icon: HistoryIcon },
                { id: 'about' as ProfileTab, label: 'Sobre', icon: UserIcon },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab.id);
                    if (tab.id !== 'playlists') setSelectedPlaylistId(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-full text-xs sm:text-sm font-semibold transition-all ${
                    isActive
                      ? 'liquid-glass-btn-active'
                      : isLight
                      ? 'text-slate-600 hover:text-slate-900'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Tab Content */}
        <div className="pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] mt-6">
          {/* PLAYLISTS TAB */}
          {activeTab === 'playlists' && !selectedPlaylist && (
            <div className="space-y-6">
              <div>
                <div className="flex items-center justify-between mb-3.5 gap-2">
                  <h2 className="text-base sm:text-lg font-bold tracking-tight">
                    Minhas Playlists
                  </h2>
                  <button
                    type="button"
                    onClick={() => setShowCreateForm((v) => !v)}
                    className="liquid-glass-btn flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Criar Playlist</span>
                  </button>
                </div>

                {showCreateForm && (
                  <form
                    onSubmit={handleCreatePlaylist}
                    className="glass-panel mb-3.5 p-3 rounded-2xl flex items-center gap-2"
                  >
                    <input
                      type="text"
                      value={newPlaylistName}
                      onChange={(e) => setNewPlaylistName(e.target.value)}
                      placeholder="Nome da playlist"
                      maxLength={100}
                      autoFocus
                      className={`flex-1 min-w-0 px-3 py-2 rounded-xl border focus:outline-none ${
                        isLight
                          ? 'bg-slate-100 border-slate-900/10 text-slate-900'
                          : 'bg-black/60 border-white/15 text-white'
                      }`}
                    />
                    <button
                      type="submit"
                      disabled={!newPlaylistName.trim()}
                      className="p-2.5 rounded-xl text-white disabled:opacity-40 transition-opacity shrink-0"
                      style={{ backgroundColor: 'var(--accent)' }}
                      aria-label="Salvar playlist"
                    >
                      <Check className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowCreateForm(false);
                        setNewPlaylistName('');
                      }}
                      className="liquid-glass-btn p-2.5 rounded-xl shrink-0"
                      aria-label="Cancelar"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </form>
                )}

                {playlists.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => setShowCreateForm(true)}
                    className="glass-panel w-full py-10 px-4 rounded-3xl flex flex-col items-center justify-center gap-3 hover:opacity-90 transition-opacity"
                  >
                    <div
                      className={`w-12 h-12 rounded-2xl flex items-center justify-center border ${
                        isLight ? 'bg-slate-100 border-slate-900/10' : 'bg-zinc-900 border-white/10'
                      }`}
                      style={{ color: 'var(--accent)' }}
                    >
                      <FolderPlus className="w-6 h-6" />
                    </div>
                    <span className="text-sm font-bold">Nenhuma playlist</span>
                  </button>
                ) : (
                  <div className="grid grid-cols-2 gap-3">
                    {playlists.map((pl) => {
                      const firstTrack = pl.tracks[0];
                      const cover = pl.coverImage || firstTrack?.thumbnail;
                      const displayTitle = pl.title || pl.name || 'Playlist';
                      return (
                        <button
                          key={pl.id}
                          type="button"
                          onClick={() => setSelectedPlaylistId(pl.id)}
                          className="glass-panel text-left rounded-2xl overflow-hidden transition-transform active:scale-[0.98] group"
                        >
                          <div
                            className={`w-full aspect-video bg-gradient-to-br ${
                              pl.coverGradient || 'from-violet-600 to-indigo-950'
                            } flex items-center justify-center overflow-hidden`}
                          >
                            {pl.coverImage ? (
                              <img
                                src={pl.coverImage}
                                alt={displayTitle}
                                className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform"
                              />
                            ) : cover ? (
                              <SmartThumbnail
                                src={cover}
                                highResSrc={firstTrack?.highResThumbnail}
                                videoId={firstTrack?.id}
                                alt={displayTitle}
                                size="small"
                              />
                            ) : (
                              <ListVideo className="w-7 h-7 text-white/80" />
                            )}
                          </div>
                          <div className="p-3">
                            <p className="text-sm font-bold truncate">{displayTitle}</p>
                            <p
                              className={`text-[11px] mt-0.5 ${
                                isLight ? 'text-slate-600' : 'text-zinc-400'
                              }`}
                            >
                              {pl.tracks.length} {pl.tracks.length === 1 ? 'vídeo' : 'vídeos'}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Compact History Preview Strip */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-base sm:text-lg font-bold tracking-tight">
                    Histórico de Reprodução
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('history')}
                    className={`flex items-center gap-0.5 text-xs font-semibold ${
                      isLight ? 'text-slate-600 hover:text-slate-900' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    <span>Ver tudo</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                {history.length === 0 ? (
                  <div className="glass-panel py-7 px-4 rounded-2xl text-center">
                    <span className="text-xs font-medium text-zinc-500">Sem histórico</span>
                  </div>
                ) : (
                  <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1">
                    {history.slice(0, 10).map((t, idx) => (
                      <button
                        key={`${t.id}-${idx}`}
                        type="button"
                        onClick={() => playTrack(t, history)}
                        className="w-32 sm:w-36 shrink-0 text-left group"
                      >
                        <div className="relative w-full aspect-video rounded-xl overflow-hidden bg-zinc-900 border border-white/10">
                          <SmartThumbnail
                            src={t.thumbnail}
                            highResSrc={t.highResThumbnail}
                            videoId={t.id}
                            alt={t.title}
                            size="small"
                          />
                          {t.durationFormatted && (
                            <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-semibold text-white">
                              {t.durationFormatted}
                            </span>
                          )}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SELECTED PLAYLIST DETAIL */}
          {activeTab === 'playlists' && selectedPlaylist && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-lg font-extrabold truncate">
                    {selectedPlaylist.title || selectedPlaylist.name || 'Playlist'}
                  </h2>
                  <p className={`text-xs ${isLight ? 'text-slate-600' : 'text-zinc-400'}`}>
                    {selectedPlaylist.tracks.length}{' '}
                    {selectedPlaylist.tracks.length === 1 ? 'vídeo' : 'vídeos'}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {selectedPlaylist.tracks.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          playTrack(selectedPlaylist.tracks[0], selectedPlaylist.tracks)
                        }
                        className="p-2.5 rounded-full text-white"
                        style={{ backgroundColor: 'var(--accent)' }}
                        aria-label="Reproduzir"
                      >
                        <Play className="w-4 h-4 fill-current" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleShufflePlaylist(selectedPlaylist)}
                        className="liquid-glass-btn p-2.5 rounded-full"
                        aria-label="Aleatório"
                      >
                        <Shuffle className="w-4 h-4" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      deletePlaylist(selectedPlaylist.id);
                      setSelectedPlaylistId(null);
                    }}
                    className="p-2.5 rounded-full bg-red-950/40 border border-red-900/40 text-red-400"
                    aria-label="Excluir playlist"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {selectedPlaylist.tracks.length === 0 ? (
                <div className="glass-panel py-10 rounded-3xl text-center">
                  <span className="text-xs font-medium text-zinc-500">Playlist vazia</span>
                </div>
              ) : (
                <div className="space-y-2">
                  {selectedPlaylist.tracks.map((track, idx) => (
                    <div
                      key={`${track.id}-${idx}`}
                      onClick={() => playTrack(track, selectedPlaylist.tracks)}
                      className="glass-panel flex items-center gap-3 p-2.5 rounded-2xl cursor-pointer transition-colors"
                    >
                      <div className="relative w-20 aspect-video rounded-xl overflow-hidden bg-zinc-900 shrink-0">
                        <SmartThumbnail
                          src={track.thumbnail}
                          highResSrc={track.highResThumbnail}
                          videoId={track.id}
                          alt={track.title}
                          size="small"
                        />
                        {track.durationFormatted && (
                          <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-black/80 text-[9px] text-white font-semibold">
                            {track.durationFormatted}
                          </span>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs sm:text-sm font-semibold truncate">{track.title}</p>
                        <p
                          className={`text-[11px] truncate ${
                            isLight ? 'text-slate-600' : 'text-zinc-400'
                          }`}
                        >
                          {track.artist}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          removeTrackFromPlaylist(selectedPlaylist.id, track.id);
                        }}
                        className="p-2 text-zinc-500 hover:text-red-400 shrink-0"
                        aria-label="Remover"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* HISTORY TAB */}
          {activeTab === 'history' && (
            <div className="space-y-3">
              <h2 className="text-base sm:text-lg font-bold tracking-tight">
                Histórico de Reprodução
              </h2>

              {history.length === 0 ? (
                <div className="glass-panel py-12 rounded-3xl flex flex-col items-center justify-center gap-2">
                  <HistoryIcon className="w-7 h-7 text-zinc-500" />
                  <span className="text-sm font-semibold text-zinc-400">Sem histórico</span>
                </div>
              ) : (
                <div className="space-y-2">
                  {history.map((track, idx) => (
                    <div
                      key={`${track.id}-${idx}`}
                      onClick={() => playTrack(track, history)}
                      className="glass-panel flex items-center gap-3 p-2.5 rounded-2xl cursor-pointer transition-colors"
                    >
                      <div className="relative w-24 aspect-video rounded-xl overflow-hidden bg-zinc-900 shrink-0">
                        <SmartThumbnail
                          src={track.thumbnail}
                          highResSrc={track.highResThumbnail}
                          videoId={track.id}
                          alt={track.title}
                          size="small"
                        />
                        {track.durationFormatted && (
                          <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/80 text-[10px] text-white font-semibold">
                            {track.durationFormatted}
                          </span>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs sm:text-sm font-semibold line-clamp-2 leading-snug">
                          {track.title}
                        </p>
                        <p
                          className={`text-[11px] truncate mt-0.5 ${
                            isLight ? 'text-slate-600' : 'text-zinc-400'
                          }`}
                        >
                          {track.artist}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ABOUT TAB */}
          {activeTab === 'about' && (
            <div className="space-y-3">
              <div className="glass-panel p-4 rounded-3xl space-y-2">
                <h2
                  className={`text-xs font-bold uppercase tracking-wider ${
                    isLight ? 'text-slate-500' : 'text-zinc-400'
                  }`}
                >
                  Biografia
                </h2>
                <p
                  className={`text-sm whitespace-pre-wrap break-words ${
                    isLight ? 'text-slate-800' : 'text-zinc-200'
                  }`}
                >
                  {bio || 'Sem biografia'}
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div className="glass-panel p-3.5 rounded-2xl flex flex-col items-center">
                  <ListVideo className="w-4 h-4 mb-1" style={{ color: 'var(--accent)' }} />
                  <span className="text-lg font-extrabold">{playlists.length}</span>
                  <span
                    className={`text-[11px] ${isLight ? 'text-slate-600' : 'text-zinc-400'}`}
                  >
                    Playlists
                  </span>
                </div>
                <div className="glass-panel p-3.5 rounded-2xl flex flex-col items-center">
                  <HistoryIcon className="w-4 h-4 mb-1" style={{ color: 'var(--accent)' }} />
                  <span className="text-lg font-extrabold">{history.length}</span>
                  <span
                    className={`text-[11px] ${isLight ? 'text-slate-600' : 'text-zinc-400'}`}
                  >
                    Histórico
                  </span>
                </div>
                <div className="glass-panel p-3.5 rounded-2xl flex flex-col items-center">
                  <Heart className="w-4 h-4 mb-1" style={{ color: 'var(--accent)' }} />
                  <span className="text-lg font-extrabold">{favorites.length}</span>
                  <span
                    className={`text-[11px] ${isLight ? 'text-slate-600' : 'text-zinc-400'}`}
                  >
                    Favoritos
                  </span>
                </div>
              </div>

              <div className="glass-panel p-4 rounded-3xl space-y-2.5 text-sm">
                <div className="flex items-center justify-between">
                  <span className={isLight ? 'text-slate-600' : 'text-zinc-400'}>
                    Membro desde
                  </span>
                  <span className="font-semibold">{memberYear}</span>
                </div>
                {username && (
                  <div
                    className={`flex items-center justify-between pt-2 border-t ${
                      isLight ? 'border-slate-900/10' : 'border-white/10'
                    }`}
                  >
                    <span className={isLight ? 'text-slate-600' : 'text-zinc-400'}>Usuário</span>
                    <span className="font-semibold">@{username}</span>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return createPortal(content, document.body);
};
