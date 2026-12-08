// Construit une URL interne en tenant compte du base path (GitHub Pages).
const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');

export function href(path = '/'): string {
  const p = path.startsWith('/') ? path : `/${path}`;
  return `${BASE}${p}`;
}

export const moduleHref = (id: string) => href(`/parcours/${id}/`);
export const trackHref = (track: string) => href(`/parcours/${track}/`);
export const projectHref = (id: string) => href(`/projets/${id}/`);
