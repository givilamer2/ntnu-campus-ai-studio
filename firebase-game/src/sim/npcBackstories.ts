import type { MbtiType } from './types';

export type GiftItemId =
  | 'espresso'
  | 'kanelbolle'
  | 'kvikk_lunsj'
  | 'solo_soda'
  | 'roses'
  | 'vinyl_record'
  | 'sushi_box';

export type DateVenueId =
  | 'fjord_pier'
  | 'ankeret_cafe'
  | 'terraced_hill'
  | 'fogdegarden_garden';

export interface NpcProfileLore {
  backstoryEn: string;
  quirk: string;
  favoriteGift: GiftItemId;
  dateSpot: DateVenueId;
}

export const MBTI_VOICE_HINTS: Record<MbtiType, string> = {
  INTJ: 'dry wit, strategic, concise, secretly caring',
  INTP: 'curious, nerdy tangents, deadpan humor',
  ENTJ: 'bold, ambitious, commanding, motivating',
  ENTP: 'playful debater, cheeky jokes, quick banter',
  INFJ: 'poetic, empathetic, perceptive, gentle',
  INFP: 'dreamy, romantic, indie-arts vibe, heartfelt',
  ENFJ: 'warm host, encouraging, enthusiastic, observant',
  ENFP: 'chaotic sunshine, excited, flirty banter, spontaneous',
  ISTJ: 'practical, reliable, wry understatement, organized',
  ISFJ: 'cozy, thoughtful, remembers details, sweet',
  ESTJ: 'direct, energetic leader, campus-rule nerd',
  ESFJ: 'chatty, social butterfly, gossip-friendly, caring',
  ISTP: 'chill mechanic vibe, few words, cool adrenaline',
  ISFP: 'aesthetic, relaxed, sensory nature lover, shy charm',
  ESTP: 'daredevil, smooth talker, loves cars & pranks',
  ESFP: 'party spark, dramatic laughs, spontaneous fun',
};

