import React, { useEffect, useState } from 'react';
import {
  Palette,
  Sun,
  Moon,
  Check,
  User as UserIcon,
  ChevronRight,
  History as HistoryIcon,
  Sliders,
  X,
  Trash2,
  Sparkles,
} from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { AppTheme, AccentColor } from '../types';
import { DEFAULT_IMAGE_POSITION } from '../services/firebase';
import { FixedScreenHeader } from '../components/navigation/FixedScreenHeader';
import { SmartThumbnail } from '../components/common/SmartThumbnail';
import { ProfileView } from './ProfileView';
import { EditProfileView } from './EditProfileView';
import { AccountSettingsView } from './AccountSettingsView';
import { AuthModal } from '../components/modals/AuthModal';
import { Loader2 } from 'lucide-react';

const ACCENT_OPTIONS: { id: AccentColor; name: string; hex: string }[] = [
  { id: 'roxo', name: 'Roxo', hex: '#9333ea' },
  { id: 'rosa', name: 'Rosa', hex: '#db2777' },
  { id: 'azul', name: 'Azul', hex: '#2563eb' },
  { id: 'dourado', name: 'Dourado', hex: '#d97706' },
  { id: 'verde', name: 'Verde', hex: '#059669' },
  { id: 'vermelho', name: 'Vermelho', hex: '#dc2626' },
];

type ProfileScreen = 'none' | 'view' | 'edit' | 'account';

interface SettingsViewProps {
  active?: boolean;
}

