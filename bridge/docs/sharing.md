# Shared links

![Owner](https://img.shields.io/badge/owner-the_bridge-2ea44f?style=for-the-badge)
![E2EE](https://img.shields.io/badge/the_Worker_sees-only_ciphertext-0a0a0a?style=for-the-badge&logo=letsencrypt&logoColor=white)
![Hosting](https://img.shields.io/badge/hosted_on-your_own_relay_Worker-F38020?style=for-the-badge&logo=cloudflare&logoColor=white)

Share an **agent view**, an **HTML file** or a **Markdown file** as a link anyone
can open in a browser — free, with no Uxnan server, and **end-to-end encrypted**:

```
https://uxnan-relay.<your-subdomain>.workers.dev/s/<shareId>#<key>
```

The bridge seals the page with a key that exists only in the link's `#fragment`
— the part a browser never sends — and uploads only ciphertext to **your own
relay Worker**. Neither the Worker nor Cloudflare can read it. **Anyone who has
the whole link can**: share it like the page itself, give it an expiry, and
revoke it when you are done. Spec: `architecture/02a-system-architecture.md`
§5.10.4.

## Setting it up

There is nothing new to set up: shared links live on the relay Worker the
bridge already deploys (`uxnan-bridge relay setup`, or *Remote access* in the
apps; see [connectivity](connectivity.md)). The same Cloudflare token works —
no new permission. A Worker deployed before shared links needs one update
(`uxnan-bridge relay update`, or *Update* in the apps); the apps and
`share list` say which (`availability`: `ready`, `no-relay`, `update-needed`).

Without a relay you can still **export** a view as one self-contained HTML file
from the desktop or the phone — no Cloudflare at all.

## From the command line

The bridge owns shared links, so the commands are the bridge's own; they talk to
the running bridge over its local control channel (start it first).

```bash
uxnan-bridge share create --view <viewId> [--title "Plan"] [--expires 7|never]
uxnan-bridge share create --file ./report.md [--title "Report"] [--expires 30]
uxnan-bridge share list                    # every link, with its time left (JSON)
uxnan-bridge share update <shareId>        # republish the file's current content, same link
uxnan-bridge share revoke <shareId>        # take it down
uxnan-bridge config set agentSharing on|off  # let agents publish, or stop them
uxnan-bridge config set shareLifetimeDays 1|7|30|never  # how long a new link lives by default
```

`create` prints the link on stdout (and a one-line note on stderr). `--expires`
takes whole days (1–365) or `never`; without it the link lives the **default
lifetime** every publisher shares — 30 days until someone picks another (the
shared setting `shareLifetimeDays`, also in the apps' Shared links settings).
A file must be `.html`, `.htm`, `.md` or `.markdown`, at most 10 MiB.

`uxnan-cli` — Uxnan Desktop's control CLI — has no share commands: it talks to
the desktop app, and the owner of shared links is the bridge. Use the bridge's
CLI, the apps, or (for agents) the MCP tool below.

## What a link shows

- **A view** is shared as the page the bridge prepared for the chat: same
  no-network policy, same theme variables, light or dark as the reader's
  browser prefers.
- **An HTML file** is shared as written.
- **A Markdown file** is rendered (GitHub-flavored, with `marked`) into a page
  in the views' design.

The reader's browser draws it in a sandboxed frame with no network: no fetch,
no remote images or fonts. Links in the page open in a new tab.

## Agents

Agents the bridge drives get a third tool on its `uxnan` MCP server,
**`share_publish { title, viewId? | path?, expiresInDays? }`** — listed only
while **Let agents publish links** (`agentSharing`) is on, which it is not by
default. The bridge checks the setting again on every call, so turning it off
stops an agent mid-session even if its tool list is older. Without
`expiresInDays` the link lives the person's default lifetime
(`shareLifetimeDays`, 30 days unless they changed it). The tool tells the
agent to publish only when the person asks and never to retry a refusal. It
returns the link, so the link appears in that conversation's transcript.

The tool is on the same MCP server as `view_show`, so it reaches the same
agents (see `agents.md` → views): every agent the bridge drives except
**Zero**, whose ACP mode ignores MCP servers. Agents in a plain desktop terminal
use Uxnan Desktop's own tools and do not get it.

Listing and revoking are never gated: a person can always see and take down
what an agent published (marked *by an agent* in the lists).

## Where things are kept

| What | Where |
|---|---|
| The pages, sealed | Your relay Worker: one `ShareVault` Durable Object per link (ciphertext, revision, size, expiry, the publishing PC's public key) |
| The list of links (no keys) | `~/.uxnan/shares.json` |
| The share master secret | The system keyring, entry `shares.master-secret` (or `secrets.sealed` under `--secret-key-stdin`) |

Each link's key is `HKDF-SHA256(master, salt "uxnan-share-v1", info shareId)`,
derived when needed and never written anywhere. If the keyring ever lost the
master, the bridge notices (it keeps a fingerprint, not the secret) and lists
those links without a URL: they still open for whoever has them, and can still
be revoked, but not republished.

Removing the relay with `--delete-worker` deletes the Worker and every link on
it; the bridge forgets their records.

## Limits

10 MiB of HTML per link; 500 links per bridge; an expiry from 1 second to 365
days (the apps offer 1, 7 or 30 days, or none). The free Cloudflare plan allows
5 GB of Durable Object storage and 100,000 rows written per day; a 10 MiB link
is about ten rows.

## Testing

`test/shares/` runs a real bridge against the real Worker bundle on the local
Workers runtime: a view, a Markdown and an HTML file published and opened the
way the viewer opens them (the same `openSharePayload`), **every byte uploaded
inspected for plaintext** (none: no title, no content, no key), records with no
key, the same link rebuilt after a restart, republish, revoke, expiry, the
agent switch, and the MCP tool's listing and refusals. See
[testing](testing.md).
