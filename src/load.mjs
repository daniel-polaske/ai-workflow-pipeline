// Reads the data files that the whole site is built from.

import { readFile } from 'node:fs/promises';
import path from 'node:path';

export const DATA_FILES = ['site', 'sources', 'workflows', 'models', 'changelog', 'watchlist'];

/** Load every data file under <root>/data. Throws with the file name on a JSON error. */
export async function loadData(root) {
  const data = {};
  for (const name of DATA_FILES) {
    const file = path.join(root, 'data', `${name}.json`);
    let text;
    try {
      text = await readFile(file, 'utf8');
    } catch (cause) {
      throw new Error(`Cannot read data/${name}.json: ${cause.message}`);
    }
    try {
      data[name] = JSON.parse(text);
    } catch (cause) {
      throw new Error(`data/${name}.json is not valid JSON: ${cause.message}`);
    }
  }
  return data;
}
