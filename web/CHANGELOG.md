# Changelog

All notable changes to the marketing site are documented here. The format is
based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]
### Changed

- **The phone mockup's conversation list folds closed conversations.** Under
  its open folder, one quiet *3 closed conversations* row, as the app now does:
  the list shows the open conversations, the same set the desktop's sidebar
  shows (`src/components/mockups/phone.tsx`).

- **The desktop mockup's left-panel header follows the app's.** *PROJECTS* now
  carries the add-project and panel-options (sliders) buttons instead of the four
  icons it drew before (`src/components/mockups/desktop.tsx`).

- **The mobile section says Uxnan Desktop comes with the bridge.** Under the
  `npm install -g uxnan-bridge` lines, one sentence (`BRIDGE_WITH_DESKTOP` in
  `src/lib/site.ts`) says there is nothing to install with the desktop: its
  installer carries the bridge and the Node it runs on.

- **The desktop mockup's composer follows the app's.** It attaches with a
  paperclip, the model pill leads with the agent's mark, and a hairline sets
  the access mode apart.

- **The desktop mockup's working mark follows the app.** A working agent
  shows the app's spinner instead of the Comet Trail, and the *Working for
  41s* sweep moves by `transform` like the app's, instead of animating a
  text gradient.
- **The phone mockup describes the relay as it is now**: your own, deployed
  into your Cloudflare account by the bridge — no longer "self-hosted".

- **The desktop mockup's chat shows "working" as the app now does**: the Comet
  Trail and a soft sweep of light over *Working for 41s*, instead of a pulsing
  dot.

### Changed

- **The phone's folder rows carry the app's new tools.** Each folder in the
  conversations mockup now shows *Browse files* and *Source control* beside its
  "+", as Uxnan Mobile does.

- **The page leads with continuity.** The headline is now "Start it in a
  terminal. Pick it up anywhere.", and a new section right after the hero shows
  one session moving from a desktop terminal (*Continue as chat*) to a chat
  (*Open in terminal*) to the phone (*Continue here*), with picking up any
  agent's sessions in a folder and the one-writer rule. The desktop and phone
  section became "Alone or together": what each surface needs on its own, and
  that they converge when they meet.
- **A new share image (`og.png`)** made from the page's own hero: the new
  headline over the desktop and phone mockups. The old one was a screenshot
  that still showed the retired Gemini CLI.
- **The copy has no dashes.** Em dashes became commas, colons or new sentences
  across the page, its metadata and `llms.txt`.
- **Claims tightened:** the footprint labels say what was measured ("one
  terminal open", "four terminals in splits", not agents), the agents paragraph
  no longer promises live model discovery for every agent, and the hero no
  longer says any CLI agent runs as a chat.

- **The phone's new-conversation mockup shows one folder card** — the chosen
  project with its round unfold button — as the app now does, instead of the
  whole project list.
- **The desktop mockup's sidebar shows the Bridge row** the app now has under
  Search — the bridge, how many phones are connected and an *Online* badge —
  instead of the paired phone's name.

### Added

- **A "Desktop and phone, one workspace" section.** Uxnan Desktop now opens
  chats with the agents the bridge drives, and they are the same conversations
  the phone shows, so the page says so: the seven chat agents (`CHAT_AGENTS`),
  the steps that stream live on both screens, a chat started on the phone
  getting Uxnan's tools while the desktop runs, and agents working together
  through `uxnan-cli` — open a worktree, start a chat with another agent, wait
  for it, read its answer, check the result in the workspace's browser. The
  commands are the CLI's own usage lines (`CONTROL_CLI`).

### Changed

- **The desktop mockup draws today's window.** The hero window shows a chat tab
  instead of a Claude Code terminal: the conversation header with its phone
  mark, the prompt, the agent's steps grouped the way the app groups them (a
  summary line, then Read / Searched / Edited rows and the running command
  animating) and the composer with its model and access pickers. The sidebar
  follows the app too — the paired phone under Search, the project expanded to
  its worktrees, the open worktree's agent view listing chats and terminal
  agents in one list, the workspace profile at the bottom — and the window gets
  its status bar.

