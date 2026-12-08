// Avatars de progression : chaque thème dessine une scène SVG (viewBox 320×240)
// qui évolue sur 7 paliers selon l'XP. Tout est généré ici, sans image externe.

export const STAGE_XP = [0, 40, 200, 600, 1200, 2500, 4500];

export const stageFor = (xp: number) => {
  let s = 0;
  STAGE_XP.forEach((t, i) => { if (xp >= t) s = i; });
  return s;
};

export type Stage = { name: string; caption: string };
export type Theme = { id: string; name: string; tagline: string; stages: Stage[]; draw: (s: number, uid: string) => string };

// Palette fixe : la scène est toujours posée sur le panneau sombre.
const C = {
  skin: '#f2c6a0', skinShade: '#d9a37a', hair: '#2b2118', ink: '#0b1311',
  acc: '#10b981', acc2: '#34d399', gold: '#fbbf24', grey: '#94a3b8', slate: '#334155',
  dark: '#111827', dark2: '#1f2937', wood: '#a16207', woodLight: '#ca8a04',
  screen: '#0b1220', blue: '#38bdf8', pink: '#f472b6', purple: '#7c3aed', white: '#e8f2ee', red: '#f87171',
};

const sparkle = (x: number, y: number, r: number, fill = C.gold, delay = 0) =>
  `<path class="av-twinkle" style="animation-delay:${delay}s" d="M${x},${y - r} Q${x},${y} ${x + r},${y} Q${x},${y} ${x},${y + r} Q${x},${y} ${x - r},${y} Q${x},${y} ${x},${y - r}Z" fill="${fill}"/>`;

const steam = (x: number, y: number, h = 22, delay = 0) =>
  `<path class="av-steam" style="animation-delay:${delay}s" d="M${x},${y} q-5,-${h / 4} 0,-${h / 2} t0,-${h / 2}" stroke="${C.white}" stroke-width="2.4" fill="none" stroke-linecap="round" opacity=".55"/>`;

const led = (x: number, y: number, color = C.acc2, delay = 0) =>
  `<circle class="av-blink" style="animation-delay:${delay}s" cx="${x}" cy="${y}" r="1.6" fill="${color}"/>`;

const shadow = (cx: number, y: number, rx: number) => `<ellipse cx="${cx}" cy="${y}" rx="${rx}" ry="6" fill="#000" opacity=".28"/>`;

// ── La salle ───────────────────────────────────────────

