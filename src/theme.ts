export type ThemeId = 'fjord';

export interface CampusThemeTokens {
  id: ThemeId;
  label: string;
  emoji: string;
  // Main floating card / bar surface (soft, never harsh bright white!)
  surface: string;
  // Secondary inset / chip surface
  surfaceAlt: string;
  // Hover surface
  surfaceHover: string;
  // Crisp 1px border
  border: string;
  // Subtle divider
  divider: string;
  // Primary text ink
  ink: string;
  // Muted text ink
  inkMuted: string;
  // Primary warm highlight button
  accentPrimary: string;
  accentPrimaryText: string;
  // Secondary teal/accent button
  accentSecondary: string;
  accentSecondaryText: string;
  // Alert / pause / remove accent
  accentDanger: string;
  // Soft shadow
  shadow: string;
  // Bubble colors for 3D overlays (ultra-soft pastel borders, airy cozy feel)
  bubbleThoughtBg: string;
  bubbleSpeechBg: string;
  bubbleBorder: string;
  bubbleInk: string;
  bubbleSubInk: string;
  bubbleShadow: string;
}

export const CAMPUS_THEMES: Record<ThemeId, CampusThemeTokens> = {
  fjord: {
    id: 'fjord',
    label: 'Nordic Oat',
    emoji: '🧁',
    surface: 'bg-[#EDE4D3]/95',
    surfaceAlt: 'bg-[#E2D6C1]',
    surfaceHover: 'hover:bg-[#D9CAB0]',
    border: 'border border-[#7E6B59]/35',
    divider: 'bg-[#7E6B59]/20',
    ink: 'text-[#31261E]',
    inkMuted: 'text-[#6B5849]',
    accentPrimary: 'bg-[#E6A23C] text-[#2B2118] border border-[#8E5B15]/40',
    accentPrimaryText: 'text-[#B4690E]',
    accentSecondary: 'bg-[#2C8E99] text-[#F5EFE4] border border-[#1E626A]/40',
    accentSecondaryText: 'text-[#247A84]',
    accentDanger: 'bg-[#D65A6D] text-[#FAF5EE] border border-[#963646]/40',
    shadow: 'shadow-[0_3px_12px_rgba(49,38,30,0.13)]',
    bubbleThoughtBg: 'rgba(244, 237, 224, 0.94)',
    bubbleSpeechBg: 'rgba(248, 226, 174, 0.96)',
    bubbleBorder: 'rgba(148, 126, 105, 0.28)',
    bubbleInk: '#3A2E25',
    bubbleSubInk: '#786556',
    bubbleShadow: '0 4px 14px rgba(72, 56, 40, 0.11)',
  },
};
