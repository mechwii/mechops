// Synchronisation gratuite via un Gist GitHub secret.
// L'apprenant colle un token (fine-grained, permission « Gists : read & write »).
// Le token reste dans son navigateur ; rien ne transite par un serveur tiers.

import { exportState, importState, load, onChange } from './store';

const TOKEN_KEY = 'mechops:gh-token';
const GIST_KEY = 'mechops:gist-id';
const USER_KEY = 'mechops:gh-user';
const LAST_KEY = 'mechops:last-sync';
const FILE = 'mechops-progress.json';
const DESC = 'MechOps — progression et notes (synchronisation)';
const API = 'https://api.github.com';

export type SyncStatus = 'off' | 'idle' | 'syncing' | 'ok' | 'error';
type Listener = (s: SyncStatus, msg?: string) => void;
const listeners = new Set<Listener>();
let status: SyncStatus = 'off';

function emit(s: SyncStatus, msg?: string) {
  status = s;
  listeners.forEach((l) => l(s, msg));
}

export const onSync = (l: Listener) => { listeners.add(l); l(status); return () => listeners.delete(l); };
export const token = () => localStorage.getItem(TOKEN_KEY);
export const user = () => {
  try { return JSON.parse(localStorage.getItem(USER_KEY) ?? 'null') as { login: string; avatar_url: string } | null; }
  catch { return null; }
};
export const lastSync = () => Number(localStorage.getItem(LAST_KEY) ?? 0);

async function gh(path: string, init: RequestInit = {}) {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token()}`,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });
  if (!res.ok) throw new Error(`GitHub ${res.status} : ${(await res.text()).slice(0, 140)}`);
  return res.status === 204 ? null : res.json();
}

async function findGist(): Promise<string | null> {
  const known = localStorage.getItem(GIST_KEY);
  if (known) return known;
  for (let page = 1; page <= 5; page++) {
    const list = await gh(`/gists?per_page=100&page=${page}`);
    const hit = list.find((g: any) => g.files?.[FILE]);
    if (hit) { localStorage.setItem(GIST_KEY, hit.id); return hit.id; }
    if (list.length < 100) break;
  }
  return null;
}

const PROXY = (import.meta.env.PUBLIC_AUTH_PROXY ?? '').replace(/\/$/, '');
export const deviceFlowAvailable = () => !!PROXY;

export type DeviceCode = { device_code: string; user_code: string; verification_uri: string; expires_in: number; interval: number };

export async function startDeviceFlow(): Promise<DeviceCode> {
  const res = await fetch(`${PROXY}/device/code`, { method: 'POST' });
  const data = await res.json();
  if (!res.ok || !data.device_code) throw new Error(data.error_description ?? 'Impossible d’obtenir un code.');
  return data;
}

/** Interroge GitHub jusqu'à validation du code par l'utilisateur. */
export async function pollDeviceFlow(code: DeviceCode, signal?: AbortSignal): Promise<string> {
  let wait = Math.max(code.interval, 5) * 1000;
  const deadline = Date.now() + code.expires_in * 1000;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, wait));
    if (signal?.aborted) throw new Error('Annulé.');
    const res = await fetch(`${PROXY}/device/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ device_code: code.device_code }),
    });
    const data = await res.json().catch(() => ({}));
    if (data.access_token) return data.access_token;
    if (data.error === 'slow_down') wait += 5000;
    else if (data.error === 'access_denied') throw new Error('Accès refusé sur GitHub.');
    else if (data.error === 'expired_token') break;
  }
  throw new Error('Le code a expiré. Relance la connexion.');
}

export async function connect(t: string) {
  localStorage.setItem(TOKEN_KEY, t.trim());
  try {
    const me = await gh('/user');
    localStorage.setItem(USER_KEY, JSON.stringify({ login: me.login, avatar_url: me.avatar_url }));
    await syncNow();
  } catch (e) {
    disconnect();
    throw e;
  }
}

export function disconnect() {
  [TOKEN_KEY, GIST_KEY, USER_KEY, LAST_KEY].forEach((k) => localStorage.removeItem(k));
  emit('off');
}

let inflight: Promise<void> | null = null;

export function syncNow(): Promise<void> {
  if (!token()) { emit('off'); return Promise.resolve(); }
  if (inflight) return inflight;
  inflight = (async () => {
    emit('syncing');
    try {
      let id = await findGist();
      if (id) {
        const gist = await gh(`/gists/${id}`);
        const file = gist.files?.[FILE];
        let remote = file?.content;
        if (file?.truncated && file.raw_url) remote = await (await fetch(file.raw_url)).text();
        if (remote) importState(JSON.parse(remote), 'merge');
      }
      const body = JSON.stringify({
        description: DESC,
        files: { [FILE]: { content: JSON.stringify(exportState(), null, 1) } },
      });
      if (id) await gh(`/gists/${id}`, { method: 'PATCH', body });
      else {
        const created = await gh('/gists', { method: 'POST', body: body.replace('{"description"', '{"public":false,"description"') });
        localStorage.setItem(GIST_KEY, created.id);
      }
      localStorage.setItem(LAST_KEY, String(Date.now()));
      emit('ok');
    } catch (e: any) {
      emit('error', e?.message ?? String(e));
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

let timer: number | undefined;

export function startAutoSync() {
  if (!token()) { emit('off'); return; }
  load();
  emit('idle');
  syncNow();
  onChange((reason) => {
    if (reason === 'import' || reason === 'visit' || reason === 'external') return;
    clearTimeout(timer);
    timer = window.setTimeout(syncNow, 4000);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && timer) { clearTimeout(timer); syncNow(); }
  });
}
