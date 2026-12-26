#!/usr/bin/env node
// Renders every profile card twice (light and dark) into profile/cards/,
// then writes README.md. No framework: SVG strings, CSS keyframes, Node only.
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import subsetFont from 'subset-font';
import * as si from 'simple-icons';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const PROFILE = path.join(ROOT, 'profile');
const CARDS = path.join(PROFILE, 'cards');
const config = JSON.parse(await fs.readFile(path.join(PROFILE, 'config.json'), 'utf8'));
const PAL = config.colors;

const dataPath = path.join(PROFILE, 'data', 'github.json');
const data = existsSync(dataPath) ? JSON.parse(await fs.readFile(dataPath, 'utf8')) : null;
const live = Boolean(data);

// ---------------------------------------------------------------- sample data

const SAMPLE = {
  stats: { commits: 148, prs: 12, issues: 9, stars: 6, repos: 24 },
  languages: [
    { name: 'JavaScript', color: '#f1e05a', percent: 38 },
    { name: 'TypeScript', color: '#3178c6', percent: 24 },
    { name: 'Python', color: '#3572A5', percent: 18 },
    { name: 'HTML', color: '#e34c26', percent: 11 },
    { name: 'CSS', color: '#563d7c', percent: 9 },
  ],
  calendar: { total: 512, days: [] },
};

function sampleCalendar() {
  // A deterministic year of squares, so the sample cards look like a real graph.
  const days = [];
  const start = new Date(Date.UTC(2026, 0, 4));
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let i = 0; i < 371; i++) {
    const d = new Date(start.getTime() + i * 86400000);
    const r = rnd();
    const count = r > 0.62 ? Math.ceil(rnd() * 9) : r > 0.4 ? 1 : 0;
    days.push({ date: d.toISOString().slice(0, 10), count, weekday: d.getUTCDay() });
  }
  return days;
}

const stats = live ? data.stats : SAMPLE.stats;
const languages = live && data.languages?.length ? data.languages : SAMPLE.languages;
const calendarDays = live && data.calendar?.days?.length ? data.calendar.days : sampleCalendar();
const calendarTotal = live ? data.calendar.total : calendarDays.reduce((s, d) => s + d.count, 0);

// ---------------------------------------------------------------- helpers

const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function ctxFor(theme) {
  const used = new Set();
  const t = (s) => {
    for (const ch of String(s)) used.add(ch);
    return esc(String(s));
  };
  const ctx = { p: PAL[theme], theme, used, t, bold: false };
  return ctx;
}

function textEl(c, s, { x, y, size = 14, fill, weight, anchor, opacity, spacing }) {
  if (weight) c.bold = true;
  return `<text x="${x}" y="${y}" font-size="${size}" fill="${fill || c.p.text}"${
    weight ? ` font-weight="${weight}"` : ''
  }${anchor ? ` text-anchor="${anchor}"` : ''}${opacity ? ` opacity="${opacity}"` : ''}${
    spacing ? ` letter-spacing="${spacing}"` : ''
  }>${c.t(s)}</text>`;
}

function hash7(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0').slice(0, 7);
}

function wrap(text, maxChars) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = '';
  for (const w of words) {
    if (!line.length) line = w;
    else if ((line + ' ' + w).length <= maxChars) line += ' ' + w;
    else {
      lines.push(line);
      line = w;
    }
  }
  if (line) lines.push(line);
  return lines;
}

const fmt = (n) => Number(n).toLocaleString('en-US');

const FONT_FILES = {
  regular: path.join(PROFILE, 'assets/fonts/JetBrainsMono-Regular.ttf'),
  bold: path.join(PROFILE, 'assets/fonts/JetBrainsMono-Bold.ttf'),
};
const fontBuffers = {
  regular: await fs.readFile(FONT_FILES.regular),
  bold: await fs.readFile(FONT_FILES.bold),
};
const fontCache = new Map();

async function fontCss(chars, withBold) {
  const key = `${withBold ? 'b' : 'r'}|${chars}`;
  if (fontCache.has(key)) return fontCache.get(key);
  const out = [];
  for (const weight of withBold ? ['regular', 'bold'] : ['regular']) {
    const buf = await subsetFont(fontBuffers[weight], chars, { targetFormat: 'woff2' });
    out.push(
      `@font-face{font-family:'JBM';src:url(data:font/woff2;base64,${buf.toString(
        'base64'
      )}) format('woff2');font-weight:${weight === 'bold' ? 700 : 400};font-style:normal;font-display:block}`
    );
  }
  const css = out.join('');
  fontCache.set(key, css);
  return css;
}

