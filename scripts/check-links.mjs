// Vérifie que chaque lien interne du site généré pointe vers une page existante.
// Usage : node scripts/check-links.mjs dist
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = process.argv[2] ?? 'dist';
const base = (process.env.BASE_PATH ?? '/mechops').replace(/\/$/, '');
const pages = [];
const walk = (d) => readdirSync(d).forEach((f) => {
  const p = join(d, f);
  statSync(p).isDirectory() ? walk(p) : p.endsWith('.html') && pages.push(p);
});
walk(root);

const broken = new Map();
for (const page of pages) {
  const html = readFileSync(page, 'utf8');
  for (const [, href] of html.matchAll(/href="([^"#?]+)[^"]*"/g)) {
    if (!href.startsWith('/') || href.startsWith('//')) continue;
    if (!href.startsWith(base + '/') && href !== base) { broken.set(href, page); continue; }
    const rel = href.slice(base.length) || '/';
    const target = join(root, rel);
    const ok = existsSync(target) && (statSync(target).isFile() || existsSync(join(target, 'index.html')));
    if (!ok) broken.set(href, page);
  }
}
for (const [href, page] of broken) console.error(`✗ ${href}  (dans ${page.replace(root, '')})`);
console.log(`${pages.length} pages analysées, ${broken.size} lien(s) interne(s) cassé(s).`);
process.exit(broken.size ? 1 : 0);
