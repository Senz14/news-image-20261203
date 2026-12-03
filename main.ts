// news-image-20261203 — "The World": one image summing up Thursday 3 December 2026.
// Node 22+, standard library only. No network, no randomness, no external files:
// the program draws the whole front page itself (masthead, headlines, illustrations)
// and writes it to $MAKEFUN_OUTPUT_DIR/entry.png (default /output). Deterministic:
// the same bytes on every run.
//
// Stories (verified 3 Dec 2026, Reuters / AP / BBC / Al Jazeera / NYT):
//  - Strait of Hormuz: oil tanker explodes and catches fire after hitting a sea
//    mine while leaving the strait by a southern route the IRGC calls unauthorised.
//  - Ukraine: Russian strikes kill at least 25 across Ukraine; German embassy in
//    Kyiv damaged; Kharkiv bus station hit, six dead.
//  - Washington: the Senate unanimously passes the Epstein Files Transparency
//    Act II, a day after the House voted 419-4; the bill goes to President Trump.
//  - Nvidia: Jensen Huang faces a Senate hearing on chips reaching China; his
//    top lawyer's testimony is said to contradict him.
//  - Also: Eisenkot's bid to oust Netanyahu back on track; four hurt in Riyadh
//    by Houthi missile debris; Canada takes its export-permit system offline
//    after an AI-driven cyberattack; Nobel Peace Prize committee chief removed.

import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const WIDTH = 1024;
export const HEIGHT = 1024;

// ---------------------------------------------------------------- palette ---
type RGB = [number, number, number];
const PAPER: RGB = [246, 241, 229];
const PAPER_DIM: RGB = [238, 231, 214];
const INK: RGB = [20, 20, 20];
const NAVY: RGB = [13, 27, 46];
const NAVY2: RGB = [24, 43, 71];
const RED: RGB = [179, 32, 44];
const GOLD: RGB = [201, 162, 39];
const CREAM: RGB = [246, 241, 229];
const GREY: RGB = [90, 90, 86];
const WHITE: RGB = [255, 255, 255];

// ------------------------------------------------------------- PNG encode ---
const CRC_TABLE: Uint32Array = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