export const NPC_LORE_BY_INDEX: NpcProfileLore[] = [
  {
    backstoryEn: 'Grew up on a Sunnmøre fishing trawler before coding autonomous ship bridges at NTNU.',
    quirk: 'Rates every coffee by wave height in meters.',
    favoriteGift: 'espresso',
    dateSpot: 'fjord_pier',
  },
  {
    backstoryEn: 'Moved from Bergen to escape the rain, only to discover Ålesund rains sideways.',
    quirk: 'Always carries two spare umbrellas and dry sarcasm.',
    favoriteGift: 'kanelbolle',
    dateSpot: 'ankeret_cafe',
  },
  {
    backstoryEn: 'Former junior ski jumper who switched to marine robotics after a wild landing.',
    quirk: 'Turns every sidewalk walk into a speedrun.',
    favoriteGift: 'kvikk_lunsj',
    dateSpot: 'terraced_hill',
  },
  {
    backstoryEn: 'Midnight indie DJ at Terminalen who somehow aces 8 AM calculus lectures.',
    quirk: 'Hums synth basslines when thinking.',
    favoriteGift: 'vinyl_record',
    dateSpot: 'fogdegarden_garden',
  },
  {
    backstoryEn: 'Obsessed with Art Nouveau architecture in Ålesund and secretly sketches students at Ankeret.',
    quirk: 'Compliments people on their color palettes.',
    favoriteGift: 'roses',
    dateSpot: 'ankeret_cafe',
  },
  {
    backstoryEn: 'Built a turbo-charged electric moped in high school and got banned from the dorm courtyard.',
    quirk: 'Can identify any car engine just by the idle sound.',
    favoriteGift: 'solo_soda',
    dateSpot: 'fjord_pier',
  },
  {
    backstoryEn: 'Exchange student from Osaka hunting for the best salmon sushi and northern lights.',
    quirk: 'Collects quirky Norwegian idioms in a tiny notebook.',
    favoriteGift: 'sushi_box',
    dateSpot: 'terraced_hill',
  },
  {
    backstoryEn: 'Cold-plunges into Borgundfjorden every Tuesday at 7 AM, even in February snow.',
    quirk: 'Dares friends to jump in the fjord after exams.',
    favoriteGift: 'kvikk_lunsj',
    dateSpot: 'fjord_pier',
  },
  {
    backstoryEn: 'Grandchild of a legendary Ålesund baker who guards a secret cardamom kanelbolle recipe.',
    quirk: 'Judges cafés solely by cinnamon-to-butter ratio.',
    favoriteGift: 'kanelbolle',
    dateSpot: 'ankeret_cafe',
  },
  {
    backstoryEn: 'Runs an underground campus chess ladder from the 2nd floor of Sundebygget.',
    quirk: 'Speaks in subtle chess metaphors during romance.',
    favoriteGift: 'espresso',
    dateSpot: 'fogdegarden_garden',
  },
  {
    backstoryEn: 'Spent a gap year sailing around Lofoten on a leaky 1978 wooden sailboat.',
    quirk: 'Ties nautical knots out of hoodie drawstrings.',
    favoriteGift: 'solo_soda',
    dateSpot: 'fjord_pier',
  },
  {
    backstoryEn: 'Biotech nerd trying to brew glow-in-the-dark algae lamps for dark Norwegian winters.',
    quirk: 'Gets overly excited about bioluminescence.',
    favoriteGift: 'sushi_box',
    dateSpot: 'terraced_hill',
  },
  {
    backstoryEn: 'Captain of the NTNU Ålesund regatta crew with a fierce rivalry against Trondheim.',
    quirk: 'Checks wind direction before answering any question.',
    favoriteGift: 'kvikk_lunsj',
    dateSpot: 'fjord_pier',
  },
  {
    backstoryEn: 'Writes anonymous romantic poetry on sticky notes inside library textbooks.',
    quirk: 'Blushes fast when caught daydreaming.',
    favoriteGift: 'roses',
    dateSpot: 'fogdegarden_garden',
  },
  {
    backstoryEn: 'Once accidentally set off the NMK simulator foghorn during a dean visit.',
    quirk: 'Always planning the next harmless campus prank.',
    favoriteGift: 'solo_soda',
    dateSpot: 'ankeret_cafe',
  },
  {
    backstoryEn: 'Night-owl game developer prototyping a cozy fjord sim between robotics labs.',
    quirk: 'Sees real-life campus drama as side quests.',
    favoriteGift: 'espresso',
    dateSpot: 'ankeret_cafe',
  },
  {
    backstoryEn: 'Grew up on a quiet mountain farm in Geiranger and still brings homemade brunost to class.',
    quirk: 'Offers snacks to anyone who looks even slightly stressed.',
    favoriteGift: 'kanelbolle',
    dateSpot: 'terraced_hill',
  },
  {
    backstoryEn: 'Former street racer from Oslo now studying sustainable electric powertrains.',
    quirk: 'Calls every roundabout a chicane.',
    favoriteGift: 'espresso',
    dateSpot: 'fjord_pier',
  },
  {
    backstoryEn: 'Obsessed with 80s Norwegian synth-pop and hunts rare vinyl records every weekend.',
    quirk: 'Quotes obscure song lyrics as life advice.',
    favoriteGift: 'vinyl_record',
    dateSpot: 'fogdegarden_garden',
  },
  {
    backstoryEn: 'Runs the campus coffee club and tracks Ankeret queue times like a stock trader.',
    quirk: 'Treats espresso shots like liquid gold.',
    favoriteGift: 'espresso',
    dateSpot: 'ankeret_cafe',
  },
  {
    backstoryEn: 'Marine biologist who has named every single seagull hanging out near Naustene Pier.',
    quirk: 'Whispers gossip about the local seagulls.',
    favoriteGift: 'sushi_box',
    dateSpot: 'fjord_pier',
  },
  {
    backstoryEn: 'Aspiring film director shooting a chaotic mockumentary about student life in Ålesund.',
    quirk: 'Frames conversations like movie scenes.',
    favoriteGift: 'vinyl_record',
    dateSpot: 'terraced_hill',
  },
  {
    backstoryEn: 'Top nursing student who somehow fixes everyone else’s heartbreaks while ignoring their own.',
    quirk: 'Gives painfully accurate emotional diagnoses.',
    favoriteGift: 'roses',
    dateSpot: 'fogdegarden_garden',
  },
  {
    backstoryEn: 'Former esports pro trying to touch grass by hiking Aksla 418 steps every morning.',
    quirk: 'Calls cardio "grinding stamina XP".',
    favoriteGift: 'solo_soda',
    dateSpot: 'terraced_hill',
  },
  {
    backstoryEn: 'Subsea drone pilot who once recovered a professor’s dropped keys from 30m underwater.',
    quirk: 'Calm under pressure, thrives in chaos.',
    favoriteGift: 'kvikk_lunsj',
    dateSpot: 'fjord_pier',
  },
  {
    backstoryEn: 'Secretly runs the funniest NTNU Ålesund meme page and never breaks character in class.',
    quirk: 'Drops deadpan one-liners out of nowhere.',
    favoriteGift: 'kanelbolle',
    dateSpot: 'ankeret_cafe',
  },
  {
    backstoryEn: 'Grew up in Tromsø chasing auroras and misses polar nights when the sun stays up.',
    quirk: 'Always looking up at the clouds and sky.',
    favoriteGift: 'roses',
    dateSpot: 'terraced_hill',
  },
  {
    backstoryEn: 'Built a smart vending machine prototype that dispenses compliments with every soda.',
    quirk: 'Talks about profit margins and passive income nonstop.',
    favoriteGift: 'solo_soda',
    dateSpot: 'ankeret_cafe',
  },
  {
    backstoryEn: 'Jazz saxophonist who practices near the boathouses whenever Borgundfjorden gets misty.',
    quirk: 'Speaks in smooth, unhurried rhythms.',
    favoriteGift: 'vinyl_record',
    dateSpot: 'fjord_pier',
  },
  {
    backstoryEn: 'Competitive kayaker who once paddled to Sula just to buy a waffle and paddle back.',
    quirk: 'Wildly spontaneous with weekend plans.',
    favoriteGift: 'kvikk_lunsj',
    dateSpot: 'fjord_pier',
  },
  {
    backstoryEn: 'Finance major with a soft spot for stray cats and overly dramatic rom-coms.',
    quirk: 'Pretends to be super serious until someone brings up romance.',
    favoriteGift: 'roses',
    dateSpot: 'fogdegarden_garden',
  },
  {
    backstoryEn: 'Mechatronics wizard who welded a custom spoiler onto a campus shopping cart.',
    quirk: 'Always has a wrench or duct tape in their backpack.',
    favoriteGift: 'espresso',
    dateSpot: 'ankeret_cafe',
  },
  {
    backstoryEn: 'Culinary hobbyist hosting Sunday fjord-fish taco nights at Fogdegården.',
    quirk: 'Asks everyone what they ate for lunch before saying hello.',
    favoriteGift: 'sushi_box',
    dateSpot: 'fogdegarden_garden',
  },
  {
    backstoryEn: 'Maritime law student who negotiates group project deadlines like UN treaties.',
    quirk: 'Very persuasive and dangerously charming.',
    favoriteGift: 'espresso',
    dateSpot: 'ankeret_cafe',
  },
  {
    backstoryEn: 'Landscape photographer waiting for the single perfect golden-hour shot over Sunnmørsalpene.',
    quirk: 'Notices tiny lighting details and genuine smiles.',
    favoriteGift: 'kanelbolle',
    dateSpot: 'terraced_hill',
  },
  {
    backstoryEn: 'Veteran campus barista who knows every crush, rivalry, and secret alliance at NTNU.',
    quirk: 'Spills piping hot campus tea along with oat lattes.',
    favoriteGift: 'kanelbolle',
    dateSpot: 'ankeret_cafe',
  },
];

export function getNpcLore(npcId: string, fallbackSeed = 0): NpcProfileLore {
  const m = npcId.match(/(\d+)$/);
  const idx = m ? Number(m[1]) : fallbackSeed;
  return NPC_LORE_BY_INDEX[Math.abs(idx) % NPC_LORE_BY_INDEX.length];
}
