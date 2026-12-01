export type WeatherType =
  | 'sun'
  | 'breeze'
  | 'overcast'
  | 'golden'
  | 'rain'
  | 'snow'
  | 'aurora';

export type CampusEventType =
  | 'normal'
  | 'coffee_rush'
  | 'lecture_bell'
  | 'regatta'
  | 'bus_arrival';

export type MoodType =
  | 'Lykkelig'
  | 'Inspirert'
  | 'Stressa'
  | 'Kaffetørst'
  | 'Forelsket'
  | 'Yr'
  | 'Grumpy'
  | 'Koselig';

export const MOOD_TRANSLATIONS: Record<
  MoodType,
  { en: string; color: string; emoji: string; shape: 'crystal' | 'devil' }
> = {
  Lykkelig: { en: 'Happy', color: '#22c55e', emoji: '💚', shape: 'crystal' },
  Koselig: { en: 'Cozy', color: '#10b981', emoji: '🟢', shape: 'crystal' },
  Kaffetørst: { en: 'Thirsty', color: '#eab308', emoji: '💛', shape: 'crystal' },
  Stressa: { en: 'Stressed', color: '#f97316', emoji: '🧡', shape: 'crystal' },
  Grumpy: { en: 'Grumpy', color: '#ef4444', emoji: '❤️', shape: 'crystal' },
  Inspirert: { en: 'Excited', color: '#3b82f6', emoji: '💙', shape: 'crystal' },
  Forelsket: { en: 'In Love', color: '#f472b6', emoji: '🩷', shape: 'crystal' },
  Yr: { en: 'Horny', color: '#ec4899', emoji: '😈', shape: 'devil' },
};

export type EntityKind =
  | 'building'
  | 'house'
  | 'boathouse'
  | 'boat'
  | 'car'
  | 'bus'
  | 'bike'
  | 'vending'
  | 'tree'
  | 'bench'
  | 'bus_stop'
  | 'plaza'
  | 'terrace'
  | 'build_prop'
  | 'wardrobe_tent'
  | 'creator_dumpling'
  | 'npc';

export type BuiltItemCategory = 'social' | 'nature' | 'campus' | 'fun';

export type BuiltItemType =
  | 'bench'
  | 'coffee_stand'
  | 'picnic_table'
  | 'bbq_grill'
  | 'cafe_umbrella'
  | 'birch_tree'
  | 'pine_tree'
  | 'flower_bed'
  | 'boulder_garden'
  | 'cherry_tree'
  | 'bus_shelter'
  | 'gazebo'
  | 'bike_rack'
  | 'vending_kiosk'
  | 'study_pod'
  | 'lamp_post'
  | 'fountain'
  | 'ping_pong'
  | 'food_truck';

export interface PlacedBuildItem {
  id: string;
  itemType: BuiltItemType;
  x: number;
  z: number;
  rotation: number;
  builderName: string;
  createdMs: number;
}

export interface BuildingEntrance {
  x: number;
  z: number;
  angle: number;
  label?: string;
}

export interface EntityHitbox {
  id: string;
  kind: EntityKind;
  shape: 'obb' | 'circle';
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  angle: number;
  radius: number;
  height: number;
  solidForWalkers: boolean;
  label: string;
  labelNo: string;
  description: string;
  interactable: boolean;
  interactionSpotX: number;
  interactionSpotZ: number;
  entrances?: BuildingEntrance[];
}

export type MbtiType =
  | 'INTJ'
  | 'INTP'
  | 'ENTJ'
  | 'ENTP'
  | 'INFJ'
  | 'INFP'
  | 'ENFJ'
  | 'ENFP'
  | 'ISTJ'
  | 'ISFJ'
  | 'ESTJ'
  | 'ESFJ'
  | 'ISTP'
  | 'ISFP'
  | 'ESTP'
  | 'ESFP';

