#!/usr/bin/env node
// Rewrites data/*.json in one consistent layout, so that a change to one
// statement shows up as a one-line diff.
//
//   node scripts/format-data.mjs           rewrite the files
//   node scripts/format-data.mjs --check   exit 1 if any file would change
//
// Layout: two-space indent; an object with no objects inside it stays on one
// line when it is short, or when it is a single statement (it has a "text"
// field) or a placement record (it has "stage" and "note").

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const INLINE_LIMIT = 140;

const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isLeaf = (v) => v === null || typeof v !== 'object';
const isFlatArray = (v) => Array.isArray(v) && v.every(isLeaf);

function inline(value) {
  if (isLeaf(value)) return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(inline).join(', ')}]`;
  const body = Object.entries(value).map(([k, v]) => `${JSON.stringify(k)}: ${inline(v)}`);
  return body.length ? `{ ${body.join(', ')} }` : '{}';
}

function staysInline(value) {
  if (isLeaf(value)) return true;
  if (Array.isArray(value)) return isFlatArray(value);
  const flat = Object.values(value).every((v) => isLeaf(v) || isFlatArray(v));
  if (!flat) return false;
  if ('text' in value || ('stage' in value && 'note' in value)) return true;
  return inline(value).length <= INLINE_LIMIT;
}

/** Serialize in the house layout. */
export function stringify(value, indent = '') {
  if (staysInline(value)) return inline(value);
  const inner = `${indent}  `;
  if (Array.isArray(value)) {
    return `[\n${value.map((v) => inner + stringify(v, inner)).join(',\n')}\n${indent}]`;
  }
  const body = Object.entries(value).map(([k, v]) => `${inner}${JSON.stringify(k)}: ${stringify(v, inner)}`);
  return `{\n${body.join(',\n')}\n${indent}}`;
}

async function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const check = process.argv.includes('--check');
  const names = ['site', 'sources', 'workflows', 'models', 'changelog', 'watchlist'];
  let changed = 0;
  for (const name of names) {
    const file = path.join(root, 'data', `${name}.json`);
    const before = await readFile(file, 'utf8');
    const after = `${stringify(JSON.parse(before))}\n`;
    if (before === after) continue;
    changed += 1;
    if (check) console.error(`data/${name}.json is not in the house layout. Run: npm run format`);
    else {
      await writeFile(file, after);
      console.log(`formatted data/${name}.json`);
    }
  }
  if (check && changed) process.exit(1);
  if (!changed) console.log('data files already formatted');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
