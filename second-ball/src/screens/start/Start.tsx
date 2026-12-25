import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Dices, FileUp, FolderOpen, Search, Trash2 } from 'lucide-react';
import type { Club, Save, Settings } from '../../engine/types';
import { createWorld, defaultSettings, parseCareer, startCareer } from '../../engine/career';
import { LEAGUE_NATIONS, NATIONS, nationByCode } from '../../engine/world';
import { clubLines, clubPlayers, shortName } from '../../engine/ratings';
import { fmtDate, money, seasonLabel, setCurrency } from '../../engine/util';
import { deleteSave, listSaves, persistent, type SlotInfo } from '../../store/db';
import { nav } from '../../store/game';
import { Button, Modal, Ovr, PosTag, Seg, cx } from '../../ui/kit';
import { Crest, Face, Flag, KitArt } from '../../ui/art';
import { flood } from '../world/bits';
import '../hub/cover.css';
import { Ground } from './Ground';
import { RosterImport } from './RosterImport';

const soon = () => new Promise((r) => setTimeout(r, 60));
export function Start() {
  const [view, setView] = useState<'title' | 'new' | 'load'>('title'), [slots, setSlots] = useState<SlotInfo[] | null>(null), [world, setWorld] = useState<Save | null>(null), [busy, setBusy] = useState(''), [err, setErr] = useState(''), file = useRef<HTMLInputElement>(null);
  const refresh = () => listSaves().then(setSlots); useEffect(() => { void refresh(); }, []);
  const fresh = async () => { setView('new'); if (world) return; await soon(); setWorld(createWorld()); };
  const load = async (id: string) => { setBusy(id); await soon(); if (!(await nav().loadId(id))) { setBusy(''); setErr('That save could not be read.'); } };
  const importCareer = async (f?: File) => { if (!f) return; setErr(''); try { const s = parseCareer(await f.text()); nav().load(s); void nav().persist(true); } catch (e) { setErr((e as Error).message); } };
  const last = slots?.[0];
  if (view === 'new') return <NewCareer world={world} setWorld={setWorld} back={() => setView('title')} />;
  return <div className="relative h-full overflow-hidden"><Ground className="absolute inset-0 w-full h-full" />
    <div className="relative h-full flex flex-col justify-between p-6 md:p-12 scroll">
      <div><h1 style={{ fontSize: 'clamp(76px, 13vw, 190px)', lineHeight: 0.82, fontWeight: 850 }}>Second<br />Ball</h1><p className="mt-5 text-[19px] max-w-[26ch]">A football manager's career, one week at a time.</p></div>
      <div className="grid gap-2.5 w-full max-w-[360px] mt-8">
        {err && <p role="alert" className="bg-bad text-ink font-semibold rounded px-3 py-2">{err}</p>}
        {last && <button onClick={() => load(last.id)} disabled={!!busy} className="flex items-center gap-3 bg-flag text-ink rounded px-4 py-3 text-left hover:brightness-110"><Crest club={{ colors: last.colors, crest: last.crest, code: last.code, name: last.club }} size={44} /><span><b className="display text-[24px] block">{busy === last.id ? 'Loading' : 'Continue'}</b><span className="text-[15px]">{last.club}, {fmtDate(last.day)}</span></span></button>}
        <Button size="lg" tone={last ? 'plain' : 'flag'} className="!justify-start" onClick={fresh}>New career</Button>
        <div className="grid grid-cols-2 gap-2.5"><Button onClick={() => setView('load')} disabled={!slots?.length}><FolderOpen size={18} />Load</Button><Button onClick={() => file.current?.click()}><FileUp size={18} />Import career</Button></div>
        <input ref={file} id="career-file" type="file" accept=".json,.txt,application/json,text/plain" className="hidden" onChange={(e) => { void importCareer(e.target.files?.[0]); e.target.value = ''; }} />
        {!persistent && <p className="text-[14px]">This browser blocks storage. Export your career from Settings before you close the tab.</p>}
      </div>
    </div>
    {view === 'load' && <Modal title="Load a career" onClose={() => setView('title')}><SlotList slots={slots ?? []} busy={busy} onLoad={load} onDelete={async (id) => { await deleteSave(id); await refresh(); }} /></Modal>}
  </div>;
}
export function SlotList({ slots, busy, current, onLoad, onDelete }: { slots: SlotInfo[]; busy?: string; current?: string; onLoad: (id: string) => void; onDelete: (id: string) => void }) {
  const [ask, setAsk] = useState('');
  return <ul className="grid">{slots.map((x) => <li key={x.id} className="flex flex-wrap items-center gap-3 py-3 border-b border-line/50"><Crest club={{ colors: x.colors, crest: x.crest, code: x.code, name: x.club }} size={40} /><div className="flex-1 min-w-[150px]"><b className="block truncate">{x.name}{x.id === current && <span className="text-mist font-normal"> (playing now)</span>}</b><span className="text-[14px] text-mist">{x.manager}, {fmtDate(x.day)}, {seasonLabel(x.season)}, record {x.record}</span></div>
    {ask === x.id ? <><Button size="sm" tone="bad" onClick={() => { setAsk(''); onDelete(x.id); }}>Delete for good</Button><Button size="sm" onClick={() => setAsk('')}>Keep</Button></> : <><Button size="sm" onClick={() => onLoad(x.id)} disabled={!!busy || x.id === current}>{busy === x.id ? 'Loading' : 'Load'}</Button><Button size="sm" tone="ghost" aria-label={`Delete ${x.name}`} disabled={x.id === current} onClick={() => setAsk(x.id)}><Trash2 size={18} /></Button></>}</li>)}{!slots.length && <li className="py-8 text-center text-mist">No saved careers yet.</li>}</ul>;
}

