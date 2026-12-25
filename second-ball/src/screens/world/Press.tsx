import { useState } from 'react';
import { act, nav, useGame } from '../../store/game';
import { answer, endPress, questions, type Answer, type Effect, type Question } from '../../engine/press';
import { Button, Modal } from '../../ui/kit';
import { Face } from '../../ui/art';
import { flood, score } from './bits';
const NAME: Record<keyof Effect, string> = { squad: 'Squad morale', fans: 'Fans', board: 'Board trust', player: 'Player morale' };
const fx = (e: Effect) => (Object.keys(e) as (keyof Effect)[]).filter((k) => e[k]);
export function Press() {
  const [s] = useGame(), id = s.pressPending, [qs] = useState(() => (id != null ? questions(s, id) : [])), [f] = useState(() => (id != null ? s.fixtures[id] : null)), [i, setI] = useState(0), [given, setGiven] = useState<{ q: Question; a: Answer }[]>([]), q = qs[i], me = s.clubs[s.clubId];
  const leave = (g = given) => { act((x) => endPress(x, g)); nav().close(); if (g.length) nav().say('Your answers are in the papers'); };
  if (!f || !q) return <Modal title="Press room" size="sm" onClose={() => nav().close()}><p>The press room is empty. Reporters turn up after matches with a story.</p></Modal>;
  const p = q.playerId != null ? s.players[q.playerId] : null;
  const give = (a: Answer) => { const g = [...given, { q, a }]; act((x) => answer(x, q, a)); setGiven(g); if (i + 1 < qs.length) setI(i + 1); else leave(g); };
  return <Modal size="md" title={`Press room: ${s.clubs[f.home].short} ${score(f)} ${s.clubs[f.away].short}`} footer={<Button tone="ghost" onClick={() => leave()}>{given.length ? 'Walk out now' : 'Skip the press (fans -2)'}</Button>}>
    <div style={flood(me)}><div className="bg-club text-onclub -mx-5 -mt-5 px-5 py-6 flex items-end gap-5">{p && <Face player={p} size={92} bg={false} className="-mb-6" />}<div><p className="text-[15px]">{q.who}, question {i + 1} of {qs.length}</p><h2 className="mt-2 !text-[30px]">{q.text}</h2></div></div>
      <ul className="grid gap-2 mt-5">{q.answers.map((a) => <li key={a.id}><button onClick={() => give(a)} className="w-full text-left bg-seat hover:brightness-125 rounded px-4 py-3"><span className="font-semibold text-[17px] block">{a.text}</span><span className="flex flex-wrap gap-x-4 text-[14px] mt-1">{fx(a.fx).map((k) => <span key={k} className={a.fx[k]! > 0 ? 'text-good' : 'text-bad'}>{NAME[k]} {a.fx[k]! > 0 ? '+' : ''}{a.fx[k]}</span>)}{!fx(a.fx).length && <span className="text-mist">No effect</span>}</span></button></li>)}</ul></div>
  </Modal>;
}