function gym(s: number, uid: string) {
  const sw = [22, 26, 31, 37, 44, 51, 58][s];
  const at = [7, 8, 10, 13, 16, 19, 23][s];
  const ww = [15, 16, 17, 18, 19, 20, 21][s];
  const nw = [7, 8, 9, 11, 13, 15, 18][s];
  const cx = 160, sy = 100, wy = 152;
  const o: string[] = [];

  o.push(`<defs><radialGradient id="${uid}-aura"><stop offset="0" stop-color="${C.gold}" stop-opacity=".45"/><stop offset="1" stop-color="${C.gold}" stop-opacity="0"/></radialGradient></defs>`);
  if (s === 6) o.push(`<circle class="av-pulse" cx="${cx}" cy="118" r="112" fill="url(#${uid}-aura)"/>`);
  o.push(shadow(cx, 212, 60 + sw * 0.4));

  // Accessoires au sol
  if (s >= 3) o.push(`<g><rect x="226" y="203" width="40" height="4" rx="2" fill="${C.grey}"/><rect x="222" y="194" width="8" height="22" rx="2" fill="${C.slate}"/><rect x="262" y="194" width="8" height="22" rx="2" fill="${C.slate}"/></g>`);
  if (s >= 4) o.push(`<g><rect x="56" y="180" width="18" height="30" rx="4" fill="${C.acc2}"/><rect x="58" y="174" width="14" height="7" rx="2" fill="${C.white}"/><text x="65" y="199" font-size="6.5" font-family="monospace" text-anchor="middle" fill="${C.ink}" font-weight="700">YAML</text></g>`);

  // Jambes et short
  o.push(`<line x1="${cx - 9}" y1="176" x2="${cx - 11}" y2="205" stroke="${C.skin}" stroke-width="${9 + s}" stroke-linecap="round"/>`);
  o.push(`<line x1="${cx + 9}" y1="176" x2="${cx + 11}" y2="205" stroke="${C.skin}" stroke-width="${9 + s}" stroke-linecap="round"/>`);
  o.push(`<ellipse cx="${cx - 14}" cy="208" rx="11" ry="4.5" fill="${C.white}"/><ellipse cx="${cx + 14}" cy="208" rx="11" ry="4.5" fill="${C.white}"/>`);
  o.push(`<path d="M${cx - ww - 3},150 L${cx + ww + 3},150 L${cx + ww + 6},183 L${cx + 2},183 L${cx},170 L${cx - 2},183 L${cx - ww - 6},183Z" fill="${C.dark2}"/>`);

  // Torse
  const torso = `M${cx - sw},${sy} Q${cx - sw - 3},${(sy + wy) / 2} ${cx - ww},${wy} L${cx + ww},${wy} Q${cx + sw + 3},${(sy + wy) / 2} ${cx + sw},${sy} Q${cx},${sy - 8} ${cx - sw},${sy}Z`;
  const shirt = s <= 1 ? '#64748b' : C.acc;
  o.push(`<path d="${torso}" fill="${s >= 5 ? C.skin : shirt}"/>`);
  if (s === 4) {
    // Débardeur : épaules nues et encolure profonde
    o.push(`<path d="M${cx - sw - 1},${sy + 1} Q${cx - sw * 0.55},${sy - 6} ${cx - sw * 0.42},${sy + 4} Q${cx - sw * 0.6},${sy + 22} ${cx - sw - 2},${sy + 20}Z" fill="${C.skin}"/>`);
    o.push(`<path d="M${cx + sw + 1},${sy + 1} Q${cx + sw * 0.55},${sy - 6} ${cx + sw * 0.42},${sy + 4} Q${cx + sw * 0.6},${sy + 22} ${cx + sw + 2},${sy + 20}Z" fill="${C.skin}"/>`);
    o.push(`<path d="M${cx - nw - 6},${sy - 5} Q${cx},${sy + 24} ${cx + nw + 6},${sy - 5}Z" fill="${C.skin}"/>`);
  }
  if (s <= 1) o.push(`<text x="${cx}" y="130" font-size="7" font-family="monospace" text-anchor="middle" fill="${C.white}" opacity=".85">hello</text>`);
  if (s >= 3) {
    o.push(`<path d="M${cx - sw * 0.62},${sy + 16} Q${cx - sw * 0.3},${sy + 30} ${cx - 2},${sy + 20} M${cx + sw * 0.62},${sy + 16} Q${cx + sw * 0.3},${sy + 30} ${cx + 2},${sy + 20}" stroke="${C.ink}" stroke-opacity=".3" stroke-width="2" fill="none" stroke-linecap="round"/>`);
  }
  if (s >= 5) {
    for (let r = 0; r < 3; r++) for (const d of [-1, 1]) {
      o.push(`<rect x="${d < 0 ? cx - 11 : cx + 2}" y="${sy + 30 + r * 8}" width="9" height="6" rx="3" fill="none" stroke="${C.skinShade}" stroke-width="1.6"/>`);
    }
  }

  // Bras
  for (const d of [-1, 1]) {
    const S = { x: cx + d * (sw - 3), y: sy + 4 };
    if (s < 2) {
      const H = { x: cx + d * (sw + 6), y: wy - 2 };
      o.push(`<line x1="${S.x}" y1="${S.y}" x2="${H.x}" y2="${H.y}" stroke="${C.skin}" stroke-width="${at}" stroke-linecap="round"/>`);
      o.push(`<circle cx="${H.x}" cy="${H.y + 2}" r="${at * 0.6 + 2}" fill="${C.skin}"/>`);
    } else {
      const E = { x: cx + d * (sw + 24 + at * 0.6), y: sy + 6 };
      const F = { x: E.x, y: sy - 28 };
      o.push(`<line x1="${S.x}" y1="${S.y}" x2="${E.x}" y2="${E.y}" stroke="${C.skin}" stroke-width="${at}" stroke-linecap="round"/>`);
      o.push(`<line x1="${E.x}" y1="${E.y}" x2="${F.x}" y2="${F.y}" stroke="${C.skin}" stroke-width="${at * 0.85}" stroke-linecap="round"/>`);
      o.push(`<ellipse cx="${(S.x + E.x) / 2}" cy="${sy + 2 - at * 0.3}" rx="${10 + at * 0.55}" ry="${at * 0.75}" fill="${C.skin}"/>`);
      o.push(`<path d="M${(S.x + E.x) / 2 - d * 6},${sy - at * 0.6} q${d * 6},-4 ${d * 12},0" stroke="${C.skinShade}" stroke-width="1.6" fill="none"/>`);
      o.push(`<circle cx="${F.x}" cy="${F.y}" r="${at * 0.55 + 3}" fill="${C.skin}"/>`);
    }
  }

  // Cou et tête
  o.push(`<rect x="${cx - nw}" y="${sy - 18}" width="${nw * 2}" height="20" fill="${C.skin}"/>`);
  o.push(`<circle cx="${cx - 19}" cy="66" r="4" fill="${C.skin}"/><circle cx="${cx + 19}" cy="66" r="4" fill="${C.skin}"/>`);
  o.push(`<circle cx="${cx}" cy="64" r="19" fill="${C.skin}"/>`);
  o.push(`<path d="M${cx - 19},62 Q${cx - 18},40 ${cx},42 Q${cx + 18},40 ${cx + 19},62 Q${cx + 12},50 ${cx},51 Q${cx - 12},50 ${cx - 19},62Z" fill="${C.hair}"/>`);
  if (s >= 5) {
    o.push(`<rect x="${cx - 16}" y="60" width="13" height="8" rx="3" fill="${C.ink}"/><rect x="${cx + 3}" y="60" width="13" height="8" rx="3" fill="${C.ink}"/><line x1="${cx - 3}" y1="62" x2="${cx + 3}" y2="62" stroke="${C.ink}" stroke-width="2"/>`);
    o.push(`<line x1="${cx - 13}" y1="62" x2="${cx - 9}" y2="62" stroke="${C.white}" stroke-width="1.2" opacity=".6"/>`);
  } else {
    o.push(`<circle cx="${cx - 7}" cy="65" r="2" fill="${C.ink}"/><circle cx="${cx + 7}" cy="65" r="2" fill="${C.ink}"/>`);
  }
  o.push(s < 2
    ? `<path d="M${cx - 5},76 q2.5,-2 5,0 t5,0" stroke="${C.ink}" stroke-width="1.6" fill="none" stroke-linecap="round"/>`
    : `<path d="M${cx - 6},73 Q${cx},${s >= 5 ? 81 : 79} ${cx + 6},73" stroke="${C.ink}" stroke-width="1.8" fill="${s >= 5 ? C.white : 'none'}" stroke-linecap="round"/>`);
  if (s >= 2 && s < 6) o.push(`<rect x="${cx - 19}" y="50" width="38" height="5" rx="2" fill="${C.acc2}"/>`);
  if (s === 6) o.push(`<path d="M${cx - 14},45 L${cx - 14},30 L${cx - 7},37 L${cx},25 L${cx + 7},37 L${cx + 14},30 L${cx + 14},45Z" fill="${C.gold}"/>`);
  if (s <= 1) o.push(`<path class="av-drip" d="M${cx + 23},50 Q${cx + 27},58 ${cx + 23},61 Q${cx + 19},58 ${cx + 23},50Z" fill="${C.blue}"/>`);
  if (s === 6) [[60, 60, 7, 0], [262, 48, 6, 0.6], [250, 150, 5, 1.1], [72, 150, 5, 1.5], [120, 30, 4, 0.9]].forEach(([x, y, r, d]) => o.push(sparkle(x, y, r, C.gold, d)));
  return o.join('');
}

