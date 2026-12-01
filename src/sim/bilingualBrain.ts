import type { EntityKind, MoodType, NpcAgent, WeatherType } from './types';

export interface BilingualLine {
  no: string;
  en: string;
}

export const LIFE_GOALS: BilingualLine[] = [
  { no: 'Bygge et autonomt skip i Borgundfjorden', en: 'Build an autonomous vessel in Borgundfjorden' },
  { no: 'Få A på bacheloroppgaven i maritim teknikk', en: 'Ace the marine engineering bachelor thesis' },
  { no: 'Lære å lage fiskekaker slik som bestemor', en: 'Learn to make fish cakes like grandma' },
  { no: 'Vinne studentregattaen ved Naustene', en: 'Win the student regatta down at the boathouses' },
  { no: 'Bli en trygg og omsorgsfull sykepleier', en: 'Become a skilled, compassionate nurse' },
  { no: 'Finne drømmekjæresten på Ankeret', en: 'Find campus romance around Ankeret' },
  { no: 'Designe fremtidens grønne hurtigbåt', en: 'Design the next-gen zero-emission ferry' },
  { no: 'Overleve eksamensperioden med stil', en: 'Survive exam season with good vibes' },
  { no: 'Lære å spille fele og klatre på Aksla', en: 'Learn fiddle and hike Aksla every week' },
  { no: 'Ta oppvasken i kollektivet uten å klage', en: 'Master shared-flat harmony without drama' },
];

export const ROLES: { no: string; en: string }[] = [
  { no: 'Mariningeniør-student', en: 'Marine Engineering Student' },
  { no: 'Sykepleier-student', en: 'Nursing Student' },
  { no: 'Autonomi & Kybernetikk', en: 'Robotics & Cybernetics' },
  { no: 'Internasjonal Markedsføring', en: 'International Business' },
  { no: 'Skipsteknikk & Design', en: 'Naval Architecture' },
  { no: 'Biomarin Innovasjon', en: 'Biomarine Innovation' },
  { no: 'Førsteamanuensis', en: 'Associate Professor' },
  { no: 'Campus-barista', en: 'Campus Barista' },
];

const THOUGHTS_BY_MOOD: Record<MoodType, BilingualLine[]> = {
  Lykkelig: [
    { no: 'Fin dag!', en: 'Nice day!' },
    { no: 'Deilig vær!', en: 'Lovely weather!' },
    { no: 'Alt føles bra.', en: 'Feeling good.' },
  ],
  Inspirert: [
    { no: 'Så gira nå!', en: 'So excited!' },
    { no: 'Klar for lab!', en: 'Pumped for lab!' },
    { no: 'For en energi!', en: 'Such great hype!' },
  ],
  Stressa: [
    { no: 'Frist snart...', en: 'Deadline soon...' },
    { no: 'Hvor er boka?', en: 'Where is my book?' },
    { no: 'Må skynde meg!', en: 'Gotta hurry!' },
  ],
  Kaffetørst: [
    { no: 'Trenger kaffe...', en: 'Need coffee...' },
    { no: 'Kanelbolle nå?', en: 'Cinnamon bun?' },
    { no: 'Så trøtt...', en: 'So sleepy...' },
  ],
  Forelsket: [
    { no: 'Håper de kommer!', en: 'Hope they come!' },
    { no: 'For et smil...', en: 'What a smile...' },
    { no: 'Sommerfugler...', en: 'Butterflies...' },
  ],
  Yr: [
    { no: 'Oi, så kjekk...', en: 'Oh my, looking good...' },
    { no: 'Stevnemøte i kveld?', en: 'Date night later?' },
    { no: 'Litt ekstra flørtete!', en: 'Feeling extra flirty!' },
  ],
  Grumpy: [
    { no: 'Lite søvn...', en: 'Need sleep...' },
    { no: 'Sulten nå.', en: 'Hungry now.' },
    { no: 'Mandagsfølelse.', en: 'Monday vibes.' },
  ],
  Koselig: [
    { no: 'Frisk fjordbris.', en: 'Fresh fjord breeze.' },
    { no: 'Skikkelig koselig.', en: 'Super cozy.' },
    { no: 'Fin utsikt her.', en: 'Nice view here.' },
  ],
};

