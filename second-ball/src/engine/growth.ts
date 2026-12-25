// Condition, morale, promises, training, ageing. dailyPlayers runs for ~3700 players a day: keep it lean.
import type { Attr, Fixture, MatchResult, Player, Pos, Promise_, Save, SquadRole, Staff, StaffDept, TrainingFocus, TrainingPlan } from './types';
import { WEIGHTS, calcValue, clubPlayers, fairWage, fullName, posFit, ratingAt, refreshOvr, touchSquads, traitById, userSquad, userTactic } from './ratings';
import { roleById } from './tactics';
import { genPlayer, randomNat, roleFor } from './world';
import { ROLE_NAME } from './transfers';
import { onMail, postNews, sendMail } from './inbox';
import { rollInjury } from './quick';
import { clubFixtures } from './season';
import { ageOn, avg, chance, clamp, fmtDay, gauss, int, nice, pick, rnd, sum, weekday } from './util';

const up = (v: number, d: number) => clamp(v + d, 0, 100);
/** Share of minutes a player expects from each squad role. */
export const EXPECT: Record<SquadRole, number> = { star: 0.85, starter: 0.68, rotation: 0.38, backup: 0.12, prospect: 0.1 };
/** Expected share of minutes, allowing for a keeper stuck behind a better one. */
export const expected = (s: Save, p: Player) => (!p.contract ? 0 : p.pos === 'GK' && clubPlayers(s, p.clubId!).some((q) => q !== p && q.pos === 'GK' && q.ovr > p.ovr + 1) ? Math.min(0.1, EXPECT[p.contract.role]) : EXPECT[p.contract.role]);
export { ROLE_NAME } from './transfers';

// ---------------------------------------------------------------- daily
/** Fitness points a player gets back per day. */
export function recovery(s: Save, p: Player, age = ageOn(p.born, s.day)): number {
  const med = p.clubId != null ? s.clubs[p.clubId].facilities.medical : 3;
  return (2.7 + p.attrs.stamina * 0.032) * (age > 31 ? 0.84 : age > 28 ? 0.93 : 1) * (0.92 + med * 0.018);
}
export function dailyPlayers(s: Save) {
  const med: Record<number, number> = {}; for (const k in s.clubs) med[k] = 0.92 + s.clubs[k].facilities.medical * 0.018;
  const old = s.day - Math.round(31.5 * 365.25), mid = s.day - Math.round(28.5 * 365.25), me = s.clubId, physio = 1 + staffSkill(s, 'medical') * 0.008;
  for (const k in s.players) {
    const p = s.players[k];
    if (p.injury) { if (p.injury.until <= s.day) healed(s, p); }
    else if (p.fitness < 100) { const f = p.fitness + (2.7 + p.attrs.stamina * 0.032) * (p.born < old ? 0.84 : p.born < mid ? 0.93 : 1) * (p.clubId != null ? med[p.clubId] : 0.97) * (p.clubId === me ? physio : 1); p.fitness = f > 100 ? 100 : f; }
    if (p.sharpness > 30) p.sharpness -= p.injury ? 0.9 : 0.45;
  }
  for (const p of userSquad(s)) if (p.promise) checkPromise(s, p);
  if (weekday(s.day) === 1) moods(s);
}
function healed(s: Save, p: Player) {
  const name = p.injury!.name; p.injury = null; p.fitness = Math.max(72, Math.min(p.fitness, 84));
  if (p.clubId === s.clubId && !p.academy) sendMail(s, { from: 'Head physio', tag: 'medical', subject: `${p.last} is back in training`, body: `${fullName(p)} has recovered from the ${name}. Match sharpness is down to ${Math.round(p.sharpness)}%, so a gentle return would be wise.`, playerId: p.id });
}

