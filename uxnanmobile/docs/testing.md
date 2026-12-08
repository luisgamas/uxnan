# Testing & validation — uxnanmobile

![Analyze](https://img.shields.io/badge/flutter_analyze-very__good__analysis-0175C2?style=for-the-badge&logo=dart&logoColor=white)
![Tests](https://img.shields.io/badge/flutter_test-unit_%2B_widget-02569B?style=for-the-badge&logo=flutter&logoColor=white)
![DB](https://img.shields.io/badge/drift-in--memory_in_tests-003B57?style=for-the-badge&logo=sqlite&logoColor=white)

How to run the checks, how the tests are organized, the patterns they use, and
what still needs a real device or a live bridge. (For the **Node** side —
`bridge`/`relay`/`shared` — see
[`../../bridge/docs/testing.md`](../../bridge/docs/testing.md) and
[`../../relay/docs/testing.md`](../../relay/docs/testing.md).)

## Commands

Run from `uxnanmobile/`:

```bash
flutter pub get
flutter gen-l10n            # after editing l10n/*.arb
flutter analyze            # very_good_analysis, strict — must be clean
flutter test               # the whole suite
flutter test test/unit/application/thread_manager_test.dart   # one file
flutter build apk --debug  # native Android build (analyze/test do NOT catch native issues)
dart format lib test       # formatting (also wraps long lines)
```

Quality gate before calling anything done: **`flutter analyze` clean +
`flutter test` green**, and a `flutter build apk --debug` after touching native
config (Gradle/manifest/plist) or renaming the applicationId.

## Layout

```text
test/
├── unit/
│   ├── core/            # extensions, small utils
│   ├── domain/          # entities, value objects, codecs, services
│   ├── application/     # coordinators, managers, processors
│   ├── infrastructure/  # transport, crypto, drift repositories
│   └── presentation/    # providers, theme
├── widget/presentation/ # screen + widget tests
└── integration/         # opt-in tests against real processes (below)
```

Convention: every public function gets a test (AGENTS.md, ALPHA rule). Mirror the
`lib/` path under `test/unit|widget/`.

## Patterns used here

- **In-memory drift.** Repository/manager tests open
  `UxnanDatabase.forTesting(NativeDatabase.memory())` — no files, fast, isolated.
- **Fake `RpcSend`.** `ThreadManager`/`GitActionManager` take a `sendRequest`
  function; tests pass a fake that records the method and returns a canned
  `RpcMessage.response(...)`. Unknown methods return an empty result so
  best-effort calls (`thread/archive`, …) degrade exactly like in production.
- **The relay's fake bridge.** `test/support/relay_fakes.dart` holds
  `relayStatusJson(...)` (a `RelayStatus` in the exact `shared/` shape), a
  `FakeRelayBridge` that answers `relay/*` (refusals, lost requests, held
  answers to see progress) and an in-memory action store. Relay screen tests
  run the **real** `RelayManager` over it rather than overriding its status,
  so what is asserted is what the bridge's answer does to the screen.
- **The share fake bridge.** `test/support/share_fakes.dart` holds
  `shareRecordJson(...)` / `shareListJson(...)` (the `shared/` shapes) and a
  `FakeShareBridge` answering `share/*` and `settings/set`; the shared-links
  section and the view's share sheet run the **real** `ShareManager` over it.
- **`ProviderContainer` overrides.** Provider tests build a `ProviderContainer`
  with `overrides:` (e.g. override `agentsProvider`), `await` the future, then
  read the derived provider.
- **Widget harness.** Widget tests wrap the screen in `ProviderScope(overrides:
  [...])` + `MaterialApp.router` with a tiny `GoRouter` and the app's
  `AppLocalizations` delegates; stream providers are overridden with
  `Stream.value(...)`. The default test window is **800×600** — keep modal
  sheets scrollable so they don't overflow there.
- **Workspace viewer regression layers.** Pure presentation tests cover file
  classification, README HTML normalization (tables, `<kbd>`/`<sub>`/`<sup>`),
  GitHub block splitting (alerts, `<details>`, fenced-code immunity), safe
  relative-resource resolution and GIF/SVG detection; unit tests cover remote
  media-type resolution (payload signature over header), caching, and the
  https/size guards through a stubbed Dio adapter. Widget tests drive the real
  viewer through mocked workspace RPC responses and a stubbed remote loader —
  an extensionless shield, a badge-sized slot whose fetch fails, alert
  callouts, a disclosure that only reveals its body on tap, task
  lists/tables/highlighted fences, and a **real-world README shape** (layout
  table with a demo image, `<picture>`, `<kbd>` chips, alerts, disclosures, odd
  fence languages) asserted to render with nothing dropped — while the bridge
  suite asserts exact PDF base64 and size-limit behavior. That last fixture is
  the standing guard for the regression where "more GitHub support" cost the
  document its own content: the Markdown work was validated by diffing
  normalization against the previous implementation over 29 widely-used
  external READMEs (React, VS Code, Deno, Kubernetes, Storybook, Windows
  Terminal, appwrite, n8n, …) and rendering each one — the diff must stay empty
  except for deliberate improvements, and no document may raise a layout error. `flutter build apk --debug` additionally compiles the
  native PDFium integration; see [`file-viewer.md`](file-viewer.md).
- **Simulated bridge.** Transport/coordinator tests run a persistent in-memory
  "bridge" peer to exercise the handshake, RPC round-trips, notifications and
  reconnect without a network.
- **Opening a conversation.** `conversation_open_test` pumps the real
  `ConversationScreen` over a real `ThreadManager` and in-memory store and
  checks the frames a person sees: the first painted frame of a conversation
  shown before has its messages, rests at the newest one (offset 0 of the
  reversed timeline) and built only what fits; it stays there frame after
  frame; a conversation never read shows the loader — never "No messages
  yet" — until its page is answered; the rail jumps to a user message far up;
  "show earlier" leaves what is read in place; jump to latest returns to the
  newest. Note the navigator builds a pushed route **offstage** for its first
  frame (hero measurement); the second pump is the first painted frame.
  `timeline_scroll_controller_test` covers the reversed timeline: opening at
  the newest laying out only what fits, following while the newest grows,
  and a reader who scrolled away kept still when the newest grows, a message
  arrives or the keyboard rises; held offsets and jump to newest.
  `conversation_message_list_rebuild_test` checks that a message arriving
  below keeps every bubble's element, and `thread_manager_open_test` the
  opening windows, the read-ahead and the `reading` state.
- **Bounded history (plans/046).** Pages, previews and `work` runs are fed in
  the exact `shared/src/models/history.ts` shapes:
  `thread_manager_history_test` (runs with their thoughts stored as served, a
  delta growing the thought it continues or opening one at the end, an
  unchanged answer never rewritten, paging from `offset`, a `-32011` page
  kept local, a mid-turn run plus later live steps stored as one run; and the
  history watcher: no timer re-reads, `stream/history/changed` re-reads the
  open conversation once, a burst during a read is one follow-up, another
  thread's change is ignored),
  `work_runs_test` (`appendThinkingSegment`, thought folding),
  `bridge_turn_detail_repository_test`,
  `file_edits_loader_test`, and `bounded_history_widgets_test` (a run's steps
  read only when its log opens, offline then on reconnect, the lazy detail
  screen, thought rows: one line, opened in place, a live one pinned to its
  end, a cut one opened whole). `session_coordinator_test` injects a slow
  background decoder and asserts a large frame is never overtaken by the small
  ones behind it;
  `json_payload_decoder_test` also runs a real `Isolate.run`.
- **Crypto vectors.** The E2EE primitives are checked against RFC 8032/7748/5869
  and NIST AES-GCM vectors. Plus a **cross-language interop vector** for the
  envelope AAD: a fixed key/nonce/AAD/plaintext whose ciphertext+tag are produced
  by the bridge's Node `crypto` and decrypted by the app's `AesGcm` (the same
  bytes are asserted from the bridge side in `bridge/test/transport/crypto.test.ts`).
  This is the artifact that proves the two `buildEnvelopeAad` implementations
  agree byte-for-byte — a mismatch would make the app and the bridge mutually
  undecryptable.

## The relay, against the real relay

`test/integration/relay_local_test.dart` drives the phone's `RelayClient`
against the **real** relay Worker on the Workers runtime (workerd, through
Miniflare) — the same bundle the bridge deploys. A small Node script,
[`../tool/relay_e2e/local_relay_host.mjs`](../tool/relay_e2e/local_relay_host.mjs),
starts it, authenticates as a bridge on the host route, opens a pairing window
with a one-time ticket and echoes on every phone channel; the test pairs with
the ticket (once), connects again as a trusted phone, and checks the relay's
refusals (`notAllowed`, `bridgeOffline`). It needs Node and the relay built,
so it is skipped unless asked:

```bash
npm run build -w uxnan-relay            # from the repository root
UXNAN_RELAY_E2E=1 flutter test test/integration/relay_local_test.dart
```

The unit tests (`relay_client_test.dart`, `transport_selector_test.dart`)
cover the same protocol against a fake room that answers with the frames and
close codes of `relay/src/room.ts`, including the exact string the phone signs.

## What automated tests do NOT cover (verify manually)

These need a real device and/or a live bridge+relay; defer until reachable:

- **On-device flows:** pairing QR scan → handshake, push notifications and the
  notification-tap deep-link (needs Firebase native config and a deployed push
  gateway — see `FOR-HUMAN.md`),
  camera permission, speech-to-text. Also verify an Android cloud/device-transfer
  restore and an iOS device restore require re-pairing (the secure phone identity
  must not migrate), then confirm profile activity rehydrates from the bridge.
- **Live bridge contracts:** the exact JSON shapes of `sync/changes`,
  `git/status`, `agent/*`, and the advanced `approval`/`plan`/`subagent`/
  `compaction`/`assistant_response_boundary` payloads are decoded with
  **tolerant** parsers; confirm field names against a real bridge / a real
  Codex/Claude turn.
- **Native build correctness** beyond compilation (run the APK on a device).

When you add a feature that can only be fully verified this way, leave a
`FOR-DEV:` marker and note it in [`../FOR-DEV.md`](../FOR-DEV.md) rather than
claiming it verified.

## Counting what a delta rebuilds

Frame times need a phone; *how much is rebuilt* does not.
`test/widget/presentation/conversation_message_list_rebuild_test.dart` streams
40 deltas into a reply below 8 settled messages (Markdown with a fenced block),
the reply carrying a code block and a 640×640 image, and counts — by widget
identity, element by element — what each delta built again inside the settled
bubbles, how many image byte buffers the reply's image went through, how many
base64 payloads were decoded (`Base64BytesCache.decodes`) and how many syntax
parses ran (`HighlightParseCache.parses`). It prints one line:

```
rebuild harness: settled bubble rebuilds=0 settled element rebuilds=0
  image byte buffers=1 base64 decodes=0 highlight parses=0 live rebuilds=40
  pump total=360.4ms
```

and asserts the zeros. Before `ConversationMessageList` kept settled bubbles
(2026-12-05) the same harness gave 320 bubble and 37 760 element rebuilds, 41
image buffers (a full decode per delta) and 39 highlight parses; the pump total
(debug JIT, relative only) went from 1.7–2.5 s to 0.34–0.40 s. A change to the
timeline's render path keeps these at zero or says why.

The connection log has its own layers: `connection_error_reason_test` (what
the transport throws → reason), the *connection log* group of
`transport_selector_test` (each dial, sighting, handshake, relay answer and
*no route*, and that no address, routing id or error text is ever stored),
`connection_log_test` (capacity, persistence, the recorder's reading of the
session's streams, the copied report with and without checks),
`connection_diagnosis_test` (one test per cause), `connection_check_test` (a
run always holds the same eight checks), `connection_checks_test` (the runner
over fake probes: every outcome of every check, the order they run in, a held
session never opened again, another PC's session never ended, cancelling),
`session_connection_check_probes_test` (the real probes over a mocked
coordinator: waiting for an attempt under way instead of starting a second),
the selector's *reach* group (a knock closes its socket and never handshakes),
`relay_client_test`'s *reach* group, `connection_details_screen_test` (eight
rows updating in place, the log only as a link, the wide layout, 320 dp in
Spanish) and `connection_log_screen_test` (newest first, filters, the whole
redacted copy).

## Measuring how a reply renders while it streams

Streaming smoothness cannot be asserted from a widget test — it is frames on a
real phone. Whenever you touch the conversation's render path, measure it the
same way, or the numbers below mean nothing.

**Never measure this in a debug build.** Debug runs the JIT with assertions on,
so its build times are not the app's. This is not a technicality: the stutter was
once assumed to be "just debug", and it was not.

1. **Add a probe** (it is deliberately not kept in the tree — a probe that
   reports per frame doubles the work it measures). Gate it on `!kReleaseMode`,
   register `SchedulerBinding.instance.addTimingsCallback`, count one rebuild per
   call to `ThreadManager._rebuildActiveTimeline` with the live turn's
   `streamedLength`, and print **one line every 3 s**:

   ```
   UXPROBE mode=profile window=3s rebuilds=17 chars=8639
           build p50=1.3 p95=8.8 max=18.4 raster p50=3.8 janky=3/344
   ```

2. **Build and install** — profile signs with the debug keystore, so it upgrades
   over the installed app and the local database survives:

   ```bash
   flutter build apk --profile --dart-define=ENABLE_LOGGING=true
   adb install -r build/app/outputs/flutter-apk/app-profile.apk
   ```

3. **Capture** `adb logcat -s flutter` while asking for **one long reply
   containing code** — the most expensive shape, since it pays Markdown and
   syntax highlighting. Aim past 5 000 characters: below that nothing has ever
   shown up.

4. **Read it by reply length, not in aggregate.** The failure mode this path is
   prone to is cost that *grows with the reply*, which an average hides.

**Baseline to compare against** (Galaxy A55, profile, replies over 4 500 chars,
after the settled-chunk split of 2026-08-11): build p95 ≈ **11 ms**, worst frame
≈ 22 ms, dropped frames ≈ **1.2 %**, raster flat at ≈ 3.7 ms, and — the part that
matters — p95 **flat or falling** as the reply grows. Before that change the same
phone gave p95 28.1 ms, 7.0 % dropped, and p95 climbing 18 → 36 ms from 5 k to
11 k characters.

A raster time that stays near 3.7 ms while build time climbs means the cost is
building and laying out widgets, not drawing them — do not go looking at the GPU.