const BASE_CSS = `
text{font-family:'JBM',ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.pop{animation:pop 12s cubic-bezier(.25,.9,.35,1) both infinite;transform-box:fill-box;transform-origin:50% 50%}
.drop{animation:drop 12s cubic-bezier(.25,.9,.35,1) both infinite;transform-box:fill-box;transform-origin:50% 100%}
.fade{animation:fade 12s ease both infinite}
.draw{stroke-dasharray:260;animation:draw 12s ease both infinite}
.sweep{animation:sweep 12s ease-in-out both infinite}
@keyframes pop{0%{opacity:0;transform:scale(.35)}5%{opacity:1;transform:scale(1)}78%{opacity:1;transform:scale(1)}85%{opacity:0;transform:scale(.35)}100%{opacity:0;transform:scale(.35)}}
@keyframes drop{0%{opacity:0;transform:translateY(-26px)}6%{opacity:1;transform:translateY(0)}78%{opacity:1;transform:translateY(0)}86%{opacity:0;transform:translateY(-26px)}100%{opacity:0;transform:translateY(-26px)}}
@keyframes fade{0%{opacity:0}6%{opacity:1}78%{opacity:1}86%{opacity:0}100%{opacity:0}}
@keyframes draw{0%{stroke-dashoffset:260}22%{stroke-dashoffset:0}78%{stroke-dashoffset:0}86%{stroke-dashoffset:260}100%{stroke-dashoffset:260}}
@keyframes sweep{0%{transform:translateX(-560px);opacity:0}10%{opacity:.9}36%{opacity:.9}44%{transform:translateX(880px);opacity:0}100%{transform:translateX(880px);opacity:0}}
@media (prefers-reduced-motion:reduce){.pop,.drop,.fade,.draw,.sweep{animation:none!important}.pop,.drop,.fade{opacity:1}.sweep{opacity:0}}
`;

async function svgCard({ w, h, c, body, label }) {
  const css = await fontCss([...c.used].join(''), c.bold);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(
    label
  )}">
<defs><style>${css}${BASE_CSS}</style></defs>
<rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="18" fill="${c.p.card}" stroke="${
    c.p.border
  }"/>