/** Share of the last few competitive matches the player was on the pitch for, 0-1. */
export function minutesShare(s: Save, p: Player, n = 6): number | null {
  const f = clubFixtures(s, p.clubId ?? s.clubId).filter((x) => x.result && x.compId !== 'FR').slice(-n); if (f.length < 3) return null;
  return sum(f.map((x) => x.result!.minutes[p.id] ?? 0)) / (f.length * 90);
}
const fragile = (p: Player) => (p.personality === 'temperamental' ? 1.5 : p.personality === 'ambitious' ? 1.25 : p.personality === 'relaxed' ? 0.6 : p.personality === 'loyal' ? 0.7 : 1);
/** Weekly mood for the user's squad: minutes against status, results, the room itself. */
function moods(s: Save) {
  const sq = userSquad(s), form = s.clubs[s.clubId].form.slice(-5), res = form.length ? (form.filter((x) => x === 'W').length - form.filter((x) => x === 'L').length) / form.length : 0, room = avg(sq.map((p) => p.morale));
  const recent = clubFixtures(s, s.clubId).filter((x) => x.result && x.compId !== 'FR').slice(-6);
  for (const p of sq) {
    p.morale = up(p.morale, (62 + res * 12 + (room - 60) * 0.15 - p.morale) * 0.06);
    if (recent.length < 4 || p.injury || p.suspended > 0 || !p.contract || s.transfers.some((t) => t.playerId === p.id && s.day - t.day < 35)) continue;
    const share = sum(recent.map((x) => x.result!.minutes[p.id] ?? 0)) / (recent.length * 90), gap = share - expected(s, p);
    if (gap < -0.2) { p.morale = up(p.morale, gap * 7 * fragile(p)); p.unrest = up(p.unrest, -gap * 9 * fragile(p) * (p.promise ? 0.4 : 1)); }
    else { p.unrest = up(p.unrest, -3.5); if (gap > 0.15) p.morale = up(p.morale, 1); }
    if (p.unrest >= 60 && !p.promise && s.day - (p.lastTalk ?? -99) > 28 && p.listed === 'none') {
      p.lastTalk = s.day; sendMail(s, { from: fullName(p), tag: 'squad', playerId: p.id, stop: true, subject: `${p.last} wants a word about playing time`, body: `"I signed as a ${ROLE_NAME[p.contract.role].toLowerCase()} and I have been on the pitch for ${Math.round(share * 100)}% of the last ${recent.length} matches. I need to know where I stand."`, actions: [{ id: 'squad.promise', label: 'Promise more minutes' }, { id: 'squad.leave', label: 'Agree to a move' }, { id: 'squad.firm', label: 'Tell them to earn it' }] });
    }
  }
}
onMail('squad.promise', (s, m) => { const p = s.players[m.playerId!]; if (!p) return 'The player has moved on.'; makePromise(s, p.id, 'playing-time'); p.unrest = up(p.unrest, -30); p.morale = up(p.morale, 8); return `You promised ${p.last} regular football by ${fmtDay(p.promise!.due)}.`; });
onMail('squad.leave', (s, m) => { const p = s.players[m.playerId!]; if (!p) return 'The player has moved on.'; p.listed = 'transfer'; p.askingPrice = p.value; makePromise(s, p.id, 'let-leave'); p.unrest = up(p.unrest, -20); return `${p.last} is on the transfer list and appreciates the honesty.`; });
onMail('squad.firm', (s, m) => { const p = s.players[m.playerId!]; if (!p) return 'The player has moved on.'; const ok = p.personality === 'professional' || p.personality === 'leader' || chance(s, 0.3); p.morale = up(p.morale, ok ? 2 : -9); p.unrest = up(p.unrest, ok ? -15 : 10); return ok ? `${p.last} took it well and says they will fight for the shirt.` : `${p.last} left the office unhappy.`; });