const WEATHER_THOUGHTS: Partial<Record<WeatherType, BilingualLine[]>> = {
  rain: [
    { no: 'Typisk Ålesund-regn!', en: 'Classic Ålesund rain!' },
    { no: 'Vil inn på kaffe!', en: 'Need warm coffee!' },
  ],
  snow: [
    { no: 'Snø over campus!', en: 'Snow on campus!' },
    { no: 'Tid for kakao!', en: 'Hot cocoa time!' },
  ],
  aurora: [
    { no: 'Se nordlyset!!', en: 'Look, Northern Lights!' },
    { no: 'Magisk kveld!', en: 'Magical evening!' },
  ],
  golden: [
    { no: 'Nydelig solnedgang!', en: 'Pretty sunset!' },
    { no: 'Gyllen fjord!', en: 'Golden fjord!' },
  ],
};

export function pickThoughtForNpc(
  npc: NpcAgent,
  seed: number,
  weather?: WeatherType,
): BilingualLine {
  if (npc.state === 'riding_bus') {
    return { no: 'På bussen!', en: 'On the bus!' };
  }
  if (npc.state === 'waiting_bus') {
    return { no: 'Hvor er bussen?', en: 'Where is the bus?' };
  }
  if (npc.state === 'driving_car') {
    return { no: 'Kjører til forelesning!', en: 'Driving to class!' };
  }
  if (npc.state === 'riding_bike') {
    return { no: 'Herlig sykkeltur!', en: 'Lovely bike ride!' };
  }
  if (npc.state === 'using_vending') {
    return { no: 'Snacks fra automaten!', en: 'Vending machine snack!' };
  }
  if (npc.state === 'inside_building') {
    return { no: 'Inne og jobber litt.', en: 'Studying indoors.' };
  }
  if (npc.partnerName && Math.abs(seed) % 6 === 0) {
    const first = npc.partnerName.split(' ')[0];
    return {
      no: `Savner ${first} litt!`,
      en: `Thinking of ${first}!`,
    };
  }
  const weatherPool = weather ? WEATHER_THOUGHTS[weather] : undefined;
  if (weatherPool && Math.abs(seed) % 3 === 0) {
    return weatherPool[Math.abs(seed) % weatherPool.length];
  }
  const pool = THOUGHTS_BY_MOOD[npc.mood] || THOUGHTS_BY_MOOD.Lykkelig;
  return pool[Math.abs(seed) % pool.length];
}

export function reactionForEntity(kind: EntityKind, _labelNo: string, seed: number): BilingualLine {
  const options: Record<EntityKind, BilingualLine[]> = {
    boat: [
      { no: 'Fin seilbåt!', en: 'Cool sailboat!' },
      { no: 'Vil ut på fjorden.', en: 'Wanna go sailing.' },
    ],
    boathouse: [
      { no: 'Koselige naust.', en: 'Cozy boathouses.' },
      { no: 'Kajakk senere?', en: 'Kayak later?' },
    ],
    car: [
      { no: 'Fin bil!', en: 'Nice car!' },
      { no: 'Full parkering.', en: 'Packed parking.' },
    ],
    bus: [
      { no: 'Stor buss!', en: 'Big bus!' },
      { no: 'Rakk den!', en: 'Made it!' },
    ],
    bike: [
      { no: 'Rask sykkel!', en: 'Fast bike!' },
      { no: 'Miljøvennlig!', en: 'Eco commute!' },
    ],
    vending: [
      { no: 'Kald brus nå!', en: 'Cold soda now!' },
      { no: 'Litt sjokolade!', en: 'Snack time!' },
    ],
    bus_stop: [
      { no: 'Når går bussen?', en: 'When is the bus?' },
      { no: 'Venter litt her.', en: 'Waiting here.' },
    ],
    bench: [
      { no: 'Deilig å sitte.', en: 'Nice to sit.' },
      { no: 'Liten pause.', en: 'Quick break.' },
    ],
    house: [
      { no: 'Fint gammelt hus!', en: 'Pretty old house!' },
      { no: 'Så sjarmerende.', en: 'So charming.' },
    ],
    building: [
      { no: 'Tid for øving.', en: 'Study time.' },
      { no: 'Fin glasskuppel!', en: 'Cool glass dome!' },
    ],
    plaza: [
      { no: 'Tid for kaffe!', en: 'Coffee time!' },
      { no: 'Nam, kanelbolle!', en: 'Yum, cinnamon bun!' },
    ],
    terrace: [
      { no: 'Fin trim!', en: 'Good workout!' },
      { no: 'Flott utsikt!', en: 'Great view!' },
    ],
    tree: [
      { no: 'Grønt og fint.', en: 'Lush and green.' },
      { no: 'Frisk luft!', en: 'Fresh air!' },
    ],
    build_prop: [
      { no: 'Kult nytt bygg!', en: 'Cool new spot!' },
      { no: 'Så fint her nå!', en: 'Looks lovely here!' },
    ],
    wardrobe_tent: [
      { no: 'Ny genser til høsten?', en: 'New sweater for autumn?' },
      { no: 'Så mange fete antrekk!', en: 'So many cool outfits!' },
    ],
    creator_dumpling: [
      { no: 'En magisk gyllen dumpling?!', en: 'A mystic golden dumpling?!' },
      { no: 'Lukter guddommelig skaperkraft!', en: 'Smells like pure Creator power!' },
    ],
    npc: [
      { no: 'Hei på deg!', en: 'Hey there!' },
      { no: 'Kaffe snart?', en: 'Coffee soon?' },
    ],
  };
  const arr = options[kind] || options.building;
  return arr[Math.abs(seed) % arr.length];
}

