/**
 * Deterministic bilingual NPC dialogue used when GEMINI_API_KEY is absent.
 *
 * This is intentionally not presented as an LLM: it is a small campus brain
 * that keeps the conversation, memory, mood, and affinity systems working so
 * the NPC feature is usable out of the box and when the upstream API is down.
 */

export interface LocalNpcInput {
  speakerName: string;
  speakerRole: string;
  speakerMood: string;
  partnerName: string;
  playerMessage: string;
  bystanderName?: string;
  weather: string;
  simTimeLabel: string;
}

export interface LocalNpcReply {
  replyNo: string;
  replyEn: string;
  speakerMood: string;
  memoryNote: string;
  chimeInNo?: string;
  chimeInEn?: string;
  deltaAffinity: number;
}

interface Pair {
  no: string;
  en: string;
  mood?: string;
  affinity?: number;
}

const GREETING: Pair[] = [
  {
    no: 'Hei! Så hyggelig å treffe deg her på campus.',
    en: 'Hey! Lovely to run into you here on campus.',
    mood: 'Lykkelig',
    affinity: 3,
  },
  {
    no: 'Heia! Har du funnet frem til Ankeret ennå?',
    en: 'Hi! Have you found your way to Ankeret yet?',
    mood: 'Koselig',
    affinity: 2,
  },
  {
    no: 'God dag! Kaffe først, eller skal vi gå rett på forelesning?',
    en: 'Good day! Coffee first, or straight to class?',
    mood: 'Kaffetørst',
    affinity: 2,
  },
];

const COFFEE: Pair[] = [
  {
    no: 'Kaffen på Ankeret redder hele formiddagen. Jeg tar en flat white.',
    en: 'The coffee at Ankeret saves the whole morning. I am getting a flat white.',
    mood: 'Kaffetørst',
    affinity: 3,
  },
  {
    no: 'Jeg har drukket altfor mye kaffe, men jeg angrer ikke.',
    en: 'I have had way too much coffee, but I regret nothing.',
    mood: 'Yr',
    affinity: 2,
  },
];

const STUDY: Pair[] = [
  {
    no: 'Gruppeoppgaven tar form. Vi møtes på lesesalen etter lunsj.',
    en: 'The group project is taking shape. We meet in the reading room after lunch.',
    mood: 'Inspirert',
    affinity: 2,
  },
  {
    no: 'Jeg prøver å bli ferdig før regnet kommer. Det er mye å gjøre.',
    en: 'I am trying to finish before the rain arrives. There is a lot to do.',
    mood: 'Stressa',
    affinity: 1,
  },
];

const WEATHER: Pair[] = [
  {
    no: 'Været er typisk Ålesund i dag. God grunn til å ha ull under jakka.',
    en: 'The weather is classic Ålesund today. A good reason to wear wool under your jacket.',
    mood: 'Koselig',
    affinity: 2,
  },
  {
    no: 'Når det klarner opp, går jeg ned til kaia og ser på fjorden.',
    en: 'When it clears up, I am heading down to the pier to watch the fjord.',
    mood: 'Inspirert',
    affinity: 2,
  },
];

const FOOD: Pair[] = [
  {
    no: 'Du må prøve dumplings i kantina. De er bedre enn de ser ut.',
    en: 'You have to try the dumplings in the canteen. They are better than they look.',
    mood: 'Lykkelig',
    affinity: 4,
  },
];

const QUESTION: Pair[] = [
  {
    no: 'Det er et godt spørsmål. Jeg tror svaret ligger i hvordan vi tar vare på hverandre her.',
    en: 'That is a good question. I think the answer is in how we look after each other here.',
    mood: 'Inspirert',
    affinity: 3,
  },
  {
    no: 'Hmm, la meg tenke. Jeg tror jeg ville spurt noen på biblioteket først.',
    en: 'Hmm, let me think. I would probably ask someone at the library first.',
    mood: 'Stressa',
    affinity: 1,
  },
];

const GENERIC: Pair[] = [
  {
    no: 'Det høres ut som en god plan. Jeg blir med hvis du vil ha selskap.',
    en: 'That sounds like a good plan. I will join if you want company.',
    mood: 'Lykkelig',
    affinity: 3,
  },
  {
    no: 'Hyggelig sagt! Campus blir bedre når folk faktisk snakker sammen.',
    en: 'That is kind of you! Campus gets better when people actually talk to each other.',
    mood: 'Koselig',
    affinity: 2,
  },
  {
    no: 'Jeg er enig, men nå må jeg nesten rekke bussen. Vi snakkes!',
    en: 'I agree, but I have to catch the bus now. Talk soon!',
    mood: 'Yr',
    affinity: 1,
  },
];

const CHIME: Pair[] = [
  {
    no: 'Jeg hørte det! Det er helt sant.',
    en: 'I heard that! It is completely true.',
    mood: 'Yr',
  },
  {
    no: 'Kan jeg blande meg inn? Det hørtes interessant ut.',
    en: 'Can I chime in? That sounded interesting.',
    mood: 'Inspirert',
  },
];

function hash(input: string): number {
  let value = 0;
  for (let i = 0; i < input.length; i += 1) {
    value = (value * 31 + input.charCodeAt(i)) >>> 0;
  }
  return value;
}

function pick<T>(items: T[], seed: number): T {
  return items[seed % items.length];
}

function isQuestion(message: string): boolean {
  return /\?|^(what|why|how|when|where|who|hvem|hva|hvor|hvordan|når|kan du|vet du)/i.test(
    message.trim(),
  );
}

export function generateLocalNpcReply(input: LocalNpcInput): LocalNpcReply {
  const message = input.playerMessage.trim();
  const lower = message.toLowerCase();
  const seed = hash(`${input.speakerName}|${message}|${input.simTimeLabel}`);

  let pool = GENERIC;
  if (/hei|hi|hello|hallo|heia|god dag|god morgen|hyggelig/.test(lower)) pool = GREETING;
  else if (/kaffe|coffee|latte|cappuccino|espresso/.test(lower)) pool = COFFEE;
  else if (/stud|eksamen|foreles|gruppe|lese|assignment|homework/.test(lower)) pool = STUDY;
  else if (/vær|vaer|weather|regn|rain|snø|snow|kald|cold|sol|sun/.test(lower)) pool = WEATHER;
  else if (/mat|food|dumpling|kantine|canteen|spise|eat|lunsj|lunch/.test(lower)) pool = FOOD;
  else if (isQuestion(message)) pool = QUESTION;

  const chosen = pick(pool, seed);
  const chime = input.bystanderName ? pick(CHIME, seed + 7) : null;
  const memoryNote = `Chatted with ${input.partnerName} at ${input.simTimeLabel}: "${message.slice(0, 60)}"`;

  return {
    replyNo: chosen.no,
    replyEn: chosen.en,
    speakerMood: chosen.mood || input.speakerMood,
    memoryNote,
    ...(chime && input.bystanderName
      ? {
          chimeInNo: chime.no,
          chimeInEn: chime.en,
        }
      : {}),
    deltaAffinity: chosen.affinity ?? 2,
  };
}
