export type NpcCommand = 'follow' | 'stay';

/**
 * Small deterministic intent layer for direct commands typed into NPC chat.
 * The LLM still writes the reply; this decides whether the NPC should actually
 * follow or wait. Keep patterns phrase-based to avoid hijacking normal chat.
 */
export function parseNpcCommand(message: string): NpcCommand | null {
  const text = message.toLowerCase().normalize('NFKC').replace(/\s+/g, ' ').trim();
  if (!text) return null;

  if (
    /\b(stop following|stop follow|don'?t follow|do not follow|leave me alone|stay here|wait here|stay put|hold on|bli her|vent her|ikke følg|slutt å følg)\b/.test(
      text,
    )
  ) {
    return 'stay';
  }

  if (
    /\b(follow me|come with me|come along|come here|join me|walk with me|følg meg|følg etter|bli med|kom med|gå med meg|kom hit)\b/.test(
      text,
    )
  ) {
    return 'follow';
  }

  const words = text.split(' ').length;
  if (words <= 6 && /\b(stop|stay|wait|hold|bli|vent)\b/.test(text)) {
    return 'stay';
  }

  return null;
}
