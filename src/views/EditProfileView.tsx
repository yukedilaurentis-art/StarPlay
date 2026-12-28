import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeft,
  ImagePlus,
  Trash2,
  Move,
  RotateCcw,
  User as UserIcon,
  LogOut,
  Check,
  Loader2,
} from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import {
  DEFAULT_IMAGE_POSITION,
  isUsernameAvailable,
  normalizeUsername,
} from '../services/firebase';
import { ImagePosition } from '../types';
import { ACCEPTED_IMAGE_INPUT, processGalleryImage } from '../utils/imageUpload';

interface EditProfileViewProps {
  onCancel: () => void;
  onSaved: () => void;
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function getImageStyle(pos: ImagePosition): React.CSSProperties {
  return {
    objectPosition: `${pos.x}% ${pos.y}%`,
    transform: `scale(${pos.zoom})`,
    transformOrigin: `${pos.x}% ${pos.y}%`,
  };
}

export const EditProfileView: React.FC<EditProfileViewProps> = ({ onCancel, onSaved }) => {
  const { firebaseUser, userProfile, settings, updateProfile, logout } = usePlayer();
  const isLight = settings.theme === 'light';
  const isAmoledPro = settings.theme === 'amoled';

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  const [displayName, setDisplayName] = useState<string>(userProfile?.displayName || '');
  const [username, setUsername] = useState<string>(userProfile?.username || '');
  const [bio, setBio] = useState<string>(userProfile?.bio || '');

  const [bannerURL, setBannerURL] = useState<string>(userProfile?.bannerURL || '');
  const [bannerPos, setBannerPos] = useState<ImagePosition>(
    userProfile?.bannerPosition || { ...DEFAULT_IMAGE_POSITION }
  );
  const [isBannerGif, setIsBannerGif] = useState<boolean>(Boolean(userProfile?.isBannerGif));

  const [photoURL, setPhotoURL] = useState<string>(userProfile?.photoURL || '');
  const [avatarPos, setAvatarPos] = useState<ImagePosition>(
    userProfile?.avatarPosition || { ...DEFAULT_IMAGE_POSITION }
  );
  const [isAvatarGif, setIsAvatarGif] = useState<boolean>(Boolean(userProfile?.isAvatarGif));

  const [adjustTarget, setAdjustTarget] = useState<'none' | 'banner' | 'avatar'>('none');
  const [saving, setSaving] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [usernameStatus, setUsernameStatus] = useState<'idle' | 'checking' | 'ok' | 'taken' | 'invalid'>('idle');

  const bannerInputRef = useRef<HTMLInputElement | null>(null);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const dragStateRef = useRef<{
    target: 'banner' | 'avatar';
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  const handlePickImage = async (e: React.ChangeEvent<HTMLInputElement>, kind: 'banner' | 'avatar') => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setErrorMsg(null);
    try {
      const processed = await processGalleryImage(file, kind);
      if (kind === 'banner') {
        setBannerURL(processed.dataUrl);
        setIsBannerGif(processed.isGif);
        setBannerPos({ ...DEFAULT_IMAGE_POSITION });
        setAdjustTarget('banner');
      } else {
        setPhotoURL(processed.dataUrl);
        setIsAvatarGif(processed.isGif);
        setAvatarPos({ ...DEFAULT_IMAGE_POSITION });
        setAdjustTarget('avatar');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Falha ao carregar imagem');
    }
  };

  const handlePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    target: 'banner' | 'avatar'
  ) => {
    const active = target === 'banner' ? Boolean(bannerURL) : Boolean(photoURL);
    if (!active) return;

    const currentPos = target === 'banner' ? bannerPos : avatarPos;
    dragStateRef.current = {
      target,
      startX: e.clientX,
      startY: e.clientY,
      originX: currentPos.x,
      originY: currentPos.y,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag) return;

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    const sensitivity = 0.35;

    const nextX = clamp(Math.round(drag.originX - dx * sensitivity), 0, 100);
    const nextY = clamp(Math.round(drag.originY - dy * sensitivity), 0, 100);

    if (drag.target === 'banner') {
      setBannerPos((prev) => ({ ...prev, x: nextX, y: nextY }));
    } else {
      setAvatarPos((prev) => ({ ...prev, x: nextX, y: nextY }));
    }
  };

  const handlePointerUp = () => {
    dragStateRef.current = null;
  };

  const handleUsernameBlur = async () => {
    if (!firebaseUser) return;
    const clean = normalizeUsername(username);
    setUsername(clean);

    if (!clean) {
      setUsernameStatus('idle');
      return;
    }
    if (clean.length < 3 || clean.length > 24) {
      setUsernameStatus('invalid');
      return;
    }
    if (clean === (userProfile?.username || '')) {
      setUsernameStatus('ok');
      return;
    }

    setUsernameStatus('checking');
    try {
      const available = await isUsernameAvailable(firebaseUser.uid, clean);
      setUsernameStatus(available ? 'ok' : 'taken');
    } catch {
      setUsernameStatus('idle');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;

    setErrorMsg(null);
    const cleanUsername = normalizeUsername(username);
    if (cleanUsername.length > 0 && (cleanUsername.length < 3 || cleanUsername.length > 24)) {
      setUsernameStatus('invalid');
      setErrorMsg('Usuário: 3 a 24 caracteres (letras minúsculas, números e _).');
      return;
    }

    setSaving(true);
    try {
      await updateProfile({
        displayName: displayName.trim().slice(0, 100),
        username: cleanUsername,
        bio: bio.slice(0, 250),
        bannerURL,
        bannerPosition: bannerPos,
        isBannerGif: bannerURL ? isBannerGif : false,
        photoURL,
        avatarPosition: avatarPos,
        isAvatarGif: photoURL ? isAvatarGif : false,
      });
      onSaved();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao salvar');
    } finally {
      setSaving(false);
    }
  };

  const activePos = adjustTarget === 'banner' ? bannerPos : avatarPos;
  const setActivePos = (updater: (prev: ImagePosition) => ImagePosition) => {
    if (adjustTarget === 'banner') {
      setBannerPos(updater);
    } else if (adjustTarget === 'avatar') {
      setAvatarPos(updater);
    }
  };

  const content = (
    <div
      role="region"
      aria-label="Editar perfil"
      className={`fixed inset-0 z-[38] h-[100dvh] w-full overflow-y-auto overflow-x-hidden ${
        isLight ? 'bg-[#f4f6fa] text-slate-900' : 'bg-black text-white'
      }`}
    >
      {isAmoledPro && (
        <div aria-hidden="true" className="fixed inset-0 z-0 pointer-events-none overflow-hidden">
          <div className="amoled-glow amoled-glow-top-right" />
          <div className="amoled-glow amoled-glow-mid-left" />
          <div className="amoled-glow amoled-glow-bottom-right" />
          <div className="amoled-grain" />
        </div>
      )}

      {/* Hidden Gallery Inputs */}
      <input
        ref={bannerInputRef}
        type="file"
        accept={ACCEPTED_IMAGE_INPUT}
        className="hidden"
        onChange={(e) => handlePickImage(e, 'banner')}
      />
      <input
        ref={avatarInputRef}
        type="file"
        accept={ACCEPTED_IMAGE_INPUT}
        className="hidden"
        onChange={(e) => handlePickImage(e, 'avatar')}
      />

      <form
        onSubmit={handleSave}
        className="relative z-10 w-full min-h-full pb-[calc(12rem+env(safe-area-inset-bottom,0px))]"
      >
        {/* Sticky Edit Header */}
        <div
          className={`sticky top-0 z-30 flex items-center justify-between pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-[calc(env(safe-area-inset-top,0px)+1rem)] pb-3 backdrop-blur-xl border-b ${
            isLight
              ? 'bg-[#f4f6fa]/85 border-slate-900/10'
              : 'bg-black/75 border-white/10'
          }`}
        >
          <button
            type="button"
            onClick={onCancel}
            className="flex items-center gap-1 text-sm font-semibold text-zinc-300 light:text-zinc-700 hover:text-white light:hover:text-zinc-900"
          >
            <ChevronLeft className="w-5 h-5" />
            <span>Cancelar</span>
          </button>

          <h1 className="text-sm sm:text-base font-bold tracking-tight">Editar Perfil</h1>

          <button
            type="submit"
            disabled={saving || usernameStatus === 'taken'}
            className="flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs sm:text-sm font-bold text-white transition-transform active:scale-95 disabled:opacity-45"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Salvar</span>
          </button>
        </div>

        {/* Live Banner + Avatar Preview */}
        <div className="px-3 sm:px-4 pt-4">
          <div
            onPointerDown={(e) => handlePointerDown(e, 'banner')}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className={`relative w-full h-44 sm:h-52 rounded-3xl overflow-hidden bg-zinc-900/90 light:bg-zinc-200 border border-white/15 light:border-black/10 ${
              bannerURL ? 'cursor-grab active:cursor-grabbing touch-none' : ''
            }`}
          >
            {bannerURL ? (
              <img
                src={bannerURL}
                alt="Banner preview"
                className="w-full h-full object-cover select-none pointer-events-none"
                style={getImageStyle(bannerPos)}
                draggable={false}
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-zinc-500">
                <ImagePlus className="w-7 h-7" />
              </div>
            )}

            {bannerURL && isBannerGif && (
              <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full bg-black/75 text-[10px] font-bold text-white border border-white/20">
                GIF
              </span>
            )}
          </div>

          {/* Overlapping Avatar Preview */}
          <div className="px-2 sm:px-3 -mt-12 relative z-10 flex items-end gap-3">
            <div
              onPointerDown={(e) => handlePointerDown(e, 'avatar')}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className={`relative w-24 h-24 rounded-full overflow-hidden flex items-center justify-center shrink-0 ${
                photoURL ? 'cursor-grab active:cursor-grabbing touch-none' : ''
              }`}
              style={{
                backgroundColor: 'var(--bg-surface)',
                boxShadow: '0 0 0 5px var(--bg-primary)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              {photoURL ? (
                <img
                  src={photoURL}
                  alt="Avatar preview"
                  className="w-full h-full object-cover select-none pointer-events-none"
                  style={getImageStyle(avatarPos)}
                  draggable={false}
                />
              ) : (
                <UserIcon className="w-9 h-9 text-zinc-500" />
              )}
            </div>
          </div>
        </div>

        {/* Image Controls */}
        <div className="px-4 sm:px-6 mt-5 space-y-3">
          {/* Banner Actions */}
          <div className="p-3.5 rounded-2xl bg-zinc-950/85 light:bg-white border border-white/10 light:border-black/10 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold">Banner</span>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => bannerInputRef.current?.click()}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-900 light:bg-zinc-100 border border-white/15 light:border-black/10 text-xs font-semibold hover:border-white/30"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                <span>{bannerURL ? 'Trocar' : 'Galeria'}</span>
              </button>

              {bannerURL && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setAdjustTarget((t) => (t === 'banner' ? 'none' : 'banner'))
                    }
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold ${
                      adjustTarget === 'banner'
                        ? 'text-white border-transparent'
                        : 'bg-zinc-900 light:bg-zinc-100 border-white/15 light:border-black/10'
                    }`}
                    style={
                      adjustTarget === 'banner'
                        ? { backgroundColor: 'var(--accent)' }
                        : undefined
                    }
                  >
                    <Move className="w-3.5 h-3.5" />
                    <span>Enquadrar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBannerURL('');
                      setIsBannerGif(false);
                      setBannerPos({ ...DEFAULT_IMAGE_POSITION });
                      if (adjustTarget === 'banner') setAdjustTarget('none');
                    }}
                    className="p-1.5 rounded-xl bg-red-950/40 border border-red-900/40 text-red-400"
                    aria-label="Remover banner"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Avatar Actions */}
          <div className="p-3.5 rounded-2xl bg-zinc-950/85 light:bg-white border border-white/10 light:border-black/10 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold">Foto de perfil</span>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-900 light:bg-zinc-100 border border-white/15 light:border-black/10 text-xs font-semibold hover:border-white/30"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                <span>{photoURL ? 'Trocar' : 'Galeria'}</span>
              </button>

              {photoURL && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setAdjustTarget((t) => (t === 'avatar' ? 'none' : 'avatar'))
                    }
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold ${
                      adjustTarget === 'avatar'
                        ? 'text-white border-transparent'
                        : 'bg-zinc-900 light:bg-zinc-100 border-white/15 light:border-black/10'
                    }`}
                    style={
                      adjustTarget === 'avatar'
                        ? { backgroundColor: 'var(--accent)' }
                        : undefined
                    }
                  >
                    <Move className="w-3.5 h-3.5" />
                    <span>Enquadrar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPhotoURL('');
                      setIsAvatarGif(false);
                      setAvatarPos({ ...DEFAULT_IMAGE_POSITION });
                      if (adjustTarget === 'avatar') setAdjustTarget('none');
                    }}
                    className="p-1.5 rounded-xl bg-red-950/40 border border-red-900/40 text-red-400"
                    aria-label="Remover foto"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Framing Sliders Panel */}
          {adjustTarget !== 'none' &&
            ((adjustTarget === 'banner' && bannerURL) ||
              (adjustTarget === 'avatar' && photoURL)) && (
              <div className="p-4 rounded-2xl bg-zinc-950/90 light:bg-white border border-white/15 light:border-black/10 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold">
                    {adjustTarget === 'banner' ? 'Enquadramento do Banner' : 'Enquadramento da Foto'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setActivePos(() => ({ ...DEFAULT_IMAGE_POSITION }))}
                    className="flex items-center gap-1 text-[11px] font-semibold text-zinc-400 hover:text-white light:hover:text-zinc-900"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Resetar</span>
                  </button>
                </div>

                <label className="block space-y-1">
                  <div className="flex justify-between text-[11px] text-zinc-400">
                    <span>Horizontal</span>
                    <span>{activePos.x}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={activePos.x}
                    onChange={(e) =>
                      setActivePos((p) => ({ ...p, x: Number(e.target.value) }))
                    }
                    className="w-full accent-[var(--accent)]"
                  />
                </label>

                <label className="block space-y-1">
                  <div className="flex justify-between text-[11px] text-zinc-400">
                    <span>Vertical</span>
                    <span>{activePos.y}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={activePos.y}
                    onChange={(e) =>
                      setActivePos((p) => ({ ...p, y: Number(e.target.value) }))
                    }
                    className="w-full accent-[var(--accent)]"
                  />
                </label>

                <label className="block space-y-1">
                  <div className="flex justify-between text-[11px] text-zinc-400">
                    <span>Zoom</span>
                    <span>{activePos.zoom.toFixed(2)}x</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={2.4}
                    step={0.05}
                    value={activePos.zoom}
                    onChange={(e) =>
                      setActivePos((p) => ({ ...p, zoom: Number(e.target.value) }))
                    }
                    className="w-full accent-[var(--accent)]"
                  />
                </label>
              </div>
            )}

          {errorMsg && (
            <div className="px-4 py-2.5 rounded-2xl bg-red-950/40 border border-red-900/50 text-xs font-semibold text-red-400">
              {errorMsg}
            </div>
          )}

          {/* Text Fields */}
          <div className="p-4 rounded-3xl bg-zinc-950/85 light:bg-white border border-white/10 light:border-black/10 space-y-4">
            <div>
              <label className="block text-xs font-bold mb-1.5">Nome de exibição</label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={100}
                className="w-full px-3.5 py-2.5 rounded-xl bg-black/75 light:bg-zinc-100 border border-white/15 light:border-black/10 text-sm text-white light:text-zinc-900 focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-bold">Nome de usuário</label>
                {usernameStatus === 'checking' && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-zinc-400" />
                )}
                {usernameStatus === 'ok' && (
                  <span className="flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                    <Check className="w-3 h-3" />
                    Disponível
                  </span>
                )}
                {usernameStatus === 'taken' && (
                  <span className="text-[11px] font-semibold text-red-400">Indisponível</span>
                )}
                {usernameStatus === 'invalid' && (
                  <span className="text-[11px] font-semibold text-red-400">3–24 caracteres</span>
                )}
              </div>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-zinc-500">
                  @
                </span>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => {
                    setUsername(normalizeUsername(e.target.value));
                    setUsernameStatus('idle');
                  }}
                  onBlur={handleUsernameBlur}
                  maxLength={24}
                  autoCapitalize="none"
                  autoCorrect="off"
                  className="w-full pl-8 pr-3.5 py-2.5 rounded-xl bg-black/75 light:bg-zinc-100 border border-white/15 light:border-black/10 text-sm font-mono text-white light:text-zinc-900 focus:outline-none focus:border-[var(--accent)]"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-bold">Biografia</label>
                <span className="text-[11px] text-zinc-500">{bio.length}/250</span>
              </div>
              <textarea
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                rows={4}
                maxLength={250}
                className="w-full px-3.5 py-2.5 rounded-xl bg-black/75 light:bg-zinc-100 border border-white/15 light:border-black/10 text-sm text-white light:text-zinc-900 focus:outline-none focus:border-[var(--accent)] resize-none"
              />
            </div>
          </div>

          {/* Logout Action */}
          <div className="pt-2">
            <button
              type="button"
              onClick={async () => {
                await logout();
                onCancel();
              }}
              className="w-full flex items-center justify-center gap-2 py-3 rounded-2xl bg-red-950/30 border border-red-900/40 text-red-400 text-xs sm:text-sm font-semibold hover:bg-red-950/50 transition-colors"
            >
              <LogOut className="w-4 h-4" />
              <span>Sair da conta</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );

  return createPortal(content, document.body);
};
