// Index léger de tous les modules, utilisé côté client pour calculer la progression.
import type { APIRoute } from 'astro';
import { allModules, allProjects } from '../lib/content';
import { phases, tracks } from '../data/curriculum';

export const GET: APIRoute = async () => {
  const mods = await allModules();
  const projects = await allProjects();
  return new Response(
    JSON.stringify({
      phases: phases.map(({ id, num, title }) => ({ id, num, title })),
      tracks: tracks.map(({ id, phase, code, title }) => ({ id, phase, code, title })),
      modules: mods.map((m) => ({
        id: m.id,
        t: m.data.track,
        k: m.data.kind,
        l: m.data.level,
        d: m.data.duration,
        n: m.data.tasks.length,
        q: m.data.quiz.length,
        title: m.data.title,
      })),
      projects: projects.map((p) => ({ id: p.id, title: p.data.title, level: p.data.level })),
    }),
    { headers: { 'Content-Type': 'application/json' } },
  );
};
