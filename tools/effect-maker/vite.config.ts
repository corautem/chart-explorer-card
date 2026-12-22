import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

const top = (path: string) => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');

/**
 * The licence notice at the head of the built page. The page holds the card's effects code and Lit, and is handed out
 * as one file, so their notices travel inside it. Taken from the repository's own files, so they cannot drift apart.
 */
function notice(): string {
  const lit = top('THIRD-PARTY-NOTICES.md')
    .split(/^## /m)
    .find((part) => part.startsWith('Lit'));
  if (!lit) throw new Error('THIRD-PARTY-NOTICES.md has no section for Lit');
  // The address without a name or token that a remote may carry.
  const home = process.env.GITHUB_REPOSITORY
    ? 'https://github.com/' + process.env.GITHUB_REPOSITORY
    : execSync('git remote get-url origin', { cwd: new URL('.', import.meta.url) })
        .toString()
        .trim()
        .replace(/^git@([^:]+):/, 'https://$1/')
        .replace(/\/\/[^@/]+@/, '//')
        .replace(/\.git$/, '');
  const text = `Effect maker for Chart Explorer Card ${JSON.parse(top('package.json')).version}
${top('LICENSE').split('\n')[0]}

This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public
License as published by the Free Software Foundation, version 3. This program is distributed in the hope that it
will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A
PARTICULAR PURPOSE. See the GNU General Public License for more details.

The source and the full text of the licence: ${home}

This file includes ${lit.trim()}`;
  // Two hyphens in a row would end the comment.
  return '<!--\n' + text.replace(/--/g, '- -') + '\n-->\n';
}

// The page as one file that opens from disk: a browser does not load a script file beside a page opened that way.
// The script goes in as a plain one at the end of the page, which also runs where module scripts are not allowed.
const oneFile: Plugin = {
  name: 'one-file',
  enforce: 'post',
  generateBundle(_options, bundle) {
    const page = Object.values(bundle).find((item) => item.type === 'asset' && item.fileName.endsWith('.html'));
    if (!page || page.type !== 'asset') return;
    for (const [name, item] of Object.entries(bundle)) {
      if (item.type !== 'chunk') continue;
      const code = item.code.replace(/<\/script/g, '<\\/script');
      page.source = String(page.source).replace(new RegExp('<script[^>]*src="[^"]*' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"[^>]*></script>'), '').replace('</body>', () => '<script>(() => {"use strict";' + code + '})();</script></body>');
      delete bundle[name];
    }
    page.source = String(page.source).replace(/^<!doctype html>\n?/i, (doctype) => doctype.trimEnd() + '\n' + notice());
  },
};

// npm run maker: the page on a local address. npm run build:maker: dev-output/effect-maker/effect-maker.html.
export default defineConfig({
  root: new URL('.', import.meta.url).pathname,
  base: './',
  plugins: [oneFile],
  build: {
    outDir: '../../dev-output/effect-maker',
    emptyOutDir: true,
    modulePreload: false,
    rollupOptions: { input: new URL('./effect-maker.html', import.meta.url).pathname },
  },
});