- **The phones match the linked app.** The hero phone shows the same
  conversation as the desktop, live, with its work log collapsed to a count and
  the step running now; the conversation list carries the "Linked with Uxnan
  Desktop" line and marks the chat that began on the desktop; the agent chip
  names the agent, as the app does; and the agent picker offers only the
  agents the bridge drives. The profile screen left the mobile section to make
  room for the conversation list.

- **The pairing tile's phone is the app's home now.** The app replaced its
  bare "Devices" list with a home screen — the mark in the bar with pairing,
  settings and your avatar; "Welcome back" over your name with the online and
  member-since badges; a "This phone" card; and one card per paired PC with its
  status dot, the address blurred until tapped, the last connection, the
  network or "Disconnected" badge, what is working there, a Connect button when
  offline and how many conversations it holds — so the mockup draws that.

### Fixed

- **No sideways scroll at 320 px.** The worktree section's grid sized its one
  column to the widest line in its tile (`git worktree add …`), so a narrow
  phone could scroll the page sideways; its column is `minmax(0, 1fr)` now,
  like the new section's.

- **The phone's "New conversation" mockup picks a project.** The app replaced
  its single "Working directory" card with the PC's project registry — the
  same list Uxnan Desktop shows — as one card group with the chosen project
  filled and an "Add a project" row last, so the mockup draws that.

- **The desktop mockup's right side is the dock now.** The app replaced its
  Files / Changes / History / GitHub tab row (and the separate browser panel)
  with one dock whose top band holds a surface selector, so the mockup draws
  that selector on its Files surface instead of four tabs.

- **The phone in the hero draws Spaces, which is what the app shows now.** It
  was still the flat list the mobile app shipped with — agent filter chips over
  conversation cards. The real screen groups work by **project ▸ folder ▸
  conversation**, so the mockup does too: a repository over the worktrees
  `git/worktrees` relates to each other, folders carrying their own git signals
  (uncommitted / ahead / behind, never a zero) and a "+" of their own, a closed
  folder reporting the agents and the most urgent status inside it, and a lone
  folder that relates to nothing staying where it is. DOM recreation as always
  — the JSX changed, not a screenshot.

- **The desktop mockup's sub-agent rows follow the app again.** A running child
  now shows its kind as a chip and, when the CLI reports one, the tool in flight
  after its task — which is what `AgentRow.svelte` draws since sub-agents were
  widened to Codex and Grok. It still shows no elapsed time on a child, for the
  same reason the app doesn't.

