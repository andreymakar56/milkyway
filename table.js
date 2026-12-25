// Reads a table of stars (CSV, TSV or semicolons) into rows the engine can draw.
import { LY, fromRaDec, colourFromTeff } from './engine.js';
import { T, lang } from './i18n.js';

const ALIAS = {
  name: ['name', 'id', 'star', 'source', 'source_id', 'hostname', 'designation'], ra: ['ra', 'ra_deg', 'raj2000', 'ra_icrs', 'raicrs', '_ra'],
  dec: ['dec', 'de', 'dec_deg', 'dej2000', 'de_icrs', 'deicrs', '_de'], plx: ['parallax', 'plx', 'parallax_mas'],
  pc: ['distance_pc', 'dist_pc', 'distance', 'dist', 'sy_dist', 'pc'], ly: ['distance_ly', 'dist_ly', 'ly'],
  g: ['gmag', 'g', 'mag', 'vmag', 'phot_g_mean_mag', 'magnitude'], col: ['bp_rp', 'bp-rp', 'bprp'], teff: ['teff', 'temperature', 'teff_gspphot', 'temp'], planets: ['planets'],
};
export const MAX_ROWS = 200000;

function cells(line, sep) {
  if (!line.includes('"')) return line.split(sep).map(s => s.trim());
  const out = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; } else if (c === sep && !q) { out.push(cur.trim()); cur = ''; } else cur += c;
  }
  out.push(cur.trim()); return out;
}

export function parseTable(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/).map((s, i) => [s, i + 1]).filter(([s]) => s.trim() && !s.trim().startsWith('#'));
  if (lines.length < 2) throw new Error(T('The table needs a header row and at least one star below it.'));
  const head = lines[0][0], sep = ['\t', ';', ','].map(s => [head.split(s).length, s]).sort((a, b) => b[0] - a[0])[0][1];
  const cols = cells(head, sep).map(s => s.toLowerCase()), at = {};
  for (const [k, names] of Object.entries(ALIAS)) { const i = cols.findIndex(c => names.includes(c)); if (i >= 0) at[k] = i; }
  const need = ['ra', 'dec'].filter(k => at[k] === undefined);
  if (need.length) throw new Error(T('No “{0}” column. The header row reads: {1}', need.join(T('” or “')), cols.join(', ').slice(0, 120)));
  if (at.plx === undefined && at.pc === undefined && at.ly === undefined) throw new Error(T('Add a “parallax” or “distance_pc” column. Without one, there is no way to tell how far away a star is.'));
  const rows = [], meta = [], bad = [];
  for (const [line, no] of lines.slice(1)) {
    if (rows.length >= MAX_ROWS) { bad.push([no, T('only the first {0} rows are used', MAX_ROWS.toLocaleString(lang))]); break; }
    const c = cells(line, sep), n = k => { if (at[k] === undefined) return NaN; let s = c[at[k]] ?? ''; if (sep !== ',') s = s.replace(',', '.'); return s === '' ? NaN : Number(s); };
    const ra = n('ra'), dec = n('dec'), plx = n('plx'), d = n('pc') > 0 ? n('pc') : n('ly') > 0 ? n('ly') / LY : plx > 0 ? 1000 / plx : NaN;
    if (!(ra >= 0 && ra <= 360)) { bad.push([no, T('RA must be between 0 and 360 degrees')]); continue; }
    if (!(dec >= -90 && dec <= 90)) { bad.push([no, T('Dec must be between −90 and 90 degrees')]); continue; }
    if (!Number.isFinite(d)) { bad.push([no, T(plx <= 0 ? 'parallax must be above zero' : 'no parallax or distance')]); continue; }
    const g = n('g'), t = n('teff'), col = Number.isFinite(n('col')) ? n('col') : t > 0 ? colourFromTeff(t) : NaN;
    // With no magnitude given, draw the star as bright as the Sun would look from there.
    rows.push([...fromRaDec(ra, dec, d), Number.isFinite(g) ? g : 4.67 + 5 * Math.log10(d) - 5, Number.isFinite(col) ? col : .8]);
    meta.push({ name: (at.name !== undefined && c[at.name]) || T('Row {0}', no), hasG: Number.isFinite(g), hasCol: Number.isFinite(col), teff: t > 0 ? t : 0, planets: n('planets') || 0 });
  }
  if (!rows.length) throw new Error(T('No usable rows. Line {0}: {1}.', ...bad[0]));
  return { rows, meta, bad };
}
