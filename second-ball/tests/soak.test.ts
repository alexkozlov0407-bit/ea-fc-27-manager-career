import { expect, test } from 'vitest';
import { createWorld, defaultSettings, startCareer } from '../src/engine/career';
import { advanceDay, closeSeason, finishUserMatch, startNextSeason, leaders, position } from '../src/engine/season';
import { resolveMail } from '../src/engine/inbox';
import { userSquad, userTactic, clubPlayers, avgRating } from '../src/engine/ratings';
import { autoPick } from '../src/engine/tactics';
import * as T from '../src/engine/transfers';
import { pack } from '../src/store/db';
import { avg } from '../src/engine/util';

// A sensible, managed career: renews, buys to fill gaps, answers bids. Checks the whole game holds together.
for (const club of [17]) test(`managed career, club ${club}`, () => {
  const s = createWorld(777 + club); startCareer(s, club, { name: 'T', nat: 'ENG' }, { ...defaultSettings(), sacking: false }); const out: string[] = [];
  for (let y = 0; y < 5; y++) {
    let guard = 0, signed = 0, renewed = 0;
    const work = () => {
      for (const p of userSquad(s)) if (p.contract && !p.loan && p.contract.until <= s.season + 1 && p.ovr > avg(userSquad(s).map((q) => q.ovr)) - 6) T.startRenewal(s, p.id);
      if (userSquad(s).length < 25) { const lvl = avg(userSquad(s).map((q) => q.ovr)); const c = Object.values(s.players).filter((p) => p.clubId !== s.clubId && !p.academy && !p.loan && Math.abs(p.ovr - lvl - 1) < 4 && p.value < s.clubs[s.clubId].transferBudget * 0.5).sort((a, b) => a.value - b.value).slice(0, 4); for (const p of c) T.startBid(s, p.id); }
      for (const d of s.deals) { if ((d.stage !== 'club' && d.stage !== 'player') || d.waitingUntil != null || d.dir === 'out') continue; const live = d as { stage: string };
        if (d.stage === 'club') { const o = d.counter ?? { ...d.offer, fee: Math.round(s.players[d.playerId].value * 1.15) }; (T as any).sendOffer?.(s, d.id, o); } else if (d.offer.loan) (T as any).signLoan?.(s, d.id); else { const t = d.counterTerms ?? d.terms; if (t) (T as any).sendTerms?.(s, d.id, t); } if (live.stage === 'done') d.dir === 'renewal' ? renewed++ : signed++; }
    };
    for (;;) { const st = advanceDay(s); if (st?.why === 'match') { autoPick(s, userTactic(s), userSquad(s)); finishUserMatch(s, st.fixtureId); } else if (st?.why === 'mail') { const m = s.mail.find((x) => x.id === st.mailId)!; if (m.actions?.length) resolveMail(s, m.id, m.actions[m.actions.length - 1].id); else m.stop = false; } else if (st?.why === 'season-end') break; if (s.day % 5 === 0) work(); if (++guard > 1500) throw new Error('stuck on day ' + s.day + JSON.stringify(st)); }
    const c = s.clubs[s.clubId], sq = userSquad(s), bal = Object.values(s.clubs).map((x) => x.balance / 1e6).sort((a, b) => a - b);
    out.push(`${s.season} pos ${position(s)} lg ${s.leagues[c.leagueId].short} squad ${sq.length} avg ${avg(sq.map((p) => p.ovr)).toFixed(1)} bal ${(c.balance / 1e6).toFixed(0)}m wages ${(T.wageBill(s, c.id) / 1e6).toFixed(2)}m new ${signed} ren ${renewed} trust ${s.manager.boardTrust.toFixed(0)} top ${leaders(s, 1, 'goals', 1)[0].stats.goals} clubs' bal min/med/max ${bal[0].toFixed(0)}/${bal[80].toFixed(0)}/${bal[159].toFixed(0)}`);
    for (const p of Object.values(s.players)) for (const v of [p.ovr, p.pot, p.value, p.morale, p.fitness, p.sharpness]) if (!Number.isFinite(v)) throw new Error('bad number on ' + p.id);
    for (const x of Object.values(s.clubs)) if (x.id !== s.clubId) expect(clubPlayers(s, x.id).length).toBeGreaterThan(17);
    closeSeason(s); startNextSeason(s);
  }
  process.stdout.write(out.join('\n') + `\nMB ${(pack(s).length / 1e6).toFixed(1)}\n`);
}, 120000);