export interface PersonalityTraits {
  mbti: MbtiType;
  extraversion: number; // 0..1
  conscientiousness: number; // 0..1
  curiosity: number; // 0..1
  spontaneity: number; // 0..1
  dramaProneness: number; // 0..1
}

export interface NpcNeeds {
  energy: number; // 0..100
  hunger: number; // 0..100
  social: number; // 0..100
  knowledge: number; // 0..100
  nature: number; // 0..100
  caffeine: number; // 0..100
}

export interface RelationshipEntry {
  targetId: string;
  targetName: string;
  affinity: number; // -100..100
  trust: number; // 0..100
  label: 'Partner' | 'Friend' | 'Crush' | 'Rival' | 'Study Buddy' | 'Acquaintance';
}

export type NpcActivityState =
  | 'walking'
  | 'studying'
  | 'coffee'
  | 'socializing'
  | 'admiring_fjord'
  | 'resting_bench'
  | 'waiting_bus'
  | 'riding_bus'
  | 'using_vending'
  | 'inside_building'
  | 'driving_car'
  | 'riding_bike'
  | 'exploring_entity';

export type GenderIdentity = 'Woman' | 'Man' | 'Non-binary';
export type SexualOrientation =
  | 'Straight'
  | 'Bisexual'
  | 'Gay'
  | 'Lesbian'
  | 'Pansexual'
  | 'Asexual';

export type RelationshipStatus =
  | 'Single'
  | 'Dating'
  | 'In a Relationship'
  | 'Engaged';

export type FashionStyle =
  | 'nordic_chic'
  | 'sporty'
  | 'cozy_knit'
  | 'streetwear'
  | 'arts_alt'
  | 'classic_blazer';

export type HairStyle =
  | 'short'
  | 'bob'
  | 'long'
  | 'ponytail'
  | 'curly'
  | 'beanie'
  // Feminine NPC styling: shared low-poly primitives, no extra platform state.
  | 'layered_long'
  | 'wavy_bob'
  | 'braid'
  | 'bun';

/**
 * Visual-only presentation for campus characters. Purely cosmetic: it changes
 * silhouette, hair extras, face decals and idle styling, never simulation state.
 */
export type NpcPresentation = 'feminine' | 'neutral';

export function presentationForGender(gender: GenderIdentity): NpcPresentation {
  return gender === 'Woman' ? 'feminine' : 'neutral';
}

export interface NpcAppearance {
  jacketColor: string;
  pantsColor: string;
  hairColor: string;
  skinColor: string;
  accentColor: string;
  hasBackpack: boolean;
  hasBeanie: boolean;
  hasScarf: boolean;
  hasSkirt: boolean;
  fashionStyle: FashionStyle;
  hairStyle: HairStyle;
  heightScale: number;
  /** Optional so older saves and relayed players keep working unchanged. */
  presentation?: NpcPresentation;
}


export type NpcAiIntent =
  | 'coffee'
  | 'vending'
  | 'study'
  | 'social'
  | 'fjord'
  | 'bus'
  | 'bench'
  | 'explore'
  | 'sleep';

/** A short-horizon plan produced by the server-side bulk NPC director. */
export interface NpcAiPlan {
  intent: NpcAiIntent;
  targetEntityId?: string | null;
  targetNpcId?: string | null;
  willNo: string;
  willEn: string;
  thoughtNo: string;
  thoughtEn: string;
  sayNo?: string;
  sayEn?: string;
  mood?: MoodType;
  durationSec: number;
  expiresAt: number;
  generatedAt: number;
  source: 'bulk';
}

