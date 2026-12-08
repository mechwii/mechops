// Mini proxy Cloudflare Worker pour le « device flow » OAuth de GitHub.
// Les endpoints github.com/login/* n'envoient pas d'en-têtes CORS : le navigateur
// ne peut pas les appeler directement. Ce worker relaie deux requêtes, sans rien
// stocker et sans secret (le device flow n'utilise que le client_id public).

export interface Env {
  GITHUB_CLIENT_ID: string;
  ALLOWED_ORIGINS: string; // ex. "https://mechwii.github.io,http://localhost:4321"
}

const SCOPE = 'gist read:user';

function cors(origin: string | null, env: Env): Record<string, string> {
  const allowed = env.ALLOWED_ORIGINS.split(',').map((s) => s.trim());
  const ok = origin && allowed.includes(origin);
  return {
    'Access-Control-Allow-Origin': ok ? origin! : allowed[0],
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

async function relay(url: string, body: Record<string, string>) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'User-Agent': 'mechops-auth-proxy' },
    body: JSON.stringify(body),
  });
  return new Response(await res.text(), { status: res.status, headers: { 'Content-Type': 'application/json' } });
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const origin = req.headers.get('Origin');
    const headers = cors(origin, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (req.method !== 'POST') return new Response('Not found', { status: 404, headers });

    const { pathname } = new URL(req.url);
    let res: Response;
    if (pathname === '/device/code') {
      res = await relay('https://github.com/login/device/code', { client_id: env.GITHUB_CLIENT_ID, scope: SCOPE });
    } else if (pathname === '/device/token') {
      const { device_code } = (await req.json().catch(() => ({}))) as { device_code?: string };
      if (!device_code) return new Response('{"error":"missing device_code"}', { status: 400, headers });
      res = await relay('https://github.com/login/oauth/access_token', {
        client_id: env.GITHUB_CLIENT_ID,
        device_code,
        grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      });
    } else {
      return new Response('Not found', { status: 404, headers });
    }
    Object.entries(headers).forEach(([k, v]) => res.headers.set(k, v));
    return res;
  },
};