// ---------------------------------------------------------------- promises and talks
export function makePromise(s: Save, playerId: number, kind: Promise_['kind']): Promise_ {
  const p = s.players[playerId], days = kind === 'playing-time' ? 56 : 90;
  return (p.promise = { kind, made: s.day, due: s.day + days, target: kind === 'playing-time' ? 5 : kind === 'new-contract' ? (p.contract?.until ?? s.season + 1) : 1, progress: 0 });
}
export const promiseText = (p: Player) => !p.promise ? '' : p.promise.kind === 'playing-time' ? `${p.promise.progress} of ${p.promise.target} matches with 45+ minutes` : p.promise.kind === 'new-contract' ? 'A new contract' : 'A move to another club';
function endPromise(s: Save, p: Player, kept: boolean) {
  const what = p.promise!.kind; p.promise = null; const f = fragile(p);
  p.morale = up(p.morale, kept ? 10 : -18 * f); p.unrest = up(p.unrest, kept ? -35 : 35 * f);
  if (!kept) for (const q of userSquad(s)) if (q !== p) q.morale = up(q.morale, -2);
  sendMail(s, { from: kept ? 'Assistant manager' : fullName(p), tag: 'squad', playerId: p.id, subject: kept ? `Promise to ${p.last} kept` : `${p.last}: you broke your word`, body: kept ? `${fullName(p)} got what you agreed. The dressing room noticed.` : `"${what === 'playing-time' ? 'You told me I would play.' : what === 'new-contract' ? 'You told me a new deal was coming.' : 'You told me I could go.'} I will not forget it." The rest of the squad has heard too.` });
}
function checkPromise(s: Save, p: Player) {
  const q = p.promise!;
  if (q.kind === 'playing-time' && q.progress >= q.target) return endPromise(s, p, true);
  if (q.kind === 'new-contract' && (p.contract?.until ?? 0) > q.target) return endPromise(s, p, true);
  if (s.day < q.due) return;
  if (p.injury && q.kind === 'playing-time') { q.due += 21; return; }
  // Nobody bought a player who was genuinely available: no broken word, just disappointment.
  if (q.kind === 'let-leave' && p.listed === 'transfer') { p.promise = null; p.morale = up(p.morale, -4); return; }
  endPromise(s, p, false);
}
export type TalkTopic = 'praise' | 'criticise' | 'settle' | 'minutes' | 'contract' | 'leave';
export const TALK_COOLDOWN = 14;
export const TALKS: { id: TalkTopic; label: string; text: string }[] = [
  { id: 'praise', label: 'Praise recent form', text: 'Works when they have played well. Hollow praise backfires.' },
  { id: 'criticise', label: 'Demand more', text: 'Sharpens professionals, stings the temperamental.' },
  { id: 'settle', label: 'Clear the air', text: 'Lowers unrest a little without promising anything.' },
  { id: 'minutes', label: 'Promise minutes', text: '45+ minutes in five matches within eight weeks.' },
  { id: 'contract', label: 'Promise a new contract', text: 'You then have three months to extend the deal.' },
  { id: 'leave', label: 'Agree to a move', text: 'Puts the player on the transfer list.' },
];
export const talkWait = (s: Save, p: Player) => Math.max(0, TALK_COOLDOWN - (s.day - (p.lastTalk ?? -999)));
/** Why a topic is unavailable, or null. */
export function talkBlocked(s: Save, p: Player, topic: TalkTopic): string | null {
  const w = talkWait(s, p); if (w) return `You spoke recently. Try again in ${w} day${w > 1 ? 's' : ''}.`;
  if (['minutes', 'contract', 'leave'].includes(topic) && p.promise) return 'You already owe this player a promise.';
  if (['contract', 'leave'].includes(topic) && p.loan) return 'Not possible with a loan player.';
  return null;
}
/** One-to-one conversation. Returns what the player says. */
export function talkTo(s: Save, playerId: number, topic: TalkTopic): { text: string; good: boolean } {
  const p = s.players[playerId], b = talkBlocked(s, p, topic); if (b) return { text: b, good: false };
  p.lastTalk = s.day; const form = p.form.length ? avg(p.form) : 6.5, cap = userTactic(s).captain, c = cap != null && s.players[cap]?.personality === 'leader' ? 1.25 : 1;
  const say = (m: number, u: number, text: string) => { p.morale = up(p.morale, m > 0 ? m * c : m); p.unrest = up(p.unrest, u); return { text, good: m >= 0 }; };
  switch (topic) {
    case 'praise': return form >= 6.9 ? say(p.personality === 'relaxed' ? 5 : 8, -8, 'That means a lot, gaffer. I feel sharp out there.') : form >= 6.4 ? say(3, -3, 'Thanks. I think there is more to come from me.') : say(-3, 0, 'With respect, we both know I have been poor.');
    case 'criticise':
      if (form >= 7.2) return say(-8 * fragile(p), 10, 'I am playing the best football of my season. What more do you want?');
      if (p.personality === 'temperamental') return say(-12, 14, 'You could have said that to my face weeks ago instead of leaving me guessing.');
      if (p.personality === 'relaxed') return say(-1, 0, 'Fair enough. I will try to pick it up.');
      p.sharpness = up(p.sharpness, 8); return say(p.personality === 'professional' || p.personality === 'leader' ? 4 : -2, 0, 'You are right. I will stay out after training until it is fixed.');
    case 'settle': return p.unrest < 15 ? say(2, -4, 'All good here, honestly.') : say(4, p.personality === 'loyal' ? -24 : -12, 'I still want answers on the pitch, but I am glad we talked.');
    case 'minutes': makePromise(s, playerId, 'playing-time'); return say(9, -28, `Five proper games by ${fmtDay(p.promise!.due)}. I will hold you to that.`);
    case 'contract': makePromise(s, playerId, 'new-contract'); return say(9, -22, `Good. My agent will expect the paperwork before ${fmtDay(p.promise!.due)}.`);
    case 'leave': p.listed = 'transfer'; p.askingPrice ??= p.value; makePromise(s, playerId, 'let-leave'); return p.unrest > 45 ? say(8, -30, 'Thank you for being straight with me. I will not let the side down until then.') : say(-12, 6, 'I did not ask to go. If that is how it is, fine.');
  }
}

