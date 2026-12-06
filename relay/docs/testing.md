# Relay — testing

![Runner](https://img.shields.io/badge/runner-node%3Atest-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![Runtime](https://img.shields.io/badge/runtime-workerd_via_Miniflare-F38020?style=for-the-badge&logo=cloudflare&logoColor=white)

## Automated

```bash
npm test -w uxnan-relay          # builds the bundle, then runs the suite
npm run typecheck -w uxnan-relay # Worker types + Node-side types
```

The suite runs against **the real Workers runtime** (workerd, through
Miniflare 4) with **the same bundle the bridge deploys** — not a stand-in
server. `startLocalRelay` (`src/local/start-local-relay.ts`) loads
`dist/worker/uxnan-relay.js` with the SQLite-backed `RELAY` and `SHARES` Durable
Objects and the test's host keys in `UXNAN_HOST_KEYS`. Every test uses its own routing id, so
each gets a fresh room.

**49 tests**: 18 in `test/relay.test.ts` (driven by real `ws` clients through
`test/helpers.ts`), 11 in `test/share.test.ts` (shared links, over HTTP),
13 in `test/push-gateway.test.ts` (the push gateway on workerd, below) and 7 in
`test/push-gateway-unit.test.ts` (its FCM client and deploy tool, in Node). The
relay's own 29:

- `GET /v1/version`; `404` off-route and `426` without an upgrade;
- a phone and its bridge exchanging frames verbatim both ways; several phones at
  once, each on its own channel;
- host auth: an unknown host key refused, a forged signature refused, a routing
  id bound to the first host that claimed it, a newer control socket replacing
  the old one (`replaced`);
- phone auth: no allow-list entry and no ticket refused; a trusted phone told
  its bridge is offline (`bridgeOffline`); a pairing ticket admitting one phone,
  once; an expired ticket refused; removing a phone from the allow list cutting
  its live channel (`revoked`);
- channel auth: signed by the bound host and matching a waiting phone;
- `ping` → `pong`; a malformed control frame (`badFrame`); a socket that never
  answers the challenge (`authTimeout`); a phone the bridge never dials back
  (`bridgeTimeout`);
- shared links: a 2.5 MiB body round-trips across chunks and republishing
  replaces it; an unknown link is `404` and the viewer page is the same static
  page for every id (its CSP checked); the viewer script, stylesheet and
  sandboxed frame with their policies; a spent challenge cannot be replayed; a
  signature moved to another body or link is refused; a forged signature, a
  stranger and another bridge are refused; owner delete; the size cap and the
  sealed shape; an expiry deleted by the alarm; at most 16 open challenges;
  `/v1/version` reporting `shares: 1`.

The shared-link tests run against the local runtime only (the deployed-relay
variables above drive `relay.test.ts`). Shared links were also run by hand on a
deployed Worker (2026-12-06): the bridge's own `deployRelay` took a `v1` Worker
to `v2` (the `ShareVault` migration), a view and a Markdown file were published
through a scratch bridge, opened in a headless browser, shown unreadable
without the `#key` and gone after revoke.

> **Local-runtime quirk, handled in the helpers.** When the local runtime closes
> a socket from a Durable Object **alarm** (the auth and dial deadlines), it
> sends the close frame but keeps the TCP connection open until disposal, so
> `ws` would only emit `close` after its own 30-second timeout.
> `Client.expectClose` therefore counts a close as received as soon as its close
> **frame** arrives. Cloudflare's edge ends the connection promptly — verified
> against a deployed relay.

## Against a relay deployed to Cloudflare

The same suite runs against a deployed relay:

```bash
UXNAN_RELAY_TEST_URL=wss://uxnan-relay.<subdomain>.workers.dev \
UXNAN_RELAY_TEST_HOST_KEYS='["-----BEGIN PRIVATE KEY-----\n…", "-----BEGIN PRIVATE KEY-----\n…"]' \
npm test -w uxnan-relay
```

`UXNAN_RELAY_TEST_HOST_KEYS` is a JSON array of **two** Ed25519 private keys
(PKCS#8 PEM) whose public keys that relay was deployed with in
`UXNAN_HOST_KEYS` — the suite needs a second host to prove a routing id stays
bound to the first. Deploy a dedicated test Worker for this (see
[`deploy.md`](deploy.md) → *Deploy it by hand*); never point it at a relay
your phones use. It needs your own Cloudflare account; nothing in CI runs it.

## With the bridge and the phone

- **Bridge.** `bridge/test/transport/relay-e2e.test.ts` runs a real bridge, this
  Worker on the local runtime and a fake phone that speaks the phone route and
  then the E2EE handshake: pairing through the relay with a ticket, trusted
  reconnect, cut-off on removal, a new phone without a ticket refused, and the
  endpoint as a shared setting that disconnects when switched off.
  `bridge/test/relay/` covers the Cloudflare deploy (against a fake of the API)
  and the relay service. See
  [`../../bridge/docs/testing.md`](../../bridge/docs/testing.md).
- **Phone.** `uxnanmobile/test/integration/relay_local_test.dart` drives the
  phone's relay client against this Worker on the local runtime (opt-in:
  `UXNAN_RELAY_E2E=1`) — see
  [`../../uxnanmobile/docs/testing.md`](../../uxnanmobile/docs/testing.md).

## Push gateway

The relay carries no push. The push gateway this package also builds is tested
the same way — its bundle on workerd (`startLocalPushGateway`), with every
outbound request answered by a stand-in so nothing reaches Google or Apple:

- `/v1/version` (configured or not) and an unconfigured gateway refusing with
  `503` before anything leaves;
- the exact FCM HTTP v1 message for Android (data-only, `HIGH`, ttl, collapse
  key) and iOS (generic alert, `mutable-content`, `apns-expiration`,
  `apns-collapse-id`), and the OAuth exchange (a JWT the stand-in verifies with
  the throwaway service account's public key), reused across pushes;
- signatures missing, forged, moved to another host or to another body;
- a clock 10 minutes off refused with the gateway's `now`, and the corrected
  retry accepted; a replayed nonce refused;
- the per-key (60/min) and per-token (30/min) limits, with `Retry-After`;
- the 3072-character ciphertext and 8 KiB body caps; junk bodies;
- a token FCM calls `UNREGISTERED` refused from then on without asking FCM; an
  FCM failure reported as `upstream`.

The FCM client (token caching, 401 refresh, failure classification) and the
deploy tool (first deploy with its migration and secret, redeploy without
either, refusals with the token cut out) run in Node against fakes. How the
pieces fit: [`push-gateway.md`](push-gateway.md); the bridge's side:
[`../../bridge/docs/push-notifications.md`](../../bridge/docs/push-notifications.md).
