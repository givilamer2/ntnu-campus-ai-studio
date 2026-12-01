export type ThemeId = 'fjord';

export interface CampusThemeTokens {
  id: ThemeId;
  label: string;
  emoji: string;
  // Main floating card / bar surface (Club Penguin frosty arctic white-blue)
  surface: string;
  // Secondary inset / chip surface
  surfaceAlt: string;
  // Hover surface
  surfaceHover: string;
  // Bold cartoon ink border
  border: string;
  // Subtle divider
  divider: string;
  // Primary text ink (deep cartoon navy)
  ink: string;
  // Muted text ink
  inkMuted: string;
  // Primary sunny Club Penguin yellow button
  accentPrimary: string;
  accentPrimaryText: string;
  // Secondary glossy Club Penguin sky-blue button
  accentSecondary: string;
  accentSecondaryText: string;
  // Alert / exit / close red button
  accentDanger: string;
  // Chunky cartoon drop shadow
  shadow: string;
  // Bubble colors for 3D overlays (classic crisp white Club Penguin comic speech bubbles)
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
    label: 'Club Fjord',
    emoji: '🐧',
    surface: 'bg-[#EEF8FF]',
    surfaceAlt: 'bg-[#D6EEFF]',
    surfaceHover: 'hover:bg-[#BCE3FF]',
    border: 'border-[2.5px] border-[#003E7E]',
    divider: 'bg-[#003E7E]/25',
    ink: 'text-[#072B52]',
    inkMuted: 'text-[#285B8E]',
    accentPrimary:
      'bg-gradient-to-b from-[#FFE45E] to-[#FFB800] text-[#072B52] border-2 border-[#7A4A00] shadow-[inset_0_2px_0_rgba(255,255,255,0.7),0_2px_0_#7A4A00]',
    accentPrimaryText: 'text-[#005BB5]',
    accentSecondary:
      'bg-gradient-to-b from-[#33B5FF] to-[#0074D9] text-white border-2 border-[#003B73] shadow-[inset_0_2px_0_rgba(255,255,255,0.45),0_2px_0_#003B73]',
    accentSecondaryText: 'text-[#006ACC]',
    accentDanger:
      'bg-gradient-to-b from-[#FF6B78] to-[#E02438] text-white border-2 border-[#7A0C18] shadow-[inset_0_2px_0_rgba(255,255,255,0.45),0_2px_0_#7A0C18]',
    shadow: 'shadow-[0_4px_0_rgba(0,52,102,0.34),0_8px_18px_rgba(0,45,92,0.18)]',
    bubbleThoughtBg: 'rgba(235, 248, 255, 0.96)',
    bubbleSpeechBg: 'rgba(255, 255, 255, 0.98)',
    bubbleBorder: '#003E7E',
    bubbleInk: '#06274A',
    bubbleSubInk: '#255D94',
    bubbleShadow: '0 4px 0 rgba(0, 56, 112, 0.28)',
  },
};