${body}
</svg>
`;
}

// ---------------------------------------------------------------- pixel font

const GLYPHS = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  J: ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  0: ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  2: ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  3: ['11111', '00010', '00100', '00010', '00001', '10001', '01110'],
  4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  5: ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  6: ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  9: ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
};

// ---------------------------------------------------------------- photo grid

const PHOTO = 48;
const photoShades = {
  light: ['#FBE3DF', '#F7C6BF', '#F0928A', '#E8615C', '#E1141A', '#A20C11', '#5E060A'],
  dark: ['#3A0D10', '#5A0D12', '#8A1218', '#B31419', '#E1141A', '#FF6A6E', '#FFC2C4'],
};

const photoCells = await (async () => {
  const { data: raw } = await sharp(path.join(PROFILE, config.avatar.file))
    .resize(PHOTO, PHOTO, { fit: 'cover' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const lum = [];
  for (let i = 0; i < raw.length; i += 3) {
    lum.push(0.299 * raw[i] + 0.587 * raw[i + 1] + 0.114 * raw[i + 2]);
  }
  // Stretch the tones across the photo's own range, so a face shot with a light
  // wall behind it still separates eyes, nose and mouth into distinct squares.
  const sorted = [...lum].sort((a, b) => a - b);
  const lo = sorted[Math.floor(sorted.length * 0.02)];
  const hi = sorted[Math.floor(sorted.length * 0.98)];

  const cells = [];
  for (let y = 0; y < PHOTO; y++) {
    for (let x = 0; x < PHOTO; x++) {
      const p = y * PHOTO + x;
      const r = raw[p * 3];
      const g = raw[p * 3 + 1];
      const b = raw[p * 3 + 2];
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const sat = max ? (max - min) / max : 0;
      const empty = lum[p] > 168 && sat < 0.2;
      const v = Math.min(1, Math.max(0, (lum[p] - lo) / Math.max(hi - lo, 1e-6)));
      const d = 6 - Math.min(6, Math.floor(v * 7));
      cells.push({ x, y, empty, d });
    }
  }
  return cells;
})();

// ---------------------------------------------------------------- cards

async function headerCard(theme) {
  const c = ctxFor(theme);
  const p = c.p;
  const W = 1280;
  const H = 420;
  let out = '';

  // photo as a 40x40 grid
  const CELL = 7.2;
  const GAP = 0.8;
  const PX = 40;
  const PY = 18;
  for (let i = 0; i < photoCells.length; i++) {
    const cell = photoCells[i];
    const x = PX + cell.x * (CELL + GAP);
    const y = PY + cell.y * (CELL + GAP);
    const fill = cell.empty ? p.empty : photoShades[theme][cell.d];
    const delay = (i * (2 / photoCells.length)).toFixed(3);
    out += `<rect class="pop" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${CELL}" height="${CELL}" rx="1.3" fill="${fill}" style="animation-delay:${delay}s"/>`;
  }

  // name in a 5x7 pixel font on a grid of squares
  const NAME_X = 440;
  const CELL_N = 10;
  const GAP_N = 0.6;
  const lineY = [128, 226];
  const clipTop = 104;
  const clipHeight = 196;
  let seed = 21;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

  const lit = [];
  const dim = [];
  config.nameLines.forEach((line, li) => {
    const cols = line.length * 6 - 1;
    const y0 = lineY[li];
    for (let row = 0; row < 7; row++) {
      for (let col = 0; col < cols; col++) {
        const x = NAME_X + col * (CELL_N + GAP_N);
        const y = y0 + row * (CELL_N + GAP_N);
        const shade = rnd() > 0.72 ? p.squares[1] : p.squares[0];
        dim.push(
          `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${CELL_N}" height="${CELL_N}" rx="1.8" fill="${shade}"/>`
        );
      }
    }
    for (let ci = 0; ci < line.length; ci++) {
      const glyph = GLYPHS[line[ci]] || GLYPHS[' '];
      for (let row = 0; row < 7; row++) {
        for (let col = 0; col < 5; col++) {
          if (glyph[row][col] !== '1') continue;
          const gridCol = ci * 6 + col;
          const x = NAME_X + gridCol * (CELL_N + GAP_N);
          const y = y0 + row * (CELL_N + GAP_N);
          const delay = (0.2 + (gridCol / cols) * 1.5).toFixed(2);
          lit.push(
            `<rect class="pop" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${CELL_N}" height="${CELL_N}" rx="1.8" fill="${p.accent}" style="animation-delay:${delay}s"/>`
          );
        }
      }
    }
  });

  out += `<g>${dim.join('')}</g>`;
  out += `<g>${lit.join('')}</g>`;
  out += `<g clip-path="url(#nameclip)"><rect class="sweep" x="-260" y="${clipTop}" width="520" height="${clipHeight}" fill="url(#sweepgrad)"/></g>`;

  out += textEl(c, config.role, { x: NAME_X, y: 350, size: 15, fill: p.text, opacity: 0.9 });
  // a small accent square as a bullet before the location
  out += `<rect x="${NAME_X - 22}" y="368" width="10" height="10" rx="2" fill="${p.accent}"/>`;
  out += textEl(c, config.location, { x: NAME_X, y: 378, size: 15, fill: p.muted });

  const body = `<defs>
<linearGradient id="sweepgrad" x1="0" y1="0" x2="1" y2="0">
<stop offset="0" stop-color="#ffffff" stop-opacity="0"/><stop offset="0.5" stop-color="#ffffff" stop-opacity="0.55"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
</linearGradient>
<clipPath id="nameclip"><rect x="${NAME_X - 8}" y="${clipTop}" width="780" height="${clipHeight}"/></clipPath>
</defs>${out}`;

  return svgCard({ w: W, h: H, c, body, label: `${config.name}, ${config.role}` });
}

async function aboutCard(theme) {
  const c = ctxFor(theme);
  const p = c.p;
  const W = 1280;
  const H = 300;
  const x0 = 40;
  const lineX = 74;
  const firstY = 112;
  const step = 44;
  const commits = config.about;
  let out = '';

  out += textEl(c, 'git log --graph', { x: x0, y: 58, size: 15, fill: p.muted });

  const lastY = firstY + (commits.length - 1) * step;
  out += `<line class="draw" x1="${lineX}" y1="${firstY}" x2="${lineX}" y2="${lastY}" stroke="${
    p.border
  }" stroke-width="2"/>`;

  commits.forEach((commit, i) => {
    const y = firstY + i * step;
    const delay = (0.1 + i * 0.14).toFixed(2);
    const isHead = i === 0;
    out += `<g class="fade" style="animation-delay:${delay}s">`;
    out += `<circle cx="${lineX}" cy="${y - 5}" r="${isHead ? 6 : 4.5}" fill="${
      isHead ? p.accent : p.muted
    }"/>`;
    out += textEl(c, hash7(commit.message), { x: 104, y, size: 14, fill: p.accent, opacity: 0.85 });
    out += textEl(c, commit.message, { x: 200, y, size: 16, fill: p.text });
    if (isHead) {
      out += textEl(c, '(HEAD -> main)', { x: 200 + commit.message.length * 9.6 + 14, y, size: 14, fill: p.accent });
    }
    out += textEl(c, commit.date, { x: W - 40, y, size: 14, fill: p.muted, anchor: 'end' });
    out += `</g>`;
  });

  return svgCard({ w: W, h: H, c, body: out, label: 'About me, as a git log' });
}

