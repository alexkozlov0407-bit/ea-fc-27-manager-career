import type { Fixture, Save } from './types';
export function newObjectives(s: Save) {}
export function afterUserMatchBoard(s: Save, f: Fixture) {}
export function monthlyBoard(s: Save) {}
export function seasonReview(s: Save, pos: number) {}
/** User changes club (job offer accepted or a new job after the sack). */
export function takeJob(s: Save, clubId: number) {}
