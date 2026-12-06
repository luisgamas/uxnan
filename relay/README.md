# uxnan-relay

![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Worker_%2B_Durable_Object-F38020?style=for-the-badge&logo=cloudflare&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-ESM-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![E2EE](https://img.shields.io/badge/sees-only_sealed_envelopes-0a0a0a?style=for-the-badge&logo=letsencrypt&logoColor=white)
![Role](https://img.shields.io/badge/role-optional_%2F_your_own_account-blue?style=for-the-badge)

The relay lets the [Uxnan](../README.md) phone app reach your PC's
[bridge](../bridge/README.md) from **another network** — mobile data, a café, the
office — without a VPN. It is a **Cloudflare Worker with one SQLite-backed
Durable Object per bridge**, and it runs in **your own free Cloudflare account**:
the bridge deploys it there for you (`uxnan-bridge relay setup`). Uxnan hosts no
relay and has no server in the path.

The relay first checks who is connecting — the bridge and each phone sign a
challenge with their Ed25519 identity key — then turns into a blind pipe. Every
byte after that is the documented E2EE handshake and AES-256-GCM envelopes,
which the relay cannot read. Uxnan Desktop never uses it: it talks to the bridge
on the same machine over the local control channel.

The same Worker also holds your **shared links**: a page you share from Uxnan
is encrypted by the bridge before it is uploaded, and the key that opens it
travels only in the link's `#fragment`, which a browser never sends. The Worker
stores and serves ciphertext it cannot read (see *Shared links* below).

This package also builds a **second, separate Worker: the push gateway**
(`src/push-gateway/`). It is not part of your relay and never ships with the
bridge: the app's publisher deploys it once, with the app's Firebase
credentials, and every bridge sends background push through it — sealed for
the phone, so the gateway forwards what it cannot read. See
[`docs/push-gateway.md`](docs/push-gateway.md).

> **Status:** alpha-functional — the relay, the bridge's deploy and control
> (`relay/*`, `uxnan-bridge relay …`) and the phone's relay client are built and
> tested against the real Workers runtime and a relay deployed to Cloudflare.
> Still optional: LAN and Tailscale need no relay at all. The desktop and phone
> screens for it are not built yet (the CLI is the way in today). Details in
> [`FOR-DEV.md`](FOR-DEV.md); history in [`CHANGELOG.md`](CHANGELOG.md).

## When you need it

Most of the time, you do not. When the phone and the PC share a network — the
same Wi-Fi, or a Tailscale tailnet — the phone reaches the bridge **directly**,
and it always tries those addresses first. The relay covers the one case the
direct paths cannot: a phone on another network with no VPN. The user guide is
[`docs/connecting.md`](../docs/connecting.md).

## How a user gets one

Through the bridge, never by hand:

```bash
uxnan-bridge relay setup --account <cloudflare-account-id>   # asks for an API token
```

The bridge uploads the Worker it ships into that account, adds its own public
key to the Worker's `UXNAN_HOST_KEYS`, enables `workers.dev`, and from then on
keeps a control socket open to it. Paired phones learn the relay through the
bridge's shared settings and use it when no direct address answers. The token
is used for the deploy and dropped unless `--remember` keeps it in the system
keyring. Full flow, token permissions and the manual path for developers:
[`docs/deploy.md`](docs/deploy.md).

## How it works

```mermaid
sequenceDiagram
  participant B as 🌉 bridge
  participant R as 🔁 relay (room for routingId)
  participant P as 📱 phone
  B->>R: /v1/host/<routingId> · challenge → host-auth (signed) → ready
  B->>R: allow {trusted phone keys}
  P->>R: /v1/connect/<routingId> · challenge → phone-auth (signed) → (wait)
  R->>B: dial {channel}
  B->>R: /v1/channel/<routingId>/<channel> · challenge → channel-auth → ready
  R->>P: ready
  Note over P,B: from here: E2EE handshake + sealed envelopes, forwarded verbatim
```

- **Routes.** `/v1/host/<routingId>` (the bridge's control socket),
  `/v1/connect/<routingId>` (a phone), `/v1/channel/<routingId>/<channelId>`
  (the bridge's side of one phone's pipe), and `GET /v1/version`
  (`{ name, protocol, version }`). Anything else is `404`; a route opened
  without a WebSocket upgrade is `426`.
- **Auth.** On every socket the relay sends a challenge nonce; the client signs
  `relaySigningMessage` — route, relay host, routing id, channel id and nonce —
  with its Ed25519 key, so a signature cannot be replayed on another route,
  relay or channel. A host key must be in the Worker's `UXNAN_HOST_KEYS`, and
  the first host that claims a routing id keeps it. A phone must be on the
  bridge's allow list (`allow` frame) or present a one-time pairing ticket.
- **Pairing tickets.** When you show the pairing QR, the bridge sends the relay
  the SHA-256 of a fresh 32-byte ticket with a time-to-live (`ticket`, at most
  15 minutes; the bridge uses its pairing window). The QR carries the ticket;
  the relay admits one phone presenting it, once, then forgets it. The E2EE
  handshake behind it is still gated on the bridge's pairing window.
- **Revocation.** Removing a trusted phone resends the allow list; the relay
  closes that phone's live channel at once (`revoked`, 4010).
- **Several phones.** Each phone gets its own channel; the bridge runs the same
  secure session over each as on the LAN.
- **Several PCs.** One Worker per Cloudflare account serves every PC set up on
  it: each PC adds its key to `UXNAN_HOST_KEYS` and has its own room.
- **Idle costs nothing.** The room uses the WebSocket Hibernation API: between
  messages it is evicted from memory, its sockets stay open, and the bridge's
  30-second `ping` is answered `pong` by the runtime without waking it. Per-socket
  state lives in hibernation attachments and the room's SQLite storage.
- **What it stores.** The bound host key, the trusted phone keys, and the
  SHA-256 of any open ticket — nothing from the traffic. Plus, for shared
  links, ciphertext it has no key for (below).
- **Limits.** Control frames ≤ 64 KiB; ≤ 64 trusted phone keys; ≤ 8 phones
  connected at once; ≤ 32 sockets per room; 10 s to answer the challenge; 10 s
  for the bridge to open a dialled phone's channel.

## Shared links

A shared link is `https://<worker>/s/<shareId>#<key>`. The bridge seals the page
(AES-256-GCM, a key derived per link from a secret in the PC's keyring) and
uploads only the sealed bytes; the Worker never sees the key, the title or the
content.

- **Storage.** One SQLite-backed Durable Object (`ShareVault`) per link: the
  publishing PC's host key, the revision, the size, when it expires, and the
  ciphertext in rows of at most 1 MiB. At most 10 MiB of page per link. An
  expiry alarm deletes it; a read after the expiry refuses it and deletes it.
  A read never creates storage: the tables are made by the first signed write.
- **Writes are signed.** `POST /v1/shares/<id>/challenge` hands out a one-time
  nonce (kept in memory, 60 s); `PUT`/`DELETE /v1/shares/<id>` carry the
  bridge's host key and its Ed25519 signature over the operation, the Worker's
  host, the link, that nonce and the SHA-256 of the body — no replay, no
  moving a signature to another link or other content. Publishing needs a key
  in `UXNAN_HOST_KEYS`; only the PC that published a link may replace or
  delete it, even after it stopped hosting.
- **Reading.** `GET /s/<id>` is a static page, the same for every link, with a
  strict policy (only the Worker's own script and stylesheet, fetches only to
  itself). Its script takes the key from the fragment, fetches
  `GET /v1/shares/<id>`, decrypts in the browser and draws the page in a
  sandboxed frame (`allow-scripts` only — an opaque origin that cannot read the
  page around it) under the agent views' no-network policy.
- **Anyone with the full link can read it.** That is the point of a link; the
  apps say so when you create one, and every link can be revoked or given an
  expiry.

The routes, the envelope and the signed message are defined once in
[`@uxnan/shared/relay`](../shared/src/relay/share-protocol.ts); the spec is
`architecture/02a` §5.10.4.

The close codes (`RELAY_CLOSE`, 4001–4011), frames and limits are defined once
in [`@uxnan/shared/relay`](../shared/src/relay/protocol.ts); the
cross-component spec is
[`architecture/02a-system-architecture.md`](../architecture/02a-system-architecture.md)
§5.10.

## Develop

```bash
# from the repository root (npm workspaces)
npm run build -w uxnan-relay       # esbuild bundles → dist/worker/uxnan-relay.js and dist/push-gateway/uxnan-push-gateway.js, + the local launchers
npm test -w uxnan-relay            # build, then 49 tests (42 on the real Workers runtime through Miniflare)
npm run typecheck -w uxnan-relay   # Worker types + Node-side types
```

The root `npm run build` builds `shared` → `relay` → `bridge`; the bridge's own
build copies the Worker bundle into its package (`dist/relay-worker/`), which is
what `relay setup` / `relay update` deploy.

The package is **private** (not published to npm). It exports:

- `uxnan-relay/worker-bundle` — the single ES module uploaded to Cloudflare;
- `uxnan-relay/local` — `startLocalRelay({ hostKeys })`, which runs that same
  bundle on the real Workers runtime through Miniflare. The relay's tests, the
  bridge's relay end-to-end tests and the phone's opt-in integration test all
  use it;
- `uxnan-relay/local-push-gateway` — `startLocalPushGateway({ serviceAccount?,
  upstream })`, the push gateway bundle on the same runtime with every request
  it makes to Google answered by `upstream`. The gateway's tests and the
  bridge's gateway-client tests use it.

Source: [`src/worker.ts`](src/worker.ts) (routing, `/v1/version`),
[`src/room.ts`](src/room.ts) (the relay's Durable Object),
[`src/share-vault.ts`](src/share-vault.ts) (one Durable Object per shared link),
[`src/viewer/`](src/viewer/) (the shared-link viewer page and its script,
bundled into the Worker), [`src/crypto.ts`](src/crypto.ts),
[`src/local/start-local-relay.ts`](src/local/start-local-relay.ts),
[`scripts/build.mjs`](scripts/build.mjs). The push gateway:
[`src/push-gateway/`](src/push-gateway/) (Worker, `PushLimiter` Durable
Object, FCM client), its deploy tool
[`src/tools/deploy-push-gateway.ts`](src/tools/deploy-push-gateway.ts) and
[`scripts/deploy-push-gateway.mjs`](scripts/deploy-push-gateway.mjs).

## Docs

[Deployment](docs/deploy.md) (by the bridge; by hand for developers; free-plan
limits) · [testing](docs/testing.md) (local runtime and a deployed relay) ·
[push gateway](docs/push-gateway.md) (what it is, deploying it once, testing it)
· [connecting the phone](../docs/connecting.md) (user guide).

The relay carries no push: background push goes from the bridge through the
push gateway — see [`bridge/docs/push-notifications.md`](../bridge/docs/push-notifications.md).
