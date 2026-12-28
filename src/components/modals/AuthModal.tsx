import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Eye, EyeOff, Loader2, Check } from 'lucide-react';
import { usePlayer } from '../../context/PlayerContext';
import {
  isUsernameAvailable,
  normalizeUsername,
  PASSWORD_MIN,
  USERNAME_MAX,
  USERNAME_MIN,
  USERNAME_REGEX,
} from '../../services/firebase';

export type AuthModalMode = 'login' | 'signup';

interface AuthModalProps {
  isOpen: boolean;
  initialMode?: AuthModalMode;
  onClose: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  initialMode = 'login',
  onClose,
}) => {
  const { loginWithUsername, registerWithUsername, settings } = usePlayer();
  const isLight = settings.theme === 'light';

  const [mode, setMode] = useState<AuthModalMode>(initialMode);
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [usernameStatus, setUsernameStatus] = useState<
    'idle' | 'checking' | 'ok' | 'taken' | 'invalid'
  >('idle');

  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setErrorMsg(null);
      setPassword('');
      setShowPassword(false);
      setUsernameStatus('idle');
    }
  }, [isOpen, initialMode]);

  // Debounced availability check during signup
  useEffect(() => {
    if (!isOpen || mode !== 'signup') return;
    const clean = normalizeUsername(username);
    if (!clean) {
      setUsernameStatus('idle');
      return;
    }
    if (!USERNAME_REGEX.test(clean)) {
      setUsernameStatus('invalid');
      return;
    }

    let cancelled = false;
    setUsernameStatus('checking');
    const timer = window.setTimeout(async () => {
      const available = await isUsernameAvailable(null, clean);
      if (!cancelled) {
        setUsernameStatus(available ? 'ok' : 'taken');
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isOpen, mode, username]);

  if (!isOpen) return null;

  const switchMode = (next: AuthModalMode) => {
    setMode(next);
    setErrorMsg(null);
    setShowPassword(false);
    setUsernameStatus('idle');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanUsername = normalizeUsername(username);

    if (mode === 'login') {
      if (!cleanUsername || !password) {
        setErrorMsg('Nome de usuário ou senha incorretos.');
        return;
      }
      setLoading(true);
      try {
        await loginWithUsername(cleanUsername, password);
        onClose();
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Nome de usuário ou senha incorretos.');
      } finally {
        setLoading(false);
      }
      return;
    }

    // Signup validations
    if (!name.trim()) {
      setErrorMsg('Informe seu nome.');
      return;
    }
    if (!USERNAME_REGEX.test(cleanUsername)) {
      setUsernameStatus('invalid');
      setErrorMsg(`O nome de usuário deve ter entre ${USERNAME_MIN} e ${USERNAME_MAX} caracteres (letras minúsculas, números e _).`);
      return;
    }
    if (usernameStatus === 'taken') {
      setErrorMsg('Este nome de usuário já está sendo usado. Escolha outro.');
      return;
    }
    if (password.length < PASSWORD_MIN) {
      setErrorMsg(`A senha precisa ter pelo menos ${PASSWORD_MIN} caracteres.`);
      return;
    }

    setLoading(true);
    try {
      await registerWithUsername(name.trim(), cleanUsername, password);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Não foi possível criar a conta.');
    } finally {
      setLoading(false);
    }
  };

  const inputClass = `w-full py-2.5 rounded-xl border text-sm focus:outline-none focus:border-[var(--accent)] ${
    isLight
      ? 'bg-zinc-100 border-black/10 text-zinc-900 placeholder:text-zinc-400'
      : 'bg-black/75 border-white/15 text-white placeholder:text-zinc-500'
  }`;

  const modalContent = (
    <div
      className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
      onClick={() => {
        if (!loading) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={mode === 'login' ? 'Entrar' : 'Criar conta'}
        className={`rounded-3xl max-w-sm w-full p-5 shadow-2xl border max-h-[90dvh] overflow-y-auto ${
          isLight
            ? 'bg-white border-black/10 text-zinc-900'
            : 'bg-zinc-950 border-white/15 text-white'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={`flex items-center justify-between pb-3 border-b mb-4 ${
            isLight ? 'border-black/10' : 'border-white/10'
          }`}
        >
          <h2 className="text-base font-bold">
            {mode === 'login' ? 'Entrar' : 'Criar conta'}
          </h2>
          <button
            type="button"
            onClick={() => {
              if (!loading) onClose();
            }}
            aria-label="Fechar"
            className="p-1.5 rounded-full text-zinc-400 hover:text-white light:hover:text-zinc-900"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === 'signup' && (
            <div>
              <label className="block text-xs font-bold mb-1.5">Nome</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Seu nome"
                maxLength={100}
                autoComplete="name"
                className={`${inputClass} px-3.5`}
              />
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-1.5 gap-2">
              <label className="text-xs font-bold">Nome de usuário</label>
              {mode === 'signup' && usernameStatus === 'checking' && (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-zinc-400" />
              )}
              {mode === 'signup' && usernameStatus === 'ok' && (
                <span className="flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                  <Check className="w-3 h-3" />
                  Disponível
                </span>
              )}
              {mode === 'signup' && usernameStatus === 'taken' && (
                <span className="text-[11px] font-semibold text-red-400">Indisponível</span>
              )}
              {mode === 'signup' && usernameStatus === 'invalid' && (
                <span className="text-[11px] font-semibold text-red-400">
                  {USERNAME_MIN}–{USERNAME_MAX} caracteres
                </span>
              )}
            </div>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-zinc-500 select-none">
                @
              </span>
              <input
                type="text"
                value={username}
                onChange={(e) => {
                  setUsername(normalizeUsername(e.target.value));
                  setErrorMsg(null);
                }}
                placeholder="seu_usuario"
                maxLength={USERNAME_MAX}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                autoComplete="username"
                className={`${inputClass} pl-8 pr-3.5 font-mono`}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold mb-1.5">Senha</label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setErrorMsg(null);
                }}
                placeholder={mode === 'signup' ? 'Mínimo 6 caracteres' : 'Sua senha'}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                className={`${inputClass} pl-3.5 pr-11`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-zinc-400 hover:text-white light:hover:text-zinc-900"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {errorMsg && (
            <div className="px-3.5 py-2.5 rounded-2xl bg-red-950/40 border border-red-900/50 text-xs font-semibold text-red-400 whitespace-normal break-words leading-relaxed">
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-full text-sm font-bold text-white flex items-center justify-center gap-2 transition-transform active:scale-[0.98] disabled:opacity-50"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{mode === 'login' ? 'Entrar' : 'Criar conta'}</span>
          </button>
        </form>

        <div
          className={`mt-4 pt-3 border-t text-center text-xs flex items-center justify-center gap-1.5 ${
            isLight ? 'border-black/10 text-zinc-600' : 'border-white/10 text-zinc-400'
          }`}
        >
          {mode === 'login' ? (
            <>
              <span>Não tem uma conta?</span>
              <button
                type="button"
                onClick={() => switchMode('signup')}
                disabled={loading}
                className="font-bold hover:underline"
                style={{ color: 'var(--accent)' }}
              >
                Criar conta
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => switchMode('login')}
              disabled={loading}
              className="font-bold hover:underline"
              style={{ color: 'var(--accent)' }}
            >
              Já tenho uma conta
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
};
