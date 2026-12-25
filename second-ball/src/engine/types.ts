// Shared data model. Engine functions MUTATE the Save in place; the store bumps a revision so React re-renders.
export type Pos = 'GK' | 'RB' | 'CB' | 'LB' | 'DM' | 'CM' | 'AM' | 'RW' | 'LW' | 'ST';
export const POSITIONS: Pos[] = ['GK', 'RB', 'CB', 'LB', 'DM', 'CM', 'AM', 'RW', 'LW', 'ST'];

export const ATTRS = [
  'pace', 'stamina', 'strength', 'agility', 'jumping',
  'finishing', 'longShots', 'shortPass', 'longPass', 'crossing', 'vision', 'dribbling', 'firstTouch',
  'tackling', 'marking', 'heading', 'positioning', 'composure', 'workRate', 'setPieces',
  'reflexes', 'handling', 'command', 'kicking',
] as const;
export type Attr = (typeof ATTRS)[number];
export type Attrs = Record<Attr, number>; // 1-99, may hold fractions; round for display

export type SquadRole = 'star' | 'starter' | 'rotation' | 'backup' | 'prospect';
export type Personality = 'professional' | 'ambitious' | 'loyal' | 'temperamental' | 'relaxed' | 'leader';

export interface Contract {
  wage: number; // per week
  until: number; // season year in which it ends (30 June of that year)
  role: SquadRole;
  releaseClause: number | null;
  signingBonus: number;
  goalBonus: number;
}
export interface Injury { name: string; until: number } // day number
export interface PlayerSeasonStats { apps: number; goals: number; assists: number; cleanSheets: number; yellows: number; reds: number; ratingSum: number; motm: number }
export interface PlayerHistory extends PlayerSeasonStats { season: number; clubId: number; ovr: number }
export interface Loan { fromClubId: number; until: number; wageShare: number; optionFee: number | null } // wageShare = % paid by the borrowing club
export interface SellOn { clubId: number; pct: number }

export interface Player {
  id: number;
  first: string; last: string;
  nat: string; // nation code, see world.ts NATIONS
  born: number; // day number
  foot: 'L' | 'R' | 'B';
  height: number; // cm
  pos: Pos; // natural position
  alt: Pos[]; // other natural positions
  attrs: Attrs;
  ovr: number; // cached, call refreshOvr(p) after changing attrs
  pot: number; // current potential, moves with form
  basePot: number;
  traits: string[]; // ids from TRAITS in ratings.ts
  personality: Personality;
  clubId: number | null; // null = free agent
  squadNo: number;
  contract: Contract | null;
  loan: Loan | null; // when on loan clubId is the borrowing club
  sellOn: SellOn | null;
  value: number;
  morale: number; // 0-100
  fitness: number; // 0-100, spent in matches and recovers daily
  sharpness: number; // 0-100
  form: number[]; // last 5 match ratings
  injury: Injury | null;
  suspended: number; // matches left
  yellowsRun: number; // yellows toward the next ban
  stats: PlayerSeasonStats;
  history: PlayerHistory[];
  training: TrainingPlan;
  roleFam: Record<string, number>; // role id -> 0-100 familiarity
  listed: 'none' | 'transfer' | 'loan';
  askingPrice: number | null;
  promise: Promise_ | null;
  unrest: number; // 0-100, high = wants to leave
  academy: boolean; // true = in the youth academy, not eligible for the first team
  face: number; // seed for the portrait
  seasonStartOvr: number;
  lastTalk?: number; // day of the last one-to-one with the manager
}
export interface Promise_ { kind: 'playing-time' | 'new-contract' | 'let-leave'; made: number; due: number; target: number; progress: number }
export type TrainingFocus = 'balanced' | 'finishing' | 'creation' | 'dribbling' | 'defending' | 'aerial' | 'engine' | 'pace' | 'goalkeeping' | 'set-pieces' | 'position' | 'role';
export interface TrainingPlan { focus: TrainingFocus; intensity: 1 | 2 | 3; newPos: Pos | null; role: string | null; progress: number }