/** Encode raw RGB scanlines as a PNG (colour type 2, 8 bit). Up filter on rows. */
export function encodePNG(width: number, height: number, rgb: Uint8Array): Uint8Array {
  const raw = new Uint8Array(height * (1 + width * 3));
  for (let y = 0; y < height; y++) {
    const rowStart = y * (1 + width * 3);
    raw[rowStart] = y === 0 ? 0 : 2; // filter: none on first row, Up afterwards
    for (let x = 0; x < width * 3; x++) {
      const v = rgb[y * width * 3 + x]!;
      raw[rowStart + 1 + x] = y === 0 ? v : (v - rgb[(y - 1) * width * 3 + x]!) & 0xff;
    }
  }
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, width);
  dv.setUint32(4, height);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type RGB
  const idat = deflateSync(raw, { level: 9 });
  const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const parts = [sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', new Uint8Array(0))];
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

// ----------------------------------------------------------------- canvas ---
export class Canvas {
  readonly w: number;
  readonly h: number;
  readonly buf: Uint8Array;
  constructor(w: number, h: number, bg: RGB) {
    this.w = w; this.h = h;
    this.buf = new Uint8Array(w * h * 3);
    this.fillRect(0, 0, w, h, bg);
  }
  px(x: number, y: number, c: RGB): void {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 3;
    this.buf[i] = c[0]; this.buf[i + 1] = c[1]; this.buf[i + 2] = c[2];
  }
  fillRect(x: number, y: number, w: number, h: number, c: RGB): void {
    const x0 = Math.max(0, x), y0 = Math.max(0, y);
    const x1 = Math.min(this.w, x + w), y1 = Math.min(this.h, y + h);
    for (let yy = y0; yy < y1; yy++) {
      for (let xx = x0; xx < x1; xx++) this.px(xx, yy, c);
    }
  }
  hline(x0: number, x1: number, y: number, c: RGB): void {
    for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) this.px(x, y, c);
  }
  vline(x: number, y0: number, y1: number, c: RGB): void {
    for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) this.px(x, y, c);
  }
  line(x0: number, y0: number, x1: number, y1: number, c: RGB): void {
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy, x = x0, y = y0;
    for (;;) {
      this.px(x, y, c);
      if (x === x1 && y === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x += sx; }
      if (e2 <= dx) { err += dx; y += sy; }
    }
  }
  circle(cx: number, cy: number, r: number, c: RGB): void {
    for (let y = -r; y <= r; y++) {
      const half = Math.floor(Math.sqrt(r * r - y * y));
      this.hline(cx - half, cx + half, cy + y, c);
    }
  }
  ring(cx: number, cy: number, r: number, t: number, c: RGB): void {
    for (let a = 0; a < 360; a += 2) {
      const rad = (a * Math.PI) / 180;
      for (let d = 0; d < t; d++) {
        this.px(Math.round(cx + (r + d) * Math.cos(rad)), Math.round(cy + (r + d) * Math.sin(rad)), c);
      }
    }
  }
  triangle(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, c: RGB): void {
    const minY = Math.max(0, Math.min(y0, y1, y2)), maxY = Math.min(this.h - 1, Math.max(y0, y1, y2));
    for (let y = minY; y <= maxY; y++) {
      const xs: number[] = [];
      const edges = [[x0, y0, x1, y1], [x1, y1, x2, y2], [x2, y2, x0, y0]];
      for (const [ax, ay, bx, by] of edges) {
        if ((ay <= y && by > y) || (by <= y && ay > y)) {
          xs.push(ax + ((y - ay) * (bx - ax)) / (by - ay));
        }
      }
      if (xs.length >= 2) {
        const lo = Math.floor(Math.min(...xs)), hi = Math.ceil(Math.max(...xs));
        this.hline(lo, hi, y, c);
      }
    }
  }
  /** Vertical gradient between two colours across a rectangle. */
  vgrad(x: number, y: number, w: number, h: number, top: RGB, bottom: RGB): void {
    for (let yy = 0; yy < h; yy++) {
      const t = h <= 1 ? 0 : yy / (h - 1);
      const c: RGB = [
        Math.round(top[0] + (bottom[0] - top[0]) * t),
        Math.round(top[1] + (bottom[1] - top[1]) * t),
        Math.round(top[2] + (bottom[2] - top[2]) * t),
      ];
      this.hline(x, x + w - 1, y + yy, c);
    }
  }
}

// ------------------------------------------------------------------- font ---
// 5x7 pixel font, uppercase + digits + punctuation. '1' = ink, '0' = empty.
const FONT: Record<string, string[]> = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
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
  W: ['10001', '10001', '10001', '10101', '10101', '10101', '01010'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  ',': ['00000', '00000', '00000', '00000', '01100', '00100', '01000'],
  '-': ['00000', '00000', '00000', '01110', '00000', '00000', '00000'],
  '—': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  "'": ['00100', '00100', '01000', '00000', '00000', '00000', '00000'],
  '!': ['00100', '00100', '00100', '00100', '00100', '00000', '00100'],
  '?': ['01110', '10001', '00001', '00110', '00100', '00000', '00100'],
  '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
  '(': ['00010', '00100', '01000', '01000', '01000', '00100', '00010'],
  ')': ['01000', '00100', '00010', '00010', '00010', '00100', '01000'],
  '&': ['01100', '10010', '10100', '01000', '10101', '10010', '01101'],
  '%': ['11001', '11010', '00010', '00100', '01000', '01011', '10011'],
  '+': ['00000', '00100', '00100', '01110', '00100', '00100', '00000'],
  '=': ['00000', '00000', '11111', '00000', '11111', '00000', '00000'],
  '"': ['01010', '01010', '00000', '00000', '00000', '00000', '00000'],
  ';': ['00000', '01100', '00000', '01100', '00100', '01000', '00000'],
  ':': ['00000', '01100', '00000', '01100', '00000', '01100', '00000'],
  '•': ['00000', '00000', '01100', '01100', '01100', '00000', '00000'],
  '·': ['00000', '00000', '00000', '01100', '00000', '00000', '00000'],
  '’': ['00100', '00100', '01000', '00000', '00000', '00000', '00000'],
  '‘': ['00100', '00100', '01000', '00000', '00000', '00000', '00000'],
  '“': ['01010', '01010', '00000', '00000', '00000', '00000', '00000'],
  '”': ['01010', '01010', '00000', '00000', '00000', '00000', '00000'],
  '$': ['00100', '01111', '10100', '01110', '00101', '11110', '00100'],
  '#': ['01010', '01010', '11111', '01010', '11111', '01010', '01010'],
  '*': ['00000', '10101', '01110', '10101', '00000', '00000', '00000'],
  _: ['00000', '00000', '00000', '00000', '00000', '00000', '11111'],
  '[': ['01110', '01000', '01000', '01000', '01000', '01000', '01110'],
  ']': ['01110', '00010', '00010', '00010', '00010', '00010', '01110'],
};