/** What the board will want, from the club's standing in its division. */
export function outlook(w: Save, c: Club) {
  const l = w.leagues[c.leagueId], r = [...l.clubIds].sort((a, b) => w.clubs[b].rep - w.clubs[a].rep).indexOf(c.id) + 1;
  const want = l.tier === 1 ? (r <= 2 ? 'Win the league' : r <= 5 ? 'Reach the Continental Shield places' : r <= 11 ? 'Finish in the top half' : 'Stay up') : r <= 3 ? 'Go up this season' : r <= 8 ? 'Push for promotion' : 'Settle in mid-table';
  const hard = l.tier === 1 ? (r <= 2 ? 3 : r <= 6 ? 2 : r <= 11 ? 3 : 5) : r <= 3 ? 3 : r <= 9 ? 2 : 4;
  return { rank: r, want, hard, job: ['', 'Gentle', 'Steady', 'Demanding', 'Hard', 'Survival job'][hard] };
}
function NewCareer({ world, setWorld, back }: { world: Save | null; setWorld: (s: Save) => void; back: () => void }) {
  const [cid, setCid] = useState(0), [nat, setNat] = useState('ENG'), [tier, setTier] = useState<1 | 2>(2), [q, setQ] = useState(''), [step, setStep] = useState<'club' | 'you'>('club'), [name, setName] = useState('Alex Rowan'), [mnat, setMnat] = useState('ENG'), [set, setSet] = useState<Settings>(defaultSettings), [imp, setImp] = useState(false), [note, setNote] = useState(''), [going, setGoing] = useState(false), [, tick] = useState(0);
  const ids = world ? Object.values(world.clubs) : [], veylo = ids.find((c) => c.name === 'Veylo FC'), club = world?.clubs[cid] ?? veylo ?? ids[0];
  const list = useMemo(() => { if (!world) return []; const k = q.trim().toLowerCase(); return k ? Object.values(world.clubs).filter((c) => (c.name + c.town).toLowerCase().includes(k)) : Object.values(world.leagues).find((l) => l.nation === nat && l.tier === tier)!.clubIds.map((i) => world.clubs[i]).sort((a, b) => b.rep - a.rep); }, [world, nat, tier, q, note]);
  const choose = (c: Club) => { setCid(c.id); setNat(c.nation); setTier(world!.leagues[c.leagueId].tier); };
  if (!world || !club) return <div className="h-full grid place-items-center"><div className="text-center"><div className="mx-auto w-14 h-14 rounded-full border-4 border-line border-t-flag animate-spin" /><h2 className="mt-5">Building the football world</h2><p className="text-mist mt-1">160 clubs, about 4,000 players</p></div></div>;
  const lg = world.leagues[club.leagueId], lines = clubLines(world, club), stars = [...clubPlayers(world, club.id)].sort((a, b) => b.ovr - a.ovr).slice(0, 4), o = outlook(world, club), theme = flood(club);
  const begin = async () => { setGoing(true); await soon(); startCareer(world, club.id, { name: name.trim() || 'Alex Rowan', nat: mnat }, set); nav().load(world); void nav().persist(true); };
  const S = <K extends keyof Settings>(k: K, v: Settings[K]) => { if (k === 'currency') setCurrency(v as Settings['currency']); setSet({ ...set, [k]: v }); };
  return <div className="h-full flex flex-col" style={theme}>
    <header className="flex items-center gap-x-2 sm:gap-x-4 px-4 md:px-7 py-3 max-sm:justify-between"><Button tone="ghost" onClick={step === 'you' ? () => setStep('club') : back}><ArrowLeft size={18} />Back</Button><h2 className="flex-1 whitespace-nowrap max-sm:hidden">{step === 'club' ? 'Choose your club' : 'You and the rules'}</h2>{step === 'club' && <><Button size="sm" onClick={() => { setQ(''); choose(ids[Math.floor(Math.random() * ids.length)]); }}><Dices size={18} />Random<span className="max-sm:hidden">club</span></Button><Button size="sm" onClick={() => setImp(true)}><FileUp size={18} />Load<span className="max-sm:hidden">player file</span></Button></>}</header>
    <div id="new-body" className="flex-1 min-h-0 grid lg:grid-cols-[400px_1fr] max-lg:overflow-y-auto max-lg:content-start">
      {step === 'club' ? <div className="flex flex-col min-h-0 px-4 md:px-7 lg:pr-4 pb-4 max-lg:order-2 max-lg:pt-5" id="club-list">
        <label className="relative block"><Search size={18} className="absolute left-3 top-3 text-mist" /><input id="club-search" aria-label="Search clubs or towns" placeholder="Search clubs or towns" className="w-full !pl-10" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        {!q && <><div className="grid grid-cols-5 gap-1 mt-3" role="radiogroup" aria-label="Country">{LEAGUE_NATIONS.map((n) => <button key={n} role="radio" aria-checked={n === nat} onClick={() => setNat(n)} className={cx('min-h-14 rounded grid place-items-center content-center gap-1.5 text-[13px]', n === nat ? 'bg-seat text-chalk font-semibold' : 'text-mist hover:text-chalk')}><Flag nat={n} size={26} />{nationByCode(n).name}</button>)}</div><div className="mt-2">{<Seg label="Division" value={tier} onChange={setTier} items={([1, 2] as const).map((t) => ({ id: t, label: Object.values(world.leagues).find((l) => l.nation === nat && l.tier === t)!.name }))} />}</div></>}
        <ul className="mt-2 lg:flex-1 lg:scroll -mx-2">{list.map((c) => <li key={c.id}><button aria-pressed={c.id === club.id} onClick={() => { choose(c); document.getElementById('new-body')?.scrollTo({ top: 0 }); }} className={cx('w-full flex items-center gap-3 px-2 min-h-12 rounded text-left', c.id === club.id ? 'bg-seat' : 'hover:bg-stand')}><Crest club={c} size={32} /><span className="flex-1 truncate font-semibold">{c.name}</span>{c.name === 'Veylo FC' && <span className="text-[13px] text-clubink">Featured</span>}<Ovr v={clubLines(world, c).ovr} size={24} /></button></li>)}{!list.length && <li className="px-2 py-6 text-mist">No club matches "{q}".</li>}</ul></div>
        : <form className="flex flex-col gap-5 px-4 md:px-7 lg:pr-6 pb-6 lg:scroll max-lg:order-2 max-lg:pt-5" onSubmit={(e) => { e.preventDefault(); void begin(); }}>
          <label className="grid gap-1.5">Manager name<input id="mgr-name" maxLength={28} value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label className="grid gap-1.5">Nationality<select id="mgr-nat" value={mnat} onChange={(e) => setMnat(e.target.value)}>{NATIONS.map((n) => <option key={n.code} value={n.code}>{n.name}</option>)}</select></label>
          <div className="grid gap-1.5">Difficulty<Seg label="Difficulty" value={set.difficulty} onChange={(v) => S('difficulty', v)} items={[{ id: 1, label: 'Relaxed' }, { id: 2, label: 'Fair' }, { id: 3, label: 'Tough' }, { id: 4, label: 'Brutal' }]} /></div>
          <div className="grid gap-1.5">Currency<Seg label="Currency" value={set.currency} onChange={(v) => S('currency', v)} items={[{ id: 'EUR', label: '€ Euro' }, { id: 'GBP', label: '£ Pound' }, { id: 'USD', label: '$ Dollar' }]} /></div>
          <div className="grid gap-1.5">Minutes per half in live matches<Seg label="Minutes per half" value={set.halfLength} onChange={(v) => S('halfLength', v)} items={[1, 2, 3, 5, 8].map((n) => ({ id: n, label: String(n) }))} /></div>
          <Check id="r-sack" on={set.sacking} set={(v) => S('sacking', v)} label="The board can sack me" text="Off keeps you in the job whatever happens." /><Check id="r-win" on={set.windowsStrict} set={(v) => S('windowsStrict', v)} label="Transfer windows apply" text="Off lets clubs trade all year round." />
        </form>}
      {/* the chosen club, in its own colours */}
      <section className={cx('bg-club text-onclub relative lg:overflow-y-auto max-lg:order-1', step === 'you' && 'max-lg:hidden')} key={club.id}>
        <div className="absolute inset-0 overflow-hidden pointer-events-none"><Crest club={club} size={760} className="absolute -right-40 -top-24 opacity-[.13]" /></div>
        <div className="relative min-h-full flex flex-col gap-6 p-5 md:p-9">
          <div className="flex items-center gap-5"><Crest club={club} size={108} className="max-sm:!w-[76px]" /><div><h1 style={{ fontSize: 'clamp(44px, 6vw, 88px)', lineHeight: 0.88 }}>{club.name}</h1><p className="mt-2 text-[17px]">{lg.name}, {nationByCode(club.nation).name}. {club.stadium}, {club.capacity.toLocaleString('en-GB')} seats.</p></div></div>
          <div className="flex flex-wrap items-end gap-x-10 gap-y-6 lg:flex-1 content-end"><div className="flex items-end -ml-2 max-sm:basis-full">{club.kits.map((k, i) => <figure key={i} className="text-center" style={{ marginLeft: i ? -8 : 0 }}><KitArt kit={k} size={i ? 168 : 214} number={i ? undefined : 9} className="cutout max-sm:!h-[150px] max-sm:!w-[105px]" /><figcaption className="text-[14px] mt-1">{['Home', 'Away', 'Third'][i]}</figcaption></figure>)}</div>
            <dl className="grid grid-cols-2 gap-x-8 gap-y-4 flex-1 basis-[300px]">{([['The job', o.job], ['Board expects', o.want], ['To spend', money(club.transferBudget)], ['Weekly wage limit', money(club.wageBudget)]] as const).map(([k, v]) => <div key={k}><dt className="text-[14px] opacity-85">{k}</dt><dd className="display text-[28px] mt-1">{v}</dd></div>)}</dl></div>
          <div className="grid gap-5 xl:grid-cols-[auto_1fr] bg-turf text-chalk rounded-lg p-4 md:p-5"><div className="flex gap-6">{([['Overall', lines.ovr], ['Attack', lines.att], ['Midfield', lines.mid], ['Defence', lines.def]] as const).map(([k, v]) => <div key={k}><Ovr v={v} size={42} /><div className="text-[14px] text-mist mt-1">{k}</div></div>)}</div>
            <ul className="grid grid-cols-2 2xl:grid-cols-4 gap-3">{stars.map((p) => <li key={p.id} className="flex items-center gap-2.5"><Face player={{ ...p, clubId: null }} size={44} /><div><div className="font-semibold truncate leading-tight">{shortName(p)}</div><div className="flex items-center gap-1.5 mt-0.5"><PosTag pos={p.pos} /><Ovr v={p.ovr} size={20} /><Flag nat={p.nat} /></div></div></li>)}</ul></div>
        </div></section>
    </div>
    <footer className="bg-pit border-t border-line px-4 md:px-7 py-3 flex items-center gap-4"><span className="flex-1 truncate text-mist max-sm:text-[14px]">{step === 'club' ? <>Taking over <b className="text-chalk">{club.name}</b></> : <><b className="text-chalk">{name || 'Alex Rowan'}</b>, {club.name}</>}</span>{step === 'club' && <Button size="lg" className="lg:hidden" onClick={() => document.getElementById('club-list')?.scrollIntoView({ block: 'start' })}>All clubs</Button>}{step === 'club' ? <Button tone="flag" size="lg" onClick={() => setStep('you')}>Take the job</Button> : <Button tone="flag" size="lg" disabled={going} onClick={begin}>{going ? 'Signing the contract' : 'Start career'}</Button>}</footer>
    {imp && <RosterImport world={world} onClose={() => setImp(false)} onDone={(m) => { setImp(false); setNote(m); tick((n) => n + 1); nav().say(m); setWorld(world); }} />}
  </div>;
}
export function Check({ id, on, set, label, text }: { id: string; on: boolean; set: (v: boolean) => void; label: string; text?: string }) { return <label htmlFor={id} className="flex gap-3 items-start cursor-pointer min-h-11 py-1"><input id={id} type="checkbox" className="mt-0.5 w-5 h-5 min-h-0 flex-none accent-[var(--color-clubink)]" checked={on} onChange={(e) => set(e.target.checked)} /><span><span className="block font-semibold">{label}</span>{text && <span className="text-[14px] text-mist">{text}</span>}</span></label>; }
