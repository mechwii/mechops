// Récupère l'index des modules côté client (mis en cache pour la session).
import { href } from './paths';

export type CatalogModule = { id: string; t: string; k: 'lesson' | 'lab'; l: string; d: number; n: number; q: number; title: string };
export type Catalog = {
  phases: { id: string; num: string; title: string }[];
  tracks: { id: string; phase: string; code: string; title: string }[];
  modules: CatalogModule[];
  projects: { id: string; title: string; level: string }[];
};

let p: Promise<Catalog> | null = null;
export const catalog = (): Promise<Catalog> => (p ??= fetch(href("/catalog.json")).then((r) => r.json() as Promise<Catalog>));
