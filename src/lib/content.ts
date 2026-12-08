import { getCollection, type CollectionEntry } from 'astro:content';
import { phases, tracks } from '../data/curriculum';

export type Mod = CollectionEntry<'modules'>;

const trackIndex = Object.fromEntries(tracks.map((t, i) => [t.id, i]));

export async function allModules(): Promise<Mod[]> {
  const list = await getCollection('modules');
  return list.sort(
    (a, b) => (trackIndex[a.data.track] ?? 99) - (trackIndex[b.data.track] ?? 99) || a.data.order - b.data.order,
  );
}

export async function modulesByTrack() {
  const mods = await allModules();
  const map = new Map<string, Mod[]>();
  for (const t of tracks) map.set(t.id, []);
  for (const m of mods) map.get(m.data.track)?.push(m);
  return map;
}

export async function allProjects() {
  return (await getCollection('projects')).sort((a, b) => a.data.order - b.data.order);
}

export function minutes(total: number) {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h ? `${h} h${m ? ` ${String(m).padStart(2, '0')}` : ''}` : `${m} min`;
}

export { phases, tracks };