export interface NpcAgent {
  id: string;
  name: string;
  gender: GenderIdentity;
  orientation: SexualOrientation;
  birthday: string;
  age: number;
  relationshipStatus: RelationshipStatus;
  partnerId: string | null;
  partnerName: string | null;
  role: string;
  roleNo: string;
  appearance: NpcAppearance;
  x: number;
  z: number;
  vx: number;
  vz: number;
  facing: number;
  radius: number;
  speed: number;
  state: NpcActivityState;
  stateTimer: number;
  targetEntityId: string | null;
  targetX: number;
  targetZ: number;
  waypoints: { x: number; z: number }[];
  stuckTimer: number;
  lastCheckX: number;
  lastCheckZ: number;
  ridingBusId: string | null;
  busSeatIndex: number;
  insideBuildingId: string | null;
  insideFloor?: number; // -1 = Basement (B1), 0 = 1F, 1 = 2F, 2 = 3F
  drivingCarId: string | null;
  ridingBikeId: string | null;
  personality: PersonalityTraits;
  needs: NpcNeeds;
  mood: MoodType;
  lifeGoalNo: string;
  lifeGoalEn: string;
  currentWillNo: string;
  currentWillEn: string;
  thoughtNo: string;
  thoughtEn: string;
  thoughtTimer: number;
  speechNo: string | null;
  speechEn: string | null;
  speechPartnerId: string | null;
  speechTimer: number;
  walkDist: number;
  relationships: Record<string, RelationshipEntry>;
  recentChatLog: { speaker: string; no: string; en: string; timeLabel: string }[];
  pauseForPlayerTimer?: number;
  pauseTargetPlayerId?: string | null;
  playerPauseCooldown?: number;
  lifeMemories?: string[];
  willSource?: 'gemma4' | 'autonomous';
  lastWillReason?: string;
  aiBrainUpdatedMs?: number;
  /** Bulk AI routine plan; live player interaction temporarily disables it. */
  aiPlan?: NpcAiPlan | null;
  aiInteractionUntil?: number;
  /** Player-issued follow command; overrides autonomous routines while set. */
  followPlayerId?: string | null;
}

export interface BusVehicle {
  id: string;
  lineName: string;
  color: string;
  x: number;
  z: number;
  angle: number;
  speed: number;
  length: number;
  width: number;
  capacity: number; // 30 passengers!
  passengerIds: string[];
  routeIndex: number;
  stopWaitTimer: number;
  atStopId: string | null;
  doorsOpen: boolean;
  blockedTimer?: number;
}

export interface AmbientCar {
  id: string;
  color: string;
  x: number;
  z: number;
  angle: number;
  speed: number;
  length: number;
  width: number;
  routeIndex: number;
  loopType: 'coastal' | 'campus';
  driverId: string | null;
  drivenByPlayerId?: string | null;
  blockedTimer?: number;
}

export interface CampusBike {
  id: string;
  color: string;
  x: number;
  z: number;
  angle: number;
  speed: number;
  riderId: string | null;
  riddenByPlayerId?: string | null;
  routeIndex: number;
}

export interface CampusStoryItem {
  id: string;
  category: 'drama' | 'romance' | 'study' | 'bus' | 'fjord' | 'coffee';
  npcIds: string[];
  npcNames: string;
  textNo: string;
  textEn: string;
  simTimeLabel: string;
  worldX: number;
  worldZ: number;
  createdMs: number;
}

export interface CampusNoteItem {
  noteId: string;
  authorUid: string;
  authorName: string;
  targetLandmark: string;
  message: string;
  createdAtLabel: string;
}

export type PlayerActivityState =
  | 'arriving_car'
  | 'walking'
  | 'driving_car'
  | 'riding_bus'
  | 'riding_bike'
  | 'sitting'
  | 'using_vending'
  | 'drinking_coffee'
  | 'playing_ping_pong'
  | 'eating_dumpling'
  | 'inside_building'
  | 'npc_takeover';

export interface PlayerNeeds {
  hunger: number; // 0..100
  energy: number; // 0..100
  caffeine: number; // 0..100
  social: number; // 0..100
  fun: number; // 0..100
  knowledge: number; // 0..100
  nature: number; // 0..100
}

