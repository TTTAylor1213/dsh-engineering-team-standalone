import { readFileSync } from 'node:fs'
import { build } from 'esbuild'

const { name } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))

// Host exports retain their method names for DSH's source-mode Remote discovery.
await build({
  entryPoints: ['src/host/index.ts'],
  outfile: 'lib/index.js',
  platform: 'node',
  target: 'node22',
  format: 'esm',
  bundle: true,
  packages: 'external',
  keepNames: true,
})

// DSH's Client module table supplies React and owns each registered factory.
await build({
  entryPoints: ['src/client/index.ts'],
  outfile: 'lib/client.js',
  platform: 'browser',
  target: 'es2023',
  format: 'cjs',
  bundle: true,
  external: ['react', 'react/*', 'react-dom', 'zod'],
  loader: { '.css': 'text', '.png': 'dataurl' },
  banner: { js: 'window.__ModuleLoader__.load({ id: ' + JSON.stringify(name) + ', factory(require) { const module = { exports: {} };' },
  footer: { js: 'return module.exports; } });' },
})
