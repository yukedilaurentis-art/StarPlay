import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeft,
  ChevronRight,
  User as UserIcon,
  Palette,
  Sun,
  Moon,
  Sparkles,
  Check,
  KeyRound,
  LogOut,
  Eye,
  EyeOff,
  Loader2,
  Gauge,
} from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { AccentColor, AnimationSpeed, AppTheme } from '../types';
import { PASSWORD_MIN } from '../services/firebase';

const ACCENT_OPTIONS: { id: AccentColor; name: string; hex: string }[] = [
  { id: 'roxo', name: 'Roxo', hex: '#9333ea' },
  { id: 'rosa', name: 'Rosa', hex: '#db2777' },
  { id: 'azul', name: 'Azul', hex: '#2563eb' },
  { id: 'dourado', name: 'Dourado', hex: '#d97706' },
  { id: 'verde', name: 'Verde', hex: '#059669' },
  { id: 'vermelho', name: 'Vermelho', hex: '#dc2626' },
];

type SubSection = 'menu' | 'layout' | 'password';

interface AccountSettingsViewProps {
  onBack: () => void;
  onOpenPersonalData: () => void;
  onLoggedOut: () => void;
}

export const AccountSettingsView: React.FC<AccountSettingsViewProps> = ({
  onBack,
  onOpenPersonalData,
  onLoggedOut,
}) => {
  const {
    settings,
    updateSettings,
    hasPassword,
    hasGoogle,
    createPassword,
    changePassword,
    linkGoogle,
    logout,
  } = usePlayer();

  const isLight = settings.theme === 'light';
  const isAmoledPro = settings.theme === 'amoled';

  const [section, setSection] = useState<SubSection>('menu');

  // Password form state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);

  // Google linking state
  const [linkLoading, setLinkLoading] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [linkSuccess, setLinkSuccess] = useState<string | null>(null);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  const openPasswordSection = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setShowCurrent(false);
    setShowNew(false);
    setShowConfirm(false);
    setPasswordError(null);
    setPasswordSuccess(null);
    setSection('password');
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);

    if (hasPassword && !currentPassword) {
      setPasswordError('Informe a senha atual.');
      return;
    }
    if (newPassword.length < PASSWORD_MIN) {
      setPasswordError(`A nova senha precisa ter pelo menos ${PASSWORD_MIN} caracteres.`);
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('As senhas não coincidem.');
      return;
    }

    setPasswordLoading(true);
    try {
      if (hasPassword) {
        await changePassword(currentPassword, newPassword);
        setPasswordSuccess('Senha alterada com sucesso.');
      } else {
        await createPassword(newPassword);
        setPasswordSuccess('Senha criada com sucesso.');
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : 'Não foi possível salvar a senha.');
    } finally {
      setPasswordLoading(false);
    }
  };

  const handleLinkGoogle = async () => {
    setLinkError(null);
    setLinkSuccess(null);
    setLinkLoading(true);
    try {
      await linkGoogle();
      setLinkSuccess('Conta Google vinculada com sucesso.');
    } catch (err) {
      setLinkError(err instanceof Error ? err.message : 'Não foi possível vincular a conta Google.');
    } finally {
      setLinkLoading(false);
    }
  };

  const inputClass = `w-full py-2.5 pl-3.5 pr-11 rounded-xl border text-sm focus:outline-none focus:border-[var(--accent)] ${
    isLight
      ? 'bg-zinc-100 border-black/10 text-zinc-900 placeholder:text-zinc-400'
      : 'bg-black/75 border-white/15 text-white placeholder:text-zinc-500'
  }`;

  const cardClass = `w-full rounded-3xl border shadow-lg ${
    isLight ? 'bg-white border-black/10' : 'bg-zinc-950/90 border-white/10'
  }`;

  const headerTitle =
    section === 'layout'
      ? 'Layout'
      : section === 'password'
      ? hasPassword
        ? 'Trocar senha'
        : 'Criar senha'
      : 'Configurações da conta';

  const content = (
    <div
      role="region"
      aria-label="Configurações da conta"
      className={`fixed inset-0 z-[37] h-[100dvh] w-full overflow-y-auto overflow-x-hidden ${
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

      <div className="relative z-10 w-full min-h-full flex flex-col pb-[calc(12rem+env(safe-area-inset-bottom,0px))]">
        {/* Sticky Header */}
        <div
          className={`sticky top-0 z-30 flex items-center justify-between gap-2 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-[calc(env(safe-area-inset-top,0px)+1rem)] pb-3 backdrop-blur-xl border-b ${
            isLight ? 'bg-[#f4f6fa]/85 border-slate-900/10' : 'bg-black/75 border-white/10'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              if (section !== 'menu') {
                setSection('menu');
                setPasswordError(null);
                setPasswordSuccess(null);
              } else {
                onBack();
              }
            }}
            aria-label="Voltar"
            className="liquid-glass-btn w-10 h-10 rounded-full flex items-center justify-center shrink-0"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <h1 className="text-sm sm:text-base font-bold tracking-tight truncate">{headerTitle}</h1>

          <div className="w-10 h-10 shrink-0" aria-hidden="true" />
        </div>

        <div className="flex-1 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-5 space-y-3">
          {/* MAIN ACCOUNT SETTINGS MENU */}
          {section === 'menu' && (
            <>
              <div className="space-y-3">
                {/* 1. Dados pessoais */}
                <button
                  type="button"
                  onClick={onOpenPersonalData}
                  className={`${cardClass} flex items-center justify-between p-4 hover:border-white/25 transition-all text-left`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <UserIcon className="w-5 h-5 shrink-0" style={{ color: 'var(--accent)' }} />
                    <span className="text-sm font-semibold truncate">Dados pessoais</span>
                  </div>
                  <ChevronRight className="w-5 h-5 text-zinc-500 shrink-0" />
                </button>

                {/* 2. Layout */}
                <button
                  type="button"
                  onClick={() => setSection('layout')}
                  className={`${cardClass} flex items-center justify-between p-4 hover:border-white/25 transition-all text-left`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Palette className="w-5 h-5 shrink-0" style={{ color: 'var(--accent)' }} />
                    <span className="text-sm font-semibold truncate">Layout</span>
                  </div>
                  <ChevronRight className="w-5 h-5 text-zinc-500 shrink-0" />
                </button>

                {/* 3. Criar senha / Trocar senha */}
                <button
                  type="button"
                  onClick={openPasswordSection}
                  className={`${cardClass} flex items-center justify-between p-4 hover:border-white/25 transition-all text-left`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <KeyRound className="w-5 h-5 shrink-0" style={{ color: 'var(--accent)' }} />
                    <span className="text-sm font-semibold truncate">
                      {hasPassword ? 'Trocar senha' : 'Criar senha'}
                    </span>
                  </div>
                  <ChevronRight className="w-5 h-5 text-zinc-500 shrink-0" />
                </button>

                {/* 4. Vincular com Google */}
                {hasGoogle ? (
                  <div className={`${cardClass} flex items-center justify-between p-4`}>
                    <div className="flex items-center gap-3 min-w-0">
                      <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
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
                      <span className="text-sm font-semibold truncate">Google vinculado</span>
                    </div>
                    <Check className="w-5 h-5 text-emerald-400 shrink-0" />
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handleLinkGoogle}
                    disabled={linkLoading}
                    className={`${cardClass} flex items-center justify-between p-4 hover:border-white/25 transition-all text-left disabled:opacity-60`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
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
                      <span className="text-sm font-semibold truncate">Vincular com Google</span>
                    </div>
                    {linkLoading ? (
                      <Loader2 className="w-4 h-4 animate-spin text-zinc-400 shrink-0" />
                    ) : (
                      <ChevronRight className="w-5 h-5 text-zinc-500 shrink-0" />
                    )}
                  </button>
                )}

                {linkError && (
                  <div className="px-4 py-2.5 rounded-2xl bg-red-950/40 border border-red-900/50 text-xs font-semibold text-red-400 whitespace-normal break-words leading-relaxed">
                    {linkError}
                  </div>
                )}

                {linkSuccess && (
                  <div className="px-4 py-2.5 rounded-2xl bg-emerald-950/40 border border-emerald-900/50 text-xs font-semibold text-emerald-400">
                    {linkSuccess}
                  </div>
                )}
              </div>

              {/* 5. Sair da conta at the bottom */}
              <div className="pt-8">
                <button
                  type="button"
                  onClick={async () => {
                    await logout();
                    onLoggedOut();
                  }}
                  className="w-full flex items-center justify-center gap-2 py-3.5 rounded-3xl bg-red-950/30 border border-red-900/40 text-red-400 text-sm font-semibold hover:bg-red-950/50 transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Sair da conta</span>
                </button>
              </div>
            </>
          )}

          {/* LAYOUT SUB-SECTION */}
          {section === 'layout' && (
            <div className="space-y-4">
              {/* Tema do Aplicativo */}
              <div className={`${cardClass} p-5 space-y-3`}>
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
                          isSelected ? 'liquid-glass-btn-active font-bold' : 'liquid-glass-btn'
                        }`}
                      >
                        <Icon className="w-4 h-4 mb-1" />
                        <span className="text-xs">{t.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Cor Principal do App */}
              <div className={`${cardClass} p-5 space-y-3`}>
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

              {/* Velocidade de animações */}
              <div className={`${cardClass} p-5 space-y-3`}>
                <div className="flex items-center gap-2">
                  <Gauge className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                  <h2 className="text-sm font-semibold">Velocidade das animações</h2>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'normal' as AnimationSpeed, label: 'Normal' },
                      { id: 'fast' as AnimationSpeed, label: 'Rápida' },
                      { id: 'off' as AnimationSpeed, label: 'Desligada' },
                    ] as const
                  ).map((opt) => {
                    const isSelected = (settings.animationSpeed || 'normal') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateSettings({ animationSpeed: opt.id })}
                        className={`py-2.5 px-2 rounded-2xl text-xs ${
                          isSelected ? 'liquid-glass-btn-active font-bold' : 'liquid-glass-btn'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* PASSWORD SUB-SECTION */}
          {section === 'password' && (
            <form onSubmit={handlePasswordSubmit} className={`${cardClass} p-5 space-y-4`}>
              {hasPassword && (
                <div>
                  <label className="block text-xs font-bold mb-1.5">Senha atual</label>
                  <div className="relative">
                    <input
                      type={showCurrent ? 'text' : 'password'}
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      autoComplete="current-password"
                      className={inputClass}
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrent((v) => !v)}
                      aria-label={showCurrent ? 'Ocultar senha' : 'Mostrar senha'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-zinc-400"
                    >
                      {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold mb-1.5">Nova senha</label>
                <div className="relative">
                  <input
                    type={showNew ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    autoComplete="new-password"
                    className={inputClass}
                  />
                  <button
                    type="button"
                    onClick={() => setShowNew((v) => !v)}
                    aria-label={showNew ? 'Ocultar senha' : 'Mostrar senha'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-zinc-400"
                  >
                    {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold mb-1.5">Confirmar nova senha</label>
                <div className="relative">
                  <input
                    type={showConfirm ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    autoComplete="new-password"
                    className={inputClass}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirm((v) => !v)}
                    aria-label={showConfirm ? 'Ocultar senha' : 'Mostrar senha'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-zinc-400"
                  >
                    {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {passwordError && (
                <div className="px-3.5 py-2.5 rounded-2xl bg-red-950/40 border border-red-900/50 text-xs font-semibold text-red-400 whitespace-normal break-words leading-relaxed">
                  {passwordError}
                </div>
              )}

              {passwordSuccess && (
                <div className="px-3.5 py-2.5 rounded-2xl bg-emerald-950/40 border border-emerald-900/50 text-xs font-semibold text-emerald-400">
                  {passwordSuccess}
                </div>
              )}

              <button
                type="submit"
                disabled={passwordLoading}
                className="w-full py-2.5 rounded-full text-sm font-bold text-white flex items-center justify-center gap-2 transition-transform active:scale-[0.98] disabled:opacity-50"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                {passwordLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{hasPassword ? 'Salvar nova senha' : 'Criar senha'}</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );

  return createPortal(content, document.body);
};
