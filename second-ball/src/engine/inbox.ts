import type { Mail, NewsItem, Save } from './types';
import { nid } from './util';

/** Mail buttons are resolved by handlers keyed on the action id. Each engine module registers its own (use a prefix, e.g. 'academy.sign'). Return a short confirmation to show under the mail. */
export type MailHandler = (s: Save, m: Mail) => string;
const handlers: Record<string, MailHandler> = {};
export const onMail = (actionId: string, fn: MailHandler) => { handlers[actionId] = fn; };
export function resolveMail(s: Save, mailId: number, actionId: string) { const m = s.mail.find((x) => x.id === mailId); if (!m || m.answered) return; m.read = true; m.answered = handlers[actionId]?.(s, m) || 'Done'; }

export function sendMail(s: Save, m: Omit<Mail, 'id' | 'day' | 'read'>): Mail { const x: Mail = { ...m, id: nid(s), day: s.day, read: false }; s.mail.unshift(x); if (s.mail.length > 250) s.mail.length = 250; return x; }
export function postNews(s: Save, n: Omit<NewsItem, 'id' | 'day'>): NewsItem { const x: NewsItem = { ...n, id: nid(s), day: s.day }; s.news.unshift(x); if (s.news.length > 160) s.news.length = 160; return x; }
export const unread = (s: Save) => s.mail.filter((m) => !m.read).length;