// simple-icons dropped the LinkedIn mark (trademark), so it is drawn here.
const CUSTOM_ICONS = {
  linkedin:
    'M20.45 20.45h-3.55v-5.57c0-1.33-.02-3.04-1.85-3.04-1.85 0-2.14 1.45-2.14 2.94v5.67H9.35V9h3.41v1.56h.05c.47-.9 1.63-1.85 3.36-1.85 3.6 0 4.27 2.37 4.27 5.45v6.29zM5.34 7.43a2.06 2.06 0 1 1 0-4.12 2.06 2.06 0 0 1 0 4.12zM7.12 20.45H3.55V9h3.57v11.45zM22.22 0H1.77C.79 0 0 .77 0 1.72v20.56C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.72V1.72C24 .77 23.2 0 22.22 0z',
  link: 'M10 13a5 5 0 0 0 7.07 0l1.42-1.42a5 5 0 0 0-7.07-7.07L10.3 5.63M14 11a5 5 0 0 0-7.07 0L5.5 12.42a5 5 0 0 0 7.07 7.07l1.13-1.12',
};

const STACK_NAMES = {
  python: 'Python', javascript: 'JavaScript', typescript: 'TypeScript', react: 'React',
  nextdotjs: 'Next.js', nodedotjs: 'Node.js', flask: 'Flask', postgresql: 'PostgreSQL',
  mysql: 'MySQL', prisma: 'Prisma', android: 'Android', flutter: 'Flutter',
  html5: 'HTML5', css: 'CSS', php: 'PHP', git: 'Git',
};

function iconPath(slug) {
  const key = 'si' + slug.charAt(0).toUpperCase() + slug.slice(1);
  return si[key]?.path || CUSTOM_ICONS[slug] || null;
}

async function stackCard(theme) {
  const c = ctxFor(theme);
  const p = c.p;
  const W = 1280;
  const H = 340;
  const tools = config.stack;
  const perRow = 8;
  const tileW = 139;
  const tileH = 108;
  const gapX = 12;
  const gapY = 14;
  const startX = 40;
  const startY = 82;
  let out = '';

  out += textEl(c, 'stack', { x: 40, y: 58, size: 15, fill: p.muted });

  tools.forEach((slug, i) => {
    const row = Math.floor(i / perRow);
    const col = i % perRow;
    const x = startX + col * (tileW + gapX);
    const y = startY + row * (tileH + gapY);
    const delay = (0.1 + i * 0.07).toFixed(2);
    const icon = iconPath(slug);
    out += `<g class="pop" style="animation-delay:${delay}s">`;
    out += `<rect x="${x}" y="${y}" width="${tileW}" height="${tileH}" rx="14" fill="none" stroke="${p.border}"/>`;
    if (icon) {
      out += `<g transform="translate(${x + (tileW - 34) / 2},${y + 20}) scale(${34 / 24})"><path d="${icon}" fill="${
        p.text
      }"/></g>`;
    } else {
      out += `<rect x="${x + (tileW - 34) / 2}" y="${y + 20}" width="34" height="34" rx="6" fill="none" stroke="${
        p.text
      }" stroke-width="2"/>`;
    }
    const name = STACK_NAMES[slug] || slug;
    out += textEl(c, name, { x: x + tileW / 2, y: y + tileH - 18, size: 12, fill: p.muted, anchor: 'middle' });
    out += `</g>`;
  });

  return svgCard({ w: W, h: H, c, body: out, label: 'Stack' });
}