export type KitPattern = 'plain' | 'stripes' | 'hoops' | 'halves' | 'sash' | 'sleeves' | 'pinstripe' | 'band';
export interface Kit { shirt: string; trim: string; shorts: string; socks: string; pattern: KitPattern }
export type StaffDept = 'attack' | 'midfield' | 'defence' | 'goalkeeping' | 'fitness' | 'medical';
export interface Staff { id: number; name: string; nat: string; dept: StaffDept; skill: number; wage: number; until: number }
export interface Club {
  id: number; name: string; short: string; code: string; town: string; nation: string;
  leagueId: number;
  colors: [string, string]; crest: number; // crest seed
  kits: [Kit, Kit, Kit];
  rep: number; // 1-100
  stadium: string; capacity: number; ticket: number;
  balance: number; transferBudget: number; wageBudget: number; // wageBudget per week
  tactic: Tactic;
  facilities: { training: number; youth: number; medical: number; stadium: number }; // 1-10
  rivals: number[];
  form: ('W' | 'D' | 'L')[];
  staff: Staff[];
}

export interface League { id: number; name: string; short: string; nation: string; tier: 1 | 2; clubIds: number[]; prize: number[]; promoted: number; relegated: number }

export type CompKind = 'league' | 'cup' | 'continental' | 'friendly';
export interface CupRound { name: string; day: number; fixtureIds: number[] }
export interface Competition {
  id: string; // `L<leagueId>`, `CUP-<nation>`, `CONT`
  kind: CompKind; name: string; short: string; nation: string | null;
  clubIds: number[];
  groups: number[][] | null; // continental groups of 4
  rounds: CupRound[]; // knock-out rounds
  stage: number; winner: number | null;
}
export interface Goal { min: number; clubId: number; playerId: number; assistId: number | null; kind: 'open' | 'header' | 'long' | 'penalty' | 'freekick' | 'own' }
export interface MatchEvent { min: number; type: 'goal' | 'shot' | 'save' | 'chance' | 'yellow' | 'red' | 'injury' | 'sub' | 'whistle' | 'corner' | 'foul' | 'tactic'; clubId: number | null; playerId?: number; otherId?: number; text: string }
export interface TeamMatchStats { possession: number; shots: number; onTarget: number; xg: number; corners: number; fouls: number; passes: number; passPct: number; tackles: number; saves: number }
export interface MatchResult {
  hg: number; ag: number;
  pens: [number, number] | null;
  goals: Goal[];
  events: MatchEvent[]; // full only for the user's matches, empty otherwise
  ratings: Record<number, number>; // playerId -> 1.0-10.0 for everyone who played
  minutes: Record<number, number>;
  cards: { playerId: number; red: boolean; min: number }[];
  injuries: { playerId: number; days: number; name: string }[];
  stats: [TeamMatchStats, TeamMatchStats];
  motm: number | null;
  attendance: number;
}
export interface Fixture {
  id: number; compId: string; round: number; label: string; day: number;
  home: number; away: number; neutral: boolean; knockout: boolean;
  result: MatchResult | null;
}

// ---- tactics ----
export type Duty = 'defend' | 'support' | 'attack';
export interface Slot { pos: Pos; x: number; y: number; role: string; duty: Duty } // x 0 (left touchline)-100 (right), y 0 (own goal)-100 (opponent goal)
export interface Tactic {
  id: string; name: string; formation: string;
  slots: Slot[]; // 11, index 0 = GK
  xi: (number | null)[]; // player id per slot
  bench: number[]; // up to 9 ids
  mentality: number; // -2 .. 2
  press: number; line: number; width: number; tempo: number; directness: number; // 0-100
  buildUp: 'short' | 'mixed' | 'long'; onLoss: 'counterpress' | 'regroup'; onWin: 'counter' | 'keep';
  captain: number | null; penalties: number | null; freeKicks: number | null; cornersL: number | null; cornersR: number | null;
  familiarity: number; // 0-100
}

// ---- transfers ----
export interface Offer { fee: number; sellOnPct: number; swapPlayerId: number | null; loan: boolean; loanSeasons: number; wageShare: number; optionFee: number | null; instalments: 1 | 2 | 3 }
export interface Terms { wage: number; years: number; role: SquadRole; signingBonus: number; goalBonus: number; releaseClause: number | null }
export interface TalkLine { who: 'you' | 'them'; text: string; day: number }
export interface Deal {
  id: number; dir: 'in' | 'out' | 'renewal';
  playerId: number; otherClubId: number | null; // selling club (in) or bidding club (out)
  stage: 'club' | 'player' | 'done' | 'collapsed';
  offer: Offer; counter: Offer | null;
  terms: Terms | null; counterTerms: Terms | null;
  patience: number; // 0-100, 0 = walks away
  waitingUntil: number | null; // day their reply arrives, null = waiting on the user
  created: number; lines: TalkLine[]; expires: number;
}
export interface TransferRecord { day: number; playerId: number; name: string; from: number | null; to: number | null; fee: number; loan: boolean }

