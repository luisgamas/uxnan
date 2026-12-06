# Push & local notifications — how they work, setup, testing

![Android](https://img.shields.io/badge/Android-ready-3DDC84?style=for-the-badge&logo=android&logoColor=white)
![iOS](https://img.shields.io/badge/iOS-pending_APNs-000000?style=for-the-badge&logo=apple&logoColor=white)
![Push](https://img.shields.io/badge/delivery-sealed_via_push_gateway-FFCA28?style=for-the-badge&logo=firebase&logoColor=black)
![Gateway](https://img.shields.io/badge/gateway-deployed-brightgreen?style=for-the-badge)

How notifications work in Uxnan, what a push carries and who can read it, how
the publisher's push gateway is set up, how to point a self-built app at your
own, and how to test it. The gateway is **deployed**; everything also builds
and runs without one — background notifications simply stay off, and say so,
when none is configured.

> **The bridge seals, the gateway forwards.** For each event the bridge seals a
> small payload to the phone's own push key and hands only the ciphertext and
> the phone's token to the **push gateway** — one Cloudflare Worker the app's
> publisher runs with the app's Firebase credentials. The gateway, Firebase,
> Apple and Cloudflare carry a token and ciphertext; only the phone opens it.
> The bridge holds no Firebase credential, so a phone installed from the store
> gets background push from any user's bridge. Spec: architecture/02a §5.9.5
> (the seal) and §5.10.2 (the gateway).

---

## 1. What you get

Two independent surfaces:

| Kind | When it fires | Needs the gateway? |
|---|---|---|
| **Local notification** | App **open**: an agent turn completes or errors (the bridge's `stream/turn/*` events), or an agent starts waiting on you — an approval or a question card arrives (`stream/content/block`). Shown by the app itself; a "needs you" one is keyed by the request id and removed when the request is answered on any client (`stream/approval\|question/resolved`). | No |
| **Background push** | App **backgrounded or closed**: a turn completes or errors, an agent waits on you (one per request), or such a request is settled anywhere (a `resolved` push that takes the notification back). | Yes |

Each kind follows the phone's preferences (*Settings → Notifications*: replies,
needs you, errors → `NotificationPreferences { turnCompleted, needsInput,
turnError }`) and the bridge-wide switches `pushEnabled` / `pushOnAgentDone` /
`pushOnAgentNeedsInput` / `pushOnAgentError` ([`configuration.md`](./configuration.md)).

### What a push carries — and who can read it

A push carries a `SealedPushPayload` (`@uxnan/shared`): the event, the
conversation's title, the agent's name, the project's name and a short
preview — the reply's opening, the error, the approval's action or the
question — at most 240 characters. It is **sealed to the phone's push key**:

- At `notifications/register` the phone sends, over the encrypted session, its
  FCM token and the public half of an X25519 key whose private half never
  leaves its secure storage (`pushKey`).
- The bridge seals each payload to that key with a fresh X25519 key pair,
  HKDF-SHA256 and AES-256-GCM (`src/push/push-seal.ts`) — the session's own
  primitives — and sends only the base64 ciphertext.
- The phone opens it in its background handler and writes the notification in
  the app's language. Anything that does not open is dropped unseen; each push
  is shown once.

On Android the push is data-only, so nothing readable is shown by the system.
On iOS (once iOS push is wired) the system shows the gateway's fixed text
("New activity from your agents") until the app's notification extension
replaces it — see `uxnanmobile/FOR-DEV.md`.

---

## 2. The delivery flow

```text
agent turn ends / waits on you / request settled ─► bridge (PushService)
   │ seal for each registered phone's pushKey (X25519 + HKDF-SHA256 + AES-256-GCM)
   │ POST <pushGatewayUrl>/v1/push { platform, token, ciphertext, collapseKey?, ttl? }
   │   signed with the bridge's Ed25519 identity (route, host, time, nonce, body hash)
   ▼
push gateway (the publisher's Worker) ─► FCM HTTP v1 ─► phone ─► opens, shows, tap opens the thread
```

- The phone registers over the live E2EE session (`notifications/register`);
  the bridge keeps `{ token, platform, pushKey, preferences }` per session in
  `~/.uxnan/push-state.json` and answers `{ registered, reason? }` —
  `reason: 'noGateway'` when no gateway is configured, `'disabled'` when
  `pushEnabled` is off. The registration is kept either way.
- A token the gateway reports gone (`410 unregistered`) is dropped; the phone
  registers its new one on its next connection.
- The gateway refuses a clock more than 5 minutes off and answers with its own;
  the bridge keeps the difference and retries once — two clocks never have to
  agree.

### Do I need the relay?

No. Push does not go through the relay in any way: the bridge talks to the
gateway over HTTPS on whatever network the PC has. Local notifications ride
whatever channel the app is on (LAN, Tailscale or your relay).

---

## 3. Current status

- **Code:** complete on the bridge, the gateway (`relay/src/push-gateway/`) and
  the phone (Android), tested end to end against the gateway on the real Workers
  runtime with Google replaced by a stand-in.
- **Gateway:** deployed (2026-12-06) at `https://uxnan-push-gateway.gamas.workers.dev`,
  which `DEFAULT_PUSH_GATEWAY_URL` holds; checked live with a throwaway key and a
  made-up token ([`relay/docs/push-gateway.md`](../../relay/docs/push-gateway.md)).
  Not yet seen on a device. With no gateway configured (`pushGatewayUrl` blank)
  the bridge logs `push: no push gateway configured — background push is off`
  and the phone's *Settings → Notifications* says why.
- **iOS:** needs the APNs key in Firebase and the Xcode capabilities
  (`uxnanmobile/FOR-HUMAN.md`); then it shows the generic text until the
  notification extension lands (`uxnanmobile/FOR-DEV.md`).

---

## 4. The publisher's gateway (once, by whoever publishes the app)

The full how-to — Firebase service account, Cloudflare token, the deploy
script, what to put in the bridge — is
[`relay/docs/push-gateway.md`](../../relay/docs/push-gateway.md). In short:

```bash
npm run build -w uxnan-relay
CLOUDFLARE_API_TOKEN=… node relay/scripts/deploy-push-gateway.mjs \
  --account <account id> --service-account <firebase-service-account.json>
# → https://uxnan-push-gateway.<subdomain>.workers.dev
```

then `DEFAULT_PUSH_GATEWAY_URL` in `src/push/push-gateway-client.ts` holds that
URL (already done for the published gateway).

### Building the app with your own Firebase project

A self-built app has its own Firebase project, so the published gateway cannot
reach it (FCM refuses tokens from another project — the gateway answers
`unregistered`). Deploy your own gateway with your service account (above), then
point your bridge at it in `~/.uxnan/daemon-config.json`:

```json
{ "pushGatewayUrl": "https://uxnan-push-gateway.<your-subdomain>.workers.dev" }
```

`https://` only (`http://` is accepted for `127.0.0.1`/`localhost`, for tests).
An invalid value is ignored and the default applies.

### The phone's Firebase client config

Each deployment needs the app's own client config, which stays out of git:

```bash
firebase apps:sdkconfig ANDROID <android-app-id> --project <project> \
  --out uxnanmobile/android/app/google-services.json
firebase apps:sdkconfig IOS <ios-app-id> --project <project> \
  --out uxnanmobile/ios/Runner/GoogleService-Info.plist
```

The Google Services Gradle plugin is applied only when `google-services.json`
exists, so the app builds either way (push just off). iOS additionally needs the
APNs key uploaded to Firebase (Cloud Messaging → Apple app configuration) and
the Push Notifications + Background Modes → Remote notifications capabilities
in Xcode.

---

## 5. Test that it works

### 5.1 Automated (no Google, no Apple, no device)

```bash
npm test -w @uxnan/shared   # the seal vector opens with an independent implementation
npm test -w uxnan-relay     # the gateway on workerd: auth, replay, limits, caps, FCM shapes
npm test -w uxnan-bridge    # sealing reproduces the vector; the client against the real gateway
cd uxnanmobile && flutter test test/unit/infrastructure/notifications
```

The seal is pinned by one vector, `shared/test/vectors/push-seal-v1.json`: the
bridge reproduces it byte for byte, the phone opens it, and a WebCrypto opener
in `shared/` proves it independently.

### 5.2 A deployed gateway

`GET https://<gateway>/v1/version` answers
`{ "name": "uxnan-push-gateway", "protocol": 1, "configured": true }` when it
holds usable credentials.

### 5.3 Real device (Android)

1. Build the app with the Firebase client config present and pair it.
2. Start the bridge with a gateway configured (the default, once published, or
   `pushGatewayUrl`). Its log says `push registration kept (sealed push through
   the gateway)` when the phone registers.
3. Background the app and let an agent finish a turn: the notification shows
   the conversation, the project and the reply's opening. Tapping it opens the
   thread.
4. Ask for an approval, answer it on the desktop: the phone's notification goes
   away.

### 5.4 Troubleshooting

- `push: no push gateway configured — background push is off` → no
  `pushGatewayUrl` (blank or invalid), which overrides the published default.
- `push not delivered (failed)` → the gateway is unreachable, answered
  `notConfigured` (deploy again with `--service-account`) or FCM failed.
- `push not delivered (rateLimited)` → more than 60 pushes a minute from this
  bridge, or 30 to one phone.
- A token is dropped right after registering → the app and the gateway use
  different Firebase projects (see *Building the app with your own Firebase
  project*).
- No Android notification at all → `google-services.json` missing or for
  another package, or the OS notification permission was denied.

---

## 6. What is safe to commit?

| File | Sensitivity | Commit? |
|---|---|---|
| The Firebase service account JSON | **Secret** — sends FCM for the project. | **Never.** It lives only as the gateway's Worker secret `FCM_SERVICE_ACCOUNT`; delete the local copy after deploying. |
| `*.p8` (APNs key) | **Secret.** | **Never.** It is uploaded to Firebase. |
| `android/app/google-services.json`, `ios/Runner/GoogleService-Info.plist` | **Low** — client config that ships inside the app. | Gitignored by default: per deployment, re-fetched with `firebase apps:sdkconfig`. |
| The gateway URL | Not secret. | Yes — `DEFAULT_PUSH_GATEWAY_URL`. |
