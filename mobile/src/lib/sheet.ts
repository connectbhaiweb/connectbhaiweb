/* Sheets: read a .xlsx or .csv picked on the phone, and share a .csv template. Port of the website's readXlsx / readCsv /
   downloadSheet (frontend/src/lib/connectbhai/ui.js). A downloaded file goes through the phone's share sheet. */
import { XMLParser } from 'fast-xml-parser';
import { strFromU8, unzipSync } from 'fflate';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { AppError } from './api/base';

export type Grid = string[][];

const colIdx = (letters: string) => [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
const xml = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_', textNodeName: '#text', parseTagValue: false, parseAttributeValue: false, trimValues: false });
type Node = Record<string, unknown>;
const arr = <T,>(x: T | T[] | undefined): T[] => (x === undefined ? [] : Array.isArray(x) ? x : [x]);
/** All the text of a shared string or inline string: <t> and rich-text <r><t> parts. */
const textOf = (n: unknown): string => {
  if (n == null) return '';
  if (typeof n === 'string') return n;
  const o = n as Node;
  return [...arr(o.t as unknown).map(textOf), ...arr(o.r as unknown).map((r) => textOf((r as Node).t))].join('') || textOf(o['#text']);
};

export function readXlsx(bytes: Uint8Array): Grid {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new AppError('This is not a valid .xlsx file.');
  }
  const get = (name: string) => (files[name] ? strFromU8(files[name]) : null);
  const wb = get('xl/workbook.xml');
  const relsXml = get('xl/_rels/workbook.xml.rels');
  if (!wb || !relsXml) throw new AppError('This is not a valid .xlsx file.');
  const book = (xml.parse(wb).workbook || {}) as Node;
  const sheets = arr<Node>(((book.sheets || {}) as Node).sheet as Node | Node[] | undefined);
  const sh = sheets.find((x) => String(x['@_name'] || '').toLowerCase() === 'plans') || sheets[0];
  if (!sh) throw new AppError('This is not a valid .xlsx file.');
  const rels = arr<Node>(((xml.parse(relsXml).Relationships || {}) as Node).Relationship as Node | Node[]);
  const rel = rels.find((r) => r['@_Id'] === sh['@_r:id']);
  if (!rel) throw new AppError('This is not a valid .xlsx file.');
  let target = String(rel['@_Target']);
  target = target.startsWith('/') ? target.slice(1) : 'xl/' + target.replace(/^\.\//, '');
  const ssx = get('xl/sharedStrings.xml');
  const ss = ssx ? arr<Node>(((xml.parse(ssx).sst || {}) as Node).si as Node | Node[]).map(textOf) : [];
  const sheetXml = get(target);
  if (!sheetXml) throw new AppError('This is not a valid .xlsx file.');
  const sd = ((xml.parse(sheetXml).worksheet || {}) as Node).sheetData as Node | undefined;
  const rows: Grid = [];
  for (const r of arr<Node>(sd && (sd.row as Node | Node[]))) {
    const row: string[] = [];
    for (const c of arr<Node>(r.c as Node | Node[])) {
      const t = c['@_t'];
      let val = c.v === undefined ? '' : textOf(c.v);
      if (t === 's') val = ss[Number(val)] ?? '';
      else if (t === 'inlineStr') val = textOf(c.is);
      row[colIdx(String(c['@_r'] || '').replace(/\d+/g, ''))] = val;
    }
    rows.push(row);
  }
  return rows;
}

export function readCsv(text: string): Grid {
  const rows: Grid = [];
  let row: string[] = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') {
      row.push(cur);
      cur = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cur);
      rows.push(row);
      row = [];
      cur = '';
    } else cur += ch;
  }
  if (cur || row.length) {
    row.push(cur);
    rows.push(row);
  }
  return rows;
}

/** Reads a picked file (.xlsx or .csv) into rows of cells. */
export async function readSheet(uri: string, name: string): Promise<Grid> {
  const file = new File(uri);
  if (/\.csv$/i.test(name)) return readCsv((await file.text()).replace(/^﻿/, ''));
  return readXlsx(await file.bytes());
}

/** A .csv template with sample rows, shared through the phone's share sheet (save to Files, Drive, WhatsApp...). */
export async function shareSheet(name: string, head: string[], sampleRows: string[][]) {
  const q = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const text = '﻿' + [head, ...sampleRows].map((r) => r.map(q).join(',')).join('\n');
  const file = new File(Paths.cache, name);
  file.create({ overwrite: true });
  file.write(text);
  if (!(await Sharing.isAvailableAsync())) throw new AppError('Sharing is not available on this phone.');
  await Sharing.shareAsync(file.uri, { mimeType: 'text/csv', dialogTitle: name });
}
