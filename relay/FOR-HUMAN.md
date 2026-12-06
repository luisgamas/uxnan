# FOR-HUMAN — uxnan-relay

Assets/configuration only a human can provide.

**There are no open human items for the relay itself.** The repository holds no
Cloudflare account, token or key: each user's bridge deploys the relay into
that user's own account with a token the user types at setup time
(`uxnan-bridge relay setup`, see [`docs/deploy.md`](docs/deploy.md)).

The **push gateway** this package also builds needs a one-time deploy by the
publisher, with the app's Firebase service account and a Cloudflare token. That
item is tracked once, in **`bridge/FOR-HUMAN.md` → *Push gateway***, because
its last step is the bridge's `DEFAULT_PUSH_GATEWAY_URL`; the how-to is
[`docs/push-gateway.md`](docs/push-gateway.md). The iOS APNs key and the
mobile client files are in `uxnanmobile/FOR-HUMAN.md`.

Optional, for developers only: running the test suite against a **deployed**
relay ([`docs/testing.md`](docs/testing.md) → *Against a relay deployed to
Cloudflare*) needs your own Cloudflare account and a test Worker. Nothing in CI
depends on it, and no such credential belongs in the repository.