function glyph(ch: string): string[] {
  return FONT[ch] ?? FONT['?']!;
}

export function textWidth(text: string, scale: number): number {
  let w = 0;
  for (const ch of text) w += 6 * scale;
  return w > 0 ? w - scale : 0; // no trailing gap
}

function drawGlyph(cv: Canvas, ch: string, x: number, y: number, scale: number, c: RGB, bold: boolean): void {
  const g = glyph(ch);
  const passes = bold ? [0, 1] : [0];
  for (const dx of passes) {
    for (let row = 0; row < 7; row++) {
      for (let col = 0; col < 5; col++) {
        if (g[row]![col] === '1') {
          cv.fillRect(x + dx + col * scale, y + row * scale, scale, scale, c);
        }
      }
    }
  }
}

export interface TextOpts {
  scale: number;
  color: RGB;
  bold?: boolean;
  align?: 'left' | 'center' | 'right';
  maxWidth?: number;
  lineHeight?: number;
  x2?: number; // right edge when align is center/right
}

/** Word-wrap + draw text. Returns the height used in pixels. */
export function drawText(cv: Canvas, text: string, x: number, y: number, o: TextOpts): number {
  text = text.toUpperCase(); // the font is capitals only
  const scale = o.scale;
  const lh = o.lineHeight ?? 8 * scale;
  const maxW = o.maxWidth ?? cv.w - x;
  const advance = 6 * scale;
  // Build lines by words, honouring explicit newlines.
  const lines: string[] = [];
  for (const para of text.split('\n')) {
    const words = para.split(' ').filter((w) => w.length > 0);
    let line = '';
    for (const w of words) {
      const cand = line === '' ? w : line + ' ' + w;
      if (textWidth(cand, scale) <= maxW || line === '') line = cand;
      else { lines.push(line); line = w; }
    }
    if (line !== '' || para === '') lines.push(line);
  }
  let yy = y;
  for (const line of lines) {
    let lx = x;
    const w = textWidth(line, scale);
    if (o.align === 'center') lx = x + Math.floor((maxW - w) / 2);
    if (o.align === 'right') lx = (o.x2 ?? x + maxW) - w;
    let cx = lx;
    for (const ch of line) {
      drawGlyph(cv, ch, cx, yy, scale, o.color, !!o.bold);
      cx += advance;
    }
    yy += lh;
  }
  return yy - y;
}

// ------------------------------------------------------------ illustrations ---
const ORANGE: RGB = [224, 94, 31];
const FIRE_Y: RGB = [255, 210, 62];
const FIRE_O: RGB = [240, 127, 31];
const FIRE_R: RGB = [226, 72, 31];
const SEA: RGB = [13, 39, 51];
const SEA_L: RGB = [24, 68, 86];
const SMOKE: RGB = [58, 58, 60];
const SMOKE_L: RGB = [96, 96, 94];