// ---------------------------------------------------------------- training
export const FOCUS: Record<TrainingFocus, { name: string; text: string; attrs: Attr[]; dept: StaffDept }> = {
  balanced: { name: 'All-round', text: 'Everything their position needs, evenly.', attrs: [], dept: 'fitness' },
  finishing: { name: 'Finishing', text: 'Shooting from close and range, calm in front of goal.', attrs: ['finishing', 'longShots', 'composure', 'firstTouch'], dept: 'attack' },
  creation: { name: 'Creation', text: 'Passing range, vision and delivery.', attrs: ['vision', 'shortPass', 'longPass', 'crossing'], dept: 'midfield' },
  dribbling: { name: 'Ball-carrying', text: 'Close control and beating a defender.', attrs: ['dribbling', 'firstTouch', 'agility'], dept: 'attack' },
  defending: { name: 'Defending', text: 'Tackling, marking, reading danger.', attrs: ['tackling', 'marking', 'positioning'], dept: 'defence' },
  aerial: { name: 'In the air', text: 'Leap, timing and strength for both boxes.', attrs: ['heading', 'jumping', 'strength'], dept: 'defence' },
  engine: { name: 'Engine', text: 'Lasts longer, recovers quicker, covers more.', attrs: ['stamina', 'workRate', 'strength'], dept: 'fitness' },
  pace: { name: 'Speed', text: 'Slow to improve, precious when it does.', attrs: ['pace', 'agility'], dept: 'fitness' },
  goalkeeping: { name: 'Goalkeeping', text: 'Shot-stopping, handling, command.', attrs: ['reflexes', 'handling', 'command', 'kicking', 'positioning'], dept: 'goalkeeping' },
  'set-pieces': { name: 'Set pieces', text: 'Free kicks, corners, penalties.', attrs: ['setPieces', 'crossing', 'longShots'], dept: 'attack' },
  position: { name: 'New position', text: 'Learn to play somewhere else.', attrs: [], dept: 'midfield' },
  role: { name: 'Role study', text: 'Drill one role until it is second nature.', attrs: [], dept: 'midfield' },
};
export const INTENSITY = { 1: { name: 'Light', text: 'Keeps legs fresh. Growth is slower.' }, 2: { name: 'Normal', text: 'The standard week.' }, 3: { name: 'Hard', text: 'Fastest growth, tired legs and some injury risk.' } } as const;
export const staffSkill = (s: Save, dept: StaffDept, clubId = s.clubId) => Math.max(0, ...s.clubs[clubId].staff.filter((x: Staff) => x.dept === dept).map((x) => x.skill));
/** Coaching multiplier for a focus at the user's club, around 0.8-1.35. */
export const coachEffect = (s: Save, focus: TrainingFocus) => (0.82 + staffSkill(s, FOCUS[focus].dept) * 0.03) * (0.9 + s.clubs[s.clubId].facilities.training * 0.02);
const YEARLY = (a: number, gk: boolean) => { if (gk) a -= 2; return a <= 17 ? 4.4 : a <= 19 ? 3.9 : a <= 21 ? 3.1 : a <= 23 ? 2.2 : a <= 25 ? 1.4 : a <= 27 ? 0.8 : a <= 29 ? 0.35 : 0.15; };
/** Overall points a year a player is ready to gain before coaching and minutes. */
export const growthRate = (p: Player, age: number) => YEARLY(age, p.pos === 'GK') * clamp((p.pot - ratingAt(p.attrs, p.pos)) / 6, 0.05, 1.35);
const NEAR = (p: Player, pos: Pos) => posFit(p, pos) >= 0.93;
/** Weeks to learn plan.newPos from zero. */
export const retrainWeeks = (s: Save, p: Player, plan: TrainingPlan) => plan.newPos ? Math.round(((NEAR(p, plan.newPos) ? 11 : 24) * (ageOn(p.born, s.day) > 28 ? 1.3 : ageOn(p.born, s.day) < 21 ? 0.8 : 1)) / ([0.75, 1, 1.25][plan.intensity - 1] * coachEffect(s, 'position'))) : 0;
/** Expected attribute gains for one training week, without randomness. */
export function weeklyGain(s: Save, p: Player, plan: TrainingPlan = p.training, share = 0.5): Partial<Record<Attr, number>> {
  const age = ageOn(p.born, s.day), keys = Object.keys(WEIGHTS[p.pos]) as Attr[], pers = p.personality === 'professional' ? 1.12 : p.personality === 'ambitious' ? 1.07 : p.personality === 'relaxed' ? 0.88 : 1;
  const g = (growthRate(p, age) / 46) * [0.8, 1, 1.22][plan.intensity - 1] * coachEffect(s, plan.focus) * pers * (0.78 + 0.5 * share) * (0.9 + p.morale / 650) * (p.injury ? 0.1 : 1);
  const out: Partial<Record<Attr, number>> = {}, add = (a: Attr, v: number) => { out[a] = (out[a] ?? 0) + v * clamp((p.pot + 11 - p.attrs[a]) / 12, 0, 1.2); };
  const pts = g * keys.length, f = plan.focus, fa = f === 'position' && plan.newPos ? (Object.keys(WEIGHTS[plan.newPos]) as Attr[]) : FOCUS[f].attrs;
  const base = fa.length ? 0.35 : f === 'role' || f === 'position' ? 0.6 : 1;
  for (const a of keys) add(a, (pts * base) / keys.length);
  if (fa.length) { const extra = Math.max(pts * (f === 'position' ? 0.35 : 0.75), (age > 27 ? 0.05 : 0.09) * coachEffect(s, f) * [0.8, 1, 1.22][plan.intensity - 1] * (p.injury ? 0 : 1)); for (const a of fa) add(a, (extra / fa.length) * (a === 'pace' ? 0.6 : 1)); }
  return out;
}
/** Where the plan leads: attributes and overall after n weeks (ignores form, injuries and birthdays). */
export function project(s: Save, p: Player, plan: TrainingPlan, weeks: number, share = 0.5) {
  const q: Player = { ...p, attrs: { ...p.attrs }, injury: null };
  for (let w = 0; w < weeks; w++) { const g = weeklyGain(s, q, plan, share); for (const a in g) q.attrs[a as Attr] = Math.min(99, q.attrs[a as Attr] + g[a as Attr]!); }
  return { attrs: q.attrs, ovr: ratingAt(q.attrs, p.pos) };
}
/** Chance per week of a training injury. */
export const trainingRisk = (p: Player, plan: TrainingPlan = p.training) => (p.injury ? 0 : [0.0004, 0.0015, 0.006][plan.intensity - 1] * (1 + Math.max(0, 85 - p.fitness) * 0.07) * (1.35 - p.attrs.strength / 220));
export function weeklyTraining(s: Save) {
  const recent = clubFixtures(s, s.clubId).filter((x) => x.result).slice(-5);
  for (const p of userSquad(s)) {
    const plan = p.training, share = recent.length ? sum(recent.map((f) => f.result!.minutes[p.id] ?? 0)) / (recent.length * 90) : 0.4;
    const g = weeklyGain(s, p, plan, share), noise = 0.5 + rnd(s); for (const a in g) p.attrs[a as Attr] = Math.min(99, p.attrs[a as Attr] + g[a as Attr]! * noise);
    if (!p.injury) {
      p.sharpness = up(p.sharpness, [1.5, 3, 4.5][plan.intensity - 1]); p.fitness = up(p.fitness, [2, -2.5, -8][plan.intensity - 1]);
      if (plan.focus === 'position' && plan.newPos) {
        plan.progress = Math.min(100, plan.progress + (100 / Math.max(1, retrainWeeks(s, p, plan))) * (0.8 + rnd(s) * 0.4));
        if (plan.progress >= 100) { if (!p.alt.includes(plan.newPos)) p.alt.push(plan.newPos); sendMail(s, { from: 'Coaching staff', tag: 'staff', playerId: p.id, subject: `${p.last} can now play ${plan.newPos}`, body: `${fullName(p)} has finished retraining and is comfortable at ${plan.newPos}. We have moved them back to all-round work.` }); p.training = { ...plan, focus: 'balanced', newPos: null, progress: 0 }; }
      }
      if (plan.focus === 'role' && plan.role) p.roleFam[plan.role] = up(p.roleFam[plan.role] ?? 35, [2.5, 4, 5.5][plan.intensity - 1] * coachEffect(s, 'role'));
      if (chance(s, trainingRisk(p))) { const i = rollInjury(s, s.clubId), days = Math.max(3, Math.round(i.days * 0.6)); p.injury = { name: i.name, until: s.day + days }; sendMail(s, { from: 'Head physio', tag: 'medical', playerId: p.id, subject: `${p.last} hurt in training`, body: `${fullName(p)} pulled up with a ${i.name} and is out until about ${fmtDay(s.day + days)}.${plan.intensity === 3 ? ' The hard training load played a part.' : ''}` }); }
    }
    const was = p.ovr; refreshOvr(p); if (p.ovr !== was && p.ovr > p.seasonStartOvr && p.ovr % 2 === 0 && p.ovr > was) sendMail(s, { from: 'Coaching staff', tag: 'staff', playerId: p.id, subject: `${p.last} is improving`, body: `${fullName(p)} is up to ${p.ovr} overall, from ${p.seasonStartOvr} at the start of the season.` });
  }
  for (const t of s.tactics) t.familiarity = up(t.familiarity, t.id === s.activeTactic ? 0.9 : -0.25);
  // The rest of the world: same curve, no plans. Clubs drifting from their level are pulled back gently.
  for (const k in s.clubs) {
    const c = s.clubs[k]; if (c.id === s.clubId) continue; const sq = clubPlayers(s, c.id); if (!sq.length) continue;
    c.tactic.familiarity = up(c.tactic.familiarity, 0.5);
    const pull = clamp(1 + (level(c.rep) - 1 - top(sq, 18)) * 0.14, 0.35, 1.7) * (0.82 + c.facilities.training * 0.03);
    for (const p of sq) growAI(s, p, pull);
  }
}
const level = (rep: number) => 42 + rep * 0.42;
const top = (sq: Player[], n: number) => avg(sq.map((p) => p.ovr).sort((a, b) => b - a).slice(0, n));
function growAI(s: Save, p: Player, pull: number) {
  const age = (s.day - p.born) / 365.25; if (age >= 30 || p.ovr >= p.pot) return;
  const g = (YEARLY(age, p.pos === 'GK') / 46) * clamp((p.pot - p.ovr) / 6, 0.05, 1.35) * pull * (0.4 + rnd(s) * 1.2), w = WEIGHTS[p.pos]; for (const a in w) p.attrs[a as Attr] = Math.min(98, p.attrs[a as Attr] + g); refreshOvr(p);
}