export interface DialogueScript {
  category: 'drama' | 'romance' | 'study' | 'bus' | 'fjord' | 'coffee';
  a: BilingualLine;
  b: BilingualLine;
  deltaAffinity: number;
  storyNo: (aName: string, bName: string) => string;
  storyEn: (aName: string, bName: string) => string;
}

export function generateConversation(
  a: NpcAgent,
  b: NpcAgent,
  affinity: number,
  seed: number,
): DialogueScript {
  if (
    affinity > 42 &&
    (a.mood === 'Forelsket' || b.mood === 'Forelsket' || a.mood === 'Yr' || b.mood === 'Yr' || seed % 7 === 0)
  ) {
    return {
      category: 'romance',
      a: {
        no: 'Tur ved naustene?',
        en: 'Walk by the piers?',
      },
      b: {
        no: 'Ja, gjerne!',
        en: 'Yes, I’d love to!',
      },
      deltaAffinity: 14,
      storyNo: (an, bn) => `${an} og ${bn} avtalte en romantisk tur ved Naustene.`,
      storyEn: (an, bn) => `${an} and ${bn} planned a romantic walk down by the boathouses.`,
    };
  }

  if (affinity < -10 || a.mood === 'Grumpy' || (a.personality.dramaProneness > 0.65 && seed % 3 === 0)) {
    return {
      category: 'drama',
      a: {
        no: 'Du tok bollen min!',
        en: 'You took my bun!',
      },
      b: {
        no: 'Førstemann til mølla!',
        en: 'First come, first served!',
      },
      deltaAffinity: -12,
      storyNo: (an, bn) => `Liten dramatikk: ${an} og ${bn} kranglet om den siste kanelbollen.`,
      storyEn: (an, bn) => `Minor campus drama: ${an} and ${bn} clashed over the very last cinnamon bun.`,
    };
  }

  if (seed % 5 === 0) {
    return {
      category: 'coffee',
      a: { no: 'Kaffe på Ankeret?', en: 'Coffee at Ankeret?' },
      b: { no: 'Ja, trenger koffein!', en: 'Yes, need caffeine!' },
      deltaAffinity: 8,
      storyNo: (an, bn) => `${an} og ${bn} stakk for kaffe og prat ved Ankeret.`,
      storyEn: (an, bn) => `${an} and ${bn} headed for coffee and a chat at Ankeret.`,
    };
  }

  if (seed % 5 === 1) {
    return {
      category: 'bus',
      a: { no: 'Full buss i morges!', en: 'Packed bus today!' },
      b: { no: 'Rakk den akkurat!', en: 'Just caught it!' },
      deltaAffinity: 6,
      storyNo: (an, bn) => `${an} og ${bn} lo av morgenrushet på 30-seters bussen.`,
      storyEn: (an, bn) => `${an} and ${bn} laughed about surviving the 30-seat morning bus rush.`,
    };
  }

  if (seed % 5 === 2) {
    return {
      category: 'fjord',
      a: { no: 'Stille på fjorden!', en: 'Calm fjord today!' },
      b: { no: 'Lunsj på brygga?', en: 'Lunch on the pier?' },
      deltaAffinity: 9,
      storyNo: (an, bn) => `${an} og ${bn} planla lunsj ved brygga og Naustene.`,
      storyEn: (an, bn) => `${an} and ${bn} planned a sunny lunch down by the boathouse pier.`,
    };
  }

  return {
    category: 'study',
    a: { no: 'Lese sammen nå?', en: 'Study together now?' },
    b: { no: 'Ja! Sees inne.', en: 'Sure! See you inside.' },
    deltaAffinity: 10,
    storyNo: (an, bn) => `${an} og ${bn} dannet ny kollokviegruppe ved Ankeret.`,
    storyEn: (an, bn) => `${an} and ${bn} formed a new study group at Ankeret.`,
  };
}