/** Lead illustration: tanker on fire in the Strait of Hormuz at dusk. */
function drawHormuz(cv: Canvas, x: number, y: number, w: number, h: number): void {
  const horizon = y + Math.floor(h * 0.52);
  cv.vgrad(x, y, w, horizon - y, [27, 35, 64], [198, 90, 30]); // dusk sky
  cv.vgrad(x, horizon, w, h - (horizon - y), SEA, [8, 22, 30]); // sea
  // low sun, clear of the headland
  cv.circle(x + Math.floor(w * 0.58), horizon - 26, 22, [255, 196, 110]);
  // distant headland, right
  cv.triangle(x + w - 150, horizon, x + w, horizon, x + w, horizon - 34, [30, 32, 44]);
  cv.triangle(x + w - 210, horizon, x + w - 90, horizon, x + w - 150, horizon - 22, [30, 32, 44]);
  // tanker: hull, deck, containers, bridge
  const hullY = horizon + 58;
  const hullH = 34;
  cv.fillRect(x + 46, hullY, w - 120, hullH, [22, 22, 24]);
  cv.fillRect(x + 46, hullY, w - 120, 5, [122, 44, 32]); // boot-top stripe
  cv.fillRect(x + 46, hullY + hullH, 12, 8, [22, 22, 24]); // bow taper
  cv.triangle(x + 46, hullY, x + 46, hullY + hullH, x + 30, hullY + hullH, [22, 22, 24]);
  // containers on deck
  const cont: [number, RGB][] = [[0, [150, 74, 44]], [1, [46, 110, 122]], [2, [178, 140, 52]], [3, [122, 44, 32]], [4, [46, 110, 122]]];
  for (const [i, c] of cont) cv.fillRect(x + 78 + i * 62, hullY - 26, 56, 26, c);
  // bridge tower at the stern (right)
  cv.fillRect(x + w - 118, hullY - 58, 52, 58, [232, 230, 222]);
  cv.fillRect(x + w - 118, hullY - 58, 52, 6, [179, 32, 44]);
  for (let i = 0; i < 3; i++) cv.fillRect(x + w - 110 + i * 16, hullY - 48, 10, 8, NAVY);
  // funnel with smoke
  cv.fillRect(x + w - 132, hullY - 40, 12, 40, [60, 60, 62]);
  // fire: flames rising from mid-ship, core over the deck, hull stays visible
  const fx = x + Math.floor(w * 0.40), fy = hullY - 46;
  cv.circle(fx, fy + 8, 48, FIRE_R);
  cv.circle(fx, fy + 12, 34, FIRE_O);
  cv.circle(fx - 6, fy + 16, 20, FIRE_Y);
  cv.triangle(fx - 40, fy - 2, fx - 4, fy - 2, fx - 22, fy - 62, FIRE_O);
  cv.triangle(fx + 6, fy - 8, fx + 38, fy - 8, fx + 22, fy - 72, FIRE_R);
  cv.triangle(fx - 2, fy - 14, fx + 20, fy - 14, fx + 9, fy - 84, FIRE_Y);
  cv.triangle(fx - 52, fy + 6, fx - 28, fy + 6, fx - 44, fy - 34, FIRE_O);
  // smoke column drifting right
  const puffs: [number, number, number, RGB][] = [
    [0, -96, 26, SMOKE], [26, -118, 32, SMOKE_L], [58, -132, 36, SMOKE],
    [92, -140, 30, SMOKE_L], [122, -128, 24, SMOKE], [-28, -118, 22, SMOKE_L],
  ];
  for (const [dx, dy, r, c] of puffs) cv.circle(fx + dx, fy + dy, r, c);
  // sparks
  const sparks: [number, number][] = [[-70, -40], [60, -60], [90, -20], [-50, -80], [30, -100], [110, -70]];
  for (const [dx, dy] of sparks) cv.circle(fx + dx, fy + dy, 3, FIRE_Y);
  // sea mines: spiked circles
  const mine = (mx: number, my: number, r: number) => {
    cv.circle(mx, my, r, [18, 18, 20]);
    for (let a = 0; a < 8; a++) {
      const rad = (a * Math.PI) / 4;
      cv.line(mx, my, Math.round(mx + (r + 7) * Math.cos(rad)), Math.round(my + (r + 7) * Math.sin(rad)), [18, 18, 20]);
    }
    cv.circle(mx, my, Math.max(2, r - 4), [70, 70, 72]);
  };
  mine(x + 84, hullY + hullH + 34, 10);
  mine(x + w - 70, hullY + hullH + 52, 8);
  // waves + fire reflection
  for (let i = 0; i < 9; i++) {
    const wy = horizon + 14 + i * 16;
    const wl = 40 + ((i * 53) % 90);
    const wx = x + 30 + ((i * 137) % (w - 160));
    cv.hline(wx, wx + wl, wy, SEA_L);
    const wx2 = x + 20 + ((i * 211 + 60) % (w - 140));
    cv.hline(wx2, wx2 + 24 + ((i * 29) % 40), wy + 8, SEA_L);
  }
  for (let i = 0; i < 6; i++) {
    const wy = hullY + hullH + 8 + i * 9;
    cv.hline(fx - 26 + (i % 2) * 12, fx + 26 - (i % 2) * 12, wy, [226, 120, 40]);
  }
  // birds
  cv.line(x + 120, y + 46, x + 128, y + 40, INK);
  cv.line(x + 128, y + 40, x + 136, y + 46, INK);
  cv.line(x + 170, y + 66, x + 177, y + 61, INK);
  cv.line(x + 177, y + 61, x + 184, y + 66, INK);
}