export const SettingsView: React.FC<SettingsViewProps> = React.memo(({ active = true }) => {
  const {
    settings,
    updateSettings,
    clearHistory,
    firebaseUser,
    userProfile,
    loginGoogle,
    googleRedirectError,
    clearGoogleRedirectError,
    history,
    playTrack,
    isProfileScreenOpen,
    setIsProfileScreenOpen,
  } = usePlayer();

  const [profileScreen, setProfileScreen] = useState<ProfileScreen>('none');
  const [editReturnTo, setEditReturnTo] = useState<'view' | 'account'>('view');
  const [showHistoryModal, setShowHistoryModal] = useState<boolean>(false);
  const [showPreferencesModal, setShowPreferencesModal] = useState<boolean>(false);
  const [showAuthModal, setShowAuthModal] = useState<boolean>(false);
  const [googleLoading, setGoogleLoading] = useState<boolean>(false);
  const [googleError, setGoogleError] = useState<string | null>(null);

  // Close profile screen if user taps a nav tab (BottomNav sets isProfileScreenOpen(false))
  useEffect(() => {
    if (!isProfileScreenOpen && profileScreen !== 'none') {
      setProfileScreen('none');
    }
  }, [isProfileScreenOpen]);

  const openProfile = (next: ProfileScreen) => {
    setProfileScreen(next);
    setIsProfileScreenOpen(next !== 'none');
  };

  const handleGoogleLogin = async () => {
    setGoogleError(null);
    clearGoogleRedirectError();
    setGoogleLoading(true);
    try {
      await loginGoogle();
    } catch (err) {
      setGoogleError(err instanceof Error ? err.message : 'Não foi possível entrar com o Google.');
    } finally {
      setGoogleLoading(false);
    }
  };

  const activeGoogleError = googleError || googleRedirectError;

  if (profileScreen === 'view' && firebaseUser) {
    return (
      <ProfileView
        onBack={() => openProfile('none')}
        onEdit={() => {
          setEditReturnTo('view');
          openProfile('edit');
        }}
        onOpenAccountSettings={() => openProfile('account')}
      />
    );
  }

  if (profileScreen === 'account' && firebaseUser) {
    return (
      <AccountSettingsView
        onBack={() => openProfile('view')}
        onOpenPersonalData={() => {
          setEditReturnTo('account');
          openProfile('edit');
        }}
        onLoggedOut={() => openProfile('none')}
      />
    );
  }

  if (profileScreen === 'edit' && firebaseUser) {
    return (
      <EditProfileView
        onCancel={() => openProfile(editReturnTo)}
        onSaved={() => openProfile(editReturnTo)}
      />
    );
  }

  const isLight = settings.theme === 'light';
  const avatarPos = userProfile?.avatarPosition || DEFAULT_IMAGE_POSITION;
  const displayName = userProfile?.displayName?.trim() || '';
  const username = userProfile?.username?.trim() || '';
  const photoURL = userProfile?.photoURL || '';
  const primaryLabel = firebaseUser
    ? displayName || (username ? `@${username}` : 'Perfil')
    : 'Conta StarPlay';

  return (
    <div className="pb-36 pt-[calc(5.25rem+env(safe-area-inset-top,0px))] w-full pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]">
      <FixedScreenHeader title="Ajustes" isLight={isLight} active={active} />

      <div className="space-y-4">
        {/* Account Card */}
        <div
          onClick={() => {
            if (firebaseUser) {
              openProfile('view');
            }
          }}
          className={`p-4 rounded-3xl bg-zinc-950/90 light:bg-white border border-white/10 light:border-black/10 shadow-lg transition-all space-y-3 ${
            firebaseUser ? 'cursor-pointer hover:border-white/25' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-full bg-zinc-900 light:bg-zinc-200 border border-white/15 light:border-black/10 flex items-center justify-center shrink-0 overflow-hidden">
                {firebaseUser && photoURL ? (
                  <img
                    src={photoURL}
                    alt={primaryLabel}
                    className="w-full h-full object-cover"
                    style={{
                      objectPosition: `${avatarPos.x}% ${avatarPos.y}%`,
                      transform: `scale(${avatarPos.zoom})`,
                      transformOrigin: `${avatarPos.x}% ${avatarPos.y}%`,
                    }}
                  />
                ) : (
                  <UserIcon className="w-5 h-5" style={{ color: 'var(--accent)' }} />
                )}
              </div>
              <div className="flex flex-col min-w-0">
                <span className="text-sm font-semibold tracking-tight truncate">
                  {primaryLabel}
                </span>
                {firebaseUser && displayName && username && (
                  <span className="text-[11px] text-zinc-400 light:text-zinc-500 truncate">
                    @{username}
                  </span>
                )}
              </div>
            </div>

            {firebaseUser && <ChevronRight className="w-5 h-5 text-zinc-500 shrink-0" />}
          </div>

          {!firebaseUser && (
            <>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setGoogleError(null);
                    clearGoogleRedirectError();
                    setShowAuthModal(true);
                  }}
                  className="py-2.5 px-3 rounded-full text-xs font-bold text-white flex items-center justify-center transition-transform active:scale-[0.98]"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  Entrar
                </button>

                <button
                  type="button"
                  onClick={handleGoogleLogin}
                  disabled={googleLoading}
                  className="liquid-glass-btn-active py-2.5 px-3 text-xs font-semibold rounded-full flex items-center justify-center gap-1.5 disabled:opacity-60"
                >
                  {googleLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  ) : (
                    <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                      />
                    </svg>
                  )}
                  <span className="truncate">Entrar com Google</span>
                </button>
              </div>

              {activeGoogleError && (
                <div className="px-3.5 py-2.5 rounded-2xl bg-red-950/40 border border-red-900/50 text-xs font-semibold text-red-400 whitespace-normal break-words leading-relaxed">
                  {activeGoogleError}
                </div>
              )}
            </>
          )}
        </div>

        {/* Section: Tema do Aplicativo */}
        <div className="p-5 rounded-3xl bg-zinc-950/90 light:bg-white border border-white/10 light:border-black/10 shadow-lg space-y-3">
          <div className="flex items-center gap-2">
            <Palette className="w-4 h-4" style={{ color: 'var(--accent)' }} />
            <h2 className="text-sm font-semibold">Tema do Aplicativo</h2>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {[
              { id: 'amoled_black' as AppTheme, label: 'AMOLED', icon: Moon },
              { id: 'amoled' as AppTheme, label: 'AMOLED Pro', icon: Sparkles },
              { id: 'light' as AppTheme, label: 'Branco', icon: Sun },
            ].map((t) => {
              const Icon = t.icon;
              const isSelected = settings.theme === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => updateSettings({ theme: t.id })}
                  className={`flex flex-col items-center justify-center py-3 px-2 rounded-2xl ${
                    isSelected
                      ? 'liquid-glass-btn-active font-bold'
                      : 'liquid-glass-btn'
                  }`}
                >
                  <Icon className="w-4 h-4 mb-1" />
                  <span className="text-xs">{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Section: Cor Principal do App */}
        <div className="p-5 rounded-3xl bg-zinc-950/90 light:bg-white border border-white/10 light:border-black/10 shadow-lg space-y-3">
          <div className="flex items-center gap-2">
            <Palette className="w-4 h-4" style={{ color: 'var(--accent)' }} />
            <h2 className="text-sm font-semibold">Cor Principal do App</h2>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
            {ACCENT_OPTIONS.map((opt) => {
              const isSelected = settings.accentColor === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateSettings({ accentColor: opt.id })}
                  className={`flex flex-col items-center gap-1.5 p-2.5 rounded-2xl border transition-all ${
                    isSelected
                      ? 'border-white light:border-zinc-900 bg-white/10 light:bg-black/5 shadow-md'
                      : 'border-zinc-800 light:border-zinc-200 bg-zinc-900/50 light:bg-zinc-100 hover:border-zinc-700'
                  }`}
                >
                  <div
                    className="w-7 h-7 rounded-full shadow-inner flex items-center justify-center"
                    style={{ backgroundColor: opt.hex }}
                  >
                    {isSelected && <Check className="w-4 h-4 text-white stroke-[3]" />}
                  </div>
                  <span className="text-[11px] text-center font-medium truncate max-w-full">
                    {opt.name}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Histórico de Reprodução */}
        <div
          onClick={() => setShowHistoryModal(true)}
          className="flex items-center justify-between p-4 rounded-3xl bg-zinc-950/90 light:bg-white border border-white/10 light:border-black/10 shadow-lg cursor-pointer hover:border-white/25 transition-all"
        >
          <div className="flex items-center gap-3">
            <HistoryIcon className="w-5 h-5" style={{ color: 'var(--accent)' }} />
            <span className="text-sm font-semibold">Histórico de Reprodução</span>
          </div>
          <ChevronRight className="w-5 h-5 text-zinc-500" />
        </div>

        {/* Preferências de Conteúdo */}
        <div
          onClick={() => setShowPreferencesModal(true)}
          className="flex items-center justify-between p-4 rounded-3xl bg-zinc-950/90 light:bg-white border border-white/10 light:border-black/10 shadow-lg cursor-pointer hover:border-white/25 transition-all"
        >
          <div className="flex items-center gap-3">
            <Sliders className="w-5 h-5" style={{ color: 'var(--accent)' }} />
            <span className="text-sm font-semibold">Preferências de Conteúdo</span>
          </div>
          <ChevronRight className="w-5 h-5 text-zinc-500" />
        </div>
      </div>

      {/* HISTORY MODAL */}
      {showHistoryModal && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setShowHistoryModal(false)}
        >
          <div
            className="bg-zinc-950 light:bg-white border border-white/15 light:border-black/10 rounded-3xl max-w-md w-full p-5 shadow-2xl max-h-[80vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-white/10 light:border-black/10 mb-3">
              <h3 className="text-base font-bold">Histórico de Reprodução</h3>
              <div className="flex items-center gap-2">
                {history.length > 0 && (
                  <button
                    type="button"
                    onClick={clearHistory}
                    className="p-1.5 rounded-lg text-zinc-400 hover:text-red-400"
                    aria-label="Limpar histórico"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowHistoryModal(false)}
                  className="p-1 text-zinc-400 hover:text-white light:hover:text-zinc-900"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="overflow-y-auto space-y-2 flex-1 pr-1">
              {history.length === 0 ? (
                <p className="text-xs text-zinc-500 text-center py-10">Sem histórico</p>
              ) : (
                history.map((t, idx) => (
                  <div
                    key={`${t.id}-${idx}`}
                    onClick={() => {
                      playTrack(t, history);
                      setShowHistoryModal(false);
                    }}
                    className="flex items-center gap-3 p-2 rounded-2xl bg-zinc-900/50 light:bg-zinc-100 border border-white/10 light:border-black/10 cursor-pointer hover:border-white/25"
                  >
                    <div className="w-16 aspect-video rounded-lg overflow-hidden shrink-0 bg-zinc-900">
                      <SmartThumbnail
                        src={t.thumbnail}
                        highResSrc={t.highResThumbnail}
                        videoId={t.id}
                        alt={t.title}
                        size="small"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <span className="text-xs font-semibold truncate block">{t.title}</span>
                      <span className="text-[10px] text-zinc-400 truncate block">{t.artist}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* PREFERENCES MODAL */}
      {showPreferencesModal && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setShowPreferencesModal(false)}
        >
          <div
            className="bg-zinc-950 light:bg-white border border-white/15 light:border-black/10 rounded-3xl max-w-md w-full p-5 shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-white/10 light:border-black/10">
              <h3 className="text-base font-bold">Preferências de Conteúdo</h3>
              <button
                type="button"
                onClick={() => setShowPreferencesModal(false)}
                className="p-1 text-zinc-400 hover:text-white light:hover:text-zinc-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => updateSettings({ autoPlayNext: !settings.autoPlayNext })}
              className="w-full flex items-center justify-between p-3.5 rounded-2xl bg-zinc-900/60 light:bg-zinc-100 border border-white/10 light:border-black/10"
            >
              <span className="text-sm font-medium">Reprodução automática</span>
              <span
                className={`w-10 h-6 rounded-full p-0.5 transition-colors flex items-center ${
                  settings.autoPlayNext ? 'justify-end' : 'justify-start bg-zinc-700'
                }`}
                style={settings.autoPlayNext ? { backgroundColor: 'var(--accent)' } : undefined}
              >
                <span className="w-5 h-5 rounded-full bg-white shadow" />
              </span>
            </button>

            <button
              type="button"
              onClick={() => updateSettings({ strictFilter: !settings.strictFilter })}
              className="w-full flex items-center justify-between p-3.5 rounded-2xl bg-zinc-900/60 light:bg-zinc-100 border border-white/10 light:border-black/10"
            >
              <span className="text-sm font-medium">Filtro estrito</span>
              <span
                className={`w-10 h-6 rounded-full p-0.5 transition-colors flex items-center ${
                  settings.strictFilter ? 'justify-end' : 'justify-start bg-zinc-700'
                }`}
                style={settings.strictFilter ? { backgroundColor: 'var(--accent)' } : undefined}
              >
                <span className="w-5 h-5 rounded-full bg-white shadow" />
              </span>
            </button>
          </div>
        </div>
      )}
      {/* AUTH MODAL (Login / Criar conta) */}
      <AuthModal
        isOpen={showAuthModal}
        initialMode="login"
        onClose={() => setShowAuthModal(false)}
      />
    </div>
  );
});