export interface GodSparkPreset {
  id: string;
  label: string;
  no: string;
  en: string;
  mood: MoodType;
}

export const GOD_SPARK_PRESETS: GodSparkPreset[] = [
  {
    id: 'coffee_craving',
    label: '☕ Crave Coffee',
    no: 'Må ha iskaffe og kanelbolle NÅ!',
    en: 'Need iced coffee & cinnamon bun NOW!',
    mood: 'Kaffetørst',
  },
  {
    id: 'love_struck',
    label: '🩷 Romance',
    no: 'Hvem er den søte der borte?',
    en: 'Who is that cutie over there?',
    mood: 'Forelsket',
  },
  {
    id: 'flirty',
    label: '😈 Flirty Vibe',
    no: 'Klar for noe spennende i kveld!',
    en: 'Feeling extra spicy tonight!',
    mood: 'Yr',
  },
  {
    id: 'fjord_call',
    label: '⛵ Fjord Walk',
    no: 'Fjorden kaller på meg!',
    en: 'The fjord is calling my name!',
    mood: 'Koselig',
  },
  {
    id: 'study_rush',
    label: '📚 Sudden Genius',
    no: 'Fikk en syk idé til prosjektet!',
    en: 'Just got a genius project idea!',
    mood: 'Inspirert',
  },
  {
    id: 'deadline_panic',
    label: '⏰ Deadline Panic',
    no: 'Oi, innlevering om ti minutter!',
    en: 'Whoa, assignment due in 10 mins!',
    mood: 'Stressa',
  },
];

const ROUTINE_MORNING_THOUGHTS: BilingualLine[] = [
  { no: 'Glemte laderen i kollektivet...', en: 'Left my charger at the flat...' },
  { no: 'Trenger seriøst en kaffe før forelesning.', en: 'Seriously need coffee before lecture.' },
  { no: 'Håper bussen ikke var helt smekkfull i dag.', en: 'Glad I survived that morning bus.' },
  { no: 'Rakk jeg å lese pensum? Neppe.', en: 'Did I finish the reading? Definitely not.' },
  { no: 'Deilig frisk luft fra fjorden på morgenen.', en: 'Crisp fjord air hits different this morning.' },
  { no: 'Lurer på om kantina har ferske kanelboller nå.', en: 'Wonder if Ankeret has warm cinnamon buns yet.' },
];

const ROUTINE_MIDDAY_THOUGHTS: BilingualLine[] = [
  { no: 'Koden min kompilerte endelig uten feil!', en: 'My code finally compiled on the first try!' },
  { no: 'Burde egentlig skrive på bacheloren nå...', en: 'Should really be writing my thesis right now...' },
  { no: 'Sulten... kanskje vaffel eller matpakke snart?', en: 'Hungry... waffle or packed lunch soon?' },
  { no: 'Kollokviegruppa utsatte møtet igjen haha.', en: 'Study group pushed the meeting back again haha.' },
  { no: 'Digg å lufte hodet litt mellom øktene.', en: 'Nice to clear my head between lab sessions.' },
  { no: 'Har noen sett gruppeprosjekt-notatene mine?', en: 'Anyone seen my group project notes?' },
];

const ROUTINE_AFTERNOON_THOUGHTS: BilingualLine[] = [
  { no: 'Beina verker etter Aksla-trappene i går.', en: 'Legs still sore from the Aksla stairs yesterday.' },
  { no: 'Skulle tatt en kajakktur ved naustene senere!', en: 'Should grab a kayak down by the boathouses later!' },
  { no: 'Klokka nærmer seg middag—taco i kveld?', en: 'Getting close to dinner—tacos tonight maybe?' },
  { no: 'Solgløtt over Sunnmørsalpene nå, ass!', en: 'Sunlight hitting the Sunnmøre Alps right now!' },
  { no: 'Fikk sykt lyst til å sjekke ut klesteltet.', en: 'Kinda tempted to check out the wardrobe tent.' },
  { no: 'Bare én forelesning til før helg!', en: 'Just one more seminar until freedom!' },
];

