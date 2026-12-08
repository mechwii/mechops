// État local de l'apprenant : progression, tâches, quiz, notes, projets.
// Chaque entrée est horodatée (ts) pour permettre une fusion
// « dernier écrit gagne » lors de la synchronisation entre appareils.

export type Flag = { v: boolean; ts: number };
export type Note = { text: string; ts: number };
export type QuizResult = { score: number; total: number; ts: number };
export type ProjectStatus = 'todo' | 'doing' | 'done';
export type Project = { status: ProjectStatus; repo: string; ts: number };
export type Pref = { v: string; ts: number };

export type State = {
  v: 1;
  done: Record<string, Flag>;
  tasks: Record<string, Flag>;
  quiz: Record<string, QuizResult>;
  notes: Record<string, Note>;
  projects: Record<string, Project>;
  visits: Record<string, number>;
  log: Record<string, number>;
  prefs: Record<string, Pref>;
};

const KEY = 'mechops:v1';
const EVENT = 'mechops:change';

const empty = (): State => ({ v: 1, done: {}, tasks: {}, quiz: {}, notes: {}, projects: {}, visits: {}, log: {}, prefs: {} });

let cache: State | null = null;

export function load(): State {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(KEY);
    cache = raw ? { ...empty(), ...JSON.parse(raw) } : empty();
  } catch {
    cache = empty();
  }
  return cache!;
}

function save(state: State, reason: string) {
  cache = state;
  localStorage.setItem(KEY, JSON.stringify(state));
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { reason } }));
}

export function onChange(fn: (reason: string) => void) {
  const handler = (e: Event) => fn((e as CustomEvent).detail?.reason ?? '');
  window.addEventListener(EVENT, handler);
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) { cache = null; fn('external'); }
  });
  return () => window.removeEventListener(EVENT, handler);
}

const today = () => new Date().toLocaleDateString('sv-SE'); // YYYY-MM-DD local

function bump(state: State) {
  const d = today();
  state.log[d] = (state.log[d] ?? 0) + 1;
}

// ── Modules ─────────────────────────────────────────────

export const isDone = (id: string) => !!load().done[id]?.v;

export function setDone(id: string, v: boolean) {
  const s = load();
  s.done[id] = { v, ts: Date.now() };
  if (v) bump(s);
  save(s, 'done');
}

export function visit(id: string) {
  const s = load();
  s.visits[id] = Date.now();
  save(s, 'visit');
}

// ── Tâches de lab ───────────────────────────────────────

export const taskKey = (id: string, i: number) => `${id}#${i}`;
export const isTask = (id: string, i: number) => !!load().tasks[taskKey(id, i)]?.v;

export function setTask(id: string, i: number, v: boolean) {
  const s = load();
  s.tasks[taskKey(id, i)] = { v, ts: Date.now() };
  if (v) bump(s);
  save(s, 'task');
}

export function taskCount(id: string, total: number) {
  let n = 0;
  for (let i = 0; i < total; i++) if (isTask(id, i)) n++;
  return n;
}

// ── Quiz ────────────────────────────────────────────────

export function setQuiz(id: string, score: number, total: number) {
  const s = load();
  const prev = s.quiz[id];
  if (!prev || score >= prev.score) s.quiz[id] = { score, total, ts: Date.now() };
  bump(s);
  save(s, 'quiz');
}

// ── Notes ───────────────────────────────────────────────

export const getNote = (key: string) => load().notes[key]?.text ?? '';

export function setNote(key: string, text: string) {
  const s = load();
  const had = !!s.notes[key]?.text;
  s.notes[key] = { text, ts: Date.now() };
  if (!had && text.trim()) bump(s);
  save(s, 'note');
}

// ── Projets ─────────────────────────────────────────────

export const getProject = (id: string): Project =>
  load().projects[id] ?? { status: 'todo', repo: '', ts: 0 };

export function setProject(id: string, patch: Partial<Omit<Project, 'ts'>>) {
  const s = load();
  const prev = getProject(id);
  s.projects[id] = { ...prev, ...patch, ts: Date.now() };
  if (patch.status && patch.status !== prev.status) bump(s);
  save(s, 'project');
}

// ── Préférences (synchronisées) ─────────────────────

export const getPref = (key: string, fallback = '') => load().prefs?.[key]?.v ?? fallback;

export function setPref(key: string, v: string) {
  const s = load();
  s.prefs = { ...(s.prefs ?? {}), [key]: { v, ts: Date.now() } };
  save(s, 'pref');
}

// ── Import / export / fusion ───────────────────────────

export function exportState(): State {
  return structuredClone(load());
}

function mergeTs<T extends { ts: number }>(a: Record<string, T>, b: Record<string, T>) {
  const out: Record<string, T> = { ...a };
  for (const [k, v] of Object.entries(b ?? {})) if (!out[k] || v.ts > out[k].ts) out[k] = v;
  return out;
}

function mergeMax(a: Record<string, number>, b: Record<string, number>) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b ?? {})) out[k] = Math.max(out[k] ?? 0, v);
  return out;
}

export function merge(a: State, b: Partial<State>): State {
  return {
    v: 1,
    done: mergeTs(a.done, b.done ?? {}),
    tasks: mergeTs(a.tasks, b.tasks ?? {}),
    quiz: mergeTs(a.quiz, b.quiz ?? {}),
    notes: mergeTs(a.notes, b.notes ?? {}),
    projects: mergeTs(a.projects, b.projects ?? {}),
    visits: mergeMax(a.visits, b.visits ?? {}),
    log: mergeMax(a.log, b.log ?? {}),
    prefs: mergeTs(a.prefs ?? {}, b.prefs ?? {}),
  };
}

export function importState(incoming: Partial<State>, mode: 'merge' | 'replace' = 'merge') {
  const next = mode === 'replace' ? { ...empty(), ...incoming } as State : merge(load(), incoming);
  save(next, 'import');
}

export function resetAll() {
  save(empty(), 'reset');
}

// ── Statistiques ───────────────────────────────────────

export function streak(): number {
  const log = load().log;
  let n = 0;
  const d = new Date();
  if (!log[d.toLocaleDateString('sv-SE')]) d.setDate(d.getDate() - 1);
  while (log[d.toLocaleDateString('sv-SE')]) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}
