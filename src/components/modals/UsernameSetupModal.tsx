import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Loader2, LogOut } from 'lucide-react';
import { usePlayer } from '../../context/PlayerContext';
import {
  isUsernameAvailable,
  normalizeUsername,
  USERNAME_MAX,
  USERNAME_MIN,
  USERNAME_REGEX,
} from '../../services/firebase';

export const UsernameSetupModal: React.FC = () => {
  const {
    needsUsernameSetup,
    firebaseUser,
    userProfile,
    completeGoogleUsername,
    logout,
    settings,
  } = usePlayer();

  const isLight = settings.theme === 'light';
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [usernameStatus, setUsernameStatus] = useState<
    'idle' | 'checking' | 'ok' | 'taken' | 'invalid'
  >('idle');

  useEffect(() => {
    if (needsUsernameSetup) {
      setDisplayName(
        userProfile?.displayName?.trim() || firebaseUser?.displayName?.trim() || ''
      );
      setUsername('');
      setErrorMsg(null);
      setUsernameStatus('idle');
    }
  }, [needsUsernameSetup, userProfile?.displayName, firebaseUser?.displayName]);

  useEffect(() => {
    if (!needsUsernameSetup) return;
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
      const available = await isUsernameAvailable(firebaseUser?.uid || null, clean);
      if (!cancelled) {
        setUsernameStatus(available ? 'ok' : 'taken');
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [needsUsernameSetup, username, firebaseUser?.uid]);

  if (!needsUsernameSetup) return null;

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanName = displayName.trim();
    const cleanUsername = normalizeUsername(username);

    if (!cleanName) {
      setErrorMsg('Informe seu nome.');
      return;
    }
    if (!USERNAME_REGEX.test(cleanUsername)) {
      setUsernameStatus('invalid');
      setErrorMsg(
        `O nome de usuário deve ter entre ${USERNAME_MIN} e ${USERNAME_MAX} caracteres (letras minúsculas, números e _).`
      );
      return;
    }
    if (usernameStatus === 'taken') {
      setErrorMsg('Este nome de usuário já está sendo usado. Escolha outro.');
      return;
    }

    setSaving(true);
    try {
      await completeGoogleUsername(cleanName, cleanUsername);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Este nome de usuário já está sendo usado. Escolha outro.'
      );
    } finally {
      setSaving(false);
    }
  };

  const inputClass = `w-full py-2.5 rounded-xl border text-sm focus:outline-none focus:border-[var(--accent)] ${
    isLight
      ? 'bg-zinc-100 border-black/10 text-zinc-900 placeholder:text-zinc-400'
      : 'bg-black/75 border-white/15 text-white placeholder:text-zinc-500'
  }`;

  const modalContent = (
    <div className="fixed inset-0 z-[75] bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Escolha seu @usuário"
        className={`rounded-3xl max-w-sm w-full p-5 shadow-2xl border ${
          isLight
            ? 'bg-white border-black/10 text-zinc-900'
            : 'bg-zinc-950 border-white/15 text-white'
        }`}
      >
        <div
          className={`pb-3 border-b mb-4 ${
            isLight ? 'border-black/10' : 'border-white/10'
          }`}
        >
          <h2 className="text-base font-bold">Escolha seu @usuário</h2>
        </div>

        <form onSubmit={handleConfirm} className="space-y-3.5">
          <div>
            <label className="block text-xs font-bold mb-1.5">Nome</label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={100}
              placeholder="Seu nome"
              className={`${inputClass} px-3.5`}
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5 gap-2">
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
                autoFocus
                className={`${inputClass} pl-8 pr-3.5 font-mono`}
              />
            </div>
          </div>

          {errorMsg && (
            <div className="px-3.5 py-2.5 rounded-2xl bg-red-950/40 border border-red-900/50 text-xs font-semibold text-red-400 whitespace-normal break-words leading-relaxed">
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 rounded-full text-sm font-bold text-white flex items-center justify-center gap-2 transition-transform active:scale-[0.98] disabled:opacity-50"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>Confirmar</span>
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => {
              void logout();
            }}
            className="w-full py-2.5 rounded-full bg-red-950/30 border border-red-900/40 text-red-400 text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-red-950/50 transition-colors disabled:opacity-50"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Cancelar e sair</span>
          </button>
        </form>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
};