// ---------------------------------------------------------------- after a match
export function afterMatchPlayers(s: Save, f: Fixture, r: MatchResult) {
  const friendly = f.compId === 'FR', ut = userTactic(s);
  for (const cid of [f.home, f.away]) {
    const us = cid === s.clubId, home = cid === f.home, gf = home ? r.hg : r.ag, ga = home ? r.ag : r.hg, res = gf > ga ? 1 : gf < ga ? -1 : 0, t = us ? ut : s.clubs[cid].tactic, press = 0.93 + t.press / 700, slot = new Map(t.xi.map((id, i) => [id, i]));
    if (us) ut.familiarity = up(ut.familiarity, friendly ? 3 : 1.8);
    for (const p of clubPlayers(s, cid)) {
      const min = r.minutes[p.id] ?? 0; if (!min) continue; const rt = r.ratings[p.id] ?? 6.5, sh = min / 90;
      p.fitness = clamp(p.fitness - sh * (p.pos === 'GK' ? 13 : 40 - p.attrs.stamina * 0.2) * press * (p.traits.includes('big-lungs') ? 0.82 : 1) * (friendly ? 0.85 : 1), 15, 100);
      p.sharpness = up(p.sharpness, sh * (friendly ? 14 : 12));
      if (!friendly) { p.form.push(rt); if (p.form.length > 5) p.form.shift(); }
      const i = slot.get(p.id); if (i != null) { const role = t.slots[i].role; p.roleFam[role] = up(p.roleFam[role] ?? 35, sh * 1.6); }
      if (friendly) continue;
      p.morale = up(p.morale, res * 1.6 + (rt - 6.6) * 1.5);
      if (sh >= 0.3 && s.day - p.born < 9862) { const x = (rt - 6.75) * (rt > 6.75 ? 0.06 : 0.035); if (x > 0 ? p.pot < p.basePot + 7 && p.pot < 97 : p.pot > p.basePot - 5 && p.pot > p.ovr) if (chance(s, Math.abs(x))) p.pot += Math.sign(x); }
      if (us && p.promise?.kind === 'playing-time' && min >= 45) p.promise.progress++;
    }
  }
}

