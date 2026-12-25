import { useMemo, useState } from 'react';
import { createWorld, defaultSettings, startCareer } from '../../engine/career';
import { Button } from '../../ui/kit';
import { nav } from '../../store/game';
export function Start() { const w = useMemo(() => createWorld(), []); return <div className="p-10"><h1>Second Ball</h1><Button tone="flag" onClick={() => { startCareer(w, 17, { name: 'Alex Rowan', nat: 'ENG' }, defaultSettings()); nav().load(w); }}>Start career</Button></div>; }
