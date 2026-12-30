<script lang="ts">
  // A started chat: one bridge thread, live. Whatever the phone does to it —
  // a message, a stop, an answered approval, a rename, a model switch — shows
  // up here as it happens, and the reverse, because both are clients of the
  // same bridge (architecture/02a §5.8.16, "one owner, two views").
  //
  // A pane like a file or commit tab (`pane.root` / `pane.header`). The header
  // names the conversation and its fixed agent. What can change mid-chat lives
  // in the composer's toolbar: the model (`ModelPicker`) and its run options (`RunOptionsPicker`)
  // and the access mode (`ChatAccessMenu`). Anything waiting on the user — an open approval or
  // question, follow-ups queued behind the running turn — is pinned above the
  // composer (the dock) until it is answered, here or on the phone.
  import { onDestroy, tick, untrack } from "svelte";
  import * as DropdownMenu from "$lib/components/ui/dropdown-menu";
  import { Button } from "$lib/components/ui/button";
  import { Icon } from "$lib/components/ui/icon";
  import { Spinner } from "$lib/components/ui/spinner";
  import MoreHorizontalIcon from "@hugeicons/core-free-icons/MoreHorizontalIcon";
  import SmartPhone01Icon from "@hugeicons/core-free-icons/SmartPhone01Icon";
  import ArrowDown01Icon from "@hugeicons/core-free-icons/ArrowDown01Icon";
  import Cancel01Icon from "@hugeicons/core-free-icons/Cancel01Icon";
  import Clock01Icon from "@hugeicons/core-free-icons/Clock01Icon";
  import ArrowUp02Icon from "@hugeicons/core-free-icons/ArrowUp02Icon";
  import PencilEdit02Icon from "@hugeicons/core-free-icons/PencilEdit02Icon";
  import NoteEditIcon from "@hugeicons/core-free-icons/NoteEditIcon";
  import Delete02Icon from "@hugeicons/core-free-icons/Delete02Icon";
  import type { AccessMode } from "$shared/models/thread";
  import AgentLogo from "$lib/components/AgentLogo.svelte";
  import { TooltipSimple } from "$lib/components/ui/tooltip";
  import ChatUserText from "./ChatUserText.svelte";
  import ChatAccessMenu from "./ChatAccessMenu.svelte";
  import ChatComposer from "./ChatComposer.svelte";
  import type { AgentCommandInvocation } from "$shared/agents/agent-capabilities";
  import { resolveAccessMode } from "$lib/bridge/accessMode";
  import type { TurnAttachment } from "$shared/models/workspace";
  import type { Turn } from "$shared/models/thread";
  import ModelPicker, { type PickerAgent } from "$lib/components/ModelPicker.svelte";
  import { Separator } from "$lib/components/ui/separator";
  import { modelFor } from "$lib/models";
  import RunOptionsPicker from "$lib/components/RunOptionsPicker.svelte";
  import ChatRequest from "./ChatRequest.svelte";
  import ChatTurnView from "./ChatTurnView.svelte";
  import { sessionKey, useChat } from "$lib/bridge/chat.svelte";
  import { pickerUpdate, requestAgentUpdate } from "$lib/bridge/agentUpdates";
  import { terminalSessionsFor } from "$lib/state/terminalSessions.svelte";
  import ChatTransferBanner from "./ChatTransferBanner.svelte";
  import { usage } from "$lib/state/usage.svelte";
  import { usageProviderForAgent } from "$lib/usageCatalog";
  import { pressingWindow } from "$lib/usagePace";
  import { followsEnd, settleScroll, watchReader, type Reader } from "./chatScroll";
  import { chatActionUi, chatActionsFor } from "$lib/bridge/chatActions.svelte";
  import { bridgeAgentLogo } from "$lib/bridge/agents";
  import { userAttachments, userText, type PendingSend } from "$lib/bridge/conversation.svelte";
  import { messagePlainText, pendingChips, sentChips } from "$lib/bridge/inlineMessage";
  import {
    keepAttachments,
    keptAttachments,
    savedDraftKey,
    type ComposerAttachment,
  } from "$lib/bridge/composerAttachments";
  import { stripAttachmentMarkers } from "$shared/models/inline-attachments";
  import { withReviewNotes } from "$shared/models/review-notes";
  import { reviewNotes } from "$lib/state/reviewNotes.svelte";
  import ChatReviewNotes from "./ChatReviewNotes.svelte";
  import { requestIdOf } from "$lib/bridge/timeline";
  import { terminals, type ChatTab } from "$lib/state/terminals.svelte";
  import { toast, toastError } from "$lib/toast";
  import { i18n } from "$lib/i18n";
  import { cn } from "$lib/utils";
  import { chat as chatTokens, icon, pane, text } from "$lib/design";
  import { railAnchors, railShown } from "$lib/bridge/railAnchors";
  import ChatScrollRail from "./ChatScrollRail.svelte";
  import FindBar, { type FindCount, type FindOption } from "$lib/components/FindBar.svelte";
  import { MAX_CHAT_MATCHES, clearMatches, findInElement, findPattern, firstBelow, markMatches } from "./chatFind";
  import { chatErrorText } from "./chatError";
  import { provideViewComposer } from "./viewComposer.svelte";
  import {
    EVERYTHING,
    grownStart,
    hiddenAbove,
    newestWindowStart,
    startIncluding,
    windowed,
  } from "./chatWindow";

  let {
    tab,
    threadId,
    cwd,
    active,
  }: {
    tab: ChatTab;
    threadId: string;
    cwd: string;
    active: boolean;
  } = $props();
  // The replica of the machine this chat is on (its pane provides it).
  const chat = useChat();
  // The terminals of the same machine — whose holds and hand-offs this chat's
  // bridge knows about.
  const terminalSessions = terminalSessionsFor(chat.target);


  // Opened (and loaded) once, when the pane mounts — never inside a
  // `$derived`, which may not write state. `ChatPane` re-keys this component
  // per thread, so one instance always shows one conversation, and lets it go
  // when it unmounts (a closed tab).
  const shownThread = untrack(() => threadId);
  const conversation = chat.open(shownThread);
  // This view, as the conversation counts who sees it: on screen until its
  // pane's size says otherwise (a hidden tab has no height), so streamed text
  // waits while it is behind another tab (see `Conversation.setOnScreen`).
  const view = {};
  conversation.setOnScreen(view, true);
  onDestroy(() => {
    conversation.forgetView(view);
    chat.release(shownThread);
  });

  // --- the composer's text ---------------------------------------------------
  // Kept as the tab's draft (persisted with the layout), a beat after typing
  // stops, so it survives switching tabs and closing the app.
  let draft = $state(untrack(() => tab.draft ?? ""));
  /** Add text to the draft, after what is there: a view's answer, a quoted
   *  terminal selection. */
  function quote(text: string) {
    const words = stripAttachmentMarkers(text);
    draft = draft ? `${draft}\n\n${words}` : words;
  }
  provideViewComposer(quote);
  // How the rest of the app reaches this chat: the find shortcut and a
  // terminal sending its selection here.
  const handles = { find: () => void openFind(), quote };
  terminals.registerChatController(untrack(() => tab.id), handles);
  onDestroy(() => terminals.unregisterChatController(tab.id, handles));
  $effect(() => {
    const text = draft;
    const timer = setTimeout(() => (tab.draft = text || undefined), 300);
    return () => clearTimeout(timer);
  });
  /** Earlier messages of this thread, oldest first, for ↑ recall (their
   *  words; an attachment as its `[name]`). */
  const history = $derived(
    conversation.turns.map((t) => messagePlainText(userText(t), userAttachments(t))).filter((t) => t.length > 0),
  );

  // --- drafts set aside --------------------------------------------------------
  // A message coming back to be edited takes the composer; what it held is set
  // aside, whole, instead of being merged into it — kept with the tab, like the
  // draft, until it is put back or thrown away.
  let composer = $state<ReturnType<typeof ChatComposer> | null>(null);
  let rescued = $state<string[]>(untrack(() => tab.rescued ?? []));
  function setRescued(next: string[]) {
    rescued = next;
    tab.rescued = next.length > 0 ? next : undefined;
  }

  /** Set [held] aside as a saved draft — its chips kept with it in memory. */
  function setAside(held: { text: string; attachments: ComposerAttachment[] }) {
    keepAttachments(savedDraftKey(tab.id, held.text), held.attachments);
    setRescued([held.text, ...rescued.filter((r) => r !== held.text)]);
  }

  /** What the composer holds right now. */
  function held(): { text: string; attachments: ComposerAttachment[] } {
    return composer?.snapshot() ?? { text: draft, attachments: [] };
  }

  /** Puts a message back into the composer — with its images and files where
   *  they sat — setting aside what was there. */
  function putBack(text: string, attachments: TurnAttachment[] = []) {
    const current = held();
    if (current.text.trim() && current.text.trim() !== text.trim()) setAside(current);
    if (composer) composer.load(text, attachments);
    else draft = stripAttachmentMarkers(text);
  }

  /** A saved draft returns to the composer; one being written takes its place. */
  function restoreDraft(index: number) {
    const chosen = rescued[index];
    if (chosen === undefined) return;
    const key = savedDraftKey(tab.id, chosen);
    const attachments = keptAttachments(key) ?? [];
    keepAttachments(key, []);
    const current = held();
    setRescued(rescued.filter((_, i) => i !== index));
    if (current.text.trim()) setAside(current);
    if (composer) composer.load(chosen, attachments);
    else draft = stripAttachmentMarkers(chosen);
  }

  /** A saved draft thrown away, its chips with it. */
  function discardDraft(index: number) {
    const chosen = rescued[index];
    if (chosen !== undefined) keepAttachments(savedDraftKey(tab.id, chosen), []);
    setRescued(rescued.filter((_, i) => i !== index));
  }

  /** A saved draft's words, its chips named (`[name]`). */
  function draftPreview(saved: string): string {
    return messagePlainText(
      saved,
      (keptAttachments(savedDraftKey(tab.id, saved)) ?? []).map((a) => ({
        name: a.name,
        mimeType: a.attachment.mimeType,
      })),
    ).trim();
  }

  /** A failed message back in the composer, its images and files too, to be reworded. */
  function editFailed(p: PendingSend) {
    conversation.dropPending(p.clientTurnId);
    putBack(p.request.command ? p.text : (p.request.text ?? ""), p.request.attachments ?? []);
  }

  /** Queued messages withdrawn into the composer here: the bridge keeps them
   *  as cancelled turns, but this timeline does not — the words are back in
   *  the draft, not gone. */
  let withdrawn = $state<Set<string>>(new Set());

  /** Withdraws a queued message into the composer, its attachments too — only
   *  once the bridge has taken it off the queue, so it is never both queued
   *  and in the draft. */
  async function editQueued(turn: Turn) {
    const user = turn.messages.find((m) => m.role === "user");
    const text = String(user?.content ?? "");
    try {
      const chips = sentChips(user?.attachments ?? [], (id) => chat.attachment(threadId, id));
      const attachments = await Promise.all(
        chips.map(async (c): Promise<TurnAttachment> => {
          const dataUrl = await c.load();
          const base64Data = dataUrl.slice(dataUrl.indexOf(",") + 1);
          return { type: c.kind, name: c.name, mimeType: c.mimeType, base64Data };
        }),
      );
      await chat.cancel(threadId, turn.id);
      withdrawn = new Set([...withdrawn, turn.id]);
      putBack(text, attachments);
    } catch (err) {
      toastError(err);
    }
  }

  // While this conversation is in view, a finished or failed turn is not
  // news: the tab chip and the sidebar row go back to idle, and what was seen
  // is remembered (as of the thread's latest change) across restarts.
  $effect(() => {
    if (!active) return;
    // Re-run when a turn ends or the thread moves while it is in view.
    void chat.activity.of(threadId);
    void chat.threads.get(threadId)?.updatedAt;
    chat.markSeen(threadId);
  });
  const thread = $derived(chat.threads.get(threadId));
  /** Deleted on another client (or the bridge lost it): nothing to show. */
  const missing = $derived(chat.threadsLoaded && !thread);
  const agent = $derived(chat.agent(thread?.agentId));
  /** The conversation's agent, fixed for its life: the model pill leads with it. */
  const pickerAgents = $derived.by<PickerAgent[]>(() => {
    const id = thread?.agentId;
    if (!id) return [];
    return [{ id, label: agent?.displayName ?? id, logo: bridgeAgentLogo(id), available: true, ...pickerUpdate(agent) }];
  });

  // Where the agent's plan stands, for the context ring: the plan is read
  // (once, then every few minutes while open) whether or not it is activated
  // in Settings → Providers.
  // A terminal holding this conversation's session is its writer for now
  // (architecture/02a §5.8.19): the composer waits, and the banner offers to
  // take the session back here — or to jump to that terminal, when it is one
  // of this window's.
  const hold = $derived(chat.holdOf(thread));
  const holdingTab = $derived(
    hold ? terminalSessions.held().get(sessionKey(hold.agentId, hold.sessionId))?.tabId : undefined,
  );
  const terminalState = $derived(terminalSessions.openInTerminalState(thread));
  let takingBack = $state(false);

  async function continueHere() {
    if (!hold || takingBack) return;
    takingBack = true;
    try {
      const outcome = await chat.requestHandoff(hold);
      if (outcome !== "released" && outcome !== "notHeld") {
        toast(i18n.t(`sessions.handoff.${outcome}`));
      }
    } catch (err) {
      toastError(err);
    } finally {
      takingBack = false;
    }
  }

  function goToTerminal() {
    if (!holdingTab) return;
    const workspace = terminals.workspaceOfTab(holdingTab);
    if (workspace !== undefined) terminals.revealTab(workspace, holdingTab);
  }

  const planProvider = $derived(usageProviderForAgent(thread?.agentId));
  $effect(() => {
    const provider = planProvider?.id;
    if (!provider || !active) return;
    void usage.ensureProvider(provider);
    const timer = setInterval(() => void usage.ensureProvider(provider), 5 * 60_000);
    return () => clearInterval(timer);
  });
  const plan = $derived.by(() => {
    if (!planProvider) return null;
    const pressing = pressingWindow(usage.byProvider[planProvider.id], Date.now());
    return pressing ? { name: planProvider.name, ...pressing } : null;
  });
  const models = $derived(chat.cachedModels(thread?.agentId));
  /** The thread's model; before it has one, the agent's default — the one
   *  its turns run on (the phone reads the same). */
  const model = $derived(
    (thread?.model ? modelFor(models, thread.model) : undefined) ??
      (thread?.model ? undefined : models.find((m) => m.isDefault)),
  );
  let optionValues = $state<Record<string, string | boolean>>({});
  let modelsLoading = $state(false);

  $effect(() => {
    const id = thread?.agentId;
    if (!id) return;
    modelsLoading = true;
    void chat.modelsFor(id).finally(() => (modelsLoading = false));
  });

  // What the conversation runs in is its agent's say: the stored mode when the
  // agent offers it, else the most permissive one it offers that asks more —
  // the rule the bridge applies before a turn (`resolveAccessMode`). A
  // conversation with no mode of its own runs in the shared one. An agent that
  // offers none shows no selector.
  const agentCaps = $derived(agent?.capabilities);
  const accessModes = $derived<AccessMode[]>(agentCaps?.accessModes ?? []);
  const accessMode = $derived(
    resolveAccessMode(agentCaps?.accessModes, thread?.accessMode ?? chat.sharedAccessMode),
  );
  /** A mode the conversation kept that its agent no longer offers. */
  const retiredMode = $derived(
    accessMode !== undefined && thread?.accessMode !== undefined && !accessModes.includes(thread.accessMode)
      ? thread.accessMode
      : undefined,
  );

  /** The agent takes a message while it works (`capabilities.steering`). */
  const steers = $derived(chat.agent(thread?.agentId)?.capabilities?.steering === true);

  /** Send now on a queued message: with nothing running it runs next at once;
   *  while the agent works it stops the agent first — what reaches one stuck
   *  in a step — so its label says so. */
  const sendNowLabel = $derived(
    conversation.running ? i18n.t("chat.sendQueuedNowStopping") : i18n.t("chat.sendQueuedNow"),
  );

  /** While the agent works, a message sent now waits in the queue and reaches
   *  an agent that takes input mid-turn at its next pause. */
  const atNextPause = $derived(conversation.running && steers);

  /** Messages waiting in the queue, in its order: shown below everything. */
  const queued = $derived(
    conversation.queue.turnIds
      .map((id) => conversation.turns.find((t) => t.id === id))
      .filter((t) => t !== undefined),
  );
  /** The timeline: every turn except those still waiting in the queue (a
   *  message announced `queued` that never entered it is being handed to the
   *  running agent, and shows in its place) and those withdrawn for editing. */
  const shown = $derived.by(() => {
    const waiting = new Set(conversation.queue.turnIds);
    return conversation.turns.filter((t) => !waiting.has(t.id) && !withdrawn.has(t.id));
  });
  /** Turns whose message reached the agent while it was answering another. */
  const joined = $derived(
    new Set(conversation.turns.map((t) => t.continuedIn).filter((id) => id !== undefined)),
  );

  // --- scrolling -----------------------------------------------------------
  let scroller = $state<HTMLDivElement | null>(null);
  // A conversation opens at its end, where its newest message is, as it does
  // on the phone. A reader who scrolled up keeps their place while the tab is
  // open, also behind other tabs.
  let following = $state(true);
  /** A place still to be put back (the one kept while the chat was hidden);
   *  `null` once the reader is where they belong. */
  let pending: number | null = null;
  let lastTop = 0;
  /** The content's height when `lastTop` was read (see `followsEnd`). */
  let lastHeight = 0;
  /** Whether the reader is moving the timeline themselves (see `watchReader`). */
  let reader: Reader | undefined;

  // --- the rendered window (see chatWindow) ----------------------------------
  // `null`: the newest turns, following new ones as they arrive. A number: the
  // `seq` the timeline starts at, held while the reader is in history so what
  // they are reading never moves.
  let windowStart = $state<number | null>(null);
  const start = $derived(windowStart ?? newestWindowStart(shown));
  const rendered = $derived(windowed(shown, start));
  const olderHere = $derived(hiddenAbove(shown, start));

  /** Bring older turns in above the reader without moving what they see:
   *  first the loaded ones the window leaves out, then the bridge's. */
  async function revealOlder() {
    if (!scroller) return;
    const before = scroller.scrollHeight;
    if (olderHere > 0) {
      windowStart = grownStart(shown, start);
    } else if (conversation.hasOlder && !conversation.loadingOlder) {
      await conversation.loadOlder();
      windowStart = EVERYTHING;
    } else {
      return;
    }
    await tick();
    if (scroller) scroller.scrollTop += scroller.scrollHeight - before;
  }

  // Hidden at the end, the timeline goes back to its newest turns, so a tab in
  // the background holds only those; a reader left in history keeps the window
  // (and the place) they had. A beat later, so flicking tabs does not churn.
  $effect(() => {
    if (active) return;
    const timer = setTimeout(() => {
      if (following) windowStart = null;
    }, 2000);
    return () => clearTimeout(timer);
  });

  // --- find in the chat (see chatFind) ----------------------------------------
  let findOpen = $state(false);
  let findQuery = $state("");
  let findOptions = $state<FindOption[]>([]);
  let findRanges: Range[] = [];
  let findActive = $state(-1);
  let findTotal = $state(0);
  let findBar = $state<ReturnType<typeof FindBar> | null>(null);
  let findTimer: ReturnType<typeof setTimeout> | undefined;
  const findCount = $derived<FindCount | null>(
    findQuery
      ? { current: findActive + 1, total: findTotal, capped: findTotal >= MAX_CHAT_MATCHES }
      : null,
  );

  async function openFind() {
    // Every loaded turn is rendered while the bar is open, so it finds in all
    // of them; the newest-turns window comes back once the tab is hidden.
    windowStart = EVERYTHING;
    findOpen = true;
    await tick();
    findBar?.focus();
    refind(false);
  }

  function closeFind() {
    clearTimeout(findTimer);
    findOpen = false;
    findRanges = [];
    findActive = -1;
    findTotal = 0;
    clearMatches(view);
    composer?.focus();
  }

  /** Search again (the query, the options or the timeline changed). The
   *  current match stays the current one when it still exists. */
  function refind(reveal: boolean) {
    clearTimeout(findTimer);
    const content = scroller?.firstElementChild;
    const pattern = findPattern(findQuery, {
      caseSensitive: findOptions.includes("case"),
      wholeWord: findOptions.includes("word"),
      regexp: findOptions.includes("regexp"),
    });
    const before = findRanges[findActive];
    findRanges = content && pattern ? findInElement(content, pattern) : [];
    findTotal = findRanges.length;
    let kept = -1;
    if (before) {
      try {
        kept = findRanges.findIndex((r) => r.compareBoundaryPoints(Range.START_TO_START, before) >= 0);
      } catch {
        // The old match's text is gone: start again from what is on screen.
      }
    }
    findActive =
      findRanges.length === 0
        ? -1
        : kept >= 0
          ? kept
          : firstBelow(findRanges, scroller?.getBoundingClientRect().top ?? 0);
    showMatch(reveal);
  }

  function showMatch(reveal: boolean) {
    markMatches(view, findRanges, findActive);
    const range = findRanges[findActive];
    if (!reveal || !range) return;
    following = false;
    const target = range.startContainer.parentElement;
    target?.scrollIntoView({ block: "center" });
  }

  function stepFind(by: 1 | -1) {
    if (findRanges.length === 0) return;
    findActive = (findActive + by + findRanges.length) % findRanges.length;
    showMatch(true);
  }

  function setFindQuery(query: string) {
    findQuery = query;
    clearTimeout(findTimer);
    findTimer = setTimeout(() => {
      findActive = -1;
      refind(true);
    }, 90);
  }

  function setFindOptions(options: FindOption[]) {
    findOptions = options;
    findActive = -1;
    refind(true);
  }

  // While the bar is open the matches follow the timeline: a reply streaming
  // in, older turns loaded, a work group opened.
  $effect(() => {
    const content = scroller?.firstElementChild;
    if (!findOpen || !content) return;
    const observer = new MutationObserver(() => {
      clearTimeout(findTimer);
      findTimer = setTimeout(() => refind(false), 200);
    });
    observer.observe(content, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  });
  onDestroy(() => {
    clearTimeout(findTimer);
    clearMatches(view);
  });

  /** Put the timeline where it belongs for its current size (see chatScroll). */
  function settle() {
    // Never against the reader's own hand: it settles once they let go.
    if (!scroller || (following && reader?.active)) return;
    const next = settleScroll(scroller, { following, pending, lastTop }, conversation.turns.length > 0);
    pending = next.pending;
    if (next.top !== null) {
      scroller.scrollTop = next.top;
      lastTop = scroller.scrollTop;
      lastHeight = scroller.scrollHeight;
    }
    // A window too short to scroll could never be scrolled back from: widen it
    // until it fills the pane (or the loaded history runs out).
    if (scroller.clientHeight > 0 && olderHere > 0 && scroller.scrollHeight <= scroller.clientHeight + 120) {
      windowStart = grownStart(shown, start);
    }
  }

  // Settle whenever the pane or its content changes size: being shown after
  // loading hidden, the turns arriving, a reply streaming in, an image loading.
  // The same size says whether this view is on screen at all.
  $effect(() => {
    const el = scroller;
    const content = el?.firstElementChild;
    if (!el || !content) return;
    const ro = new ResizeObserver(() => {
      conversation.setOnScreen(view, el.clientHeight > 0);
      settle();
    });
    ro.observe(el);
    ro.observe(content);
    const watched = (reader = watchReader(el, settle));
    return () => {
      ro.disconnect();
      watched.stop();
    };
  });

  // --- the scroll rail: a mark per message sent -----------------------------
  const anchors = $derived(railAnchors(shown, i18n.t("chat.railImage")));
  /** The anchor whose message is on screen: the last one whose turn begins
   *  above the upper third of the pane. */
  let railCurrent = $state<number | null>(null);
  function measureRail() {
    if (!scroller || anchors.length === 0) {
      railCurrent = null;
      return;
    }
    const line = scroller.getBoundingClientRect().top + scroller.clientHeight / 3;
    let found: number | null = null;
    let firstRendered: number | null = null;
    anchors.forEach((anchor, index) => {
      const el = scroller?.querySelector<HTMLElement>(`[data-turn-id="${CSS.escape(anchor.turnId)}"]`);
      if (!el) return; // above the window: not rendered
      firstRendered ??= index;
      if (el.getBoundingClientRect().top <= line) found = index;
    });
    // Nothing rendered is above the line yet: the reader is just below the
    // last message the window leaves out.
    railCurrent = found ?? Math.max(0, (firstRendered ?? 0) - 1);
  }
  $effect(() => {
    void anchors.length;
    void tick().then(measureRail);
  });
  async function jumpToAnchor(index: number) {
    const id = anchors[index]?.turnId;
    if (!id) return;
    const widened = startIncluding(shown, start, id);
    if (widened !== start) {
      windowStart = widened;
      await tick();
    }
    const el = scroller?.querySelector<HTMLElement>(`[data-turn-id="${CSS.escape(id)}"]`);
    // The reader chose a place: a reply growing meanwhile must not pull them
    // back (the last message puts them at the end again on arrival).
    following = false;
    el?.scrollIntoView({ block: "start", behavior: "smooth" });
  }

  function onScroll() {
    // A hidden pane has no height: nothing it reports says where the reader is.
    if (!scroller || scroller.clientHeight === 0 || pending !== null) return;
    measureRail();
    const reading = reader?.active ?? false;
    following = followsEnd(scroller, { following, top: lastTop, height: lastHeight }, reading);
    // In history: hold the window where it is, so newer turns arriving never
    // pull what the reader is looking at out of it.
    if (!following && windowStart === null) windowStart = start;
    lastTop = scroller.scrollTop;
    lastHeight = scroller.scrollHeight;
    // The browser moved a reader who follows the end: back to it.
    if (following && !reading) settle();
    if (scroller.scrollTop < 40) void revealOlder();
  }

  function jumpToEnd() {
    following = true;
    pending = null;
    windowStart = null;
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  }

  // --- actions -------------------------------------------------------------
  // Review notes written on this folder's diffs wait above the composer and
  // go with the next message, before its words (`ChatReviewNotes`).
  const notes = $derived(reviewNotes.notesFor(cwd));

  async function send(
    message: string,
    extras: { command?: AgentCommandInvocation; attachments?: TurnAttachment[] },
  ) {
    following = true;
    // A command's text is its arguments: notes wait for a plain message. Once
    // taken they are the message's own words — a send that fails keeps them
    // in its bubble, with Retry, like any other text.
    const taken = extras.command ? [] : reviewNotes.take(cwd);
    const text = taken.length > 0 ? withReviewNotes(taken, message) : message;
    await chat.send(threadId, text, { options: optionValues, ...extras });
  }

  function sendNotes() {
    void send("", {}).catch(toastError);
  }

  // The thread's agent's commands (one function per agent and folder, so the
  // composer asks again only when those change).
  const agentKey = $derived(thread?.agentId);
  const loadCommands = $derived.by(() => {
    const id = agentKey;
    const folder = cwd;
    return id ? () => chat.commandsFor(id, folder) : undefined;
  });

  async function stop() {
    const turnId = conversation.activeTurnId;
    if (!turnId) return;
    try {
      await chat.cancel(threadId, turnId);
    } catch (err) {
      toastError(err);
    }
  }

  async function setModel(next: string) {
    // "Default" is the agent's own choice at thread start; a running thread
    // keeps a concrete model, so picking it again changes nothing.
    if (!next || next === thread?.model) return;
    try {
      await chat.setModel(threadId, next);
      optionValues = {};
    } catch (err) {
      toastError(err);
    }
  }

  async function setAccess(mode: AccessMode) {
    try {
      await chat.setAccessMode(threadId, mode);
    } catch (err) {
      toastError(err);
    }
  }

</script>

{#if missing}
  <div class="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
    <p class={text.meta}>{i18n.t("chat.threadGone")}</p>
    <Button size="sm" variant="outline" onclick={() => terminals.bindChatThread(tab.id, undefined)}>
      {i18n.t("launcher.newChat")}
    </Button>
  </div>
{:else}
  <div class={pane.root}>
    <!-- The conversation and the agent that drives it (fixed for its life). -->
    <header class={pane.header}>
      <AgentLogo logo={bridgeAgentLogo(thread?.agentId)} class={cn(icon.brand, "shrink-0")} />
      <span class={cn(text.bodyStrong, "min-w-0 truncate")}>
        {thread?.title || i18n.t("chat.newChat")}
      </span>
      <TooltipSimple title={i18n.t("chat.syncedHint")}>
        {#snippet children(tp)}
          <span {...tp} class="flex shrink-0 text-muted-foreground/60">
            <Icon icon={SmartPhone01Icon} class={icon.status} />
          </span>
        {/snippet}
      </TooltipSimple>
      <span class="flex-1"></span>
      <span class={cn(text.meta, "hidden shrink-0 lg:inline")}>
        {agent?.displayName ?? thread?.agentId}
      </span>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger>
          {#snippet child({ props })}
            <Button variant="ghost" size="icon-xs" aria-label={i18n.t("chat.more")} {...props}>
              <Icon icon={MoreHorizontalIcon} class={icon.action} />
            </Button>
          {/snippet}
        </DropdownMenu.Trigger>
        <DropdownMenu.Content width="simple" align="end">
          <!-- The same actions as the chat's sidebar row (`chatActionsFor`);
               opening is moot here. -->
          {#if thread && terminalState !== "unavailable"}
            <DropdownMenu.Item
              class={text.menu}
              disabled={terminalState === "working"}
              onclick={() => terminalSessions.openInTerminal(thread)}
            >
              {terminalState === "working" ? i18n.t("sessions.openInTerminalWait") : i18n.t("sessions.openInTerminal")}
            </DropdownMenu.Item>
            <DropdownMenu.Separator />
          {/if}
          {#if thread}
            {#each chatActionsFor(thread).filter((a) => a !== "open") as action (action)}
              {#if action === "delete"}<DropdownMenu.Separator />{/if}
              <DropdownMenu.Item
                class={cn(text.menu, action === "delete" && "text-destructive")}
                onclick={() => chatActionUi.run(action, thread, () => undefined)}
              >
                {i18n.t(`chat.action.${action}`)}
              </DropdownMenu.Item>
            {/each}
          {/if}
        </DropdownMenu.Content>
      </DropdownMenu.Root>
    </header>

    <!-- Timeline -->
    <div class="relative min-h-0 flex-1">
      {#if findOpen}
        <div
          class="absolute right-3 top-2 z-20 w-[min(30rem,calc(100%-1.5rem))] rounded-lg border border-border/60 bg-popover/95 p-1 shadow-md supports-backdrop-filter:backdrop-blur-xs"
        >
          <FindBar
            bind:this={findBar}
            query={findQuery}
            options={findOptions}
            count={findCount}
            placeholder={i18n.t("chat.findPlaceholder")}
            onquery={setFindQuery}
            onoptions={setFindOptions}
            onnext={() => stepFind(1)}
            onprevious={() => stepFind(-1)}
            onclose={closeFind}
          />
        </div>
      {/if}
      <div bind:this={scroller} onscroll={onScroll} class={cn(chatTokens.timeline, "uxnan-scroll h-full overflow-y-auto")}>
        <div class={cn(chatTokens.column, railShown(anchors) && chatTokens.railGutter, "flex flex-col gap-5 py-5")}>
          {#if conversation.loadingOlder}
            <div class="flex justify-center">
              <Spinner class={cn(icon.decorative, "text-muted-foreground")} />
            </div>
          {:else if olderHere > 0 || conversation.hasOlder}
            <Button
              variant="ghost"
              size="sm"
              class="self-center"
              onclick={() => void revealOlder()}
            >
              {i18n.t("chat.loadEarlier")}
            </Button>
          {/if}

          {#if thread && (thread.transfer || thread.continuations?.length) && !conversation.hasOlder && olderHere === 0}
            <!-- At the start of the conversation: what it continues, and what continues it. -->
            <ChatTransferBanner {thread} />
          {/if}

          {#if conversation.loading && !conversation.loaded}
            <div class="flex justify-center py-10">
              <Spinner class={cn(icon.nav, "text-muted-foreground")} />
            </div>
          {:else if conversation.error && !conversation.loaded}
            <p class={cn(text.meta, "text-center")}>{chatErrorText(conversation.error)}</p>
          {:else if shown.length === 0 && conversation.pending.length === 0}
            <p class={cn(text.meta, "py-10 text-center")}>{i18n.t("chat.emptyThread")}</p>
          {/if}

          {#each rendered as turn (turn.id)}
            <div data-turn-id={turn.id} class={cn(turn.id !== conversation.activeTurnId && "chat-turn-settled")}>
              <ChatTurnView {turn} {threadId} {cwd} {conversation} joinedRun={joined.has(turn.id)} />
            </div>
          {/each}

          {#each conversation.pending as p (p.clientTurnId)}
            {@const failed = p.error !== undefined}
            <div class="flex flex-col items-end gap-1">
              {#if p.text || p.request.attachments?.length}
                <ChatUserText
                  text={p.text}
                  attachments={pendingChips(p.request.attachments ?? [], p.clientTurnId)}
                  class={cn(!failed && "opacity-70")}
                />
              {/if}
              {#if failed}
                <p class="flex items-center gap-2 text-xs text-destructive">
                  {p.error || i18n.t("chat.notSent")}
                  <Button
                    variant="link"
                    size="xs"
                    class="h-auto px-0"
                    onclick={() => void chat.retry(threadId, p.clientTurnId)}
                  >
                    {i18n.t("chat.retry")}
                  </Button>
                  {#if p.request.command || p.request.text || p.request.attachments?.length}
                    <Button variant="link" size="xs" class="h-auto px-0" onclick={() => editFailed(p)}>
                      {i18n.t("chat.edit")}
                    </Button>
                  {/if}
                  <Button
                    variant="link"
                    size="xs"
                    class="h-auto px-0"
                    onclick={() => conversation.dropPending(p.clientTurnId)}
                  >
                    {i18n.t("chat.dismiss")}
                  </Button>
                </p>
              {/if}
            </div>
          {/each}

          <!-- The queue, where it will run: below everything, in order. -->
          {#each queued as turn, qi (turn.id)}
            {@const user = turn.messages.find((m) => m.role === "user")}
            <div class="flex flex-col items-end gap-0.5">
              <ChatUserText
                text={String(user?.content ?? "")}
                attachments={sentChips(user?.attachments ?? [], (id) => chat.attachment(threadId, id))}
                queued
              />
              <div class={cn(text.meta, "flex items-center gap-1")}>
                {#if conversation.queue.delivering === turn.id}
                  <!-- The agent has it: it reads it when the step it is in
                       ends, and it can no longer be taken back. -->
                  <Spinner class={cn(icon.status, "shrink-0")} />
                  <span>{i18n.t("chat.queuedDelivering")}</span>
                {:else}
                  <Icon icon={Clock01Icon} class={cn(icon.status, "shrink-0")} />
                  <span class="mr-1">
                    {qi === 0
                      ? i18n.t("chat.queuedNext")
                      : i18n.t("chat.queuedPosition", { n: qi + 1 })}
                  </span>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={sendNowLabel}
                    title={sendNowLabel}
                    onclick={() => void chat.sendQueuedNow(threadId, turn.id).catch(toastError)}
                  >
                    <Icon icon={ArrowUp02Icon} class={icon.status} />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={i18n.t("chat.editQueued")}
                    title={i18n.t("chat.editQueued")}
                    onclick={() => void editQueued(turn)}
                  >
                    <Icon icon={PencilEdit02Icon} class={icon.status} />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={i18n.t("chat.cancelQueued")}
                    title={i18n.t("chat.cancelQueued")}
                    onclick={() => void chat.cancel(threadId, turn.id).catch(toastError)}
                  >
                    <Icon icon={Cancel01Icon} class={icon.status} />
                  </Button>
                {/if}
              </div>
            </div>
          {/each}
        </div>
      </div>
      <ChatScrollRail {anchors} current={railCurrent} onselect={jumpToAnchor} />
      {#if !following}
        <Button
          variant="secondary"
          size="icon-sm"
          class="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full shadow-md"
          aria-label={i18n.t("chat.jumpToEnd")}
          onclick={jumpToEnd}
        >
          <Icon icon={ArrowDown01Icon} class={icon.action} />
        </Button>
      {/if}
    </div>

    <!-- Dock + composer -->
    <div class={cn(chatTokens.column, "shrink-0 pb-4 pt-1")}>
      {#if thread?.status === "archived"}
        <!-- Archived here or on the phone: read-only until restored. -->
        <div class="mb-2 flex items-center gap-2 rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
          <span class="flex-1">{i18n.t("chat.archivedBanner")}</span>
          <Button
            size="sm"
            variant="outline"
            onclick={() => void chat.unarchive(threadId).catch(toastError)}
          >
            {i18n.t("chat.action.unarchive")}
          </Button>
        </div>
      {/if}
      {#if retiredMode && accessMode && thread?.status !== "archived"}
        <!-- The mode it kept is gone from its agent: say what it runs in now. -->
        <div class="mb-2 flex items-center gap-2 rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
          <span class="min-w-0 flex-1">
            {i18n.t("chat.accessRetired", {
              agent: agent?.displayName ?? thread?.agentId ?? "",
              retired: i18n.t(`chat.access.${retiredMode}`),
              current: i18n.t(`chat.access.${accessMode}`),
            })}
          </span>
        </div>
      {/if}
      {#if hold && thread?.status !== "archived"}
        <!-- The session is open in a terminal: one writer at a time. -->
        <div class="mb-2 flex items-center gap-2 rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
          <span class="min-w-0 flex-1">
            {hold.busy
              ? i18n.t("sessions.heldBannerWorking", { name: hold.holder.name })
              : i18n.t("sessions.heldBanner", { name: hold.holder.name })}
          </span>
          {#if holdingTab}
            <Button size="sm" variant="ghost" onclick={goToTerminal}>
              {i18n.t("sessions.goToTerminal")}
            </Button>
          {/if}
          <Button size="sm" variant="outline" disabled={hold.busy || takingBack} onclick={() => void continueHere()}>
            {takingBack ? i18n.t("sessions.opening") : i18n.t("sessions.continueHere")}
          </Button>
        </div>
      {/if}
      {#if conversation.openRequests.length > 0 || conversation.queue.paused || rescued.length > 0}
        <div class={chatTokens.dock}>
          {#each conversation.openRequests as request, ri (requestIdOf(request))}
            <ChatRequest block={request} {threadId} {conversation} keys={ri === 0} />
          {/each}

          {#if conversation.queue.paused}
            <div
              class="flex items-center gap-2 rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200"
            >
              <span class="flex-1">
                {i18n.t(
                  conversation.queue.reason === "turnError"
                    ? "chat.queuePausedError"
                    : "chat.queuePausedStopped",
                )}
              </span>
              <Button
                size="sm"
                variant="outline"
                onclick={() => void chat.resumeQueue(threadId).catch(toastError)}
              >
                {i18n.t("chat.queueResume")}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onclick={() => void chat.clearQueue(threadId).catch(toastError)}
              >
                {i18n.t("chat.queueClear")}
              </Button>
            </div>
          {/if}

          {#if rescued.length > 0}
            <div class={cn(chatTokens.card, "flex flex-col gap-0.5 p-1.5")}>
              <span class={cn(text.menuLabel, "px-1.5 pb-1 pt-0.5")}>
                {i18n.plural(rescued.length, "chat.savedDraftsOne", "chat.savedDrafts")}
              </span>
              {#each rescued as saved, index (index)}
                <div class="flex min-h-7 items-center gap-2 rounded-md px-1.5 text-xs">
                  <Icon icon={NoteEditIcon} class={cn(icon.decorative, "shrink-0 text-muted-foreground")} />
                  <button
                    type="button"
                    class="min-w-0 flex-1 truncate text-left hover:text-foreground"
                    title={i18n.t("chat.restoreDraft")}
                    onclick={() => restoreDraft(index)}
                  >
                    {draftPreview(saved)}
                  </button>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={i18n.t("chat.restoreDraft")}
                    title={i18n.t("chat.restoreDraft")}
                    onclick={() => restoreDraft(index)}
                  >
                    <Icon icon={PencilEdit02Icon} class={icon.status} />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={i18n.t("chat.discardDraft")}
                    title={i18n.t("chat.discardDraft")}
                    onclick={() => discardDraft(index)}
                  >
                    <Icon icon={Delete02Icon} class={icon.status} />
                  </Button>
                </div>
              {/each}
            </div>
          {/if}
        </div>
      {/if}

      <ChatReviewNotes
        {notes}
        disabled={thread?.status === "archived" || hold !== undefined}
        onremove={(id) => reviewNotes.remove(cwd, id)}
        onsend={sendNotes}
      />
      <ChatComposer
        bind:this={composer}
        bind:value={draft}
        draftKey={tab.id}
        {history}
        running={conversation.running}
        disabled={thread?.status === "archived" || hold !== undefined}
        autofocus={active}
        context={conversation.usage?.contextWindow
          ? { tokens: conversation.usage.tokens, limit: conversation.usage.contextWindow }
          : null}
        {plan}
        onsend={send}
        onstop={() => void stop()}
        {loadCommands}
        mentionRoot={cwd}
        acceptsImages={agent?.capabilities?.images === true}
        {atNextPause}
      >
        {#snippet leading()}
          <ModelPicker
            variant="pill"
            agents={pickerAgents}
            agentId={thread?.agentId}
            {models}
            value={thread?.model ?? ""}
            loading={modelsLoading}
            allowDefault={false}
            onBrowse={(id) => void chat.modelsFor(id, { fresh: true })}
            onUpdate={(id) => void requestAgentUpdate(chat, id)}
            onSelect={(id) => void setModel(id)}
          />
          <RunOptionsPicker options={model?.options ?? []} bind:values={optionValues} />
        {/snippet}
        {#snippet trailing()}
          {#if accessMode !== undefined}
            <Separator orientation="vertical" class="mx-0.5 h-4! bg-border/60" />
            <ChatAccessMenu value={accessMode} modes={accessModes} onChange={(mode) => void setAccess(mode)} />
          {/if}
        {/snippet}
      </ChatComposer>
    </div>
  </div>
{/if}