export interface HumanPlayerProfile {
  playerId: string;
  name: string;
  gender: GenderIdentity;
  age: number;
  birthday: string;
  orientation: SexualOrientation;
  role: string;
  roleNo: string;
  lifeGoalEn: string;
  lifeGoalNo: string;
  personality: PersonalityTraits;
  appearance: NpcAppearance;
  outfitId?: string;
  hasConfiguredLooks?: boolean;
  hasConfiguredDiary?: boolean;
}

export interface HumanPlayerState extends HumanPlayerProfile {
  isHumanControlled: boolean;
  isLocal?: boolean;
  ownerUid: string;
  activeSessionId?: string;
  x: number;
  z: number;
  vx: number;
  vz: number;
  facing: number;
  jumpY: number;
  jumpVy: number;
  walkDist: number;
  activity: PlayerActivityState;
  activityTargetId: string | null;
  activityTimer: number;
  indoorAction?: string | null;
  insideFloor?: number; // -1 = B1 Basement, 0 = 1F, 1 = 2F, 2 = 3F
  carSpeed: number;
  godModeUnlocked?: boolean;
  godModeActive?: boolean;
  isFlying?: boolean;
  heldBuildItem?: BuiltItemType | null;
  placeSwingTimer?: number;
  needs: PlayerNeeds;
  mood: MoodType;
  relationshipStatus: RelationshipStatus;
  partnerId: string | null;
  partnerName: string | null;
  relationships: Record<string, RelationshipEntry>;
  chatMessage: string | null;
  chatSentAtMs: number;
  arrivalProgress: number; // 0..1 during drop-off
  arrivalCarX: number;
  arrivalCarZ: number;
  arrivalCarAngle: number;
  thoughtNo: string;
  thoughtEn: string;
  speechNo: string | null;
  speechEn: string | null;
  speechTimer: number;
  // Smooth 60fps network interpolation targets for remote players
  netX?: number;
  netZ?: number;
  netFacing?: number;
  netVx?: number;
  netVz?: number;
  // Autonomous NPC takeover & Sims click-to-move steering state
  targetX: number;
  targetZ: number;
  waypoints: { x: number; z: number }[];
  walkRun?: boolean;
  walkStuckTimer?: number;
  stateTimer: number;
  updatedMs: number;
}

export interface CampusRoleEntry {
  uid: string;
  email: string;
  role: 'admin';
  grantedBy: string;
}

export interface CampusBanEntry {
  uid: string;
  email: string;
  reason: string;
  bannedBy: string;
}

export interface HumanChatEntry {
  chatId: string;
  playerId: string;
  senderName: string;
  message: string;
  audioDataUrl?: string | null;
  audioDurationMs?: number;
  worldX: number;
  worldZ: number;
  createdMs: number;
}

export interface FriendEntry {
  friendshipId: string;
  otherUid: string;
  otherName: string;
  otherPlayerId: string;
  status: 'pending' | 'accepted';
  requesterUid: string;
  online: boolean;
  lastSeenMs: number;
}

export interface InboxMessage {
  messageId: string;
  senderUid: string;
  senderName: string;
  recipientUid: string;
  message: string;
  createdAtLabel: string;
  createdMs: number;
  read: boolean;
}

export interface SimulationState {
  simMinuteOfDay: number; // 0..1440 (starts ~10:15)
  dayCount: number;
  weather: WeatherType;
  activeEvent: CampusEventType;
  eventTimer: number;
  tickCount: number;
  npcs: NpcAgent[];
  buses: BusVehicle[];
  cars: AmbientCar[];
  bikes: CampusBike[];
  hitboxes: EntityHitbox[];
  builtItems: PlacedBuildItem[];
  movedEntities: Record<string, { x: number; z: number }>;
  deletedEntityIds: string[];
  stories: CampusStoryItem[];
  players: HumanPlayerState[];
}

export type SelectedEntityRef =
  | { type: 'npc'; id: string }
  | { type: 'bus'; id: string }
  | { type: 'car'; id: string }
  | { type: 'bike'; id: string }
  | { type: 'player'; id: string }
  | { type: 'hitbox'; id: string }
  | null;