async function statsCard(theme) {
  const c = ctxFor(theme);
  const p = c.p;
  const W = 630;
  const H = 300;
  const values = [
    { label: 'commits', value: stats.commits },
    { label: 'PRs', value: stats.prs },
    { label: 'issues', value: stats.issues },
    { label: 'stars', value: stats.stars },
    { label: 'repos', value: stats.repos },
  ];
  const maxV = Math.max(...values.map((v) => v.value), 1);
  const blockH = 12;
  const blockGap = 3;
  const bottom = 244;
  const towerW = 42;
  let out = '';

  out += textEl(c, 'stats', { x: 40, y: 56, size: 15, fill: p.muted });
  if (!live) {
    out += `<g><rect x="${W - 138}" y="38" width="98" height="24" rx="12" fill="none" stroke="${p.border}"/>${textEl(
      c,
      'Sample data',
      { x: W - 89, y: 54, size: 11, fill: p.muted, anchor: 'middle' }
    )}</g>`;
  }

  values.forEach((item, i) => {
    const cx = 40 + towerW / 2 + i * 110 + 12;
    const ratio = Math.log10(item.value + 1) / Math.log10(maxV + 1);
    const blocks = Math.max(item.value > 0 ? 1 : 0, Math.round(ratio * 10));
    if (blocks === 0) {
      out += `<rect x="${cx - towerW / 2}" y="${bottom - blockH}" width="${towerW}" height="${blockH}" rx="3" fill="${p.empty}" opacity="0.9"/>`;
    }
    for (let b = 0; b < blocks; b++) {
      const y = bottom - (b + 1) * (blockH + blockGap) + blockGap;
      const shade = p.squares[Math.min(p.squares.length - 1, 1 + Math.floor((b / 10) * 3))];
      const delay = (0.1 + b * 0.07 + i * 0.05).toFixed(2);
      out += `<rect class="drop" x="${cx - towerW / 2}" y="${y}" width="${towerW}" height="${blockH}" rx="3" fill="${shade}" style="animation-delay:${delay}s"/>`;
    }
    const topY = bottom - Math.max(blocks, 1) * (blockH + blockGap) - 12;
    out += `<text class="fade" x="${cx}" y="${topY}" font-size="20" font-weight="700" fill="${
      p.text
    }" text-anchor="middle" style="animation-delay:${(0.7 + i * 0.08).toFixed(2)}s">${c.t(fmt(item.value))}</text>`;
    out += textEl(c, item.label, { x: cx, y: 272, size: 12, fill: p.muted, anchor: 'middle' });
  });

  return svgCard({ w: W, h: H, c, body: out, label: 'GitHub stats' });
}

async function languagesCard(theme) {
  const c = ctxFor(theme);
  const p = c.p;
  const W = 630;
  const H = 300;
  const cell = 38;
  const gap = 4;
  const gx = 34;
  const gy = 84;
  let out = '';

  out += textEl(c, 'languages', { x: 40, y: 56, size: 15, fill: p.muted });
  if (!live) {
    out += `<g><rect x="${W - 138}" y="38" width="98" height="24" rx="12" fill="none" stroke="${p.border}"/>${textEl(
      c,
      'Sample data',
      { x: W - 89, y: 54, size: 11, fill: p.muted, anchor: 'middle' }
    )}</g>`;
  }

  // 100 squares, each one 1% of the code
  const squares = [];
  let left = 100;
  languages.forEach((lang, i) => {
    let n = i === languages.length - 1 ? left : Math.round(lang.percent);
    n = Math.max(0, Math.min(left, n));
    left -= n;
    for (let k = 0; k < n; k++) squares.push(lang);
  });
  while (squares.length < 100) squares.push(null);

  for (let i = 0; i < 100; i++) {
    const col = i % 10;
    const row = Math.floor(i / 10);
    const x = gx + col * (cell + gap);
    const y = gy + row * (cell + gap);
    const lang = squares[i];
    const fill = lang ? lang.color : p.empty;
    const delay = (0.1 + i * 0.012).toFixed(3);
    out += `<rect class="pop" x="${x}" y="${y}" width="${cell}" height="${cell}" rx="6" fill="${fill}" style="animation-delay:${delay}s"/>`;
  }

  // legend
  const legend = languages.slice(0, 4);
  legend.forEach((lang, i) => {
    const y = 104 + i * 32;
    out += `<rect x="482" y="${y - 10}" width="11" height="11" rx="3" fill="${lang.color}"/>`;
    out += textEl(c, lang.name, { x: 500, y, size: 11, fill: p.text });
    out += textEl(c, `${Math.round(lang.percent)}%`, { x: W - 36, y, size: 11, fill: p.muted, anchor: 'end' });
  });

  return svgCard({ w: W, h: H, c, body: out, label: 'Languages by share of code' });
}

function computeStreaks(days) {
  let longest = 0;
  let longestStart = null;
  let longestEnd = null;
  let longestDays = [];
  let run = 0;
  let runStart = null;
  days.forEach((day, i) => {
    if (day.count > 0) {
      if (run === 0) runStart = day.date;
      run += 1;
      if (run > longest) {
        longest = run;
        longestStart = runStart;
        longestEnd = day.date;
        longestDays = days.slice(i - run + 1, i + 1).map((d) => d.date);
      }
    } else {
      run = 0;
      runStart = null;
    }
  });

  let i = days.length - 1;
  if (days[i] && days[i].count === 0) i -= 1;
  let current = 0;
  let currentStart = null;
  let currentEnd = null;
  if (i >= 0) currentEnd = days[i].date;
  while (i >= 0 && days[i].count > 0) {
    current += 1;
    currentStart = days[i].date;
    i -= 1;
  }
  return { longest, longestStart, longestEnd, longestDays, current, currentStart, currentEnd };
}