- **The site draws Hugeicons, the same set as the desktop app.** All 33 glyphs
  across 61 render sites move off `lucide-react` and onto
  [`@hugeicons/core-free-icons`](https://www.npmjs.com/package/@hugeicons/core-free-icons)
  (MIT), one glyph per subpath. Every pair the desktop already chose is reused
  verbatim, so the interface visuals stop drawing a different icon set from the
  product they recreate — most visibly in the desktop window's agent list, whose
  done / blocked / waiting glyphs are now literally the ones
  `AgentStatusIndicator.svelte` draws.

  Seven glyphs had no counterpart in that mapping and were chosen here: a real
  pull-request glyph for the "1 ready" line (the desktop's `git-pull-request`
  pair is the GitHub mark, because there it stands in for the brand), a mug for
  Buy Me a Coffee, stacked coins for Tokens, a 2×2 grid for Activity, plus the
  laptop, mic and overflow glyphs the phone screens use.

  Drawn through upstream's `HugeiconsIcon` rather than a primitive of our own —
  it is a plain `createElement` tree, so unlike the Svelte component the desktop
  had to replace, it renders during the static export. Verified in the built
  `out/index.html`: 88 pre-rendered `<svg>`, none of them empty. The icon
  package is pinned exactly, matching the desktop, so the drawn art cannot
  drift away from the app's on an unrelated install.
- **The agent section shows the whole catalog, not seven names.** Two rows of
  tiles now — same compact shape as before, mark on the left and name on the
  right: the **22 agents that report precise state** (working / blocked / waiting /
  done, plus session resume and live model discovery), and the **9 that launch
  and run but whose CLI cannot say a turn ended** — shown dimmed, with a line
  saying exactly that rather than leaving the difference implied.

- **Marks are the vendors' own favicons, vendored as PNGs.** Only four agents
  keep a drawn mark (Claude Code, Codex, OpenClaude, Zero); the rest use their
  favicon, fetched **once** into `assets/agents/` by
  `scripts/fetch-agent-favicons.mjs` rather than hot-linked, so no visitor's
  browser calls a third party to draw a 40px logo. It is also what the desktop
  app itself shows, so the app, the site and the READMEs agree.

- **The chip behind each mark is light now.** A favicon is drawn for a white
  page, and about half of them are dark shapes that disappeared on the old dark
  chip (OpenCode, Kimi, Devin, MiMo, Command Code…). On a light chip they all
  read, and nothing in that grid needs inverting any more.


- **The desktop mockup's agent-state glyphs follow the shipped app again**, and
  now show the whole vocabulary instead of a wall of identical green: the
  **Comet Trail** (a 3×3 dot matrix with a bright head and a fading two-dot tail
  sweeping the ring) while working, a question bubble when an agent needs *you*,
  a pause circle when it is blocked on another system, and a check when the turn
  is done — replacing the pulsing coloured dot the app no longer uses. `idle`
  keeps its plain dot, as it does in the app. The four running agents and their
  subagents were re-cast so each state appears once, including on the tab strip.
  Subagents stay on the working glyph on purpose: a child only ever reaches
  `working` / `done` in the real app, and only the working ones are rendered.
- A new **`orange`** palette token (`#f97316`) splits the two "not moving"
  states the way the app does — orange for *waiting on you*, amber for *blocked
  on another system*. The parallel-worktree section's "Waiting on you" tone moved
  to it, so one state is one colour across the page.
- **The site was rebuilt from scratch as a single-page funnel**, replacing the
  previous multi-section site in this directory: hero with a live product
  composition, agent line-up, parallel-worktree section, mobile section, measured
  footprint, open source and a closing call to action. The deploy pipeline, the
  Cloudflare `_headers`, `og.png` and `llms.txt` carry over unchanged; the
  `/download` route, the screen-recording clips and the bundled agent SVGs do
  not.
- Agent marks are served from the repository's own `assets/agents/`, synced into
  `public/agents/` by `scripts/sync-agent-marks.mjs` before dev and build (the
  synced copy is git-ignored). One source of truth for the site and both root
  READMEs, no third-party request at page load, and `INVERT_ON_DARK` lifts the
  black and grey marks on dark surfaces without touching the phone mockups.
- The hero download counter ignores the updater manifest (`desktop-updater-*`
  releases and any `latest.json`). The release workflow re-uploads that file with
  `--clobber`, which deletes the asset and resets its download count — that is
  why the published total went **down** after every release; update pings are not
  downloads of the product either way.

### Added

- A live `/api/stats` Cloudflare Pages Function refreshes the hero's star and
  installer-download counters after hydration. It caches successful responses
  for 15 minutes, follows GitHub release pagination, validates upstream data,
  and keeps the build-time value as a graceful fallback when GitHub or the
  function is unavailable.

- DOM recreations of both apps in `src/components/mockups/`: the Uxnan Desktop
  window (one tab per running agent, project rail with its live agent view and
  nested subagents, a Claude Code terminal with session header and composer,
  Files / Changes / History / GitHub panel) and five Uxnan Mobile screens
  (conversation list, live conversation, agent picker, profile statistics,
  devices). Phone screens are drawn at one canonical size and scaled by the
  frame, so their proportions match the real app at any width.
- `src/lib/site.ts` as the single home for every factual claim, with the
  claim-to-source table in `docs/content.md`.
- Star and download counters in the hero, read from the GitHub API at build time
  and omitted when it cannot be reached (`src/lib/github.ts`).
- A count-down on the benchmark figures: each number falls from 999 the first
  time it scrolls into view, fading red → green → white as it lands, and
  server-renders at the real value for anyone without JavaScript.
- `/robots.txt` and `/sitemap.xml`, plus canonical and Open Graph URLs derived
  from `NEXT_PUBLIC_SITE_URL`. `llms.txt` was rewritten against this page and the
  seven active agents (it still advertised a `/download` route and Gemini CLI).
- Nav with X then GitHub buttons through the project's short links; footer with
  per-product link names, the project's disclaimer line, and Sponsor / Buy Me a
  Coffee as icon buttons.
- Component docs: `README.md`, `docs/develop.md`, `docs/content.md`,
  `docs/design.md` (the pre-existing `docs/deploy.md` is unchanged).
