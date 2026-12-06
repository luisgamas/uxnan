// Deploys the push gateway Worker into the publisher's Cloudflare account.
// Usage (after `npm run build -w uxnan-relay`):
//
//   CLOUDFLARE_API_TOKEN=… node relay/scripts/deploy-push-gateway.mjs \
//     --account <32-hex account id> [--service-account <path to Firebase JSON>]
//
// The token is read from the environment only — never from an argument, so it
// stays out of the shell history and the process list — and nothing secret is
// printed. Omitting --service-account keeps the secret a previous deploy set.
// Full steps: relay/docs/push-gateway.md.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deployPushGateway } from '../dist/src/tools/deploy-push-gateway.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function arg(name) {
  const at = process.argv.indexOf(name);
  return at >= 0 ? process.argv[at + 1] : undefined;
}

const accountId = arg('--account');
const serviceAccountPath = arg('--service-account');
const apiToken = process.env.CLOUDFLARE_API_TOKEN;
if (!accountId || !apiToken) {
  console.error(
    'Usage: CLOUDFLARE_API_TOKEN=… node relay/scripts/deploy-push-gateway.mjs --account <id> [--service-account <file>]',
  );
  process.exit(2);
}

try {
  const result = await deployPushGateway(
    { accountId, apiToken },
    {
      bundle: readFileSync(join(root, 'dist/push-gateway/uxnan-push-gateway.js'), 'utf8'),
      ...(serviceAccountPath
        ? { serviceAccountJson: readFileSync(serviceAccountPath, 'utf8') }
        : {}),
    },
  );
  console.log(`Push gateway deployed: ${result.url}`);
  console.log(
    result.configured
      ? 'It holds the Firebase credentials and is ready to forward pushes.'
      : 'It has NO usable Firebase credentials yet: deploy again with --service-account.',
  );
  console.log(
    'Next: set DEFAULT_PUSH_GATEWAY_URL in bridge/src/push/push-gateway-client.ts to that URL.',
  );
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
}