async function streakCard(theme) {
  const c = ctxFor(theme);
  const p = c.p;
  const W = 1280;
  const H = 300;
  const cell = 9;
  const gap = 2;
  const gx = 40;
  const gy = 92;
  const streaks = computeStreaks(calendarDays);
  let out = '';

  out += textEl(c, 'contributions, last 12 months', { x: 40, y: 56, size: 15, fill: p.muted });
  if (!live) {
    out += `<g><rect x="${W - 138}" y="38" width="98" height="24" rx="12" fill="none" stroke="${p.border}"/>${textEl(
      c,
      'Sample data',
      { x: W - 89, y: 54, size: 11, fill: p.muted, anchor: 'middle' }
    )}</g>`;
  }

  const maxCount = Math.max(...calendarDays.map((d) => d.count), 1);
  calendarDays.forEach((day, i) => {
    const week = Math.floor(i / 7);
    const row = day.weekday;
    const x = gx + week * (cell + gap);
    const y = gy + row * (cell + gap);
    let fill = p.empty;
    if (day.count > 0) {
      const level = Math.min(p.squares.length - 1, 1 + Math.floor((day.count / maxCount) * (p.squares.length - 2)));
      fill = p.squares[level];
    }
    out += `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="2" fill="${fill}"/>`;
  });

  // longest streak lights up one day at a time
  streaks.longestDays.forEach((date, i) => {
    const idx = calendarDays.findIndex((d) => d.date === date);
    if (idx < 0) return;
    const week = Math.floor(idx / 7);
    const row = calendarDays[idx].weekday;
    const x = gx + week * (cell + gap);
    const y = gy + row * (cell + gap);
    const delay = (0.3 + i * 0.05).toFixed(2);
    out += `<rect class="pop" x="${x - 1}" y="${y - 1}" width="${cell + 2}" height="${cell + 2}" rx="2.5" fill="none" stroke="${p.accent}" stroke-width="1.6" style="animation-delay:${delay}s"/>`;
  });

  // stats beside the graph
  const sx = 700;
  const rows = [
    { label: 'total contributions', value: fmt(calendarTotal), note: '' },
    { label: 'current streak', value: `${streaks.current} days`, note: streaks.currentStart ? `${streaks.currentStart} → ${streaks.currentEnd}` : '' },
    { label: 'longest streak', value: `${streaks.longest} days`, note: streaks.longestStart ? `${streaks.longestStart} → ${streaks.longestEnd}` : '' },
  ];
  rows.forEach((row, i) => {
    const y = 120 + i * 62;
    out += textEl(c, row.label, { x: sx, y, size: 13, fill: p.muted });
    out += textEl(c, row.value, { x: sx, y: y + 28, size: 24, fill: p.text, weight: 700 });
    if (row.note) out += textEl(c, row.note, { x: sx + 210, y: y + 27, size: 12, fill: p.muted });
  });

  return svgCard({ w: W, h: H, c, body: out, label: 'Contribution streak' });
}

async function projectsHeadingCard(theme) {
  const c = ctxFor(theme);
  const p = c.p;
  const W = 1280;
  const H = 92;
  let out = '';
  out += textEl(c, 'projects', { x: 40, y: 40, size: 15, fill: p.muted });
  out += textEl(c, 'things I build and run', { x: 40, y: 70, size: 18, fill: p.text, weight: 700 });
  return svgCard({ w: W, h: H, c, body: out, label: 'Projects' });
}

async function projectCard(theme, project, index) {
  const c = ctxFor(theme);
  const p = c.p;
  const W = 630;
  const H = 184;
  let out = '';

  out += textEl(c, project.name, { x: 40, y: 58, size: 21, fill: p.text, weight: 700 });
  const lines = wrap(project.description, 74).slice(0, 2);
  lines.forEach((line, i) => {
    out += textEl(c, line, { x: 40, y: 88 + i * 21, size: 13, fill: p.muted });
  });

  out += `<circle cx="46" cy="150" r="5" fill="${project.color}"/>`;
  out += textEl(c, project.language, { x: 60, y: 155, size: 12, fill: p.muted });

  let tagX = 170;
  project.tags.forEach((tag) => {
    const w = tag.length * 7.6 + 20;
    out += `<rect x="${tagX}" y="138" width="${w}" height="22" rx="11" fill="none" stroke="${p.border}"/>`;
    out += textEl(c, tag, { x: tagX + w / 2, y: 153, size: 11, fill: p.muted, anchor: 'middle' });
    tagX += w + 8;
  });

  out += textEl(c, '→', { x: W - 40, y: 155, size: 16, fill: p.accent, anchor: 'end' });

  return svgCard({ w: W, h: H, c, body: out, label: `${project.name}: ${project.description}` });
}