/** Kyiv skyline under attack: dark towers, lit windows, smoke and glow. */
function drawKyiv(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.vgrad(x, y, w, h, [16, 22, 40], [64, 40, 34]);
  const base = y + h;
  const towers: [number, number, number][] = [
    [0, 62, 46], [48, 84, 38], [88, 54, 52], [142, 92, 40], [184, 70, 46], [232, 88, 36], [270, 60, 42],
  ];
  for (const [tx, th, tw] of towers) {
    cv.fillRect(x + tx, base - th, tw, th, [10, 14, 26]);
    for (let wy = base - th + 8; wy < base - 8; wy += 12) {
      for (let wx = x + tx + 6; wx < x + tx + tw - 6; wx += 12) {
        if (((wx * 7 + wy * 13) % 5) === 0) cv.fillRect(wx, wy, 3, 4, [245, 197, 66]);
      }
    }
  }
  // explosion glow + smoke over the left towers
  cv.circle(x + 70, base - 66, 26, FIRE_O);
  cv.circle(x + 70, base - 66, 14, FIRE_Y);
  cv.circle(x + 62, base - 70, 16, SMOKE);
  cv.circle(x + 84, base - 84, 20, SMOKE_L);
  cv.circle(x + 108, base - 70, 13, SMOKE);
  // searchlight beams
  cv.line(x + 210, base, x + 250, y + 8, [200, 200, 190]);
  cv.line(x + 214, base, x + 252, y + 8, [200, 200, 190]);
}

/** US Capitol in cream on navy, with a document seal. */
function drawCapitol(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.vgrad(x, y, w, h, NAVY, NAVY2);
  const base = y + h - 8;
  // dome
  cv.circle(x + Math.floor(w / 2), base - 34, 26, CREAM);
  cv.fillRect(x + Math.floor(w / 2) - 26, base - 34, 52, 34, CREAM);
  cv.fillRect(x + Math.floor(w / 2) - 3, base - 66, 6, 10, CREAM);
  cv.circle(x + Math.floor(w / 2), base - 68, 3, GOLD);
  // wings
  cv.fillRect(x + 18, base - 30, 60, 30, CREAM);
  cv.fillRect(x + w - 78, base - 30, 60, 30, CREAM);
  cv.fillRect(x + 18, base - 36, 60, 6, CREAM);
  cv.fillRect(x + w - 78, base - 36, 60, 6, CREAM);
  // columns
  for (let i = 0; i < 5; i++) {
    cv.fillRect(x + Math.floor(w / 2) - 22 + i * 10, base - 30, 4, 30, NAVY2);
  }
  // steps
  cv.fillRect(x + 8, base, w - 16, 4, CREAM);
  cv.fillRect(x + 2, base + 4, w - 4, 4, CREAM);
  // stars
  const stars: [number, number][] = [[26, 14], [w - 30, 18], [52, 8], [w - 56, 10]];
  for (const [sx, sy] of stars) {
    cv.px(x + sx, y + sy, GOLD); cv.px(x + sx + 1, y + sy, GOLD);
    cv.px(x + sx, y + sy + 1, GOLD); cv.px(x + sx + 1, y + sy + 1, GOLD);
  }
}

