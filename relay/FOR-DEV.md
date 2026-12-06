# FOR-DEV — uxnan-relay

Deferred developer work for the relay. (Human-only assets are in `relay/FOR-HUMAN.md`.)

> **`## Status` below is this component's canonical implementation status** — the
> root `AGENTS.md` points here instead of keeping its own inventory.

## Status

The relay is a **Cloudflare Worker + SQLite-backed Durable Object** that each
user's bridge deploys into the user's **own** Cloudflare account
(`uxnan-bridge relay setup`). It is optional: LAN and Tailscale stay direct and
need no relay. Alpha-functional, **49 tests green** (42 on the real Workers
runtime through Miniflare); the relay part of the suite passed against a relay deployed to a free
Cloudflare account (2026-10-02), shared links were then run live on a deployed Worker (2026-12-06: a `v1` Worker updated to `v2` through the bridge's own deploy path; a view and a Markdown file published, opened in a headless browser and revoked) and the push gateway is deployed and was probed live (see *Push gateway* below); the share and gateway test files themselves still run on the local runtime only. The package is private — its bundle ships
inside the bridge package — so there is no relay npm release any more.

**Implemented (DONE):**

- **Routes and protocol** (`@uxnan/shared/relay`, architecture/02a §5.10) —
  `/v1/host/<routingId>`, `/v1/connect/<routingId>`,
  `/v1/channel/<routingId>/<channelId>`, `GET /v1/version`; challenge →
  Ed25519-signed auth bound to route, relay host, routing id, channel and nonce
  → `ready`; close codes 4001–4011.
- **Authentication before forwarding** — host keys from the Worker's
  `UXNAN_HOST_KEYS`, a routing id bound to the first host that claimed it, one
  live control socket per bridge (`replaced`), phones admitted by the bridge's
  allow list or a one-time pairing ticket (SHA-256 only, single use, ≤ 15 min).
- **Revocation** — a phone removed from the allow list loses its live channel
  at once (`revoked`).
- **Several phones per bridge** — one channel per phone (`dial`), up to 8 at
  once; **several PCs per Worker** — one room per routing id.
- **Hibernation** — per-socket state in attachments, the room's state in
  SQLite (`meta`, `allowed`, `tickets`), alarms for the auth and dial deadlines,
  `ping`/`pong` answered by the runtime without waking the object (2 wake-ups
  in 3 idle minutes, measured).
- **Deploy by the bridge** — REST upload, `workers.dev` route, token never
  stored unless remembered (in the bridge: `bridge/src/relay/`).
- **Shared links** (architecture/02a §5.10.4) — a `ShareVault` Durable Object
  per link (ciphertext in ≤ 1 MiB rows, expiry alarm, 10 MiB cap), signed
  writes bound to a one-time in-memory challenge, owner-only replace/delete,
  and the static viewer page (strict CSP, WebCrypto decrypt, sandboxed frame
  under the no-network view policy). `/v1/version` reports `shares: 1`.
  **Verified live on a deployed Worker, 2026-12-06** (the dev Worker, updated
  from `v1` with the bridge's `deployRelay`): decrypted pages in a browser,
  a link without `#key` unreadable (the viewer says the link is incomplete,
  the sealed body is ciphertext), revoke answers 404 and the page says it is
  gone.
- **Push gateway** (architecture/02a §5.10.2, `src/push-gateway/`) — a second,
  separate Worker the publisher deploys once (`scripts/deploy-push-gateway.mjs`,
  REST only): `POST /v1/push` signed by the bridge's Ed25519 identity (route,
  host, timestamp ±5 min with the gateway's clock in the refusal, one-time
  nonce, body hash), a `PushLimiter` Durable Object per bridge key (SQLite
  nonces, an alarm deletes them) and per token SHA-256 (60/min and 30/min),
  3072-character ciphertext cap, dead tokens refused for 30 days, FCM HTTP v1
  with an OAuth token minted from the service-account secret and reused —
  data-only on Android, generic `mutable-content` alert on iOS. **Deployed
  2026-12-06** at `https://uxnan-push-gateway.gamas.workers.dev` (`docs/push-gateway.md`
  → *The published gateway*): version route, refusals and an FCM round trip
  with a made-up token (`410 unregistered`) verified live; a real push to a
  device is not yet checked.
- **Tested against the real runtime** — `startLocalRelay` runs the deployed
  bundle on workerd; the bridge's relay e2e and the phone's opt-in integration
  test use it too.

**Closed — do not rebuild:** the Node relay server (`x-role` / `x-session-id`
pairing by session id, per-IP rate limiting, CSWSH `Origin` check, the
`uxnan-relay` CLI and `RELAY_PORT`), `/trusted-session/resolve` (manual-code
pairing lives in the bridge's `GET /pair/resolve?code=`), and **any push on the
relay** (the bridge delivers push to FCM itself). The items once listed here —
multi-session `mac` registration, auth on forwarding, a Docker image for the
Node server, a CLI update notice — are done by the new design or no longer
apply: one room per bridge, signed auth on every socket, nothing to host, and
the bridge reports the deployed relay's version (`relay/status`) and deploys
the one it ships (`relay/update`).

## Pending

- [ ] **Device validation.** The relay passed its suite against a deployed
      relay, and the bridge and phone each passed against the local runtime;
      the full path — a real phone on mobile data pairing by QR through a relay
      the bridge deployed, then reconnecting as trusted — still has to be run
      on a device and recorded here.
- [ ] **Self-hosting the same Worker outside Cloudflare.** Run this bundle on the
      open-source Workers runtime (workerd) on a machine the user controls, for
      people who do not want a Cloudflare account. Same Worker, same protocol;
      what is owed is the packaging (config, TLS in front, how the bridge is
      pointed at it — `relay use` already accepts any `wss://` relay) and its
      docs. Maintainer decision: later.
