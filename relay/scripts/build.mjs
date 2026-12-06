// Bundles the Worker (src/worker.ts + its Durable Objects + the shared relay
// protocol) into the single ES module the bridge uploads to the user's
// account. The viewer page's script (src/viewer/client.ts) is bundled first
// and put inside the Worker as a string, so the Worker stays one module.
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

const viewer = await build({
  entryPoints: [join(root, 'src/viewer/client.ts')],
  bundle: true,
  write: false,
  format: 'iife',
  platform: 'browser',
  target: 'es2020',
  minify: true,
  legalComments: 'none',
  logLevel: 'warning',
});
const viewerJs = viewer.outputFiles[0].text;

await build({
  entryPoints: [join(root, 'src/worker.ts')],
  outfile: join(root, 'dist/worker/uxnan-relay.js'),
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  target: 'es2022',
  external: ['cloudflare:workers'],
  define: {
    RELAY_BUILD_VERSION: JSON.stringify(version),
    SHARE_VIEWER_JS: JSON.stringify(viewerJs),
  },
  legalComments: 'none',
  logLevel: 'warning',
});