// ---- academy ----
export interface Scout { id: number; name: string; nat: string; judgement: number; experience: number; wage: number; mission: ScoutMission | null } // skills 1-5
export interface ScoutMission { nation: string; focus: Pos | 'any'; started: number; ends: number; nextReport: number }
export interface Prospect { player: Player; scoutId: number; found: number; expires: number; ovrRange: [number, number]; potRange: [number, number]; note: string }

// ---- office ----
export interface Objective { id: string; kind: 'league' | 'cup' | 'continental' | 'finance' | 'youth' | 'style' | 'squad'; text: string; target: number; progress: number; weight: 1 | 2 | 3; state: 'open' | 'met' | 'failed' }
export interface LedgerEntry { day: number; kind: 'tickets' | 'tv' | 'prize' | 'sponsor' | 'merch' | 'transfer-in' | 'transfer-out' | 'wages' | 'staff' | 'facilities' | 'bonus' | 'academy' | 'other'; amount: number; note: string }
export interface JobOffer { clubId: number; day: number; expires: number; wage: number }

export interface MailAction { id: string; label: string } // resolved by engine/inbox.ts resolveMail
export interface Mail {
  id: number; day: number; from: string; subject: string; body: string; read: boolean;
  tag: 'board' | 'transfer' | 'squad' | 'academy' | 'medical' | 'press' | 'competition' | 'staff' | 'job';
  playerId?: number; clubId?: number; dealId?: number; fixtureId?: number;
  actions?: MailAction[]; answered?: string; stop?: boolean; // stop = Continue halts on arrival
}
export interface NewsItem { id: number; day: number; headline: string; body: string; kind: 'result' | 'transfer' | 'injury' | 'manager' | 'award' | 'feature'; clubId?: number; playerId?: number; big?: boolean }

export interface ManagerSeason { season: number; clubId: number; leagueId: number; pos: number; w: number; d: number; l: number; gf: number; ga: number; trophies: string[] }
export interface Manager { name: string; nat: string; rep: number; wage: number; boardTrust: number; fanMood: number; record: { w: number; d: number; l: number; gf: number; ga: number }; seasons: ManagerSeason[]; trophies: { season: number; name: string; clubId: number }[] }

export interface Settings { currency: 'EUR' | 'GBP' | 'USD'; difficulty: 1 | 2 | 3 | 4; halfLength: number; stops: { mail: boolean; offers: boolean; academy: boolean; contracts: boolean }; sound: boolean; windowsStrict: boolean; sacking: boolean; reducedMotion: boolean }
export interface SeasonAward { season: number; name: string; playerId: number | null; clubId: number | null; note: string; label: string }

export interface Save {
  v: 1; id: string; name: string; created: number; saved: number;
  seed: number; rng: number; nextId: number;
  day: number; season: number; // season = start year
  clubId: number; // the user's club
  manager: Manager;
  clubs: Record<number, Club>;
  players: Record<number, Player>;
  leagues: Record<number, League>;
  comps: Record<string, Competition>;
  fixtures: Record<number, Fixture>;
  tactics: Tactic[]; activeTactic: string; // the user's saved plans
  deals: Deal[]; shortlist: number[]; transfers: TransferRecord[]; scouted: Record<number, number>; // playerId -> 0-100 knowledge
  scouts: Scout[]; scoutMarket: Scout[]; prospects: Prospect[]; staffMarket: Staff[];
  objectives: Objective[]; ledger: LedgerEntry[]; jobOffers: JobOffer[];
  mail: Mail[]; news: NewsItem[];
  awards: SeasonAward[]; retired: { id: number; name: string; season: number; clubId: number | null; goals: number; apps: number }[];
  pastTables: { season: number; leagueId: number; rows: { clubId: number; pts: number }[] }[];
  settings: Settings;
  pressPending: number | null; // fixtureId whose press conference is open
}

export interface TableRow { clubId: number; p: number; w: number; d: number; l: number; gf: number; ga: number; gd: number; pts: number; form: ('W' | 'D' | 'L')[] }

/** Why Continue stopped. */
export type Stop =
  | { why: 'match'; fixtureId: number }
  | { why: 'mail'; mailId: number }
  | { why: 'season-end' }
  | { why: 'sacked' }
  | null;