async function linksCard(theme) {
  const c = ctxFor(theme);
  const p = c.p;
  const W = 1280;
  const H = 120;
  const btnW = 285;
  const gap = 20;
  let out = '';

  config.links.forEach((link, i) => {
    const x = 40 + i * (btnW + gap);
    const y = 24;
    const icon = iconPath(link.icon) || iconPath('link');
    const delay = (0.1 + i * 0.12).toFixed(2);
    out += `<g class="fade" style="animation-delay:${delay}s">`;
    out += `<rect x="${x}" y="${y}" width="${btnW}" height="72" rx="16" fill="none" stroke="${p.border}"/>`;
    if (icon) {
      out += `<g transform="translate(${x + 22},${y + 22}) scale(${26 / 24})"><path d="${icon}" fill="${p.text}"/></g>`;
    }
    out += textEl(c, link.label, { x: x + 62, y: y + 32, size: 14, fill: p.text, weight: 700 });
    out += textEl(c, link.handle, { x: x + 62, y: y + 52, size: 11, fill: p.muted });
    out += `</g>`;
  });

  return svgCard({ w: W, h: H, c, body: out, label: 'Links' });
}

async function footerCard(theme) {
  const c = ctxFor(theme);
  const p = c.p;
  const W = 1280;
  const H = 120;
  let out = '';

  out += textEl(c, 'git push origin main', { x: 40, y: 44, size: 15, fill: p.text });

  const squares = 26;
  const cell = 22;
  const gap = 4;
  const barY = 62;
  for (let i = 0; i < squares; i++) {
    const x = 40 + i * (cell + gap);
    const delay = (0.1 + i * 0.09).toFixed(2);
    out += `<rect class="pop" x="${x}" y="${barY}" width="${cell}" height="${cell}" rx="4" fill="${p.squares[3]}" style="animation-delay:${delay}s"/>`;
  }
  out += `<text class="fade" x="${W - 40}" y="80" font-size="14" fill="${p.muted}" text-anchor="end" style="animation-delay:2.6s">${c.t(
    'Everything up-to-date'
  )}</text>`;

  return svgCard({ w: W, h: H, c, body: out, label: 'Footer' });
}

// ---------------------------------------------------------------- build

await fs.mkdir(CARDS, { recursive: true });

const cards = [];
const add = (name, builder) => cards.push({ name, builder });

add('header', headerCard);
add('about', aboutCard);
add('stack', stackCard);
add('stats', statsCard);
add('languages', languagesCard);
add('streak', streakCard);
add('projects-heading', projectsHeadingCard);
config.projects.forEach((project, i) => {
  add(`project-${i + 1}`, (theme) => projectCard(theme, project, i));
});
add('footer', footerCard);

const written = [];
for (const { name, builder } of cards) {
  for (const theme of ['light', 'dark']) {
    const svg = await builder(theme);
    const file = path.join(CARDS, `${name}-${theme}.svg`);
    await fs.writeFile(file, svg);
    written.push({ name, theme, bytes: Buffer.byteLength(svg) });
  }
}

// One line, no whitespace inside <picture>: stray text nodes there get the link
// underline drawn as a small dash under the card.
function picture(name, alt, width) {
  return `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg"><source media="(prefers-color-scheme: light)" srcset="profile/cards/${name}-light.svg"><img alt="${esc(alt)}" src="profile/cards/${name}-light.svg" width="${width}"></picture>`;
}

const readme = [];

readme.push(`<p align="center">
${picture('header', `${config.name} - ${config.role}`, '100%')}
</p>`);

readme.push(`<p align="center">
${picture('about', 'About me, newest first, as a git log', '100%')}
</p>`);

readme.push(`<p align="center">
${picture('stack', 'Tools I work with', '100%')}
</p>`);

readme.push(`<p align="center">
${picture('stats', 'Commits, pull requests, issues, stars and repos', '49%')} ${picture(
  'languages',
  'Languages by share of code',
  '49%'
)}
</p>`);

readme.push(`<p align="center">
${picture('streak', 'Contribution calendar and streaks', '100%')}
</p>`);

readme.push(`<p align="center">
${picture('projects-heading', 'Projects', '100%')}
</p>`);