// ── Le setup ───────────────────────────────────────────

function monitor(x: number, w: number, h: number, y = 140) {
  const lines = [0.7, 0.45, 0.85, 0.3, 0.6, 0.5].slice(0, Math.max(2, Math.floor(h / 10)));
  return `<rect x="${x + w / 2 - 3}" y="${y}" width="6" height="10" fill="${C.slate}"/><rect x="${x + w / 2 - 14}" y="${y + 8}" width="28" height="3" rx="1.5" fill="${C.slate}"/>`
    + `<rect x="${x}" y="${y - h}" width="${w}" height="${h}" rx="3" fill="${C.screen}" stroke="${C.slate}" stroke-width="3"/>`
    + lines.map((l, i) => `<rect x="${x + 6}" y="${y - h + 7 + i * 8}" width="${(w - 12) * l}" height="3" rx="1.5" fill="${i % 3 === 1 ? C.blue : C.acc2}" opacity=".8"/>`).join('');
}

function setup(s: number, uid: string) {
  const o: string[] = [];
  o.push(`<defs><linearGradient id="${uid}-rgb" x1="0" x2="1"><stop offset="0" stop-color="${C.pink}"/><stop offset=".5" stop-color="${C.blue}"/><stop offset="1" stop-color="${C.acc2}"/></linearGradient></defs>`);
  o.push(`<rect x="0" y="212" width="320" height="28" fill="#14211d"/>`);

  if (s === 6) {
    o.push(`<rect x="236" y="22" width="66" height="54" rx="4" fill="#0c1a3a" stroke="${C.slate}" stroke-width="3"/>`);
    [[244, 50, 10, 26], [258, 40, 12, 36], [274, 54, 9, 22], [287, 46, 10, 30]].forEach(([x, y, w, h]) => o.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#1e293b"/>`));
    [[247, 56], [262, 46], [266, 58], [277, 60], [290, 52]].forEach(([x, y], i) => o.push(`<rect class="av-blink" style="animation-delay:${i * 0.4}s" x="${x}" y="${y}" width="3" height="3" fill="${C.gold}"/>`));
    o.push(`<circle cx="292" cy="32" r="5" fill="${C.white}" opacity=".85"/>`);
    o.push(`<text class="av-neon" x="40" y="62" font-size="26" font-family="monospace" font-weight="700" fill="none" stroke="${C.pink}" stroke-width="1.6">sudo</text>`);
  }

  if (s === 0) {
    o.push(shadow(160, 212, 62));
    o.push(`<rect x="110" y="172" width="100" height="40" fill="#b07d48"/><rect x="110" y="172" width="100" height="6" fill="#c08f5a"/><rect x="152" y="172" width="16" height="40" fill="#d6b98b" opacity=".7"/>`);
    o.push(`<rect x="134" y="138" width="52" height="31" rx="2" fill="#475569"/><rect x="138" y="142" width="44" height="23" fill="${C.screen}"/><text x="142" y="156" font-size="9" font-family="monospace" fill="${C.acc2}">$_</text><rect x="128" y="168" width="64" height="5" rx="2" fill="${C.grey}"/>`);
    o.push(`<rect x="226" y="186" width="34" height="5" rx="2" fill="${C.red}"/><line x1="230" y1="191" x2="228" y2="212" stroke="${C.red}" stroke-width="3"/><line x1="256" y1="191" x2="258" y2="212" stroke="${C.red}" stroke-width="3"/>`);
    o.push(`<text x="186" y="200" font-size="7" font-family="monospace" fill="#7c5a33">FRAGILE</text>`);
    return o.join('');
  }

  // Chaise (derrière le bureau, à droite)
  if (s >= 4) {
    o.push(`<rect x="244" y="104" width="34" height="76" rx="10" fill="${C.dark2}"/><rect x="256" y="108" width="10" height="68" fill="${C.acc}"/><rect x="238" y="172" width="46" height="9" rx="4" fill="${C.dark2}"/>`);
  } else {
    o.push(`<rect x="248" y="122" width="28" height="48" rx="6" fill="${C.slate}"/><rect x="240" y="168" width="44" height="7" rx="3" fill="${C.slate}"/>`);
  }
  o.push(`<line x1="262" y1="180" x2="262" y2="204" stroke="${C.grey}" stroke-width="4"/><path d="M244,210 L262,202 L280,210" stroke="${C.grey}" stroke-width="3" fill="none"/>`);

  // Bureau
  o.push(shadow(160, 213, 120));
  o.push(`<rect x="40" y="150" width="240" height="8" rx="2" fill="${C.wood}"/><rect x="40" y="150" width="240" height="2" fill="${C.woodLight}"/>`);
  o.push(`<rect x="50" y="158" width="6" height="54" fill="${C.wood}"/><rect x="264" y="158" width="6" height="54" fill="${C.wood}"/>`);
  if (s >= 4) {
    o.push(`<rect x="44" y="158" width="232" height="3" fill="url(#${uid}-rgb)"/><rect class="av-pulse" x="44" y="161" width="232" height="16" fill="url(#${uid}-rgb)" opacity=".18"/>`);
  }

  // Écrans
  if (s === 1) {
    o.push(`<rect x="132" y="118" width="56" height="32" rx="2" fill="#475569"/><rect x="136" y="122" width="48" height="24" fill="${C.screen}"/><rect x="140" y="128" width="30" height="3" fill="${C.acc2}"/><rect x="140" y="135" width="20" height="3" fill="${C.blue}"/>`);
  } else if (s === 2) {
    o.push(`<rect x="60" y="132" width="40" height="18" rx="2" fill="#475569"/><rect x="63" y="135" width="34" height="12" fill="${C.screen}"/>`);
    o.push(monitor(120, 84, 52));
  } else if (s <= 5) {
    o.push(monitor(76, 80, 54));
    o.push(monitor(164, 80, 54));
  } else {
    o.push(`<rect x="157" y="140" width="6" height="10" fill="${C.slate}"/><rect x="140" y="148" width="40" height="3" rx="1.5" fill="${C.slate}"/>`);
    o.push(`<path d="M66,80 Q160,72 254,80 L254,140 Q160,134 66,140Z" fill="${C.screen}" stroke="${C.slate}" stroke-width="3"/>`);
    [0.6, 0.35, 0.8, 0.5, 0.7].forEach((l, i) => o.push(`<rect x="78" y="${88 + i * 9}" width="${90 * l}" height="3" rx="1.5" fill="${i % 2 ? C.blue : C.acc2}" opacity=".85"/>`));
    [[178, 92, 56, 18], [178, 114, 56, 18]].forEach(([x, y, w, h]) => o.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="#13233d"/>`));
    o.push(`<polyline points="180,128 190,120 200,124 212,116 224,119 232,112" stroke="${C.pink}" stroke-width="2" fill="none"/>`);
  }

  // Clavier
  if (s >= 3) {
    o.push(`<rect x="122" y="143" width="70" height="7" rx="2" fill="${C.dark2}"/>`);
    for (let i = 0; i < 9; i++) o.push(`<rect x="${125 + i * 7.3}" y="144.5" width="5" height="3" rx="1" fill="${s >= 4 ? [C.pink, C.blue, C.acc2][i % 3] : C.grey}"/>`);
  } else {
    o.push(`<rect x="128" y="145" width="56" height="5" rx="2" fill="${C.grey}"/>`);
  }

  // Tasse, plante, casque
  if (s >= 2) o.push(`<rect x="214" y="136" width="12" height="14" rx="2" fill="${C.white}"/><path d="M226,139 q6,0 6,5 t-6,5" stroke="${C.white}" stroke-width="2" fill="none"/>${steam(220, 133, 18)}`);
  if (s >= 3) o.push(`<rect x="244" y="132" width="16" height="18" rx="2" fill="#c2410c"/><ellipse cx="246" cy="124" rx="6" ry="10" fill="#16a34a" transform="rotate(-25 246 124)"/><ellipse cx="258" cy="124" rx="6" ry="10" fill="#22c55e" transform="rotate(25 258 124)"/><ellipse cx="252" cy="118" rx="5" ry="11" fill="#15803d"/>`);
  if (s >= 4) o.push(`<line x1="58" y1="150" x2="58" y2="118" stroke="${C.grey}" stroke-width="2"/><path d="M48,128 Q58,108 68,128" stroke="${C.dark2}" stroke-width="4" fill="none"/><rect x="45" y="126" width="6" height="10" rx="2" fill="${C.acc}"/><rect x="65" y="126" width="6" height="10" rx="2" fill="${C.acc}"/>`);

  // Serveur sous le bureau
  if (s >= 5) {
    o.push(`<rect x="66" y="168" width="54" height="44" rx="3" fill="${C.dark}" stroke="${C.slate}" stroke-width="2"/>`);
    for (let r = 0; r < 4; r++) {
      o.push(`<rect x="70" y="${172 + r * 10}" width="46" height="7" rx="1" fill="${C.dark2}"/>`);
      o.push(led(108, 175.5 + r * 10, r === 2 ? C.gold : C.acc2, r * 0.3));
      o.push(led(113, 175.5 + r * 10, C.acc2, r * 0.5 + 0.2));
    }
  }
  if (s === 6) {
    o.push(`<g><ellipse cx="110" cy="146" rx="15" ry="6" fill="#f59e0b"/><circle cx="98" cy="142" r="6" fill="#f59e0b"/><path d="M93,138 l2,-6 l3,5 M100,137 l3,-6 l1,6" fill="#f59e0b" stroke="#f59e0b" stroke-width="2"/><path d="M96,142 q2,1.5 4,0" stroke="${C.ink}" stroke-width="1" fill="none"/><text x="118" y="134" font-size="8" fill="${C.white}" opacity=".7" font-family="monospace">zzz</text></g>`);
  }
  return o.join('');
}

// ── La barbe ───────────────────────────────────────────

function beard(s: number) {
  const o: string[] = [];
  const bc = s < 5 ? '#3b2a1d' : s === 5 ? '#9ca3af' : '#f1f5f9';
  const shirt = s === 6 ? '#5b21b6' : s >= 4 ? '#0f172a' : C.slate;

  o.push(`<path d="M62,240 Q74,180 160,170 Q246,180 258,240Z" fill="${shirt}"/>`);
  if (s >= 4 && s < 6) o.push(`<text x="92" y="222" font-size="15" font-family="monospace" font-weight="700" fill="${C.acc2}">root</text>`);
  if (s === 6) [[90, 205], [228, 214], [110, 228], [212, 190]].forEach(([x, y], i) => o.push(sparkle(x, y, 5, C.gold, i * 0.4)));
  o.push(`<rect x="146" y="146" width="28" height="30" fill="${C.skinShade}"/>`);
  o.push(`<ellipse cx="120" cy="110" rx="6" ry="10" fill="${C.skin}"/><ellipse cx="200" cy="110" rx="6" ry="10" fill="${C.skin}"/>`);
  o.push(`<ellipse cx="160" cy="108" rx="40" ry="46" fill="${C.skin}"/>`);

  // Cheveux
  const hc = s < 5 ? C.hair : s === 5 ? '#9ca3af' : '#f1f5f9';
  if (s <= 3) o.push(`<path d="M120,104 Q116,58 160,58 Q204,58 200,104 Q194,80 160,77 Q126,80 120,104Z" fill="${hc}"/>`);
  else if (s <= 5) o.push(`<path d="M120,104 Q117,80 128,72 Q126,88 124,104Z M200,104 Q203,80 192,72 Q194,88 196,104Z" fill="${hc}"/><path d="M150,62 q4,-6 8,-2" stroke="${hc}" stroke-width="2" fill="none"/>`);
  else o.push(`<path d="M120,100 Q108,140 116,170 Q122,150 124,104Z M200,100 Q212,140 204,170 Q198,150 196,104Z" fill="${hc}"/>`);

  // Yeux, sourcils, nez
  o.push(`<circle cx="145" cy="108" r="3.5" fill="${C.ink}"/><circle cx="175" cy="108" r="3.5" fill="${C.ink}"/>`);
  o.push(`<path d="M137,${s >= 5 ? 96 : 98} q8,-4 16,0 M167,${s >= 5 ? 96 : 98} q8,-4 16,0" stroke="${s >= 5 ? hc : C.hair}" stroke-width="${s >= 5 ? 4 : 2.5}" fill="none" stroke-linecap="round"/>`);
  if (s >= 3) o.push(`<circle cx="145" cy="108" r="11" fill="none" stroke="#cbd5e1" stroke-width="2.5"/><circle cx="175" cy="108" r="11" fill="none" stroke="#cbd5e1" stroke-width="2.5"/><line x1="156" y1="107" x2="164" y2="107" stroke="#cbd5e1" stroke-width="2.5"/>`);
  o.push(`<path d="M160,112 Q166,124 157,126" stroke="${C.skinShade}" stroke-width="2.2" fill="none" stroke-linecap="round"/>`);

  // Barbe
  if (s === 0) o.push(`<path d="M147,136 Q160,145 173,136" stroke="${C.ink}" stroke-width="2.2" fill="none" stroke-linecap="round"/>`);
  if (s === 1) {
    o.push(`<path d="M147,136 Q160,143 173,136" stroke="${C.ink}" stroke-width="2.2" fill="none" stroke-linecap="round"/>`);
    for (let x = 126; x <= 194; x += 5) for (let y = 118; y <= 152; y += 5) {
      const dx = (x - 160) / 40, dy = (y - 108) / 46;
      if (dx * dx + dy * dy < 0.92 && (y > 128 || Math.abs(x - 160) > 22) && !(y < 142 && Math.abs(x - 160) < 14)) {
        o.push(`<circle cx="${x + ((y * 7) % 3) - 1}" cy="${y + ((x * 3) % 3) - 1}" r=".9" fill="${bc}" opacity=".7"/>`);
      }
    }
  }
  if (s >= 2) {
    const L = [0, 0, 14, 36, 66, 98, 150][s];
    const tipW = s >= 5 ? 10 : 24;
    o.push(`<path d="M121,106 C118,140 ${160 - tipW - 12},${150 + L} 160,${156 + L} C${160 + tipW + 12},${150 + L} 202,140 199,106 Q196,128 184,134 Q172,128 160,130 Q148,128 136,134 Q124,128 121,106Z" fill="${bc}"/>`);
    if (s >= 4) for (let i = 0; i < 5; i++) o.push(`<path d="M${142 + i * 9},${150 + i % 2 * 6} q${i % 2 ? 3 : -3},${L * 0.3} 0,${L * 0.6}" stroke="${C.ink}" stroke-opacity=".18" stroke-width="1.5" fill="none"/>`);
    o.push(`<path d="M150,141 Q160,145 170,141" stroke="${C.ink}" stroke-width="2" fill="none" stroke-linecap="round"/>`);
    o.push(`<path d="M140,134 Q150,124 160,131 Q170,124 180,134 Q170,140 160,135 Q150,140 140,134Z" fill="${bc}"/>`);
  }

  // Chapeau de mage
  if (s === 6) {
    o.push(`<path d="M120,74 L172,2 L200,74Z" fill="#5b21b6"/><ellipse cx="160" cy="74" rx="56" ry="10" fill="#6d28d9"/>`);
    o.push(sparkle(156, 40, 5, C.gold, 0.2) + sparkle(176, 56, 4, C.gold, 0.8) + sparkle(144, 62, 3.5, C.gold, 1.3));
  }

  // Mug
  if (s >= 2) o.push(`<rect x="232" y="196" width="26" height="30" rx="3" fill="${C.white}"/><path d="M258,202 q10,0 10,9 t-10,9" stroke="${C.white}" stroke-width="3" fill="none"/><text x="245" y="214" font-size="6" font-family="monospace" text-anchor="middle" fill="${C.ink}">sudo</text>${steam(240, 192, 18)}${steam(250, 192, 18, 0.8)}`);
  return o.join('');
}

// ── Le homelab ─────────────────────────────────────────

function pi(x: number, y: number, d = 0) {
  return `<rect x="${x}" y="${y}" width="34" height="20" rx="2" fill="#15803d"/><rect x="${x + 12}" y="${y + 6}" width="10" height="9" fill="${C.dark}"/>`
    + Array.from({ length: 8 }, (_, i) => `<rect x="${x + 3 + i * 3.6}" y="${y + 2}" width="2" height="2" fill="${C.gold}"/>`).join('')
    + led(x + 29, y + 15, C.red, d) + led(x + 29, y + 10, C.acc2, d + 0.3);
}

function rack(x: number, y: number, w: number, h: number, units: number, seed = 0) {
  const o = [`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="${C.dark}" stroke="#374151" stroke-width="2.5"/>`];
  const uh = (h - 10) / units;
  for (let i = 0; i < units; i++) {
    const uy = y + 5 + i * uh;
    const kind = (i + seed) % 4;
    o.push(`<rect x="${x + 5}" y="${uy + 1}" width="${w - 10}" height="${uh - 2}" rx="1" fill="${kind === 3 ? '#0f172a' : C.dark2}"/>`);
    if (kind === 3) {
      for (let p = 0; p < 6; p++) o.push(`<rect x="${x + 9 + p * ((w - 22) / 6)}" y="${uy + uh / 2 - 1.5}" width="4" height="3" fill="${[C.blue, C.gold, C.pink, C.acc2][p % 4]}"/>`);
    } else {
      o.push(led(x + w - 12, uy + uh / 2, C.acc2, (i * 0.37 + seed) % 1.6));
      o.push(led(x + w - 17, uy + uh / 2, i % 3 ? C.acc2 : C.gold, (i * 0.53 + seed) % 1.6));
      o.push(`<rect x="${x + 9}" y="${uy + uh / 2 - 1}" width="${(w - 30) * 0.5}" height="2" fill="#374151"/>`);
    }
  }
  return o.join('');
}

function homelab(s: number, uid: string) {
  const o: string[] = [];
  o.push(`<rect x="0" y="212" width="320" height="28" fill="#14211d"/>`);
  if (s <= 3) {
    o.push(shadow(160, 213, 110));
    o.push(`<rect x="50" y="172" width="220" height="8" rx="2" fill="${C.wood}"/><rect x="58" y="180" width="6" height="32" fill="${C.wood}"/><rect x="256" y="180" width="6" height="32" fill="${C.wood}"/>`);
  }
  const sw = (x: number, y: number) => `<rect x="${x}" y="${y}" width="60" height="16" rx="2" fill="${C.dark2}"/>`
    + Array.from({ length: 5 }, (_, i) => `<rect x="${x + 6 + i * 9}" y="${y + 5}" width="6" height="6" fill="${C.dark}"/>` + led(x + 9 + i * 9, y + 13, C.acc2, i * 0.3)).join('');
  if (s === 0) {
    o.push(pi(143, 152));
    o.push(`<path d="M177,166 Q200,170 196,188 Q192,206 214,212" stroke="${C.white}" stroke-width="2" fill="none" opacity=".6"/>`);
    o.push(`<text x="160" y="140" font-size="8" font-family="monospace" text-anchor="middle" fill="${C.acc2}">pi-hole</text>`);
  }
  if (s === 1) {
    o.push(pi(96, 152), sw(170, 156));
    o.push(`<path d="M130,162 Q150,150 176,160" stroke="${C.blue}" stroke-width="2" fill="none"/><path d="M200,172 Q210,196 236,212" stroke="${C.gold}" stroke-width="2" fill="none"/><path d="M220,172 Q250,190 260,212" stroke="${C.pink}" stroke-width="2" fill="none"/>`);
  }
  if (s === 2 || s === 3) {
    const bx = s === 2 ? 110 : 66;
    for (let i = 0; i < 4; i++) {
      o.push(`<line x1="${bx + 2}" y1="${168 - i * 18}" x2="${bx + 2}" y2="${152 - i * 18}" stroke="${C.grey}" stroke-width="1.5"/><line x1="${bx + 32}" y1="${168 - i * 18}" x2="${bx + 32}" y2="${152 - i * 18}" stroke="${C.grey}" stroke-width="1.5"/>`);
      o.push(pi(bx, 152 - i * 18, i * 0.3));
    }
    o.push(`<circle class="av-spin" style="transform-origin:${bx + 17}px ${88}px" cx="${bx + 17}" cy="88" r="9" fill="none" stroke="${C.grey}" stroke-width="2" stroke-dasharray="4 3"/>`);
    o.push(sw(s === 2 ? 170 : 200, 156));
  }
  if (s === 3) {
    for (let i = 0; i < 3; i++) {
      o.push(`<rect x="118" y="${154 - i * 20}" width="62" height="18" rx="4" fill="${C.dark2}" stroke="${C.slate}" stroke-width="1.5"/>`);
      o.push(led(170, 163 - i * 20, C.blue, i * 0.4));
    }
    o.push(`<text x="149" y="88" font-size="8" font-family="monospace" text-anchor="middle" fill="${C.acc2}">proxmox</text>`);
  }
  if (s === 4) {
    o.push(shadow(160, 213, 60));
    o.push(rack(112, 96, 96, 116, 8, 1));
    o.push(`<text x="160" y="86" font-size="8" font-family="monospace" text-anchor="middle" fill="${C.gold}">12U · 450 W</text>`);
  }
  if (s === 5) {
    o.push(shadow(160, 213, 70));
    o.push(rack(108, 24, 104, 188, 13, 2));
    o.push(`<rect x="114" y="186" width="92" height="20" rx="2" fill="#0f172a"/><rect x="120" y="191" width="26" height="10" fill="#052e16"/><text x="133" y="199" font-size="7" font-family="monospace" text-anchor="middle" fill="${C.acc2}">UPS</text>`);
    o.push(`<path d="M212,60 Q240,80 232,130 Q226,170 250,212" stroke="${C.blue}" stroke-width="2.5" fill="none"/><path d="M212,70 Q256,96 246,150 Q240,190 270,212" stroke="${C.gold}" stroke-width="2.5" fill="none"/>`);
  }
  if (s === 6) {
    o.push(`<defs><linearGradient id="${uid}-cold" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${C.blue}" stop-opacity="0"/><stop offset="1" stop-color="${C.blue}" stop-opacity=".35"/></linearGradient></defs>`);
    o.push(`<rect class="av-pulse" x="128" y="120" width="64" height="92" fill="url(#${uid}-cold)"/>`);
    for (let i = 0; i < 6; i++) o.push(`<line x1="${0 + i * 64}" y1="212" x2="${i * 64 - 20}" y2="240" stroke="#1f2e29" stroke-width="2"/>`);
    o.push(`<line x1="0" y1="226" x2="320" y2="226" stroke="#1f2e29" stroke-width="2"/>`);
    o.push(rack(40, 40, 86, 172, 12, 0), rack(194, 40, 86, 172, 12, 3));
    o.push(`<rect x="118" y="12" width="84" height="20" rx="3" fill="#052e16" stroke="${C.acc}" stroke-width="1.5"/><text x="160" y="26" font-size="9" font-family="monospace" text-anchor="middle" fill="${C.acc2}" font-weight="700">SLA 99,999 %</text>`);
  }
  return o.join('');
}

// ── La caféine ─────────────────────────────────────────

function cup(x: number, y: number, w: number, h: number, liquid = '#6b3f1d', color = C.white) {
  return `<ellipse cx="${x + w / 2}" cy="${y + h + 2}" rx="${w * 0.8}" ry="4" fill="${C.grey}"/>`
    + `<path d="M${x},${y} L${x + w},${y} L${x + w - 3},${y + h} Q${x + w / 2},${y + h + 3} ${x + 3},${y + h}Z" fill="${color}"/>`
    + `<path d="M${x + w - 1},${y + 4} q${w * 0.35},0 ${w * 0.35},${h * 0.35} t-${w * 0.35},${h * 0.35}" stroke="${color}" stroke-width="2.5" fill="none"/>`
    + `<ellipse cx="${x + w / 2}" cy="${y + 1.5}" rx="${w / 2 - 1}" ry="2.5" fill="${liquid}"/>`;
}

function cafe(s: number) {
  const o: string[] = [];
  o.push(`<rect x="0" y="212" width="320" height="28" fill="#14211d"/>`);
  o.push(shadow(160, 213, 120));
  o.push(`<rect x="40" y="186" width="240" height="8" rx="2" fill="${C.wood}"/><rect x="50" y="194" width="6" height="18" fill="${C.wood}"/><rect x="264" y="194" width="6" height="18" fill="${C.wood}"/>`);
  if (s === 0) {
    o.push(cup(140, 158, 40, 26, '#a3b18a'));
    o.push(`<path d="M160,159 Q164,140 172,138" stroke="${C.white}" stroke-width="1" fill="none"/><rect x="170" y="134" width="10" height="8" fill="${C.gold}"/>`);
    o.push(steam(156, 152, 18));
  }
  if (s === 1) o.push(cup(146, 166, 26, 18), steam(158, 160, 20));
  if (s === 2) o.push(cup(118, 166, 26, 18), cup(176, 166, 26, 18), steam(130, 160, 20), steam(188, 160, 20, 0.7));
  if (s === 3) {
    o.push(`<rect x="132" y="112" width="44" height="72" rx="4" fill="#cbd5e1" opacity=".35" stroke="${C.grey}" stroke-width="2.5"/><rect x="135" y="130" width="38" height="52" fill="#4a2c14"/><line x1="154" y1="96" x2="154" y2="130" stroke="${C.grey}" stroke-width="3"/><circle cx="154" cy="94" r="5" fill="${C.dark2}"/><rect x="128" y="112" width="52" height="5" rx="2" fill="${C.dark2}"/>`);
    o.push(cup(196, 166, 26, 18), steam(208, 160, 20));
  }
  if (s === 4) {
    o.push(`<rect x="96" y="84" width="40" height="100" rx="12" fill="${C.acc}"/><rect x="100" y="74" width="32" height="14" rx="4" fill="${C.dark2}"/><text x="116" y="140" font-size="9" font-family="monospace" text-anchor="middle" fill="${C.ink}" font-weight="700" transform="rotate(-90 116 140)">2 LITRES</text>`);
    o.push(cup(164, 140, 48, 44, '#4a2c14'), steam(178, 132, 26), steam(190, 132, 26, 0.6), steam(202, 132, 26, 1.2));
  }
  if (s === 5) {
    o.push(`<line x1="214" y1="26" x2="214" y2="186" stroke="${C.grey}" stroke-width="3"/><path d="M196,212 L214,200 L232,212" stroke="${C.grey}" stroke-width="3" fill="none"/><line x1="200" y1="30" x2="228" y2="30" stroke="${C.grey}" stroke-width="3"/>`);
    o.push(`<rect x="196" y="34" width="34" height="48" rx="8" fill="#4a2c14" stroke="${C.white}" stroke-width="2" opacity=".95"/><text x="213" y="62" font-size="7" font-family="monospace" text-anchor="middle" fill="${C.white}">CAFÉ</text>`);
    o.push(`<path class="av-flow" d="M213,82 Q212,130 170,140 Q120,150 110,170" stroke="#6b3f1d" stroke-width="3" fill="none" stroke-dasharray="6 5"/>`);
    o.push(cup(92, 166, 32, 18, '#4a2c14'));
    for (let i = 0; i < 5; i++) o.push(`<path d="M${140 + i * 2},${180 - i * 7} l18,0 l-2,6 l-14,0Z" fill="${C.white}" opacity="${0.9 - i * 0.1}"/>`);
  }
  if (s === 6) {
    o.push(`<rect x="100" y="78" width="110" height="106" rx="14" fill="${C.white}"/><path d="M210,96 q34,0 34,32 t-34,32" stroke="${C.white}" stroke-width="10" fill="none"/>`);
    o.push(`<ellipse cx="155" cy="82" rx="52" ry="7" fill="#4a2c14"/>`);
    o.push(`<rect x="124" y="112" width="24" height="12" rx="4" fill="${C.ink}"/><rect x="160" y="112" width="24" height="12" rx="4" fill="${C.ink}"/><line x1="148" y1="116" x2="160" y2="116" stroke="${C.ink}" stroke-width="3"/>`);
    o.push(`<path d="M134,144 Q154,162 174,144" stroke="${C.ink}" stroke-width="3" fill="none" stroke-linecap="round"/>`);
    o.push(steam(128, 70, 30), steam(150, 66, 34, 0.5), steam(172, 70, 30, 1), steam(192, 72, 26, 1.4));
    o.push(sparkle(70, 70, 7, C.gold, 0), sparkle(256, 60, 6, C.gold, 0.6), sparkle(60, 150, 5, C.gold, 1.1));
  }
  return o.join('');
}

export const THEMES: Theme[] = [
  {
    id: 'salle', name: 'La salle', tagline: 'Plus tu avances, plus t’es sec.', draw: gym,
    stages: [
      { name: 'Bras de câble RJ45', caption: 'Tu transpires déjà en tapant ls -la. On a tous commencé là.' },
      { name: 'Échauffement', caption: 'Les premiers chmod commencent à se voir. Continue tes séries.' },
      { name: 'Bandeau sur le front', caption: 'Tu fais tes séries de commandes tous les jours. Le terminal te respecte.' },
      { name: 'Ça pousse', caption: 'Tu soulèves des Dockerfiles multi-stage sans forcer. Haltères au sol.' },
      { name: 'Débardeur obligatoire', caption: 'Tu déploies sur Kubernetes à l’échauffement. Le shaker est rempli de YAML.' },
      { name: 'Bodybuildé du YAML', caption: 'Lunettes de soleil, même en salle serveur. Les pods s’alignent quand tu passes.' },
      { name: 'Gigachad du kubectl', caption: 'Les clusters s’auto-réparent quand tu entres dans la pièce.' },
    ],
  },
  {
    id: 'setup', name: 'Le setup', tagline: 'Du carton au setup de streamer.', draw: setup,
    stages: [
      { name: 'Le carton', caption: 'Un carton, un vieux portable et un tabouret. Mais beaucoup d’ambition.' },
      { name: 'Bureau en kit', caption: 'Un vrai bureau. Il te reste trois vis en trop, mais il tient.' },
      { name: 'Double écran', caption: 'Un deuxième écran : la productivité double (en théorie).' },
      { name: 'Clavier qui claque', caption: 'Deux écrans et un clavier mécanique. Tes voisins t’entendent déployer.' },
      { name: 'RGB activé', caption: 'Chaise gamer et LED partout : +15 % de performance, c’est scientifique.' },
      { name: 'Serveur sous le bureau', caption: 'Un serveur sous le bureau. Le chauffage de l’appart, c’est réglé.' },
      { name: 'Setup de streamer', caption: 'Écran incurvé, néon sudo et chat endormi. Le setup qu’on poste sur LinkedIn.' },
    ],
  },
  {
    id: 'barbe', name: 'La barbe', tagline: 'La barbe pousse avec l’expérience.', draw: (s) => beard(s),
    stages: [
      { name: 'Rasé de près', caption: 'Visage d’ange. N’a jamais vu de kernel panic.' },
      { name: 'Barbe de trois jours', caption: 'Premier incident en prod : on oublie de se raser.' },
      { name: 'Barbe de junior', caption: 'Tu sais quitter vim. Le café devient une dépendance.' },
      { name: 'Barbe d’admin', caption: 'On vient te voir quand « ça marchait hier ». Les lunettes, c’est l’écran.' },
      { name: 'Barbe de sysadmin', caption: 'Tu parles aux serveurs, et ils répondent. T-shirt root de rigueur.' },
      { name: 'Barbe grise', caption: 'Chaque poil gris est un incident résolu à 3 h du matin.' },
      { name: 'Mage Unix', caption: 'Ta barbe compile du C. Tu as écrit le runbook que tout le monde suit.' },
    ],
  },
  {
    id: 'homelab', name: 'Le homelab', tagline: 'Du Raspberry Pi au datacenter.', draw: homelab,
    stages: [
      { name: 'Un Raspberry Pi', caption: 'Un Pi qui fait tourner un Pi-hole. C’est un début.' },
      { name: 'Pi et switch', caption: 'Un switch 5 ports : tu as maintenant un réseau. Et des câbles partout.' },
      { name: 'Cluster de Pi', caption: 'Quatre Pi empilés avec un ventilo : ton premier cluster k3s.' },
      { name: 'Mini PC', caption: 'Trois mini PC : Proxmox est entré dans ta vie et n’en sortira plus.' },
      { name: 'Demi-baie', caption: 'Une baie 12U dans le placard. Ta facture d’électricité l’a remarqué.' },
      { name: 'Baie complète', caption: 'Onduleur, patch panel, VLAN partout : ta box internet a peur.' },
      { name: 'Datacenter maison', caption: 'Allée froide, SLA cinq neuf. Ton propriétaire n’est pas au courant.' },
    ],
  },
  {
    id: 'cafe', name: 'La caféine', tagline: 'Ta conso suit ta progression.', draw: (s) => cafe(s),
    stages: [
      { name: 'Tisane', caption: 'Camomille et sérénité. Profite, ça ne va pas durer.' },
      { name: 'Petit café', caption: 'Un espresso avant le premier lab. Tout va bien.' },
      { name: 'Double espresso', caption: 'Deux tasses. Tu commences à comprendre les astreintes.' },
      { name: 'La cafetière', caption: 'Une cafetière entière par journée de debug. Normal.' },
      { name: 'Le thermos', caption: 'Deux litres et un mug XXL. Ton pipeline tourne, toi aussi.' },
      { name: 'Perfusion', caption: 'Le café passe directement dans les veines. Gain de temps.' },
      { name: 'Tu es le café', caption: 'Tu ne dors plus. Uptime personnel : 100 %.' },
    ],
  },
];

export const themeById = (id: string) => THEMES.find((t) => t.id === id) ?? THEMES[0];

let n = 0;
export const svg = (theme: Theme, stage: number, cls = '') =>
  `<svg class="${cls}" viewBox="0 0 320 240" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${theme.name} — ${theme.stages[stage].name}">${theme.draw(stage, `av${n++}`)}</svg>`;
