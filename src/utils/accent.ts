import { AccentColor, AccentConfig } from '../types';

export const ACCENT_CONFIGS: Record<AccentColor, AccentConfig> = {
  roxo: {
    id: 'roxo',
    name: 'Roxo',
    hex: '#9333ea',
    bgClass: 'bg-purple-600',
    borderClass: 'border-purple-500',
    textClass: 'text-purple-400',
    ringClass: 'ring-purple-500',
    glowClass: 'shadow-purple-500/30',
  },
  rosa: {
    id: 'rosa',
    name: 'Rosa',
    hex: '#db2777',
    bgClass: 'bg-pink-600',
    borderClass: 'border-pink-500',
    textClass: 'text-pink-400',
    ringClass: 'ring-pink-500',
    glowClass: 'shadow-pink-500/30',
  },
  azul: {
    id: 'azul',
    name: 'Azul',
    hex: '#2563eb',
    bgClass: 'bg-blue-600',
    borderClass: 'border-blue-500',
    textClass: 'text-blue-400',
    ringClass: 'ring-blue-500',
    glowClass: 'shadow-blue-500/30',
  },
  dourado: {
    id: 'dourado',
    name: 'Dourado',
    hex: '#d97706',
    bgClass: 'bg-amber-600',
    borderClass: 'border-amber-500',
    textClass: 'text-amber-400',
    ringClass: 'ring-amber-500',
    glowClass: 'shadow-amber-500/30',
  },
  verde: {
    id: 'verde',
    name: 'Verde',
    hex: '#059669',
    bgClass: 'bg-emerald-600',
    borderClass: 'border-emerald-500',
    textClass: 'text-emerald-400',
    ringClass: 'ring-emerald-500',
    glowClass: 'shadow-emerald-500/30',
  },
  vermelho: {
    id: 'vermelho',
    name: 'Vermelho',
    hex: '#dc2626',
    bgClass: 'bg-red-600',
    borderClass: 'border-red-500',
    textClass: 'text-red-400',
    ringClass: 'ring-red-500',
    glowClass: 'shadow-red-500/30',
  },
};

export function normalizeAccentId(raw?: unknown): AccentColor {
  if (typeof raw !== 'string') return 'roxo';
  const v = raw.trim().toLowerCase();
  if (v === 'roxo' || v === 'violet' || v === 'purple') return 'roxo';
  if (v === 'rosa' || v === 'rose' || v === 'pink') return 'rosa';
  if (v === 'azul' || v === 'cyan' || v === 'blue') return 'azul';
  if (v === 'dourado' || v === 'amber' || v === 'gold') return 'dourado';
  if (v === 'verde' || v === 'emerald' || v === 'green') return 'verde';
  if (v === 'vermelho' || v === 'red') return 'vermelho';
  return 'roxo';
}

export function getAccentConfig(accent?: AccentColor): AccentConfig {
  const normalized = normalizeAccentId(accent);
  return ACCENT_CONFIGS[normalized] || ACCENT_CONFIGS.roxo;
}