/** AI chip: dark board, gold traces, green die. */
function drawChip(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fillRect(x, y, w, h, [16, 20, 24]);
  // circuit traces
  for (let i = 0; i < 6; i++) {
    const ty = y + 10 + i * 14;
    cv.hline(x + 8, x + 52, ty, [201, 162, 39]);
    cv.vline(x + 52, ty, ty + 8, [201, 162, 39]);
    cv.hline(x + w - 52, x + w - 8, ty + 4, [201, 162, 39]);
    cv.vline(x + w - 52, ty - 4, ty + 4, [201, 162, 39]);
    cv.circle(x + 52, ty + 8, 2, [201, 162, 39]);
    cv.circle(x + w - 52, ty - 4, 2, [201, 162, 39]);
  }
  // die
  const dx = x + Math.floor(w / 2) - 34, dy = y + Math.floor(h / 2) - 34;
  cv.fillRect(dx - 4, dy - 4, 76, 76, [118, 185, 0]);
  cv.fillRect(dx, dy, 68, 68, [24, 28, 30]);
  cv.ring(dx + 34, dy + 34, 22, 2, [118, 185, 0]);
  // pins
  for (let i = 0; i < 7; i++) {
    cv.fillRect(dx + 4 + i * 10, dy - 10, 5, 6, [201, 162, 39]);
    cv.fillRect(dx + 4 + i * 10, dy + 68 + 4, 5, 6, [201, 162, 39]);
    cv.fillRect(dx - 10, dy + 4 + i * 10, 6, 5, [201, 162, 39]);
    cv.fillRect(dx + 68 + 4, dy + 4 + i * 10, 6, 5, [201, 162, 39]);
  }
  drawText(cv, 'AI', dx + 22, dy + 22, { scale: 3, color: [118, 185, 0], bold: true });
}

// ------------------------------------------------------------------ layout ---
const MX = 24; // page margin
const RX = WIDTH - MX; // right edge of content

function rule(cv: Canvas, y: number, c: RGB, t = 2): void {
  cv.fillRect(MX, y, RX - MX, t, c);
}