const ROUTINE_EVENING_THOUGHTS: BilingualLine[] = [
  { no: 'Skal vi ta en tur ned til sentrum i kveld?', en: 'Should we head downtown Ålesund tonight?' },
  { no: 'Så koselig lys på campus når det skumrer.', en: 'Campus lights look so cozy at dusk.' },
  { no: 'Må legge meg tidlig i kveld... sier jeg alltid.', en: 'Going to bed early tonight... I always say that.' },
  { no: 'Håper det blir kakao og serie i sofaen snart.', en: 'Hot cocoa and a show on the couch soon.' },
  { no: 'Rolig kveldstur langs Borgundfjorden gjør godt.', en: 'Evening stroll along Borgundfjorden feels peaceful.' },
  { no: 'Lurer på hvem som fortsatt sitter og leser inne.', en: 'Wonder who is still grinding inside Ankeret.' },
];

export function pickRoutineAwareThought(
  npc: NpcAgent,
  simMinuteOfDay: number,
  seed: number,
  weather?: WeatherType,
): BilingualLine {
  if (
    npc.state === 'riding_bus' ||
    npc.state === 'waiting_bus' ||
    npc.state === 'driving_car' ||
    npc.state === 'riding_bike' ||
    npc.state === 'using_vending' ||
    npc.state === 'inside_building'
  ) {
    return pickThoughtForNpc(npc, seed, weather);
  }
  const hour = (simMinuteOfDay / 60) % 24;
  if (Math.abs(seed) % 3 === 0) {
    const pool =
      hour < 11
        ? ROUTINE_MORNING_THOUGHTS
        : hour < 14.5
          ? ROUTINE_MIDDAY_THOUGHTS
          : hour < 18.5
            ? ROUTINE_AFTERNOON_THOUGHTS
            : ROUTINE_EVENING_THOUGHTS;
    return pool[Math.abs(seed) % pool.length];
  }
  return pickThoughtForNpc(npc, seed, weather);
}