for (let i = 0; i < config.projects.length; i += 2) {
  const left = config.projects[i];
  const right = config.projects[i + 1];
  const parts = [
    `<a href="${left.url}">${picture(`project-${i + 1}`, `${left.name}: ${left.description}`, '49%')}</a>`,
  ];
  if (right) {
    parts.push(
      `<a href="${right.url}">${picture(`project-${i + 2}`, `${right.name}: ${right.description}`, '49%')}</a>`
    );
  }
  readme.push(`<p align="center">
${parts.join(' ')}
</p>`);
}

readme.push(`<p align="center">
${config.links
  .map((link) => `<a href="${link.url}">${picture(`links-${link.label.toLowerCase()}`, link.label, '23%')}</a>`)
  .join(' ')}
</p>`);

readme.push(`<p align="center">
${picture('footer', 'git push origin main', '100%')}
</p>`);

// Links need their own card each, since an SVG cannot hold a link.
for (const [i, link] of config.links.entries()) {
  const svgLight = await linksCardSingle('light', link, i);
  const svgDark = await linksCardSingle('dark', link, i);
  await fs.writeFile(path.join(CARDS, `links-${link.label.toLowerCase()}-light.svg`), svgLight);
  await fs.writeFile(path.join(CARDS, `links-${link.label.toLowerCase()}-dark.svg`), svgDark);
}

async function linksCardSingle(theme, link, i) {
  const c = ctxFor(theme);
  const p = c.p;
  const W = 285;
  const H = 76;
  const icon = iconPath(link.icon);
  let out = '';
  out += `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="16" fill="none" stroke="${p.border}"/>`;
  if (icon) {
    out += `<g transform="translate(22,24) scale(${26 / 24})"><path d="${icon}" fill="${p.text}"/></g>`;
  }
  out += textEl(c, link.label, { x: 62, y: 32, size: 14, fill: p.text, weight: 700 });
  out += textEl(c, link.handle, { x: 62, y: 52, size: 11, fill: p.muted });
  return svgCard({ w: W, h: H, c, body: out, label: link.label });
}

await fs.writeFile(path.join(ROOT, 'README.md'), readme.join('\n\n') + '\n');

// ---------------------------------------------------------------- preview page

const layout = [
  { items: ['header'] },
  { items: ['about'] },
  { items: ['stack'] },
  { items: ['stats', 'languages'], pair: true },
  { items: ['streak'] },
  { items: ['projects-heading'] },
];
for (let i = 0; i < config.projects.length; i += 2) {
  const row = [`project-${i + 1}`];
  if (config.projects[i + 1]) row.push(`project-${i + 2}`);
  layout.push({ items: row, pair: true });
}
layout.push({ items: config.links.map((l) => `links-${l.label.toLowerCase()}`), quad: true });
layout.push({ items: ['footer'] });

function previewColumn(theme) {
  return layout
    .map((row) => {
      const imgs = row.items
        .map((name) => `<img alt="${name}" src="cards/${name}-${theme}.svg">`)
        .join('');
      if (row.pair) return `<div class="pair">${imgs}</div>`;
      if (row.quad) return `<div class="quad">${imgs}</div>`;
      return imgs;
    })
    .join('\n');
}

const previewHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Profile cards: light and dark</title>
<style>
  body { margin: 0; background: #d8d8d8; font: 13px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
  .wrap { display: flex; gap: 24px; padding: 24px; justify-content: center; flex-wrap: wrap; }
  .col { width: 1000px; box-sizing: border-box; padding: 24px; border-radius: 12px; }
  .col.light { background: #ffffff; }
  .col.dark { background: #0d1117; }
  h2 { font-size: 12px; text-transform: uppercase; letter-spacing: .12em; opacity: .55; margin: 0 0 16px; }
  .col.light h2 { color: #111; } .col.dark h2 { color: #e6edf3; }
  img { width: 100%; display: block; margin-bottom: 14px; }
  .pair { display: flex; gap: 2%; } .pair img { width: 49%; }
  .quad { display: flex; gap: 2.6%; } .quad img { width: 23%; }
</style>
</head>
<body>
<div class="wrap">
  <div class="col light"><h2>Light</h2>
${previewColumn('light')}
  </div>
  <div class="col dark"><h2>Dark</h2>
${previewColumn('dark')}
  </div>
</div>
</body>
</html>
`;
await fs.writeFile(path.join(PROFILE, 'preview.html'), previewHtml);

const total = written.reduce((sum, f) => sum + f.bytes, 0);
console.log(`Rendered ${written.length} SVGs (${(total / 1024).toFixed(0)} KB) into profile/cards/ and wrote README.md.`);
console.log(`Data: ${live ? `live, fetched ${data.fetchedAt}` : 'sample'}`);