export function renderPoster(): { width: number; height: number; data: Uint8Array } {
  const cv = new Canvas(WIDTH, HEIGHT, PAPER);

  // ---- masthead ----
  cv.fillRect(0, 0, WIDTH, 122, NAVY);
  drawText(cv, 'THE WORLD', 0, 16, { scale: 7, color: CREAM, bold: true, align: 'center', maxWidth: WIDTH });
  cv.fillRect(0, 96, WIDTH, 2, GOLD);
  drawText(cv, 'THURSDAY, 3 DECEMBER 2026', MX, 102, { scale: 2, color: GOLD, bold: true });
  const tag = 'THE DAY IN ONE IMAGE';
  drawText(cv, tag, 0, 102, { scale: 2, color: CREAM, align: 'right', maxWidth: WIDTH - MX, x2: RX });

  // ---- lead story ----
  const leadY = 134;
  const illoX = MX, illoW = 572, illoH = 380;
  drawHormuz(cv, illoX, leadY, illoW, illoH);
  cv.fillRect(illoX, leadY + illoH, illoW, 3, RED);
  drawText(cv, 'PHOTO-ILLUSTRATION: A TANKER BURNS IN THE STRAIT OF HORMUZ', illoX, leadY + illoH + 8, { scale: 1, color: GREY });
  const tx = 612;
  const tw = RX - tx;
  let ty = leadY + 2;
  drawText(cv, 'THE GULF — STRAIT OF HORMUZ', tx, ty, { scale: 2, color: RED, bold: true });
  ty += 24;
  ty += drawText(cv, 'TANKER IN FLAMES AFTER HITTING A SEA MINE IN THE STRAIT OF HORMUZ', tx, ty, { scale: 4, color: INK, bold: true, maxWidth: tw });
  ty += 10;
  ty += drawText(cv, "Iran's Revolutionary Guard says the tanker tried to leave the strait covertly by a southern route it calls unauthorised, under U.S. military aircraft protection.", tx, ty, { scale: 2, color: INK, maxWidth: tw });
  ty += 12;
  drawText(cv, 'THE LATEST BLOW TO SHIPPING IN THE STRAIT SINCE THE IRAN WAR BEGAN.', tx, ty, { scale: 2, color: GREY, maxWidth: tw });

  // ---- middle row: three stories ----
  const midY = 548;
  const colW = 312, gap = 20;
  const cols: { x: number; kicker: string; head: string; deck: string; draw: (cv: Canvas, x: number, y: number, w: number, h: number) => void }[] = [
    {
      x: MX, kicker: 'UKRAINE', head: '25 KILLED AS RUSSIAN STRIKES HIT KYIV AND KHARKIV',
      deck: 'German embassy damaged; six dead in Kharkiv. Zelenskyy: deliberate Russian terror.',
      draw: drawKyiv,
    },
    {
      x: MX + colW + gap, kicker: 'WASHINGTON', head: 'SENATE PASSES EPSTEIN FILES BILL UNANIMOUSLY',
      deck: 'A day after the House voted 419-4, the bill goes to President Trump.',
      draw: drawCapitol,
    },
    {
      x: MX + (colW + gap) * 2, kicker: 'CHIPS AND CHINA', head: 'HUANG FACES SENATE AS CHIPS REACH CHINA',
      deck: "Nvidia's top lawyer testifies for hours; lawmakers say he contradicts the chief executive.",
      draw: drawChip,
    },
  ];
  rule(cv, midY - 12, INK, 2);
  for (const col of cols) {
    col.draw(cv, col.x, midY, colW, 100);
    let cy = midY + 108;
    drawText(cv, col.kicker, col.x, cy, { scale: 2, color: RED, bold: true });
    cy += 22;
    cy += drawText(cv, col.head, col.x, cy, { scale: 3, color: INK, bold: true, maxWidth: colW });
    cy += 6;
    drawText(cv, col.deck, col.x, cy, { scale: 2, color: INK, maxWidth: colW });
  }

  // ---- bottom: also today + minis ----
  const botY = 848;
  rule(cv, botY - 12, INK, 2);
  let by = botY;
  by += drawText(cv, 'ALSO TODAY — DENMARK AND FRANCE SIGN A NUCLEAR-DETERRENCE PACT · GOOGLE LAUNCHES GEMINI 4 LIVE · BAD BUNNY TOPS SPOTIFY WRAPPED A FIFTH STRAIGHT TIME', MX, by, { scale: 2, color: INK, bold: true, maxWidth: RX - MX });
  by += 12;
  const minis: [string, string][] = [
    ['ISRAEL', "Eisenkot's bid to oust Netanyahu is back on track"],
    ['RIYADH', 'Four hurt by Houthi missile debris in Riyadh'],
    ['CANADA', 'AI cyberattack takes export system offline'],
    ['NOBEL', 'Peace Prize committee chief removed in Norway'],
  ];
  const miniW = 232, miniGap = 16;
  for (let i = 0; i < minis.length; i++) {
    const [kick, body] = minis[i]!;
    const mx = MX + i * (miniW + miniGap);
    cv.fillRect(mx, by, 4, 52, RED);
    drawText(cv, kick, mx + 12, by, { scale: 2, color: RED, bold: true });
    drawText(cv, body, mx + 12, by + 20, { scale: 2, color: INK, maxWidth: miniW - 12 });
  }
  // ---- footer ----
  const footY = 976;
  cv.fillRect(MX, footY - 10, RX - MX, 2, GOLD);
  drawText(cv, 'SOURCES: REUTERS · AP · BBC · AL JAZEERA · THE NEW YORK TIMES', 0, footY + 2, { scale: 2, color: GREY, align: 'center', maxWidth: WIDTH });

  return { width: WIDTH, height: HEIGHT, data: cv.buf };
}

// --------------------------------------------------------------------- main ---
function main(): void {
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  const { width, height, data } = renderPoster();
  const png = encodePNG(width, height, data);
  mkdirSync(outDir, { recursive: true });
  const out = join(outDir, 'entry.png');
  writeFileSync(out, png);
  console.log(`wrote ${out}: ${png.length} bytes, ${width}x${height}`);
  if (png.length > 1048576) console.error('picture cap: entry.png is over 1 MiB');
}

const invoked = process.argv[1]?.endsWith('main.ts') ?? false;
if (invoked) main();