const PLAYER_REPLY_BANK: Record<string, BilingualLine[]> = {
  greeting: [
    { no: 'Hei hei! Så hyggelig å støte på deg på campus!', en: 'Hey there! So nice bumping into you on campus!' },
    { no: 'Hallo! Hvordan går semesteret så langt?', en: 'Hey! How is your semester going so far?' },
    { no: 'Yo! Skal du mot Ankeret eller ned til brygga?', en: 'Hey! Heading toward Ankeret or down to the pier?' },
    { no: 'God dag! Utrolig deilig å ta en pause ute litt.', en: 'Hi! Honestly so nice getting a quick breath of fresh air.' },
    { no: 'Heisann! Akkurat det blide fjeset campus trengte i dag.', en: 'Heyy! Just the friendly face campus needed today.' },
  ],
  coffee: [
    { no: 'Ja! Kaffen ved Ankeret redder sjelen min i dag.', en: 'Yes! Coffee at Ankeret is literally saving my soul today.' },
    { no: 'En dobbel cortado og kanelbolle høres farlig bra ut.', en: 'A double cortado and cinnamon bun sounds dangerously good.' },
    { no: 'Jeg har allerede tatt to kopper, men blir lett med på én til!', en: 'Already two cups in, yet somehow easily down for one more!' },
    { no: 'Visste du at bollene alltid går først rundt lunsj?', en: 'Did you know the cinnamon buns always sell out right around noon?' },
  ],
  study: [
    { no: 'Jobber med labrapporten nå—hjernen min trenger pause!', en: 'Working on a lab report—my brain badly needs a break!' },
    { no: 'Eksamen nærmer seg altfor fort, men kollokvien hjelper!', en: 'Exams sneak up way too fast, though study group helps!' },
    { no: 'Ankeret-biblioteket er fullt, så jeg tar øvingen her ute.', en: 'Ankeret library is packed, so I took my notes outside.' },
    { no: 'Skal vi utveksle notater senere? Jeg har gode oppsummeringer!', en: 'Wanna swap notes later? I actually made decent summaries!' },
  ],
  fjord: [
    { no: 'Utsikten mot Sunnmørsalpene herfra går man aldri lei av.', en: 'Never getting tired of that view toward the Sunnmøre Alps.' },
    { no: 'Har så lyst til å låne kajakk fra naustet etterpå!', en: 'Really tempted to take a kayak out from the boathouses later!' },
    { no: 'Seilbåtene ligger så fint ved brygga i dag.', en: 'The sailboats look so peaceful moored by the wooden pier.' },
    { no: 'Typisk vestlandsvær kan snu fort, men akkurat nå er det magisk.', en: 'West coast weather flips fast, yet right now it feels magical.' },
  ],
  weather: [
    { no: 'Man lærer fort i Ålesund at allværsjakke er obligatorisk!', en: 'You learn fast in Ålesund that a good shell jacket is mandatory!' },
    { no: 'Regn eller sol—campusstemningen holder oss varme uansett.', en: 'Rain or shine—campus vibes keep everyone warm anyway.' },
    { no: 'Perfekt temperatur for å gå en tur rundt Fogdegården.', en: 'Honestly great weather for a stroll around Fogdegården.' },
    { no: 'Har du sett hvordan lyset treffer glasskuppelen i dag?', en: 'Have you seen how the light hits the Ankeret dome today?' },
  ],
  outfit: [
    { no: 'Digger stilen din! Var du nettopp innom klesteltet?', en: 'Love your outfit! Did you just stop by the wardrobe tent?' },
    { no: 'Den jakka sitter skikkelig bra til Ålesund-stilen!', en: 'That jacket really fits the cozy Ålesund campus aesthetic!' },
    { no: 'Takk! Jeg prøvde å finne noe varmt men stilig i morges.', en: 'Thanks! Tried picking something warm yet stylish this morning.' },
  ],
  transport: [
    { no: 'Fram-bussen svinger jo rett forbi her hele tiden—superpraktisk!', en: 'The Fram bus loops right past here constantly—super convenient!' },
    { no: 'Vurderer å sykle ned til sentrum etter forelesningen.', en: 'Thinking about biking down to town right after class.' },
    { no: 'Parkeringen ved NMK blir full før halv ni hver eneste dag!', en: 'NMK parking fills up before 8:30 every single morning!' },
  ],
  flirt: [
    { no: 'Oj, nå ble jeg litt satt ut på en veldig koselig måte!', en: 'Oh wow, okay you genuinely made me smile right there!' },
    { no: 'Kanskje vi skal ta en kaffe ved brygga bare oss to senere?', en: 'Maybe we should grab coffee down by the pier just us two later?' },
    { no: 'Du har veldig god energi altså—kjekt å henge med deg!', en: 'You seriously have great energy—really fun hanging with you!' },
  ],
  morning: [
    { no: 'Første forelesning er klokka åtte, så jeg er fortsatt halvveis i koma.', en: 'First lecture is at eight, so I am still half asleep.' },
    { no: 'Bussen var nesten full allerede—jeg rakk så vidt døra.', en: 'The bus was almost full already—barely made the door.' },
    { no: 'Har du sett hvor mørkt det er ute? Vinteren er her.', en: 'Have you seen how dark it is outside? Winter is here.' },
    { no: 'Jeg trenger frokost før jeg kan fungere som menneske.', en: 'I need breakfast before I can function as a human.' },
    { no: 'Fikk bare med meg en halv brødskive på vei ut.', en: 'Only managed half a slice of bread on the way out.' },
  ],
  plans: [
    { no: 'I kveld blir det nok brettspill i kollektivet eller tur til Aksla!', en: 'Tonight is probably board games at the flat or hiking Aksla!' },
    { no: 'Tenkte å stikke på studentkroa hvis flere blir med etterpå.', en: 'Thinking of heading to the student pub if folks join later.' },
    { no: 'Rolig kveld med taco og fjordutsikt slår det meste.', en: 'Chill evening with tacos and fjord views beats almost anything.' },
  ],
  general: [
    { no: 'Helt enig! Det er akkurat derfor jeg elsker å studere her.', en: 'Totally agree! That is honestly why I love studying here.' },
    { no: 'Haha, så sant! Folk på NTNU Ålesund er så lett å prate med.', en: 'Haha, so true! Everyone at NTNU Ålesund is super easy to talk to.' },
    { no: 'Si ifra hvis du vil være med bort til kaffevogna snart!', en: 'Let me know if you wanna head over to the coffee kiosk soon!' },
    { no: 'Elsker hvor levende campus plutselig føles i dag.', en: 'Love how lively campus feels today.' },
    { no: 'Akkurat det trengte jeg å høre mellom to lange økter!', en: 'Honestly needed to hear that between two long lectures!' },
  ],
};

