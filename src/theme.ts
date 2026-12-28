import { AccentId, Platform } from './types';

export interface AccentPreset {
  id: AccentId;
  label: string;
  color: string;
  soft: string;
  border: string;
  onAccent: string;
  tintBg: string;
}

export const ACCENT_PRESETS: Record<AccentId, AccentPreset> = {
  indigo: {
    id: 'indigo',
    label: 'Indigo',
    color: '#7390FF',
    soft: 'rgba(115, 144, 255, 0.14)',
    border: 'rgba(115, 144, 255, 0.38)',
    onAccent: '#FFFFFF',
    tintBg: '#070C17',
  },
  emerald: {
    id: 'emerald',
    label: 'Emerald',
    color: '#34D399',
    soft: 'rgba(52, 211, 153, 0.14)',
    border: 'rgba(52, 211, 153, 0.38)',
    onAccent: '#032318',
    tintBg: '#04120D',
  },
  rose: {
    id: 'rose',
    label: 'Rose',
    color: '#FB7185',
    soft: 'rgba(251, 113, 133, 0.14)',
    border: 'rgba(251, 113, 133, 0.38)',
    onAccent: '#2A050C',
    tintBg: '#14060A',
  },
  cyan: {
    id: 'cyan',
    label: 'Cyan',
    color: '#22D3EE',
    soft: 'rgba(34, 211, 238, 0.14)',
    border: 'rgba(34, 211, 238, 0.38)',
    onAccent: '#032028',
    tintBg: '#041115',
  },
  amber: {
    id: 'amber',
    label: 'Amber',
    color: '#FBBF24',
    soft: 'rgba(251, 191, 36, 0.14)',
    border: 'rgba(251, 191, 36, 0.38)',
    onAccent: '#241700',
    tintBg: '#120D03',
  },
  violet: {
    id: 'violet',
    label: 'Violet',
    color: '#A78BFA',
    soft: 'rgba(167, 139, 250, 0.14)',
    border: 'rgba(167, 139, 250, 0.38)',
    onAccent: '#14072B',
    tintBg: '#0C0716',
  },
};

export const ALL_ACCENTS: AccentPreset[] = [
  ACCENT_PRESETS.indigo,
  ACCENT_PRESETS.emerald,
  ACCENT_PRESETS.rose,
  ACCENT_PRESETS.cyan,
  ACCENT_PRESETS.amber,
  ACCENT_PRESETS.violet,
];

export const COLORS = {
  bg: '#000000',
  surface: '#090B0F',
  surfaceElevated: '#11141B',
  surfaceHighlight: '#181C26',
  border: '#1B202B',
  borderStrong: '#2A3140',
  text: '#F5F7FC',
  textSecondary: '#A1AEC2',
  textMuted: '#68758C',
  accent: '#7390FF',
  accentSoft: 'rgba(115, 144, 255, 0.14)',
  accentBorder: 'rgba(115, 144, 255, 0.38)',
  success: '#34D399',
  successSoft: 'rgba(52, 211, 153, 0.13)',
  warning: '#FBBF24',
  warningSoft: 'rgba(251, 191, 36, 0.13)',
  danger: '#F87171',
  dangerSoft: 'rgba(248, 113, 113, 0.13)',
  favorite: '#FACC15',
  white: '#FFFFFF',
  overlay: 'rgba(0, 0, 0, 0.88)',
};

export interface PlatformMeta {
  label: string;
  shortLabel: string;
  color: string;
  bg: string;
  icon: 'logo-instagram' | 'at-circle' | 'logo-facebook' | 'logo-youtube' | 'logo-github' | 'globe-outline';
}

export const PLATFORM_META: Record<Platform, PlatformMeta> = {
  instagram: {
    label: 'Instagram',
    shortLabel: 'IG',
    color: '#F472B6',
    bg: 'rgba(244, 114, 182, 0.16)',
    icon: 'logo-instagram',
  },
  threads: {
    label: 'Threads',
    shortLabel: 'Threads',
    color: '#E5E7EB',
    bg: 'rgba(229, 231, 235, 0.14)',
    icon: 'at-circle',
  },
  facebook: {
    label: 'Facebook',
    shortLabel: 'FB',
    color: '#60A5FA',
    bg: 'rgba(96, 165, 250, 0.16)',
    icon: 'logo-facebook',
  },
  youtube: {
    label: 'YouTube',
    shortLabel: 'YT',
    color: '#F87171',
    bg: 'rgba(248, 113, 113, 0.16)',
    icon: 'logo-youtube',
  },
  github: {
    label: 'GitHub',
    shortLabel: 'GitHub',
    color: '#34D399',
    bg: 'rgba(52, 211, 153, 0.16)',
    icon: 'logo-github',
  },
  web: {
    label: 'Website',
    shortLabel: 'Web',
    color: '#FBBF24',
    bg: 'rgba(251, 191, 36, 0.16)',
    icon: 'globe-outline',
  },
};

const KNOWN_CATEGORY_COLORS: Record<string, string> = {
  'Tool / Website': '#60A5FA',
  'GitHub Repo': '#34D399',
  'Tutorial / Trick': '#A78BFA',
  'Resource / List': '#FBBF24',
  'Idea / Inspiration': '#F472B6',
  'Video / Talk': '#F87171',
  Other: '#94A3B8',
};

const CATEGORY_PALETTE = [
  '#60A5FA',
  '#34D399',
  '#A78BFA',
  '#FBBF24',
  '#F472B6',
  '#2DD4BF',
  '#FB923C',
  '#818CF8',
  '#4ADE80',
  '#F87171',
  '#38BDF8',
  '#E879F9',
];

/** Returns a stable, vibrant color for both built-in and AI-created categories. */
export function getCategoryColor(category: string): string {
  if (!category) return '#94A3B8';
  if (KNOWN_CATEGORY_COLORS[category]) return KNOWN_CATEGORY_COLORS[category];
  let hash = 0;
  const normalized = category.toLowerCase().trim();
  for (let i = 0; i < normalized.length; i += 1) {
    hash = (hash * 31 + normalized.charCodeAt(i)) | 0;
  }
  return CATEGORY_PALETTE[Math.abs(hash) % CATEGORY_PALETTE.length];
}

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
};

export const RADIUS = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 22,
  pill: 999,
};
