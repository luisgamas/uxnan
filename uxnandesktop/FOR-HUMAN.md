# FOR-HUMAN — uxnan-desktop

Assets and credentials that **only a human can provide**. The app must always
build and run without them (graceful degradation); a missing asset may downgrade
a feature but must never break startup or the build. Never commit real secrets —
only this checklist and the inline `FOR-HUMAN:` markers describing what's needed.

(Distinct from [`FOR-DEV.md`](FOR-DEV.md), which tracks deferred *code* work.)

## Open items

- [ ] **Self-hosted GitLab, a subgroup, a fork and protected-branch rules for live
      validation** (GitLab support). gitlab.com is validated live against a private
      sandbox project (`docs/gitlab-sandbox-runbook.md`); what one gitlab.com
      account cannot produce is not. **What:** `glab auth login --hostname <host>`
      for a self-hosted instance — ideally one with a separate SSH host — plus, on
      any instance, a sandbox project **inside a subgroup**, a **fork** of it by a
      second account (or a project the first account may fork), a protected
      `main`, and the approval / pipeline / discussion-resolution rules enabled.
      **Where:** nothing is stored in the repo; the account lives in `glab`'s own
      keyring. **Config:** run `node scripts/gitlab/capture-sandbox.mjs` against
      it (point `SANDBOX` in the script and `SANDBOX` in
      `src-tauri/tests/gitlab_live.rs` at the new project, both allowlists), then
      the live suite — the merge policy against real rules, a merge request from
      a fork, and the SSH-host mapping are the cases still unexercised. Inline
      marker: `src-tauri/src/source/gitlab/fixture_tests.rs`.

Agent marks are **favicon-first by design**: a catalog entry
carries a `favicon` domain, the backend fetches it once per app run and inlines
it, and only four flagship marks ship as assets (`claudecode`, `codex`,
`openclaude`, `zero`). Adding an SVG for the rest is deliberately **not** wanted
— see [`docs/agent-launch.md`](docs/agent-launch.md).

## Needed for distributable / signed release builds

> The CI/CD pipeline (see `FOR-DEV.md → "CI/CD — release builds"`) can produce
> **unsigned** artifacts without these (degraded: OS "unknown publisher"
> warnings). They're required for a clean, signed, auto-updating release. Supply
> each as a **GitHub Actions repository secret** consumed by `release-desktop.yml`.

- [ ] **Code-signing identities (OS — paid, OPTIONAL)** (release) — to remove the OS
      "unidentified developer" / SmartScreen warnings on distributed builds. Supply
      each as a GitHub Actions secret consumed by `release-desktop.yml`:
      - **Windows** — code-signing cert (SignTool / `WINDOWS_CERTIFICATE` + password).
      - **macOS** — Apple Developer ID + notarization (`APPLE_CERTIFICATE`, `APPLE_ID`,
        team id, app-specific password). **Not required to ship macOS today:** CI
        already produces an **experimental, ad-hoc-signed** build (no Apple account
        needed), which users authorize by hand (see `docs/install-macos.md`); this
        cert is the *optional* upgrade to a warning-free, notarized install.
        **When it lands, the bundled bridge must be re-signed too:** the
        installer carries a Node.js binary and the keyring addon
        (`bridge-runtime/`, `docs/bridge-runtime.md`). Notarization accepts only
        Developer-ID-signed, hardened-runtime, timestamped code without
        `get-task-allow` — the official `node` carries `get-task-allow` and the
        addon is unsigned — so both are re-signed with this identity and the
        entitlements Node needs (`allow-jit`, `allow-unsigned-executable-memory`,
        `disable-library-validation`) before the app is signed. Re-signing
        changes the program the macOS keychain trusts: existing bundled bridges
        may ask once for keychain access after that update.
      - **Linux** — optional GPG for `.deb`/`.rpm` (spec §5.1).

      **Unrelated to the updater key** (free, already configured). The
      creation / rotation / storage procedure for both kinds of secret — and
      why none of them ever enters the repo — is documented in
      `docs/updates.md` → *Keys & certificates*. When a certificate lands,
      record its fingerprint/expiry in the platform matrix's `signing` block
      (`tests/platform-support.json`) — announcing `signed` without it fails
      the suite and the release gate.

## Deferred until later phases (no action needed yet)

- [ ] **GitHub OAuth App `client_id`** (only for the *native* GitHub sign-in follow-up
      — `FOR-DEV.md → "GitHub integration — follow-ups"`). **Not needed today:** the
      shipped GitHub integration signs in through the local **`gh` CLI**, so it needs no
      app registration. It becomes relevant only if we add the OAuth **device-flow**
      login (to work without `gh` installed).
      - **What/Where:** register a **GitHub OAuth App** (Settings → Developer settings →
        OAuth Apps), tick **"Enable Device Flow"**, and provide its **public**
        `client_id` (a device-flow app needs **no client secret**). It would be wired
        into the (future) native auth path, not into any file today.
      - **Config:** none until the native-auth follow-up lands.