export function generatePlayerNpcReply(
  npc: NpcAgent,
  playerName: string,
  playerMessage: string,
  seed: number,
  simMinuteOfDay = 720,
  weather?: WeatherType,
): BilingualLine {
  const first = playerName.split(' ')[0] || 'du';
  const low = playerMessage.toLowerCase();

  let bucket: keyof typeof PLAYER_REPLY_BANK = 'general';
  if (/\b(hei|hey|hi|hello|hallo|yo|sup|morn|god dag)\b/.test(low)) {
    bucket = 'greeting';
  } else if (/\b(kaffe|coffee|latte|espresso|bun|bolle|snack|food|hungry|eat|mat|vaffel|brus|soda)\b/.test(low)) {
    bucket = 'coffee';
  } else if (/\b(study|studie|exam|eksamen|class|lecture|forelesning|lab|thesis|bachelor|code|kode|book)\b/.test(low)) {
    bucket = 'study';
  } else if (/\b(fjord|boat|båt|sail|seil|pier|brygge|naust|water|sea|mountain|fjell)\b/.test(low)) {
    bucket = 'fjord';
  } else if (/\b(weather|vær|rain|regn|snow|snø|sun|sol|cold|kald|wind|vind|aurora|nordlys)\b/.test(low)) {
    bucket = 'weather';
  } else if (/\b(outfit|clothes|jacket|style|klær|antrekk|jakke|fit|drip|look|tent|telt)\b/.test(low)) {
    bucket = 'outfit';
  } else if (/\b(bus|buss|car|bil|drive|kjøre|bike|sykkel|park)\b/.test(low)) {
    bucket = 'transport';
  } else if (/\b(cute|hot|love|date|flirt|søt|kjekk|pen|crush|kiss)\b/.test(low)) {
    bucket = 'flirt';
  } else if (/\b(tonight|kveld|weekend|helg|party|fest|hang|plan|later|senere)\b/.test(low)) {
    bucket = 'plans';
  } else if (weather === 'rain' && Math.abs(seed) % 4 === 0) {
    bucket = 'weather';
  } else if (simMinuteOfDay < 600 && Math.abs(seed) % 3 === 0) {
    bucket = 'morning';
  }

  const lines = PLAYER_REPLY_BANK[bucket];
  const pick = lines[Math.abs(seed + npc.name.length) % lines.length];
  if (bucket === 'greeting' && Math.abs(seed) % 2 === 0) {
    return {
      no: `Hei ${first}! ${pick.no.replace(/^Hei[^!]*!\s*/i, '')}`,
      en: `Hey ${first}! ${pick.en.replace(/^Hey[^!]*!\s*/i, '')}`,
    };
  }
  return pick;
}

const GROUP_CHIME_LINES: BilingualLine[] = [
  { no: 'Sant det! Jeg hørte akkurat det samme på Ankeret.', en: 'So true! I literally just heard the same at Ankeret.' },
  { no: 'Vent—blir dere med å hente kaffe etterpå?', en: 'Wait—are you two grabbing coffee afterward?' },
  { no: 'Haha unnskyld at jeg lytter, men det der var relatable.', en: 'Haha sorry for eavesdropping, that was way too relatable.' },
  { no: 'Enig! Campusstemningen her i dag slår alt.', en: 'Agreed! Today’s campus energy beats everything.' },
  { no: 'Skal vi slå oss sammen til lunsj ved brygga?', en: 'Should we squad up for lunch down by the pier?' },
  { no: 'Kult å høre dere prate—si ifra hvis noen skal på lesesalen!', en: 'Nice hearing you chat—shout if anyone heads to the study hall!' },
];

export function generateGroupChimeIn(
  npc: NpcAgent,
  speakerName: string,
  _message: string,
  seed: number,
): BilingualLine {
  const first = speakerName.split(' ')[0] || 'dere';
  const base = GROUP_CHIME_LINES[Math.abs(seed + npc.name.length) % GROUP_CHIME_LINES.length];
  if (Math.abs(seed) % 3 === 0) {
    return {
      no: `${first} har et poeng! ${base.no}`,
      en: `${first} has a point! ${base.en}`,
    };
  }
  return base;
}
