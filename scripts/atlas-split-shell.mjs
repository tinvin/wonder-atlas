import {readFile, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

export function splitShell(html) {
  const main = /<script>\r?\n(const entry = [\s\S]*?)(?=^const get = id => document\.getElementById\(id\);)/m.exec(html);
  const indexes = /^const imageIndexes = \[[^\r\n]*\];\r?\n/m.exec(html);
  if (!main || !indexes || html.includes('src="/core-data.js')) {
    throw new Error('Unrecognized or already split Atlas shell.');
  }
  const data = main[1].trimEnd() + '\n' + indexes[0];
  const shell = html.replace(main[0], '<script src="/core-data.js"></script>\n<script>\n').replace(indexes[0], '');
  return {data, shell};
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const [input, output, data, extra] = process.argv.slice(2);
    if (!input || !output || !data || extra || new Set([input, output, data].map(path=>resolve(path))).size !== 3) {
      throw new Error('Usage: node scripts/atlas-split-shell.mjs <current-html> <app-shell-html> <core-data-js>');
    }
    const result = splitShell(await readFile(input, 'utf8'));
    await writeFile(data, result.data, {flag: 'wx'});
    await writeFile(output, result.shell, {flag: 'wx'});
  } catch(error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
