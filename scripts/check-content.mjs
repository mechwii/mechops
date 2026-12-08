// Vérifie le frontmatter des modules : YAML valide, champs requis, types.
// Usage : node scripts/check-content.mjs [dossier...]
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { parse } from 'yaml';

const roots = process.argv.slice(2).length ? process.argv.slice(2) : ['src/content/modules'];
const files = [];
const walk = (d) => readdirSync(d).forEach((f) => {
  const p = join(d, f);
  statSync(p).isDirectory() ? walk(p) : p.endsWith('.md') && files.push(p);
});
roots.forEach(walk);

const LEVELS = ['fondamental', 'intermediaire', 'avance', 'expert'];
let errors = 0;
const fail = (f, m) => { errors++; console.error(`✗ ${relative('.', f)} — ${m}`); };

for (const f of files) {
  const src = readFileSync(f, 'utf8');
  const m = src.match(/^---\n([\s\S]*?)\n---\n/);
  if (!m) { fail(f, 'frontmatter manquant'); continue; }
  let d;
  try { d = parse(m[1]); } catch (e) { fail(f, 'YAML invalide : ' + e.message.split('\n')[0]); continue; }
  if (f.includes('/projects/')) continue;
  for (const k of ['title', 'description', 'track', 'order', 'kind', 'level', 'duration']) if (d[k] === undefined) fail(f, `champ ${k} manquant`);
  if (!['lesson', 'lab'].includes(d.kind)) fail(f, `kind invalide: ${d.kind}`);
  if (!LEVELS.includes(d.level)) fail(f, `level invalide: ${d.level}`);
  for (const q of d.quiz ?? []) if (!(q.answer >= 0 && q.answer < q.options?.length)) fail(f, `quiz: answer hors limites pour « ${q.q} »`);
  for (const l of [...(d.sources ?? []), ...(d.videos ?? [])]) if (!/^https?:\/\//.test(l.url ?? '')) fail(f, `url invalide: ${l.url}`);
  if (d.kind === 'lab' && !(d.tasks?.length)) fail(f, 'un lab doit avoir des tasks');
  const body = src.slice(m[0].length);
  if (/^# /m.test(body.replace(/```[\s\S]*?```/g, ""))) fail(f, 'pas de titre H1 dans le corps (le titre vient du frontmatter)');
  const opens = (body.match(/<details>/g) ?? []).length, closes = (body.match(/<\/details>/g) ?? []).length;
  if (opens !== closes) fail(f, '<details> non fermé');
}
console.log(`${files.length} fichiers vérifiés, ${errors} erreur(s).`);
process.exit(errors ? 1 : 0);
