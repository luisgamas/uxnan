# FOR-HUMAN — uxnan-bridge

Assets only a human can provide (credentials, signing keys, binaries). The bridge
always builds and runs without them — a missing asset degrades a feature, never the
build.

_The bridge's own identity needs no secrets_ — its Ed25519 key is generated and
stored in the OS keychain at runtime (no key files to provide).

## Pending human asset

- [ ] **iOS APNs auth key** — create it in the Apple Developer console (needs a
      **paid** Apple Developer enrollment) and upload the `.p8` to Firebase → Cloud
      Messaging → Apple app configuration (Key ID + Team ID, bundle id
      `dev.luisgamas.uxnanmobile`). Then the push gateway's FCM path delivers to
      iOS too. Cross-ref: `uxnanmobile/FOR-HUMAN.md`.

## Operational setup (done on the maintainer's PC; required per machine)

These are not pending dev work — they're per-machine setup. Full how-to is in
[`docs/`](docs/):

- **Agent CLIs — install + login** — the bridge spawns each vendor's **official
  local CLI** over stdio and uses **your** existing login/billing; it stores no API
  keys. Install + log into each active agent you want (OpenCode, Claude Code,
  Codex, pi, Antigravity, Zero, Grok); a missing/logged-out CLI just shows
  `available: false`.
  Per-agent details
  + overrides: [`docs/agents.md`](docs/agents.md), [`docs/installation.md`](docs/installation.md).
- **`browseRoots`** — the folder(s) the phone may browse (e.g. your `Documents`).
  The browse API is root-confined, but the agent process is not OS-sandboxed beyond
  its access mode (the shared `accessMode`), so pick a folder you're comfortable giving a coding agent.
  Config: [`docs/configuration.md`](docs/configuration.md).

## Cross-references (assets owned by other components)

- **Firebase client config** (`google-services.json`, `GoogleService-Info.plist`)
  belongs to the **mobile app** (`uxnanmobile/FOR-HUMAN.md`).
- The **relay** needs no push credential — it carries no push traffic. The push
  gateway's credentials live only in that Worker (item above); the bridge holds
  none, so `~/.uxnan/firebase-service-account.json` is no longer read and can be
  deleted from this PC (the gateway is deployed: `relay/docs/push-gateway.md`).
