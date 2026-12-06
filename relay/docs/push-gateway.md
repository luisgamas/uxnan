# Push gateway — what it is, deploying it, testing it

The push gateway is the second Worker this package builds
(`src/push-gateway/`, bundle `dist/push-gateway/uxnan-push-gateway.js`). It is
**not** the user's relay: the app's **publisher** deploys it **once**, in the
publisher's own free Cloudflare account, with the app's Firebase credentials.
Every user's bridge then sends background push through it, so a phone installed
from the store gets notifications without any Firebase credential on the PC.
It never ships with the bridge.

Spec: architecture/02a §5.9.5 (the seal) and §5.10.2 (the gateway). Contract:
`@uxnan/shared/push` (`shared/src/notifications/push-gateway.ts`).

## What it does — and cannot do

- `POST /v1/push { platform, token, ciphertext, collapseKey?, ttl?, silent? }`
  → one FCM HTTP v1 message: data-only on Android; on iOS an alert with fixed
  text ("Uxnan" / "New activity from your agents") and `mutable-content`, or —
  for `silent`, a push with nothing to show (a settled request) — a background
  push (`content-available`); the sealed payload rides as data either way. iOS goes through FCM too (the APNs key is uploaded to
  Firebase), so the gateway holds no APNs key.
- `GET /v1/version` → `{ name, protocol, version, configured }`.
- It **cannot read** a push: the bridge sealed it to the phone's push key. It
  sees the token, the platform, the ciphertext, the bridge's public key and the
  caller's IP.
- It **stores** only a bridge key's recent nonces (until they can no longer be
  replayed) and, for a token FCM called gone, that token's SHA-256 and when to
  stop refusing it (30 days). No token, no content.

Every request is signed by the bridge's Ed25519 identity over
`uxnan-push-v1|POST|/v1/push|<host>|<key>|<timestamp>|<nonce>|<sha256 of the body>`,
refused outside ±5 minutes of the gateway's clock (the answer carries the
gateway's `now`, which the bridge adopts), accepted once per nonce, and limited
to 60 pushes a minute per bridge key and 30 a minute per token. A body over
8 KiB or a ciphertext over 3072 characters is refused (`413`). The full table
of answers is in architecture/02a §5.10.2.

## Deploy it (publisher, once)

You need:

1. **A Firebase service account** for the app's Firebase project (the project
   the app's `google-services.json` / `GoogleService-Info.plist` belong to):
   Firebase Console → Project settings → **Service accounts → Generate new
   private key**. It downloads a JSON — a secret.
2. **A Cloudflare account** (the free plan is enough) with a `workers.dev`
   subdomain (Workers & Pages shows or asks for it the first time), its
   **account id** (Workers & Pages overview), and an **API token** from the
   "Edit Cloudflare Workers" template scoped to that account.

Then, from the repository root:

```bash
npm ci
npm run build -w @uxnan/shared
CLOUDFLARE_API_TOKEN='<token>' npm run deploy:push-gateway -w uxnan-relay -- \
  --account <32-hex account id> \
  --service-account /path/to/service-account.json
```

The script (`scripts/deploy-push-gateway.mjs` → `src/tools/deploy-push-gateway.ts`)
uploads the Worker `uxnan-push-gateway` with its Durable Object
(`PushLimiter`, created by migration `v1` on the first deploy), stores the
service account as the Worker secret `FCM_SERVICE_ACCOUNT`, enables
`workers.dev`, waits for `/v1/version` and prints:

```
Push gateway deployed: https://uxnan-push-gateway.<subdomain>.workers.dev
It holds the Firebase credentials and is ready to forward pushes.
```

The token is read only from the environment and the service account only from
the file; neither is printed or written anywhere. Delete the downloaded JSON
afterwards: the Worker secret is the only copy needed. To update the Worker
later, run the same command without `--service-account` (the secret is kept).

Finally put the URL in the bridge — `DEFAULT_PUSH_GATEWAY_URL` in
`bridge/src/push/push-gateway-client.ts` — and release the bridge (and with it
Uxnan Desktop). Until that constant is set, background push stays off and says
so; nothing else changes.

### The published gateway

Deployed on 2026-12-06 at **`https://uxnan-push-gateway.gamas.workers.dev`**
(`DEFAULT_PUSH_GATEWAY_URL` holds it). Checked live: `GET /v1/version` answers
`configured: true`; a push without the signature headers and one with a bad
signature are refused (`401 badSignature`); a push signed by a throwaway
Ed25519 key for a made-up FCM token reaches FCM and comes back `410
unregistered` — proof that the stored service account mints a working OAuth
token — without a notification going to anyone.

### Your own build of the app

If you build the app with **your own** Firebase project, deploy your own
gateway the same way with **your** service account, and set
`"pushGatewayUrl": "https://uxnan-push-gateway.<your-subdomain>.workers.dev"`
in `~/.uxnan/daemon-config.json` on your PC
([`bridge/docs/push-notifications.md`](../../bridge/docs/push-notifications.md)).

## Cost

On the free plan each push is 1 Worker request, 2 Durable Object requests (the
bridge key's object and the token's) and 2 rows written (a nonce and, later, its
deletion). The free plan's daily 100,000 Worker requests, 100,000 Durable
Object requests and 100,000 rows written allow on the order of 50,000 pushes a
day across every user. Going over makes pushes fail until the next day; it never
bills. Measured on the local runtime (`test/push-gateway.test.ts`), a push
takes a few milliseconds of gateway time before the FCM call.

## Test it

`npm test -w uxnan-relay` runs the gateway on workerd (`startLocalPushGateway`,
`src/local/start-local-push-gateway.ts`) with every outbound request answered
by a stand-in, so nothing calls Google or Apple: the OAuth exchange (a JWT
signed with a throwaway RSA key and verified by the stand-in), the exact FCM
message per platform, signatures (missing, forged, moved to another host or
body), clock skew and its correction, replay, both rate limits, the payload and
body caps, a dead token, upstream failures and an unconfigured gateway. The
bridge's client is tested against the same local gateway
(`bridge/test/push/push-gateway-client.test.ts`).

Against the deployed gateway, `GET /v1/version` must answer
`"configured": true`; a real push needs a phone with the app (still to be
checked on a device).