// ---------------------------------------------------------------- season end
const WANT: Record<Pos, number> = { GK: 3, RB: 2, CB: 4, LB: 2, DM: 2, CM: 3, AM: 1, RW: 2, LW: 2, ST: 3 };
const PHYS: Attr[] = ['pace', 'stamina', 'agility', 'jumping'];
const RETIRE = [0.08, 0.2, 0.4, 0.62, 0.82, 1];
export function seasonAgeing(s: Save) {
  const gone = new Set<number>(), leavers: Player[] = [];
  for (const k in s.players) {
    const p = s.players[k], age = ageOn(p.born, s.day) - (p.pos === 'GK' ? 3 : 0);
    if (p.academy) continue;
    if (age >= 30) {
      const care = p.clubId === s.clubId && (p.training.focus === 'engine' || p.training.focus === 'pace') ? 0.6 : 1, d = (age - 28.5) * 0.52 * (0.6 + rnd(s) * 0.8) * care;
      for (const a of PHYS) p.attrs[a] = Math.max(8, p.attrs[a] - d);
      if (age >= 32) { const e = (age - 30.5) * 0.4 * (0.5 + rnd(s)); for (const a in WEIGHTS[p.pos]) if (!PHYS.includes(a as Attr)) p.attrs[a as Attr] = Math.max(8, p.attrs[a as Attr] - e); }
      refreshOvr(p); p.pot = p.basePot = p.ovr;
    }
    const free = p.clubId == null;
    if ((age >= 33 && chance(s, RETIRE[Math.min(5, age - 33)] * (free ? 1.6 : 1) * (p.ovr > 78 ? 0.75 : 1))) || (free && ((age >= 31 && chance(s, 0.5)) || (p.ovr < 52 && chance(s, 0.5))))) { gone.add(p.id); leavers.push(p); }
  }
  // keep the free-agent pool to a useful size
  const pool = Object.values(s.players).filter((p) => p.clubId == null && !gone.has(p.id)).sort((a, b) => b.ovr - a.ovr); for (const p of pool.slice(130)) gone.add(p.id);
  leavers.sort((a, b) => b.ovr - a.ovr); let told = 0;
  for (const p of leavers) {
    const goals = sum(p.history.map((h) => h.goals)), apps = sum(p.history.map((h) => h.apps)), mine = p.clubId === s.clubId;
    if (mine || p.ovr >= 66 || apps > 120) s.retired.push({ id: p.id, name: fullName(p), season: s.season, clubId: p.clubId, goals, apps });
    if (mine) sendMail(s, { from: fullName(p), tag: 'squad', clubId: s.clubId, subject: `${p.last} hangs up the boots`, body: `"My body has made the decision for me. Thank you for everything." ${fullName(p)} retires at ${ageOn(p.born, s.day)}${apps ? ` with ${apps} appearances and ${goals} goals in the records` : ''}.` });
    if (mine || told < 3) { told++; postNews(s, { headline: `${fullName(p)} retires`, body: `The ${ageOn(p.born, s.day)}-year-old ${p.clubId != null ? `finishes at ${s.clubs[p.clubId].name}` : 'ends their career'}.`, kind: 'feature', clubId: p.clubId ?? undefined }); }
  }
  if (s.retired.length > 500) s.retired.splice(0, s.retired.length - 500);
  purge(s, gone); touchSquads();
  for (const k in s.clubs) { const c = s.clubs[k]; if (c.id === s.clubId) emergency(s); else restock(s, c.id); }
  touchSquads();
}
/** Delete players and every reference that would otherwise dangle. */
function purge(s: Save, ids: Set<number>) {
  if (!ids.size) return; for (const id of ids) { delete s.players[id]; delete s.scouted[id]; }
  s.shortlist = s.shortlist.filter((id) => !ids.has(id)); s.deals = s.deals.filter((d) => !ids.has(d.playerId) && !(d.offer.swapPlayerId != null && ids.has(d.offer.swapPlayerId)));
  for (const m of s.mail) if (m.playerId != null && ids.has(m.playerId)) { delete m.playerId; if (m.actions && !m.answered) m.answered = 'No longer relevant'; } for (const n of s.news) if (n.playerId != null && ids.has(n.playerId)) delete n.playerId;
  for (const a of s.awards) if (a.playerId != null && ids.has(a.playerId)) a.playerId = null;
  const clr = (x: number | null) => (x != null && ids.has(x) ? null : x);
  for (const t of [...s.tactics, ...Object.values(s.clubs).map((c) => c.tactic)]) { t.xi = t.xi.map(clr); t.bench = t.bench.filter((x) => !ids.has(x)); t.captain = clr(t.captain); t.penalties = clr(t.penalties); t.freeKicks = clr(t.freeKicks); t.cornersL = clr(t.cornersL); t.cornersR = clr(t.cornersR); }
}
function join(s: Save, p: Player, clubId: number, years: number) {
  const c = s.clubs[clubId], age = ageOn(p.born, s.day), rank = clubPlayers(s, clubId).filter((q) => q.ovr > p.ovr).length, nums = new Set(clubPlayers(s, clubId).map((q) => q.squadNo)); let n = p.pos === 'GK' ? 13 : 20; while (nums.has(n)) n = (n % 99) + 1;
  p.clubId = clubId; p.squadNo = n; p.contract = { wage: fairWage(p.ovr, age, c.rep), until: s.season + 1 + years, role: roleFor(rank, age), releaseClause: null, signingBonus: 0, goalBonus: 0 }; p.value = calcValue(p, s.day, s.season); p.listed = 'none'; p.askingPrice = null; p.unrest = 0; p.morale = 70; s.players[p.id] = p; touchSquads();
}
function restock(s: Save, clubId: number) {
  const c = s.clubs[clubId], base = level(c.rep); let sq = clubPlayers(s, clubId);
  if (sq.length > 26) { const spare = [...sq].filter((p) => !p.loan).sort((a, b) => a.ovr + Math.max(0, a.pot - a.ovr) * 0.6 - (b.ovr + Math.max(0, b.pot - b.ovr) * 0.6)); for (const p of spare) { if (sq.length <= 25) break; if (sq.filter((q) => q.pos === p.pos).length <= WANT[p.pos]) continue; p.clubId = null; p.contract = null; touchSquads(); sq = clubPlayers(s, clubId); } }
  const fresh = (pos: Pos, young: boolean) => { const age = young ? int(s, 17, 19) : int(s, 22, 28), pot = clamp(Math.round(base + gauss(s, 1.5 + c.facilities.youth * 0.15, 3.4)), 45, 94), ovr = young ? clamp(Math.round(pot - (20 - age) * 2.1 - 4.5 + gauss(s, 0, 1.6)), 38, 82) : clamp(Math.round(base + gauss(s, -0.6, 2.2)), 42, 90); const p = genPlayer(s, s.day, { pos, ovr, age, nat: randomNat(s, c.nation, young ? 0.78 : 0.5), potGap: young ? Math.max(1, pot - ovr) : undefined }); join(s, p, clubId, int(s, 2, 4)); };
  let ready = sq.length < 15 ? 6 : 2; // clubs gutted by expiries also get senior players
  for (const pos of Object.keys(WANT) as Pos[]) { let n = clubPlayers(s, clubId).filter((p) => p.pos === pos).length; while (n++ < WANT[pos]) { const weak = top(clubPlayers(s, clubId), 16) < base - 0.5; if (ready > 0 && (weak || chance(s, 0.3))) { ready--; fresh(pos, false); } else fresh(pos, true); } }
  while (clubPlayers(s, clubId).length < 23) fresh(pick(s, ['CB', 'CM', 'AM', 'ST', 'RW', 'LW'] as Pos[]), true);
}
function emergency(s: Save) {
  const n = userSquad(s).length; if (n >= 14) return; const c = s.clubs[s.clubId], have = (p: Pos) => userSquad(s).filter((q) => q.pos === p).length, order: Pos[] = ['GK', 'CB', 'RB', 'LB', 'CM', 'ST', 'CB', 'DM', 'RW', 'LW', 'CM', 'ST', 'AM', 'GK'];
  for (const pos of order) { if (userSquad(s).length >= 14) break; if (have(pos) >= order.filter((x) => x === pos).length) continue; const p = genPlayer(s, s.day, { pos, ovr: Math.round(level(c.rep) - 14), age: int(s, 17, 18), nat: randomNat(s, c.nation, 0.9), potGap: int(s, 6, 14) }); join(s, p, s.clubId, 1); p.contract!.role = 'prospect'; }
  sendMail(s, { from: 'Head of youth', tag: 'squad', subject: 'Emergency call-ups', body: `Only ${n} senior players were left, so we have registered youngsters to make up the numbers. They need help, quickly.` });
}

/** Dressing-room weight, 0-100: age, standing, service, temperament. */
export function influence(s: Save, p: Player): number {
  const sq = userSquad(s), best = Math.max(...sq.map((q) => q.ovr)), age = ageOn(p.born, s.day);
  return Math.round(clamp((age - 17) * 2.1 + (p.ovr - best + 14) * 1.6 + p.history.filter((h) => h.clubId === s.clubId).length * 4 + (p.personality === 'leader' ? 22 : p.personality === 'professional' ? 8 : 0) + (userTactic(s).captain === p.id ? 15 : 0) + (p.contract?.role === 'star' ? 8 : 0), 2, 100));
}
export const PERSONALITY: Record<Player['personality'], string> = { professional: 'Trains hard, takes criticism', ambitious: 'Wants minutes and trophies', loyal: 'Slow to complain, happy to stay', temperamental: 'Quick to anger, picks up cards', relaxed: 'Shrugs off setbacks, trains a bit less', leader: 'Lifts others, ideal captain' };
export const traitNames = (p: Player) => p.traits.map((t) => traitById(t)?.name ?? t);
export { roleById };
