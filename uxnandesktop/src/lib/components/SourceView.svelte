<script lang="ts">
  // The source view — the big-space home, per project, for its change requests
  // (pull or merge requests), work items (issues) and pipelines, on whichever
  // provider hosts the project. Provider-neutral: every word comes from the
  // provider's presentation (`sourceText`) and every control is gated on the
  // context's capabilities, never on the provider's name. The narrow
  // per-worktree digest is the dock's source surface (SourcePanel.svelte).
  import { app } from "$lib/state/app.svelte";
  import { sourceControl } from "$lib/state/source.svelte";
  import { projects } from "$lib/state/projects.svelte";
  import type { SourceSection } from "$lib/state/app.svelte";
  import { i18n } from "$lib/i18n";
  import type { MessageKey } from "$lib/i18n/locales/en";
  import { cn } from "$lib/utils";
  import { field, icon, iconButton, panel, row, shell, tab as tabStyle, text } from "$lib/design";
  import WorkspaceAppBar from "./WorkspaceAppBar.svelte";
  import { dock } from "$lib/state/dock.svelte";
  import { toast, toastError } from "$lib/toast";
  import {
    sourceChangeView,
    sourceChangeDiff,
    sourceTimeline,
    sourceChangeComment,
    sourceChangeReview,
    sourceChangeMerge,
    sourceMergeInfo,
    sourceChangeUpdateBranch,
    sourceChangeReady,
    sourceChangeDisableAutoMerge,
    sourceChangeEdit,
    sourceWorkItemEdit,
    sourceChangeSetOpen,
    sourceWorkItemView,
    sourceWorkItemComment,
    sourceWorkItemSetOpen,
    sourceWorkItemCreate,
    sourceLabels,
    sourceAssignees,
    sourceChangeAddReviewers,
    sourcePipelineLog,
    sourcePipelineRerun,
    sourcePipelineCancel,
    openExternal,
  } from "$lib/api";
  import type {
    ChangeRequestDetail,
    WorkItemDetail,
    Label,
    TimelineEvent,
    CheckItem,
    CheckSummary,
    MergeInfo,
  } from "$lib/types";
  import { splitCommitDiff } from "$lib/diffParse";
  import { relTimeLong } from "$lib/relTime";
  import { samePath } from "$lib/pathid";
  import {
    changeStateIcon,
    changeStateIconClass,
    workItemStateIcon,
    workItemStateIconClass,
  } from "$lib/source/display";
  import { PRESENTATION, changeRef, providerIcon, sourceText, workItemRef } from "$lib/source/presentation";
  import { Button } from "$lib/components/ui/button";
  import { TooltipSimple } from "$lib/components/ui/tooltip";
  import { Spinner } from "$lib/components/ui/spinner";
  import { Input } from "$lib/components/ui/input";
  import { Textarea } from "$lib/components/ui/textarea";
  import { Switch } from "$lib/components/ui/switch";
  import Combobox from "$lib/components/Combobox.svelte";
  import SettingsSection from "$lib/components/SettingsSection.svelte";
  import DiffView from "$lib/components/DiffView.svelte";
  import CreateChangeForm from "$lib/components/CreateChangeForm.svelte";
  import SourceWorktreeDialog from "$lib/components/SourceWorktreeDialog.svelte";
  import MarkdownView from "$lib/components/MarkdownView.svelte";
  import * as Popover from "$lib/components/ui/popover";
  import ConfirmDialog from "$lib/components/ConfirmDialog.svelte";
  import { Icon } from "$lib/components/ui/icon";
  import ArrowLeftIcon from "@hugeicons/core-free-icons/ArrowLeft01Icon";
  import RefreshCwIcon from "@hugeicons/core-free-icons/RefreshIcon";
  import ExternalLinkIcon from "@hugeicons/core-free-icons/ExternalLinkIcon";
  import GitPullRequestIcon from "@hugeicons/core-free-icons/GitPullRequestIcon";
  import GitBranchIcon from "@hugeicons/core-free-icons/GitBranchIcon";
  import CircleDotIcon from "@hugeicons/core-free-icons/CircleDotIcon";
  import CheckCircle2Icon from "@hugeicons/core-free-icons/CheckmarkCircle02Icon";
  import XCircleIcon from "@hugeicons/core-free-icons/CircleXIcon";
  import CircleDashedIcon from "@hugeicons/core-free-icons/CircleDashedIcon";
  import PlayIcon from "@hugeicons/core-free-icons/PlayIcon";
  import CheckIcon from "@hugeicons/core-free-icons/CheckIcon";
  import XIcon from "@hugeicons/core-free-icons/Cancel01Icon";
  import PlusIcon from "@hugeicons/core-free-icons/PlusSignIcon";
  import ChevronRightIcon from "@hugeicons/core-free-icons/ChevronRightIcon";
  import ChevronDownIcon from "@hugeicons/core-free-icons/ChevronDownIcon";
  import TriangleAlertIcon from "@hugeicons/core-free-icons/Alert01Icon";
  import ShieldIcon from "@hugeicons/core-free-icons/SecurityWarningIcon";
  import ClockIcon from "@hugeicons/core-free-icons/Clock01Icon";
  import GitCommitIcon from "@hugeicons/core-free-icons/GitCommitHorizontalIcon";
  import GitMergeIcon from "@hugeicons/core-free-icons/GitMergeIcon";
  import MessageSquareIcon from "@hugeicons/core-free-icons/Message01Icon";
  import FileDiffIcon from "@hugeicons/core-free-icons/FileDiffIcon";
  import UsersIcon from "@hugeicons/core-free-icons/UserMultipleIcon";
  import UserIcon from "@hugeicons/core-free-icons/UserIcon";
  import TagIcon from "@hugeicons/core-free-icons/Tag01Icon";
  import EyeIcon from "@hugeicons/core-free-icons/EyeIcon";
  import PencilIcon from "@hugeicons/core-free-icons/PencilIcon";
  import LinkIcon from "@hugeicons/core-free-icons/Link01Icon";
  import CircleSlashIcon from "@hugeicons/core-free-icons/CancelCircleIcon";
  import GitPullRequestDraftIcon from "@hugeicons/core-free-icons/GitPullRequestDraftIcon";
  import ShieldCheckIcon from "@hugeicons/core-free-icons/SecurityCheckIcon";
  import SearchIcon from "@hugeicons/core-free-icons/Search01Icon";
  import WrenchIcon from "@hugeicons/core-free-icons/Wrench01Icon";
  import { fixWithAgent, worktreeOnBranch, type FixScope } from "$lib/source/fixWithAgent";

  // The inline view acts on the repo opened from the project card (stored in the
  // source store as the selected section repo).
  const path = () => sourceControl.sectionRepoPath;
  /** The repository's provider, its words and what it supports. */
  const provider = $derived(sourceControl.sectionContext?.provider ?? null);
  const st = $derived(sourceText(provider));
  const caps = $derived(sourceControl.sectionContext?.capabilities ?? null);
  /** The provider's CLI is installed and signed in. */
  const usable = $derived(sourceControl.sectionUsable);
  const cliStatus = $derived(sourceControl.statusFor(provider));
  /** The registered repo id for the selected repo (for worktree-creating actions).
   *  Matched with `samePath`, since the selection can arrive spelled the way git
   *  prints a worktree path rather than the way the project was registered. */
  const selectedRepoId = () =>
    app.repos.find((r) => sourceControl.sectionRepoPath && samePath(r.path, sourceControl.sectionRepoPath))?.id ??
    null;

  function close() {
    app.closeSource();
  }
  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "Escape" && app.sourceInline) {
      const target = e.target as HTMLElement | null;
      if (target?.closest("[data-bits-floating-content-wrapper], input, textarea")) return;
      e.preventDefault();
      // If a detail view is open, go back to its list first.
      if (prDetail || issueDetail || runLog !== null || prError || issueError) {
        clearDetail();
      } else {
        close();
      }
    }
  }

  // --- data loading per pane ------------------------------------------------
  let prState = $state("open");
  let issueState = $state("open");
  let prSearch = $state("");
  let issueSearch = $state("");
  let searchTimer: ReturnType<typeof setTimeout> | undefined;
  function debouncedLoadPrs() {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => void sourceControl.loadChanges(prState, prSearch.trim() || null), 350);
  }
  function debouncedLoadIssues() {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => void sourceControl.loadWorkItems(issueState, issueSearch.trim() || null), 350);
  }
  let runsBranchOnly = $state(false);
  let busy = $state(false);
  let busyAction = $state<string | null>(null);

  function clearDetail() {
    prDetail = null;
    prDiff = "";
    prError = null;
    issueDetail = null;
    issueError = null;
    runLog = null;
    runError = null;
    // An open editor must never outlive the item it was editing, or it would
    // reappear over the next one holding the previous one's text.
    editOpen = false;
  }

  function loadPane(pane: SourceSection) {
    if (pane === "changes") void sourceControl.loadChanges(prState);
    else if (pane === "workItems") void sourceControl.loadWorkItems(issueState);
    else if (pane === "pipelines") void sourceControl.loadPipelines(runsBranchOnly);
  }

  // Section switcher (the toolbar Combobox): change the pane in place, keeping the
  // same project — the loadPane effect reloads the new pane's list.
  const sectionGroups = $derived([
    {
      items: [
        ...(caps?.changeRequests !== false
          ? [{ value: "changes", label: st.t("source.nav.pulls") }]
          : []),
        ...(caps?.workItems !== false ? [{ value: "workItems", label: st.t("source.nav.issues") }] : []),
        ...(caps?.pipelines !== false ? [{ value: "pipelines", label: st.t("source.nav.actions") }] : []),
      ],
    },
  ]);
  function setSection(section: SourceSection) {
    if (section === app.sourceSection) return;
    clearDetail();
    app.sourceSection = section;
  }

  // Keep the view synced to the selected project. Re-runs when the inline view
  // opens, the scoped repo changes (switching from one project's GitHub to
  // another's while it stays open), or sign-in becomes available: it resets any
  // open detail and (re)loads the repo's context so the header + panes reflect
  // that project. `ensureSectionRepo` only picks a default if the card didn't set
  // one; the pane's list is loaded by the effect below.
  $effect(() => {
    if (!app.sourceInline) return;
    void sourceControl.available;
    void sourceControl.sectionRepoPath;
    clearDetail();
    void sourceControl.refreshStatus();
    void sourceControl.refreshRateLimit();
    sourceControl.ensureSectionRepo();
    void sourceControl.loadSectionContext();
    // An outside entry point (the right-panel lists) can ask for one item's
    // detail. Consume it *here*, right after the clearDetail() above, so the very
    // effect that wipes detail state can't wipe the one we were asked to open —
    // this effect re-runs while `selectSectionRepo` settles.
    openPendingDetail();
  });
  // Load the active pane's list when the pane, the SELECTED REPO, availability or a
  // filter changes. NOTE: no `clearDetail()` here — detail state is owned by
  // `goto()` / the item handlers, so a poll can never wipe an open detail.
  $effect(() => {
    if (!app.sourceInline || !usable) return;
    void app.sourceSection;
    void sourceControl.sectionRepoPath;
    void prState;
    void issueState;
    void runsBranchOnly;
    loadPane(app.sourceSection);
  });

  function doRefresh() {
    void sourceControl.refreshStatus();
    void sourceControl.refreshRateLimit();
    void sourceControl.loadSectionContext();
    loadPane(app.sourceSection);
  }

  /** Open the one item an outside entry point asked us to show (`openSection`'s
   *  optional detail). The request is consumed on read, so a later re-run of the
   *  effect above doesn't re-open it over whatever the user navigated to. */
  function openPendingDetail() {
    const req = sourceControl.takePendingDetail();
    if (!req) return;
    if (req.kind === "change") void selectPr(req.number);
    else if (req.kind === "workItem") void selectIssue(req.number);
    else void viewRunLog(req.id, req.title);
  }

  // --- Pull requests --------------------------------------------------------
  let prDetail = $state<ChangeRequestDetail | null>(null);
  let prDiff = $state("");
  let prDiffLoading = $state(false);
  let prLoading = $state(false);
  let prError = $state<string | null>(null);
  let reviewBody = $state("");
  let mergeMethod = $state<"merge" | "squash" | "rebase">("squash");
  let deleteBranch = $state(true);
  let mergeConfirmOpen = $state(false);
  let adminConfirmOpen = $state(false);
  // What the repo + the base branch's rules allow, and the PR's live mergeability.
  // Null until loaded (or when gh couldn't tell us) — the UI then falls back to
  // offering a plain merge rather than blocking on a failed probe.
  let mergeInfo = $state<MergeInfo | null>(null);
  let selectedPrNumber = $state<number | null>(null);
  let commentBody = $state("");
  let ciOpen = $state(false);
  /** Which PR-detail tab is showing. The diff is a whole reading mode of its own —
   *  stacking it under the conversation made both hard to scan — so it gets its own
   *  tab, GitHub-style, while the bottom action bar stays available in both. */
  let prTab = $state<"conversation" | "files">("conversation");

  // Inline title/body editing for the open PR or issue. Both details share this
  // state because only one is ever open at a time.
  let editOpen = $state(false);
  let editTitle = $state("");
  let editBody = $state("");

  function startEdit(title: string, body: string) {
    editTitle = title;
    editBody = body;
    editOpen = true;
  }

  /** Save the edit for whichever detail is open, then reload it so the view shows
   *  what GitHub actually stored rather than what we typed. */
  async function saveEdit(kind: "change" | "workItem") {
    const p = path();
    const n = kind === "change" ? prDetail?.number : issueDetail?.number;
    if (!p || n === undefined || !editTitle.trim()) return;
    busy = true;
    busyAction = "edit";
    try {
      const edit = kind === "change" ? sourceChangeEdit : sourceWorkItemEdit;
      await edit(p, String(n), editTitle.trim(), editBody);
      editOpen = false;
      toast.success(st.t("source.toast.edited"));
      if (kind === "change") {
        await selectPr(n);
        await sourceControl.loadChanges(prState, prSearch.trim() || null);
      } else {
        await selectIssue(n);
        await sourceControl.loadWorkItems(issueState, issueSearch.trim() || null);
      }
    } catch (e) {
      toastError(e);
    } finally {
      busy = false;
      busyAction = null;
    }
  }
  // The PR timeline (comments + reviews + commits + events). Loaded separately from
  // the detail so the overview paints first. `prTimelineFailed` falls back to the
  // reviews/comments already in `prDetail` so the conversation is never lost.
  let prTimeline = $state<TimelineEvent[]>([]);
  let prTimelineLoading = $state(false);
  let prTimelineFailed = $state(false);
  // Which per-file diffs are expanded (path → true). All collapsed by default; the
  // DiffView for a file is only rendered while expanded (lazy, so a huge PR is cheap).
  let expandedFiles = $state<Record<string, boolean>>({});
  // The PR diff split into one chunk per file (reuses the commit-diff splitter).
  const prFiles = $derived(prDiff.trim() ? splitCommitDiff(prDiff) : []);

  function toggleFile(path: string) {
    expandedFiles = { ...expandedFiles, [path]: !expandedFiles[path] };
  }
  function setAllFiles(open: boolean) {
    const next: Record<string, boolean> = {};
    for (const f of prFiles) next[f.path] = open;
    expandedFiles = next;
  }

  async function postComment() {
    const p = path();
    if (!p || !prDetail || !commentBody.trim()) return;
    busy = true;
    busyAction = "pr-comment";
    try {
      await sourceChangeComment(p, String(prDetail.number), commentBody.trim());
      commentBody = "";
      toast.success(st.t("source.toast.commented"));
      await selectPr(prDetail.number);
    } catch (e) {
      toastError(e);
    } finally {
      busy = false;
      busyAction = null;
    }
  }

  async function selectPr(n: number) {
    const p = path();
    if (!p) return;
    selectedPrNumber = n;
    prLoading = true;
    prDetail = null;
    prDiff = "";
    prError = null;
    prDiffLoading = true;
    expandedFiles = {};
    commentBody = "";
    ciOpen = false;
    prTab = "conversation";
    // Selecting another PR from the list doesn't go through clearDetail, so the
    // editor is closed here too — otherwise it would open over the new PR still
    // holding the previous one's text.
    editOpen = false;
    prTimeline = [];
    prTimelineFailed = false;
    prTimelineLoading = true;
    // 1) The PR overview (metadata + checks + files) — shown as soon as it lands.
    try {
      prDetail = await sourceChangeView(p, String(n));
    } catch (e) {
      prError = errText(e);
      prLoading = false;
      prDiffLoading = false;
      prTimelineLoading = false;
      return;
    }
    prLoading = false;
    // 2) The timeline + diff + merge policy, each loaded separately so a slow one
    //    never blocks the view. The timeline drives the conversation rail (falls
    //    back to the reviews already in prDetail if the Timeline API call fails).
    void (async () => {
      try {
        prTimeline = await sourceTimeline(p, "change", String(n));
      } catch {
        prTimelineFailed = true;
      } finally {
        prTimelineLoading = false;
      }
    })();
    void loadMergeInfo(n, prDetail.baseBranch ?? "");
    try {
      prDiff = await sourceChangeDiff(p, String(n));
    } catch {
      prDiff = "";
    } finally {
      prDiffLoading = false;
    }
  }

  async function submitReview(verb: "approve" | "request-changes" | "comment") {
    const p = path();
    if (!p || !prDetail) return;
    busy = true;
    busyAction = `pr-review-${verb}`;
    try {
      await sourceChangeReview(p, String(prDetail.number), verb, reviewBody.trim() || null);
      reviewBody = "";
      toast.success(st.t("source.toast.reviewSubmitted"));
      await selectPr(prDetail.number);
    } catch (e) {
      toastError(e);
    } finally {
      busy = false;
      busyAction = null;
    }
  }

  /** Load the merge policy for a PR and seed the controls from it, so the
   *  defaults match what the repo and the base branch actually permit rather
   *  than our own guesses. */
  async function loadMergeInfo(n: number, base: string) {
    const p = path();
    if (!p) return;
    mergeInfo = null;
    let info: MergeInfo;
    try {
      info = await sourceMergeInfo(p, String(n), base);
    } catch {
      return; // best-effort: the merge controls fall back to a plain merge
    }
    if (selectedPrNumber !== n) return; // the user moved on while we loaded
    mergeInfo = info;
    // Follow the repo's own preference, then the first method the base allows —
    // never leave a method selected that the branch's rules forbid.
    const allowed = info.policy.allowedMethods;
    const preferred = info.policy.defaultMethod;
    if (preferred && allowed.includes(preferred)) {
      mergeMethod = preferred as typeof mergeMethod;
    } else if (allowed.length > 0 && !allowed.includes(mergeMethod)) {
      mergeMethod = allowed[0] as typeof mergeMethod;
    }
    deleteBranch = info.policy.deleteBranchOnMerge;
  }

  // Merge methods offered: what the base branch's rules allow, in a stable order.
  const mergeMethodItems = $derived(
    (["squash", "merge", "rebase"] as const)
      .filter((m) => (mergeInfo?.policy.allowedMethods ?? ["squash", "merge", "rebase"]).includes(m))
      .map((m) => ({
        value: m,
        label: i18n.t(
          m === "squash"
            ? "source.pr.methodSquash"
            : m === "merge"
              ? "source.pr.methodMerge"
              : "source.pr.methodRebase",
        ),
      })),
  );

  const mergeStatus = $derived(mergeInfo?.state?.status ?? "");
  /** GitHub refuses the merge until the branch's requirements are met. */
  const mergeBlocked = $derived(mergeStatus === "BLOCKED");
  /** Everything `--admin` can override: unmet reviews (BLOCKED), a base that moved
   *  on (BEHIND), failing or pending required checks (UNSTABLE). */
  const mergeRestricted = $derived(["BLOCKED", "BEHIND", "UNSTABLE"].includes(mergeStatus));
  /** Auto-merge: the recommended answer to a blocked PR — but only when the repo
   *  has it enabled, otherwise `--auto` just errors. `allow_auto_merge` is a
   *  definite repo setting, so gating on it can't hide a usable option. */
  const canAutoMerge = $derived(
    !!caps?.autoMerge &&
      !!mergeInfo?.policy.known &&
      !!mergeInfo?.policy.autoMergeAllowed &&
      !mergeInfo?.state?.autoMergeEnabled &&
      mergeRestricted,
  );
  /** Offer the bypass whenever GitHub is holding the merge back — like GitHub
   *  itself, which surfaces the option on any blocked PR.
   *
   *  Deliberately NOT gated on `canAdminister`: that only knows about repo
   *  admins, while GitHub also grants bypass through a ruleset's `bypass_actors`
   *  (a team, a custom role, an app), and the probe fails outright on GHES or a
   *  logged-out gh. Hiding the control in those cases leaves a blocked PR with no
   *  visible way forward on someone else's repo — the dead end this exists to
   *  remove. Where we can't confirm the right we caveat the control instead of
   *  hiding it, and let gh's own error be the authority. */
  //
  // Two things still withhold it: a provider that has no such right at all
  // (`capabilities.adminBypass`), and a merge policy the provider could not
  // report (`policy.known`) — an unknown policy never unlocks a risky write.
  const canBypass = $derived(!!caps?.adminBypass && !!mergeInfo?.policy.known && mergeRestricted);
  /** Whether we can confirm the viewer holds repo-admin bypass. Used to caveat
   *  the control — never to hide it. */
  const bypassConfirmed = $derived(!!mergeInfo?.policy.canAdminister);

  /** Run a PR action that only changes state, then refresh the detail. Shared by
   *  the actions whose whole job is to answer something the merge panel says —
   *  "update it before merging", "auto-merge is on", "this is a draft" — so each
   *  one lands back on a panel that reflects the new state. */
  async function prAction(
    fn: (p: string, n: string) => Promise<void>,
    toastKey: MessageKey,
    action: string = toastKey,
  ) {
    const p = path();
    if (!p || !prDetail) return;
    busy = true;
    busyAction = action;
    try {
      await fn(p, String(prDetail.number));
      toast.success(st.t(toastKey));
      await selectPr(prDetail.number);
      await sourceControl.loadChanges(prState, prSearch.trim() || null);
    } catch (e) {
      toastError(e);
    } finally {
      busy = false;
      busyAction = null;
    }
  }

  function requestMerge() {
    if (!prDetail) return;
    if (app.settings.sourceControl?.confirmPr ?? true) mergeConfirmOpen = true;
    else void mergePr();
  }

  /** Merge now, arm auto-merge, or bypass — one path, so the confirm dialogs and
   *  the policy checks can't drift apart. */
  async function mergePr(opts: { auto?: boolean; admin?: boolean } = {}): Promise<boolean> {
    const p = path();
    if (!p || !prDetail) return false;
    busy = true;
    busyAction = opts.admin ? "merge-admin" : opts.auto ? "merge-auto" : "merge";
    try {
      await sourceChangeMerge(p, String(prDetail.number), {
        method: mergeMethod,
        deleteBranch,
        auto: opts.auto ?? false,
        admin: opts.admin ?? false,
        // Merge exactly the commit under review: if someone pushed while this was
        // open, fail loudly instead of silently merging unreviewed work.
        matchHeadCommit: mergeInfo?.state?.headOid ?? null,
      });
      toast.success(st.t(opts.auto ? "source.toast.autoMergeArmed" : "source.toast.prMerged"));
      if (opts.auto) {
        await selectPr(prDetail.number); // stays open until GitHub merges it
      } else {
        clearDetail();
      }
      await sourceControl.loadChanges(prState);
      return true;
    } catch (e) {
      toastError(e);
      return false;
    } finally {
      busy = false;
      busyAction = null;
    }
  }

  /** Hand the open change request's failing checks or unresolved threads to
   *  the agent chat of the worktree checked out on its branch. */
  async function runFix(scope: FixScope) {
    const p = path();
    if (!p || !prDetail) return;
    const worktree = worktreeOnBranch(selectedRepoId(), prDetail.headBranch);
    if (!worktree) {
      toast.info(st.t("source.fix.noWorktree"));
      return;
    }
    busy = true;
    busyAction = `fix-${scope}`;
    try {
      const outcome = await fixWithAgent({
        readPath: p,
        worktreePath: worktree,
        provider,
        capabilities: caps,
        number: prDetail.number,
        scope,
      });
      if (outcome === "nothing") toast.info(st.t("source.fix.nothing"));
      else toast.success(st.t(`source.fix.${outcome}`));
    } catch (e) {
      toastError(e);
    } finally {
      busy = false;
      busyAction = null;
    }
  }

  /** Close an open PR, or reopen a closed one. */
  async function togglePrState() {
    const p = path();
    if (!p || !prDetail) return;
    busy = true;
    busyAction = "pr-state";
    const open = prDetail.state.toUpperCase() === "OPEN";
    try {
      await sourceChangeSetOpen(p, String(prDetail.number), !open);
      toast.success(st.t(open ? "source.toast.prClosed" : "source.toast.prReopened"));
      await selectPr(prDetail.number);
      await sourceControl.loadChanges(prState, prSearch.trim() || null);
    } catch (e) {
      toastError(e);
    } finally {
      busy = false;
      busyAction = null;
    }
  }

  // PR/issue → worktree. Both open SourceWorktreeDialog for the agent choice;
  // naming comes from the selected GitHub item and the dialog owns the call.
  let worktreeDialogOpen = $state(false);
  let worktreeDialogKind = $state<"change" | "workItem">("change");
  let worktreeDialogNumber = $state<number | null>(null);
  let worktreeDialogTitle = $state("");
  let worktreeDialogHeadRef = $state<string | null>(null);

  function requestWorktree(
    kind: "change" | "workItem",
    n: number,
    title: string,
    headBranch: string | null = null,
  ) {
    if (!selectedRepoId()) return;
    worktreeDialogKind = kind;
    worktreeDialogNumber = n;
    worktreeDialogTitle = title;
    worktreeDialogHeadRef = headBranch;
    worktreeDialogOpen = true;
  }

  // Create PR — the form itself lives in the reusable CreateChangeForm component
  // (title + body, manual or AI-drafted, confirm-gated). Whether it is open, and
  // everything typed into it, lives in the store under this key: switching pane,
  // opening a PR's detail or stepping to another repo and back must not cost the
  // user a half-written description. The key is namespaced against the
  // right-panel tab's own form, which can be open on the same repo and means a
  // different thing (its head is pinned to the worktree's branch).
  const createPrKey = $derived(sourceControl.sectionRepoPath ? `section:${sourceControl.sectionRepoPath}` : null);
  const createPrDraft = $derived(sourceControl.changeDraft(createPrKey));

  // --- Issues ---------------------------------------------------------------
  let issueDetail = $state<WorkItemDetail | null>(null);
  let issueLoading = $state(false);
  let issueError = $state<string | null>(null);
  let selectedIssueNumber = $state<number | null>(null);
  let showCreateIssue = $state(false);
  let newIssueTitle = $state("");
  let newIssueBody = $state("");
  let issueCommentBody = $state("");
  // Labels + assignees for the new issue. Both lists come from the repo, loaded
  // once the create form opens — an issue filed here should be as triaged as one
  // filed on github.com, not a bare title that someone has to label later.
  let repoLabels = $state<Label[]>([]);
  let repoAssignees = $state<string[]>([]);
  let newIssueLabels = $state<string[]>([]);
  let newIssueAssignees = $state<string[]>([]);

  function toggleIn(list: string[], value: string): string[] {
    return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
  }

  /** Open the create-issue form, pulling the repo's labels + assignable logins
   *  once — they're only needed to file one, so this doesn't run on every visit
   *  to the Issues pane. Best-effort: a repo with none, or a gh that can't list
   *  them, just shows no chips. */
  function openCreateIssue() {
    showCreateIssue = !showCreateIssue;
    if (!showCreateIssue) return;
    const p = path();
    if (!p) return;
    void Promise.all([
      caps?.labels ? sourceLabels(p).catch(() => [] as Label[]) : Promise.resolve([] as Label[]),
      caps?.assignees
        ? sourceAssignees(p).catch(() => [] as string[])
        : Promise.resolve([] as string[]),
    ]).then(([labels, people]) => {
      repoLabels = labels;
      repoAssignees = people;
    });
  }
  // The issue timeline (comments + events). Same fallback posture as the PR one.
  let issueTimeline = $state<TimelineEvent[]>([]);
  let issueTimelineLoading = $state(false);
  let issueTimelineFailed = $state(false);

  function selectedIssueRetry() {
    if (selectedIssueNumber) void selectIssue(selectedIssueNumber);
  }

  async function postIssueComment() {
    const p = path();
    if (!p || !issueDetail || !issueCommentBody.trim()) return;
    busy = true;
    busyAction = "issue-comment";
    try {
      await sourceWorkItemComment(p, String(issueDetail.number), issueCommentBody.trim());
      issueCommentBody = "";
      toast.success(st.t("source.toast.commented"));
      await selectIssue(issueDetail.number);
    } catch (e) {
      toastError(e);
    } finally {
      busy = false;
      busyAction = null;
    }
  }

  /** Close an open issue, or reopen a closed one. */
  async function toggleIssueState() {
    const p = path();
    if (!p || !issueDetail) return;
    busy = true;
    busyAction = "issue-state";
    const open = issueDetail.state.toUpperCase() === "OPEN";
    try {
      await sourceWorkItemSetOpen(p, String(issueDetail.number), !open);
      toast.success(st.t(open ? "source.toast.issueClosed" : "source.toast.issueReopened"));
      await selectIssue(issueDetail.number);
      await sourceControl.loadWorkItems(issueState, issueSearch.trim() || null);
    } catch (e) {
      toastError(e);
    } finally {
      busy = false;
      busyAction = null;
    }
  }

  async function selectIssue(n: number) {
    const p = path();
    if (!p) return;
    selectedIssueNumber = n;
    issueLoading = true;
    issueDetail = null;
    issueError = null;
    issueCommentBody = "";
    issueTimeline = [];
    issueTimelineFailed = false;
    issueTimelineLoading = true;
    editOpen = false; // same reason as selectPr: never carry an editor across items
    try {
      issueDetail = await sourceWorkItemView(p, String(n));
    } catch (e) {
      issueError = errText(e);
      issueLoading = false;
      issueTimelineLoading = false;
      return;
    }
    issueLoading = false;
    try {
      issueTimeline = await sourceTimeline(p, "workItem", String(n));
    } catch {
      issueTimelineFailed = true;
    } finally {
      issueTimelineLoading = false;
    }
  }

  async function createIssue() {
    const p = path();
    if (!p || !newIssueTitle.trim()) return;
    busy = true;
    busyAction = "issue-create";
    try {
      const url = await sourceWorkItemCreate(
        p,
        newIssueTitle.trim(),
        newIssueBody,
        newIssueLabels,
        newIssueAssignees,
      );
      toast.success(st.t("source.toast.issueCreated"));
      showCreateIssue = false;
      newIssueTitle = "";
      newIssueBody = "";
      newIssueLabels = [];
      newIssueAssignees = [];
      await sourceControl.loadWorkItems(issueState);
      if (url) void openExternal(url);
    } catch (e) {
      toastError(e);
    } finally {
      busy = false;
      busyAction = null;
    }
  }

  // --- Reviewers ------------------------------------------------------------
  /** Logins typed into the PR's "request a review" field (comma-separated). */
  let reviewerInput = $state("");

  async function requestReviewers() {
    const p = path();
    if (!p || !prDetail || !reviewerInput.trim()) return;
    const logins = reviewerInput
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (logins.length === 0) return;
    busy = true;
    busyAction = "reviewers";
    try {
      await sourceChangeAddReviewers(p, String(prDetail.number), logins);
      reviewerInput = "";
      toast.success(st.t("source.toast.reviewersRequested"));
      await selectPr(prDetail.number);
    } catch (e) {
      toastError(e);
    } finally {
      busy = false;
      busyAction = null;
    }
  }


  // --- Actions --------------------------------------------------------------
  let runLog = $state<string | null>(null);
  let runLogLoading = $state(false);
  let runError = $state<string | null>(null);
  let selectedRunId = $state<number | null>(null);
  let selectedRunTitle = $state("");

  async function viewRunLog(id: number, title: string) {
    const p = path();
    if (!p) return;
    selectedRunId = id;
    selectedRunTitle = title;
    runLogLoading = true;
    runLog = "";
    runError = null;
    try {
      runLog = await sourcePipelineLog(p, String(id), false);
    } catch (e) {
      runError = errText(e);
    } finally {
      runLogLoading = false;
    }
  }

  async function rerunRun(id: number, failed: boolean) {
    const p = path();
    if (!p) return;
    busy = true;
    busyAction = failed ? "run-rerun-failed" : "run-rerun";
    try {
      await sourcePipelineRerun(p, String(id), failed);
      toast.success(st.t("source.toast.rerun"));
    } catch (e) {
      toastError(e);
    } finally {
      busy = false;
      busyAction = null;
    }
  }

  async function cancelRun(id: number) {
    const p = path();
    if (!p) return;
    busy = true;
    busyAction = "run-cancel";
    try {
      await sourcePipelineCancel(p, String(id));
      toast.success(st.t("source.toast.cancelled"));
      await sourceControl.loadPipelines(runsBranchOnly);
    } catch (e) {
      toastError(e);
    } finally {
      busy = false;
      busyAction = null;
    }
  }

  // Whether a detail view (PR / issue / run log) is open — hides the repo bar.
  const detailOpen = $derived(
    !!(prDetail || prLoading || prError || issueDetail || issueLoading || issueError) ||
      runLog !== null ||
      !!runError,
  );

  function stateFilterGroups(kind: "change" | "workItem") {
    const base =
      kind === "change"
        ? [
            { value: "open", label: st.t("source.pr.open") },
            { value: "closed", label: st.t("source.pr.closed") },
            { value: "merged", label: st.t("source.pr.merged") },
            { value: "all", label: st.t("source.pr.all") },
          ]
        : [
            { value: "open", label: st.t("source.pr.open") },
            { value: "closed", label: st.t("source.pr.closed") },
            { value: "all", label: st.t("source.pr.all") },
          ];
    return [{ items: base }];
  }

  // --- shared visual helpers ------------------------------------------------
  /** The CI status icon for a roll-up state (matches GitHub's ✓ / ✕ / • / dot). */
  function ciIcon(state: string) {
    if (state === "success") return CheckCircle2Icon;
    if (state === "failure") return XCircleIcon;
    if (state === "pending") return CircleDashedIcon;
    return CircleDotIcon;
  }
  function ciToneClass(state: string): string {
    if (state === "success") return "text-emerald-500";
    if (state === "failure") return "text-red-500";
    if (state === "pending") return "text-amber-500";
    return "text-muted-foreground";
  }
  /** A short headline for a checks roll-up ("All checks passed" / "2 failing"). */
  function checksHeadline(s: CheckSummary): string {
    if (s.state === "success") return st.t("source.checks.allPassed");
    if (s.state === "failure") return st.t("source.checks.someFailing", { n: s.failed });
    if (s.state === "pending") return st.t("source.checks.running", { n: s.pending });
    return st.t("source.pr.checks");
  }
  function checkBucketDot(bucket: string): string {
    if (bucket === "pass") return "bg-emerald-500";
    if (bucket === "fail") return "bg-red-500";
    if (bucket === "pending") return "bg-amber-500";
    return "bg-muted-foreground/50";
  }
  function checkTextClass(state: string): string {
    if (state === "success") return "text-emerald-600 dark:text-emerald-400";
    if (state === "failure") return "text-red-600 dark:text-red-400";
    if (state === "pending") return "text-amber-600 dark:text-amber-400";
    return "text-muted-foreground";
  }
  function reviewTone(decision: string | null): "ok" | "warn" | "muted" {
    if (decision === "APPROVED") return "ok";
    if (decision === "CHANGES_REQUESTED") return "warn";
    return "muted";
  }
  function prettyDecision(decision: string | null): string {
    if (!decision) return "";
    return decision
      .toLowerCase()
      .split("_")
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ");
  }
  // State pill (colored by lifecycle): draft=muted, open=green, merged=purple, closed=red.
  function stateTone(state: string, isDraft: boolean): "ok" | "warn" | "merged" | "muted" {
    if (isDraft) return "muted";
    const s = state.toUpperCase();
    if (s === "OPEN") return "ok";
    if (s === "MERGED") return "merged";
    if (s === "CLOSED") return "warn";
    return "muted";
  }
  function stateLabel(state: string, isDraft: boolean): string {
    if (isDraft) return st.t("source.pr.stateDraft");
    const s = state.toUpperCase();
    if (s === "MERGED") return st.t("source.pr.stateMerged");
    if (s === "CLOSED") return st.t("source.pr.stateClosed");
    return st.t("source.pr.stateOpen");
  }
  function reviewLabel(state: string): string {
    const s = state.toUpperCase();
    if (s === "APPROVED") return st.t("source.review.approved");
    if (s === "CHANGES_REQUESTED") return st.t("source.review.changesRequested");
    if (s === "DISMISSED") return st.t("source.review.dismissed");
    return st.t("source.review.commented");
  }
  function fileStatusLabel(status: string): string {
    if (status === "added") return st.t("source.file.added");
    if (status === "deleted") return st.t("source.file.deleted");
    if (status === "renamed") return st.t("source.file.renamed");
    return st.t("source.file.modified");
  }
  function fileStatusClass(status: string): string {
    if (status === "added") return "text-emerald-600 dark:text-emerald-400";
    if (status === "deleted") return "text-red-600 dark:text-red-400";
    if (status === "renamed") return "text-sky-600 dark:text-sky-400";
    return "text-amber-600 dark:text-amber-400";
  }
  /** Human-readable, localized relative time ("hace 1 día" / "1 day ago"). */
  function agoLong(iso: string | null): string {
    if (!iso) return "";
    const ms = Date.parse(iso);
    if (Number.isNaN(ms)) return "";
    return relTimeLong(ms, Date.now(), i18n.locale);
  }
  // --- status icons (list rows + detail headers) ----------------------------
  // State icons/tones live in `$lib/source/display` so the right-panel tab lists
  // these items exactly the way this section does.
  // --- Timeline rendering ---------------------------------------------------
  /** Fill a full TimelineEvent from a partial (all optional fields default null). */
  function mkEvent(e: Partial<TimelineEvent> & { event: string }): TimelineEvent {
    return {
      actor: null,
      createdAt: null,
      body: null,
      state: null,
      label: null,
      labelColor: null,
      commitSha: null,
      commitMessage: null,
      subject: null,
      refNumber: null,
      verified: null,
      ...e,
    };
  }
  /**
   * The nodes to render on the rail: the description as a synthetic first
   * "opened" bubble, then the chronological events. When the Timeline API call
   * failed, `fallback` (the reviews/comments already in the detail) is used so
   * the conversation is never lost.
   */
  function timelineNodes(
    body: string,
    author: string | null,
    at: string | null,
    events: TimelineEvent[],
    failed: boolean,
    fallback: TimelineEvent[],
  ): TimelineEvent[] {
    const nodes = [...(failed ? fallback : events)];
    if (body.trim()) {
      nodes.unshift(mkEvent({ event: "description", actor: author, createdAt: at, body }));
    }
    return nodes;
  }
  /** Comments/reviews already in a ChangeRequestDetail, as timeline events (API-failure fallback). */
  function fallbackNodes(pr: ChangeRequestDetail): TimelineEvent[] {
    const items = [
      ...pr.comments.map((c) => mkEvent({ event: "commented", actor: c.author, createdAt: c.createdAt, body: c.body })),
      ...pr.reviews.map((r) => mkEvent({ event: "reviewed", actor: r.author, createdAt: r.submittedAt, body: r.body, state: r.state })),
    ];
    return items.sort((a, b) => Date.parse(a.createdAt ?? "") - Date.parse(b.createdAt ?? ""));
  }
  /** A big node (its own card) vs a compact one-line rail event. */
  function eventIsBig(ev: TimelineEvent): boolean {
    if (ev.event === "description" || ev.event === "commented") return true;
    return ev.event === "reviewed" && !!ev.body?.trim();
  }
  function eventIcon(ev: TimelineEvent) {
    switch (ev.event) {
      case "description":
      case "commented":
        return MessageSquareIcon;
      case "reviewed":
        if (ev.state === "APPROVED") return CheckIcon;
        if (ev.state === "CHANGES_REQUESTED" || ev.state === "DISMISSED") return XIcon;
        return EyeIcon;
      case "committed":
      case "referenced":
        return GitCommitIcon;
      case "labeled":
      case "unlabeled":
        return TagIcon;
      case "assigned":
      case "unassigned":
        return UserIcon;
      case "review_requested":
      case "review_request_removed":
        return EyeIcon;
      case "closed":
        return CircleSlashIcon;
      case "merged":
        return GitMergeIcon;
      case "reopened":
        return CircleDotIcon;
      case "ready_for_review":
      case "convert_to_draft":
        return GitPullRequestIcon;
      case "renamed":
        return PencilIcon;
      case "head_ref_force_pushed":
      case "head_ref_deleted":
      case "head_ref_restored":
        return GitBranchIcon;
      case "cross-referenced":
        return LinkIcon;
      default:
        return CircleDotIcon;
    }
  }
  function eventToneClass(ev: TimelineEvent): string {
    if (ev.event === "merged") return "text-purple-500";
    if (ev.event === "closed") return "text-red-500";
    if (ev.event === "reopened" || ev.event === "ready_for_review") return "text-emerald-500";
    if (ev.event === "committed") return "text-sky-500";
    if (ev.event === "reviewed") {
      if (ev.state === "APPROVED") return "text-emerald-500";
      if (ev.state === "CHANGES_REQUESTED") return "text-red-500";
    }
    return "text-muted-foreground";
  }
  /** The localized verb for a compact rail event. */
  function eventVerb(ev: TimelineEvent): string {
    switch (ev.event) {
      case "committed":
        return st.t("source.timeline.committed");
      case "reviewed":
        if (ev.state === "APPROVED") return st.t("source.timeline.approved");
        if (ev.state === "CHANGES_REQUESTED") return st.t("source.timeline.requestedChanges");
        if (ev.state === "DISMISSED") return st.t("source.timeline.dismissedReview");
        return st.t("source.timeline.reviewed");
      case "labeled":
        return st.t("source.timeline.labeled");
      case "unlabeled":
        return st.t("source.timeline.unlabeled");
      case "assigned":
        return st.t("source.timeline.assigned");
      case "unassigned":
        return st.t("source.timeline.unassigned");
      case "closed":
        return st.t("source.timeline.closed");
      case "merged":
        return st.t("source.timeline.merged");
      case "reopened":
        return st.t("source.timeline.reopened");
      case "renamed":
        return st.t("source.timeline.renamed");
      case "review_requested":
        return st.t("source.timeline.reviewRequested");
      case "review_request_removed":
        return st.t("source.timeline.reviewRequestRemoved");
      case "head_ref_force_pushed":
        return st.t("source.timeline.forcePushed");
      case "head_ref_deleted":
        return st.t("source.timeline.branchDeleted");
      case "head_ref_restored":
        return st.t("source.timeline.branchRestored");
      case "cross-referenced":
        return st.t("source.timeline.crossReferenced");
      case "referenced":
        return st.t("source.timeline.referenced");
      case "ready_for_review":
        return st.t("source.timeline.readyForReview");
      case "convert_to_draft":
        return st.t("source.timeline.convertToDraft");
      // A provider's own one-line note: its sentence is the subject, so there
      // is no verb to put in front of it.
      case "noted":
        return "";
      default:
        return ev.event;
    }
  }
  /** Inline style for a colored label chip (subtle tint from the label's hex). */
  function labelStyle(color: string | null): string {
    if (!color || !/^[0-9a-fA-F]{6}$/.test(color)) return "";
    return `border-color:#${color}66;background-color:#${color}22;`;
  }
  function errText(e: unknown): string {
    if (e && typeof e === "object" && "message" in e) return String((e as { message: unknown }).message);
    return String(e);
  }
</script>

<svelte:window onkeydown={onKeyDown} />

{#if app.sourceInline}
  <!-- Inline GitHub view: fills the center + right panels (the left sidebar and
       the browser panel stay in place), scoped to the project opened from a card's
       ⋯ menu. It shows ONLY the chosen section — no nav switcher — and the close
       (left) / refresh (right) actions live inside the section's own toolbar, not
       in a window-height header bar. -->
  <section class="flex h-full min-w-0 flex-1 flex-col bg-background text-foreground">
    <!-- The workspace-view appbar Settings and Automations use: back (close),
         the repository, the section switcher (PR / Issues / Actions — same
         project, no card round trip) and refresh — fixed above the scroll, so
         closing never scrolls away. It reaches the window's top-left corner
         once the sidebar is hidden, and the top-right one unless the dock sits
         beside it. -->
    <WorkspaceAppBar
      title={sourceControl.sectionContext?.repository.fullPath ?? st.t("source.title")}
      onback={close}
      edges={{ left: !app.settings.leftSidebarOpen, right: !dock.isOpen() }}
    >
      {#snippet controls()}
        <Combobox
          value={app.sourceSection}
          groups={sectionGroups}
          searchable={false}
          triggerVariant="ghost"
          triggerClass="h-7 w-auto max-w-full gap-1 px-2 text-[13px] font-medium"
          align="start"
          itemPrefix={sectionPrefix}
          onChange={(v) => setSection(v as SourceSection)}
        />
      {/snippet}
      {#snippet actions()}
        <TooltipSimple title={st.t("source.refresh")}>
          {#snippet children(tp)}
            <Button
              {...tp}
              variant="ghost"
              size="icon-sm"
              class={shell.appBarAction}
              aria-label={st.t("source.refresh")}
              onclick={doRefresh}
            >
              <Icon icon={RefreshCwIcon} class={cn(icon.button, sourceControl.sectionContextLoading && "animate-spin")} />
            </Button>
          {/snippet}
        </TooltipSimple>
      {/snippet}
    </WorkspaceAppBar>

    <div class="scrollbar-sleek min-h-0 flex-1 overflow-y-auto">
      {#if !sourceControl.sectionRepoPath}
        {@render noReposPane()}
      {:else if !sourceControl.sectionContext}
        {@render noContextPane()}
      {:else if !provider}
        {@render unknownProviderPane(sourceControl.sectionContext.repository.host)}
      {:else if !usable}
        {@render gatePane()}
      {:else}
        <div class="px-8 pb-16 pt-6">
          <div class="mx-auto w-full max-w-4xl">
            {#if app.sourceSection === "changes"}
              {@render pullsPane()}
            {:else if app.sourceSection === "workItems"}
              {@render issuesPane()}
            {:else if app.sourceSection === "pipelines"}
              {@render actionsPane()}
            {/if}
          </div>
        </div>
      {/if}
    </div>
  </section>

  <!-- PR/issue → worktree. Mounted once at the section root (not per row) so the
       PR and issue panes share one instance, and it survives a pane switch. -->
  <SourceWorktreeDialog
    bind:open={worktreeDialogOpen}
    repoId={selectedRepoId()}
    kind={worktreeDialogKind}
    number={worktreeDialogNumber}
    title={worktreeDialogTitle}
    headBranch={worktreeDialogHeadRef}
    {provider}
    linkedBranches={caps?.linkedBranches ?? false}
    onDone={close}
  />
{/if}

<!-- ============================ reusable bits ============================ -->

<!-- Inline title/body editor, shared by the PR and issue details. Replaces the
     header + description while open, so editing happens where you're reading
     rather than in a dialog that hides the thing being edited. -->
{#snippet editForm(kind: "change" | "workItem")}
  <div class={cn("space-y-2 p-3", panel.card)}>
    <Input placeholder={st.t("source.pr.titleLabel")} bind:value={editTitle} />
    <Textarea placeholder={st.t("source.pr.bodyLabel")} bind:value={editBody} rows={8} />
    <div class="flex justify-end gap-2">
      <Button variant="ghost" size="sm" onclick={() => (editOpen = false)}>{i18n.t("common.cancel")}</Button>
      <Button size="sm" disabled={busy || !editTitle.trim()} onclick={() => saveEdit(kind)}>
        {#if busyAction === "edit"}
          <Spinner data-icon="inline-start" aria-label={i18n.t("common.loading")} />
        {/if}
        {i18n.t("common.save")}
      </Button>
    </div>
  </div>
{/snippet}

<!-- Leading icon for the section switcher (shown on each row and on the trigger). -->
{#snippet sectionPrefix(item: { value: string })}
  {#if item.value === "changes"}
    <Icon icon={provider ? PRESENTATION[provider].changeIcon : GitPullRequestIcon} class="size-4 shrink-0" />
  {:else if item.value === "workItems"}
    <Icon icon={CircleDotIcon} class="size-4 shrink-0" />
  {:else if item.value === "pipelines"}
    <Icon icon={PlayIcon} class="size-4 shrink-0" />
  {/if}
{/snippet}

{#snippet pill(label: string, tone: "ok" | "warn" | "info" | "muted" | "merged")}
  <span
    class={cn(
      "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium",
      tone === "ok" && "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
      tone === "warn" && "border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400",
      tone === "merged" && "border-purple-500/30 bg-purple-500/10 text-purple-600 dark:text-purple-400",
      tone === "info" && "border-border/60 bg-muted/60 text-foreground",
      tone === "muted" && "border-border/60 bg-muted/40 text-muted-foreground",
    )}
  >
    {label}
  </span>
{/snippet}

{#snippet timelineNode(ev: TimelineEvent, ciSummary: CheckSummary | null, ciChecks: CheckItem[] | null)}
  {@const glyph = eventIcon(ev)}
  {#if eventIsBig(ev)}
    <div class="relative flex gap-3.5">
      <span class={cn("relative z-10 mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full border border-border bg-card", eventToneClass(ev))}>
        <Icon icon={glyph} class="size-4" />
      </span>
      <div class="min-w-0 flex-1 overflow-hidden rounded-lg border border-border/60">
        <div class={cn("flex flex-wrap items-center gap-2 border-b border-border/50 bg-muted/40 px-4 py-2.5", text.meta)}>
          <span class="font-medium text-foreground">{ev.actor ?? "—"}</span>
          {#if ev.event === "reviewed" && ev.state}{@render pill(reviewLabel(ev.state), reviewTone(ev.state))}{/if}
          {#if ev.createdAt}<span>{agoLong(ev.createdAt)}</span>{/if}
        </div>
        {#if ev.body?.trim()}
          <div class={cn("px-4 py-3.5", text.body)}>
            <MarkdownView source={ev.body} inline />
          </div>
        {/if}
      </div>
    </div>
  {:else}
    <div class="relative flex min-h-8 items-center gap-3.5">
      <span class={cn("relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full border border-border bg-card", eventToneClass(ev))}>
        <Icon icon={glyph} class="size-4" />
      </span>
      <div class={cn("flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 gap-y-1", text.body)}>
        {#if ev.actor}<span class="font-medium text-foreground">{ev.actor}</span>{/if}
        {#if eventVerb(ev)}<span class="text-muted-foreground">{eventVerb(ev)}</span>{/if}
        {#if ev.label}
          <span class="inline-flex items-center rounded-full border px-2 py-0.5 text-[11px]" style={labelStyle(ev.labelColor)}>{ev.label}</span>
        {/if}
        {#if ev.subject}<span class="min-w-0 truncate font-medium text-foreground">{ev.subject}</span>{/if}
        {#if ev.refNumber}<span class="font-mono text-muted-foreground">#{ev.refNumber}</span>{/if}
        {#if ev.commitMessage}<span class="min-w-0 truncate text-foreground">{ev.commitMessage}</span>{/if}
        {#if ev.verified}
          <span class="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-1.5 py-px text-[10px] font-medium text-emerald-600 dark:text-emerald-400" title={st.t("source.commit.verifiedTip")}>
            <Icon icon={ShieldCheckIcon} class="size-3" />{st.t("source.commit.verified")}
          </span>
        {/if}
        {#if ev.commitSha}<span class="shrink-0 rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">{ev.commitSha}</span>{/if}
        {#if ciChecks && ciSummary && ciChecks.length > 0}
          {@render checksBadgeFull(ciSummary, ciChecks)}
        {/if}
        {#if ev.createdAt}<span class="whitespace-nowrap text-muted-foreground">· {agoLong(ev.createdAt)}</span>{/if}
      </div>
    </div>
  {/if}
{/snippet}

<!-- The vertical-rail timeline: a chronological node list (comments/reviews as
     cards, everything else as compact one-line events). The rail line is inset so
     its ends tuck behind the first/last node icons. -->
{#snippet timelineRail(nodes: TimelineEvent[], loading: boolean, ciSummary: CheckSummary | null, ciChecks: CheckItem[] | null)}
  {#if loading}
    {@render loadingRow()}
  {:else if nodes.length === 0}
    <p class={cn("px-4 py-6 text-muted-foreground", text.meta)}>{st.t("source.pr.noComments")}</p>
  {:else}
    <!-- The last `committed` node is the PR head commit; it carries the CI badge. -->
    {@const lastCommitIdx = nodes.reduce((acc, n, i) => (n.event === "committed" ? i : acc), -1)}
    <div class="relative px-4 py-5">
      <div class="absolute inset-y-8 left-[31px] w-px bg-border/60"></div>
      <div class="space-y-5">
        {#each nodes as ev, ni (ni)}
          {@render timelineNode(ev, ni === lastCommitIdx ? ciSummary : null, ni === lastCommitIdx ? ciChecks : null)}
        {/each}
      </div>
    </div>
  {/if}
{/snippet}

<!-- The list of individual checks, shown inside a popover (PR-detail CI box). -->
{#snippet checksRows(checks: CheckItem[])}
  <div class="uxnan-scroll max-h-[50vh] divide-y divide-border/50 overflow-auto">
    {#each checks as c, ci (ci)}
      <div class="flex items-center gap-2.5 px-3.5 py-2.5">
        <span class={cn("size-2 shrink-0 rounded-full", checkBucketDot(c.bucket))}></span>
        <span class={cn("min-w-0 flex-1 truncate", text.body)}>{c.name}</span>
        {#if c.workflow}<span class={cn("shrink-0 truncate text-muted-foreground", text.indicator)}>{c.workflow}</span>{/if}
        {#if c.link}
          <Button variant="ghost" size="icon-sm" class={iconButton.xs} onclick={() => c.link && openExternal(c.link)} aria-label={st.t("source.openOnProvider")}>
            <Icon icon={ExternalLinkIcon} class="size-3" />
          </Button>
        {/if}
      </div>
    {/each}
  </div>
{/snippet}

<!-- A CI badge for a PR-list row / commit: a status icon that opens a popover with
     the "All checks passed / N failing" headline + the full check list (GitHub-style). -->
{#snippet checksBadgeFull(summary: CheckSummary, checks: CheckItem[])}
  {@const ciGlyph = ciIcon(summary.state)}
  <Popover.Root>
    <Popover.Trigger
      class={cn(iconButton.xs, "inline-flex shrink-0 items-center gap-1 rounded-md transition-colors hover:bg-accent", ciToneClass(summary.state))}
      aria-label={st.t("source.pr.checks")}
    >
      <Icon icon={ciGlyph} class="size-4" />
    </Popover.Trigger>
    <Popover.Content width="status" padding="none" align="end" side="bottom" class="overflow-hidden">
      <div class={cn("flex items-center gap-2 border-b border-border/50 px-3.5 py-2.5", text.section)}>
        <Icon icon={ciGlyph} class={cn("size-4", ciToneClass(summary.state))} />{checksHeadline(summary)}
      </div>
      {#if checks.length > 0}
        {@render checksRows(checks)}
      {:else}
        <div class="flex flex-wrap gap-x-3 gap-y-1 px-3.5 py-3 text-[12px]">
          <span class="text-emerald-600 dark:text-emerald-400">{summary.passed} {st.t("source.checks.passed")}</span>
          {#if summary.failed > 0}<span class="text-red-600 dark:text-red-400">{summary.failed} {st.t("source.checks.failing")}</span>{/if}
          {#if summary.pending > 0}<span class="text-amber-600 dark:text-amber-400">{summary.pending} {st.t("source.checks.pending")}</span>{/if}
        </div>
      {/if}
    </Popover.Content>
  </Popover.Root>
{/snippet}

{#snippet searchField(value: string, onInput: (v: string) => void, placeholder: string)}
  <div class="relative">
    <Icon icon={SearchIcon} class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground/70" />
    <Input
      {value}
      {placeholder}
      class="h-9 pl-9"
      oninput={(e) => onInput((e.currentTarget as HTMLInputElement).value)}
    />
  </div>
{/snippet}

{#snippet emptyState(glyph: typeof PlusIcon, title: string, desc: string)}
  <div class="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border/60 px-6 py-12 text-center">
    <Icon icon={glyph} class={cn(icon.empty, "text-muted-foreground/60")} />
    <p class={cn(text.subheading)}>{title}</p>
    <p class={cn("max-w-sm text-muted-foreground", text.meta)}>{desc}</p>
  </div>
{/snippet}

{#snippet detailError(message: string, back: () => void, retry: () => void)}
  <div class="flex flex-col items-center gap-3 rounded-xl border border-destructive/30 bg-destructive/5 px-6 py-10 text-center">
    <Icon icon={TriangleAlertIcon} class={cn(icon.empty, "text-destructive/70")} />
    <p class={cn("max-w-md break-words text-destructive", text.body)}>{message}</p>
    <div class="flex gap-2">
      <Button variant="ghost" size="sm" onclick={back}>{i18n.t("common.back")}</Button>
      <Button variant="outline" size="sm" onclick={retry}>{st.t("source.refresh")}</Button>
    </div>
  </div>
{/snippet}

{#snippet loadingRow()}
  <div class={cn("flex items-center justify-center gap-2 py-10", text.meta)}>
    <Icon icon={RefreshCwIcon} class="size-3.5 animate-spin" />
    {st.t("source.loading")}
  </div>
{/snippet}

<!-- ================================ panes ================================ -->

{#snippet gatePane()}
  <div class="flex h-full items-center justify-center p-8">
    <div class="w-full max-w-md rounded-xl border border-border/60 bg-card/50 px-8 py-10 text-center shadow-xs">
      <div class="mx-auto mb-4 flex size-12 items-center justify-center rounded-full bg-muted">
        <Icon icon={providerIcon(provider)} class="size-6 text-muted-foreground" />
      </div>
      {#if cliStatus && !cliStatus.cliInstalled}
        <h2 class={cn("mb-2", text.heading)}>{st.t("source.notInstalled")}</h2>
        <p class={cn("text-muted-foreground", text.body)}>{st.t("source.notInstalledDesc")}</p>
        {#if provider}
          <Button size="sm" class="mt-5 mr-2" onclick={() => void openExternal(PRESENTATION[provider].installUrl)}>
            {st.t("source.provider.install")}
          </Button>
        {/if}
      {:else}
        <h2 class={cn("mb-2", text.heading)}>{st.t("source.notSignedIn")}</h2>
        <p class={cn("text-muted-foreground", text.body)}>{st.t("source.notSignedInDesc")}</p>
      {/if}
      <Button variant="outline" size="sm" class="mt-5" onclick={doRefresh}>
        <Icon icon={RefreshCwIcon} class={icon.button} />
        {st.t("source.refresh")}
      </Button>
    </div>
  </div>
{/snippet}

{#snippet noContextPane()}
  <div class="flex h-full items-center justify-center p-8">
    <p class={cn("text-muted-foreground", text.body)}>
      {sourceControl.sectionContextLoading ? st.t("source.loading") : st.t("source.provider.noRemote")}
    </p>
  </div>
{/snippet}

{#snippet unknownProviderPane(host: string)}
  <div class="flex h-full items-center justify-center p-8">
    <div class="w-full max-w-md rounded-xl border border-border/60 bg-card/50 px-8 py-10 text-center shadow-xs">
      <div class="mx-auto mb-4 flex size-12 items-center justify-center rounded-full bg-muted">
        <Icon icon={providerIcon(null)} class="size-6 text-muted-foreground" />
      </div>
      <h2 class={cn("mb-2", text.heading)}>{st.t("source.provider.unknownTitle")}</h2>
      <p class={cn("text-muted-foreground", text.body)}>{st.t("source.provider.unknownDesc", { host })}</p>
      <Button variant="outline" size="sm" class="mt-5" onclick={doRefresh}>
        <Icon icon={RefreshCwIcon} class={icon.button} />
        {st.t("source.refresh")}
      </Button>
    </div>
  </div>
{/snippet}

{#snippet noReposPane()}
  <div class="flex h-full items-center justify-center p-8">
    <div class="w-full max-w-md rounded-xl border border-border/60 bg-card/50 px-8 py-10 text-center shadow-xs">
      <div class="mx-auto mb-4 flex size-12 items-center justify-center rounded-full bg-muted">
        <Icon icon={GitBranchIcon} class="size-6 text-muted-foreground" />
      </div>
      <h2 class={cn("mb-2", text.heading)}>{st.t("source.noRepos")}</h2>
      <p class={cn("text-muted-foreground", text.body)}>{st.t("source.noReposDesc")}</p>
    </div>
  </div>
{/snippet}

{#snippet pullsPane()}
  {#if prDetail || prLoading || prError}
    {@render prDetailView()}
  {:else}
    <SettingsSection bare title={st.t("source.pr.title")} description={st.t("source.pr.desc")}>
      {#snippet headerAction()}
        <div class="flex items-center gap-2">
          <Combobox
            value={prState}
            groups={stateFilterGroups("change")}
            triggerClass={field.selectCompact}
            onChange={(v) => { prState = v; void sourceControl.loadChanges(v); }}
          />
          <Button
            size="sm"
            onclick={() => {
              if (!createPrKey) return;
              if (createPrDraft) sourceControl.discardChangeDraft(createPrKey);
              else sourceControl.startChangeDraft(createPrKey, { title: sourceControl.sectionContext?.branch ?? "" });
            }}
          >
            <Icon icon={PlusIcon} class={icon.button} />
            {st.t("source.pr.create")}
          </Button>
        </div>
      {/snippet}
      <div class="space-y-4">
        {#if createPrDraft}
          <CreateChangeForm
            worktreePath={path()}
            defaultTitle={sourceControl.sectionContext?.branch ?? ""}
            draftKey={createPrKey}
            onCreated={() => void sourceControl.loadChanges(prState)}
          />
        {/if}
        {@render searchField(prSearch, (v) => { prSearch = v; debouncedLoadPrs(); }, st.t("source.pr.searchPlaceholder"))}
        {#if sourceControl.changesLoading}
          {@render loadingRow()}
        {:else if sourceControl.changes.length === 0}
          <div class="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border/60 px-6 py-14 text-center">
            <Icon icon={GitPullRequestIcon} class={cn(icon.empty, "text-muted-foreground/60")} />
            <p class={cn(text.subheading)}>{prState === "open" ? st.t("source.pr.emptyOpen") : st.t("source.pr.empty")}</p>
            {#if prState !== "all"}
              <Button variant="outline" size="sm" onclick={() => { prState = "all"; void sourceControl.loadChanges("all", prSearch.trim() || null); }}>
                {st.t("source.viewAll")}
              </Button>
            {/if}
          </div>
        {:else}
          <div class={cn("divide-y divide-border/50 overflow-hidden", panel.card)}>
            {#each sourceControl.changes as pr (pr.number)}
              {@const prGlyph = changeStateIcon(provider, pr.state, pr.isDraft)}
              <!-- Row is a div (not a button) so the CI popover trigger can be a real
                   sibling button — the title area handles opening the PR. -->
              <div class={cn(row.list, "group rounded-none gap-3")}>
                <Icon icon={prGlyph} class={cn("size-4 shrink-0", changeStateIconClass(pr.state, pr.isDraft))} />
                <button class="min-w-0 flex-1 text-left" onclick={() => selectPr(pr.number)}>
                  <div class={cn("truncate", text.bodyStrong)}>{pr.title}</div>
                  <div class={cn("truncate text-muted-foreground", text.meta)}>
                    {changeRef(provider, pr.number)}{pr.author ? ` · ${pr.author}` : ""}{pr.headBranch ? ` · ${pr.headBranch}` : ""}{pr.updatedAt ? ` · ${agoLong(pr.updatedAt)}` : ""}
                  </div>
                </button>
                {#if pr.isDraft}
                  {@render pill(st.t("source.pr.draft"), "muted")}
                {/if}
                {#if pr.reviewDecision}
                  {@render pill(prettyDecision(pr.reviewDecision), reviewTone(pr.reviewDecision) === "ok" ? "ok" : reviewTone(pr.reviewDecision) === "warn" ? "warn" : "info")}
                {/if}
                {#if pr.checksSummary.total > 0}
                  {@render checksBadgeFull(pr.checksSummary, pr.checks)}
                {/if}
                <Button
                  variant="ghost"
                  size="icon-sm"
                  class={iconButton.xs}
                  onclick={() => selectPr(pr.number)}
                  aria-label={pr.title}
                  tabindex={-1}
                >
                  <Icon icon={ChevronRightIcon} class="size-4 text-muted-foreground/50 transition-colors group-hover:text-muted-foreground" />
                </Button>
              </div>
            {/each}
          </div>
        {/if}
      </div>
    </SettingsSection>
  {/if}
{/snippet}

{#snippet prDetailView()}
  <div class="space-y-4">
    <button class={cn("flex items-center gap-1 text-muted-foreground transition-colors hover:text-foreground", text.meta)} onclick={clearDetail}>
      <Icon icon={ArrowLeftIcon} class="size-3.5" /> {st.t("source.pr.title")}
    </button>
    {#if prLoading}
      {@render loadingRow()}
    {:else if prError}
      {@render detailError(prError, clearDetail, () => selectedPrNumber && selectPr(selectedPrNumber))}
    {:else if prDetail}
      {@const pr = prDetail}
      {@const isOpen = pr.state.toUpperCase() === "OPEN"}
      {@const isClosed = pr.state.toUpperCase() === "CLOSED"}
      {@const headGlyph = changeStateIcon(provider, pr.state, pr.isDraft)}
      {#if editOpen}
        {@render editForm("change")}
      {:else}
      <!-- Title + state -->
      <div class="flex items-start gap-2.5">
        <Icon icon={headGlyph} class={cn("mt-0.5 size-5 shrink-0", changeStateIconClass(pr.state, pr.isDraft))} />
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-2">
            <h2 class={cn(text.heading, "min-w-0 break-words")}>{pr.title}</h2>
            {@render pill(stateLabel(pr.state, pr.isDraft), stateTone(pr.state, pr.isDraft))}
          </div>
          <div class={cn("mt-1 flex flex-wrap items-center gap-x-1.5 text-muted-foreground", text.meta)}>
            <span>{changeRef(provider, pr.number)}{pr.author ? ` · ${pr.author}` : ""}</span>
            {#if pr.createdAt}<span>· {st.t("source.openedAgo", { rel: agoLong(pr.createdAt) })}</span>{/if}
            {#if pr.updatedAt && pr.updatedAt !== pr.createdAt}<span>· {st.t("source.editedAgo", { rel: agoLong(pr.updatedAt) })}</span>{/if}
            {#if pr.baseBranch && pr.headBranch}<span class="font-mono">· {pr.headBranch} → {pr.baseBranch}</span>{/if}
          </div>
        </div>
        <Button variant="ghost" size="icon-sm" class={iconButton.action} onclick={() => startEdit(pr.title, pr.body)} aria-label={st.t("source.pr.edit")} title={st.t("source.pr.edit")}>
          <Icon icon={PencilIcon} class={icon.button} />
        </Button>
        <Button variant="ghost" size="icon-sm" class={iconButton.action} onclick={() => openExternal(pr.url)} aria-label={st.t("source.openOnProvider")}>
          <Icon icon={ExternalLinkIcon} class={icon.button} />
        </Button>
      </div>
      {/if}

      <!-- Summary pills -->
      <div class="flex flex-wrap items-center gap-1.5">
        {#if pr.reviewDecision}{@render pill(prettyDecision(pr.reviewDecision), reviewTone(pr.reviewDecision))}{/if}
        {#if pr.checksSummary.total > 0}{@render pill(st.t("source.panel.checksPass", { passed: pr.checksSummary.passed, total: pr.checksSummary.total }), pr.checksSummary.state === "success" ? "ok" : pr.checksSummary.state === "failure" ? "warn" : "info")}{/if}
        {@render pill(`+${pr.additions} −${pr.deletions}`, "info")}
        {@render pill(st.t("source.pr.commitsCount", { n: pr.commits.length }), "info")}
        {@render pill(st.t("source.pr.files", { n: pr.changedFiles }), "info")}
        {#each pr.labels.slice(0, 6) as label, li (li)}{@render pill(label, "muted")}{/each}
      </div>

      <!-- Reviewers — shown AND requestable. They used to be display-only, so
           asking for a review meant leaving for github.com. -->
      {#if pr.reviewers.length > 0 || (isOpen && caps?.reviewers)}
        <div class="flex flex-wrap items-center gap-2">
          <span class={cn("inline-flex items-center gap-1.5", text.section)}><Icon icon={UsersIcon} class="size-3.5" />{st.t("source.pr.reviewers")}</span>
          {#each pr.reviewers as r, ri (ri)}{@render pill(r, "muted")}{/each}
          {#if pr.reviewers.length === 0}
            <span class={cn("text-muted-foreground", text.meta)}>{st.t("source.pr.noReviewers")}</span>
          {/if}
          {#if isOpen && caps?.reviewers}
            <div class="flex items-center gap-1">
              <Input
                class={cn(field.selectStandard, "min-w-0")}
                density="compact"
                placeholder={st.t("source.pr.addReviewerPlaceholder")}
                bind:value={reviewerInput}
                onkeydown={(e) => e.key === "Enter" && requestReviewers()}
              />
              <Button variant="outline" size="sm" disabled={busy || !reviewerInput.trim()} onclick={requestReviewers}>
                {#if busyAction === "reviewers"}
                  <Spinner data-icon="inline-start" aria-label={i18n.t("common.loading")} />
                {/if}
                {st.t("source.pr.addReviewer")}
              </Button>
            </div>
          {/if}
        </div>
      {/if}

      <!-- Conversation / Files tabs. The diff is its own reading mode, so it gets
           its own tab instead of being stacked under the whole conversation; the
           bottom action bar below stays available from both. -->
      <div class="flex items-center gap-1 border-b border-border/60">
        {#each [{ id: "conversation", label: st.t("source.pr.conversation"), icon: MessageSquareIcon, n: null }, { id: "files", label: st.t("source.pr.filesChanged"), icon: FileDiffIcon, n: pr.changedFiles }] as t (t.id)}
          <button
            class={cn(
              tabStyle.base,
              tabStyle.panelTrigger,
              "-mb-px flex min-h-8 items-center gap-1.5",
              prTab === t.id ? tabStyle.activeLine : tabStyle.inactiveLine,
            )}
            onclick={() => (prTab = t.id as typeof prTab)}
          >
            <Icon icon={t.icon} class="size-3.5" />
            {t.label}
            {#if t.n !== null}
              <span class={cn("rounded-full bg-muted px-1.5 py-px", text.indicator)}>{t.n}</span>
            {/if}
          </button>
        {/each}
      </div>

      {#if prTab === "conversation"}
      <!-- Timeline: description + comments + reviews + commits + events, GitHub-style
           vertical rail (the reply box + merge/review tools live at the bottom). -->
      <div class={cn("overflow-hidden", panel.card)}>
        <div class={cn("flex items-center gap-1.5 border-b border-border/50 px-4 py-2.5", text.section)}>
          <Icon icon={MessageSquareIcon} class="size-3.5" />{st.t("source.pr.conversation")}
        </div>
        {@render timelineRail(
          timelineNodes(pr.body, pr.author, pr.createdAt, prTimeline, prTimelineFailed, fallbackNodes(pr)),
          prTimelineLoading,
          pr.checksSummary,
          pr.checks,
        )}
      </div>

      <!-- CI checks — an expandable inline section for the head (last) commit. -->
      {#if pr.checks.length > 0}
        {@const ciGlyph = ciIcon(pr.checksSummary.state)}
        <div class={cn("overflow-hidden", panel.card)}>
          <button
            class="flex min-h-12 w-full items-center gap-3 p-4 text-left transition-colors hover:bg-accent/30"
            aria-expanded={ciOpen}
            onclick={() => (ciOpen = !ciOpen)}
          >
            <span class={cn("flex size-9 shrink-0 items-center justify-center rounded-full border border-border", ciToneClass(pr.checksSummary.state))}>
              <Icon icon={ciGlyph} class="size-5" />
            </span>
            <div class="min-w-0 flex-1">
              <div class={cn(text.body, "font-medium")}>{checksHeadline(pr.checksSummary)}</div>
              <div class={text.meta}>{st.t("source.checks.summaryLine", { passed: pr.checksSummary.passed, total: pr.checksSummary.total })}</div>
            </div>
            <span class={cn("text-muted-foreground", text.meta)}>{ciOpen ? st.t("source.checks.hide") : st.t("source.checks.viewAll")}</span>
            {#if ciOpen}<Icon icon={ChevronDownIcon} class="size-4 shrink-0 text-muted-foreground/60" />{:else}<Icon icon={ChevronRightIcon} class="size-4 shrink-0 text-muted-foreground/60" />{/if}
          </button>
          {#if ciOpen}
            <div class="border-t border-border/50">{@render checksRows(pr.checks)}</div>
          {/if}
          {#if pr.checksSummary.failed > 0 && pr.state.toUpperCase() === "OPEN"}
            <!-- The failing checks and their log tail, handed to this change's
                 worktree agent as one bounded prompt. -->
            <div class="flex justify-end border-t border-border/50 px-4 py-2">
              <TooltipSimple title={st.t("source.fix.checksTip")}>
                {#snippet children(tp)}
                  <Button {...tp} variant="outline" size="sm" class="gap-1" disabled={busy} onclick={() => runFix("checks")}>
                    {#if busyAction === "fix-checks"}
                      <Spinner data-icon="inline-start" aria-label={i18n.t("common.loading")} />
                    {:else}
                      <Icon icon={WrenchIcon} data-icon="inline-start" />
                    {/if}
                    {st.t("source.fix.button")}
                  </Button>
                {/snippet}
              </TooltipSimple>
            </div>
          {/if}
        </div>
      {/if}
      {/if}

      {#if prTab === "files"}
      <!-- Files changed: one collapsible diff per file (collapsed by default; each
           DiffView renders only while expanded, so a huge PR stays cheap). -->
      <div class={cn("overflow-hidden", panel.card)}>
        <div class="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 px-4 py-2.5">
          <span class={cn(text.section)}>
            {st.t("source.pr.filesChanged")} · {pr.changedFiles} · <span class="text-emerald-600 dark:text-emerald-400">+{pr.additions}</span> <span class="text-red-600 dark:text-red-400">−{pr.deletions}</span>
          </span>
          {#if prFiles.length > 1}
            <div class="flex gap-1">
              <Button variant="ghost" size="sm" onclick={() => setAllFiles(true)}>{st.t("source.pr.expandAll")}</Button>
              <Button variant="ghost" size="sm" onclick={() => setAllFiles(false)}>{st.t("source.pr.collapseAll")}</Button>
            </div>
          {/if}
        </div>
        {#if prDiffLoading}
          {@render loadingRow()}
        {:else if prFiles.length === 0}
          <p class={cn("px-4 py-5", text.meta)}>{st.t("source.none")}</p>
        {:else}
          <div class="divide-y divide-border/50">
            {#each prFiles as f, fi (fi)}
              <div>
                <button
                  class={cn(row.list, "rounded-none")}
                  aria-expanded={Boolean(expandedFiles[f.path])}
                  onclick={() => toggleFile(f.path)}
                >
                  {#if expandedFiles[f.path]}
                    <Icon icon={ChevronDownIcon} class="size-3.5 shrink-0 text-muted-foreground" />
                  {:else}
                    <Icon icon={ChevronRightIcon} class="size-3.5 shrink-0 text-muted-foreground" />
                  {/if}
                  <Icon icon={FileDiffIcon} class="size-3.5 shrink-0 text-muted-foreground" />
                  <span class="min-w-0 flex-1 truncate font-mono text-[12px]">{f.path}</span>
                  <span class={cn("shrink-0", text.indicator, fileStatusClass(f.status))}>{fileStatusLabel(f.status)}</span>
                </button>
                {#if expandedFiles[f.path]}
                  <div class="max-h-[72vh] min-h-[200px] overflow-auto border-t border-border/50 p-3">
                    <svelte:boundary>
                      <DiffView diff={f.diff} />
                      {#snippet failed()}
                        <div class="p-3 text-center">
                          <p class={cn("text-muted-foreground", text.meta)}>{st.t("source.diffError")}</p>
                          <Button variant="outline" size="sm" class="mt-2" onclick={() => openExternal(pr.url)}>
                            <Icon icon={ExternalLinkIcon} class={icon.button} />
                            {st.t("source.openOnProvider")}
                          </Button>
                        </div>
                      {/snippet}
                    </svelte:boundary>
                  </div>
                {/if}
              </div>
            {/each}
          </div>
        {/if}
      </div>
      {/if}

      <!-- Bottom action bar: reply + review/merge tools (open) or reopen (closed).
           Outside the tabs on purpose — reviewing the diff is exactly when you want
           to approve or comment, so the tools follow you across both. -->
      <div class={cn("space-y-3 p-4", panel.card)}>
        <div class="space-y-2">
          <Textarea placeholder={st.t("source.pr.commentPlaceholder")} bind:value={commentBody} rows={2} />
          <div class="flex flex-wrap items-center gap-2">
            <Button size="sm" disabled={busy || !commentBody.trim()} onclick={postComment}>
              {#if busyAction === "pr-comment"}
                <Spinner data-icon="inline-start" aria-label={i18n.t("common.loading")} />
              {/if}
              {st.t("source.pr.postComment")}
            </Button>
            <div class="flex-1"></div>
            <Button variant="outline" size="sm" disabled={busy} onclick={() => requestWorktree("change", pr.number, pr.title, pr.headBranch)}>
              <Icon icon={GitBranchIcon} class={icon.button} />{st.t("source.pr.checkout")}
            </Button>
            <!-- Draft ⇄ ready. A draft opened from here used to be a one-way door:
                 nothing in the app could take it out of draft. -->
            {#if isOpen && pr.isDraft && caps?.draft}
              <Button variant="outline" size="sm" disabled={busy} class="gap-1" onclick={() => prAction((p, n) => sourceChangeReady(p, n, false), "source.toast.prReady")}>
                {#if busyAction === "source.toast.prReady"}
                  <Spinner data-icon="inline-start" aria-label={i18n.t("common.loading")} />
                {:else}
                  <Icon icon={CheckIcon} data-icon="inline-start" />
                {/if}
                {st.t("source.pr.markReady")}
              </Button>
            {:else if isOpen && caps?.draft}
              <Button variant="ghost" size="sm" disabled={busy} class="gap-1" title={st.t("source.pr.markDraftTip")} onclick={() => prAction((p, n) => sourceChangeReady(p, n, true), "source.toast.prDrafted")}>
                {#if busyAction === "source.toast.prDrafted"}
                  <Spinner data-icon="inline-start" aria-label={i18n.t("common.loading")} />
                {:else}
                  <Icon icon={GitPullRequestDraftIcon} data-icon="inline-start" />
                {/if}
                {st.t("source.pr.markDraft")}
              </Button>
            {/if}
            {#if isOpen}
              <Button variant="outline" size="sm" disabled={busy} class="gap-1 text-red-600 dark:text-red-400" onclick={togglePrState}>
                {#if busyAction === "pr-state"}
                  <Spinner data-icon="inline-start" aria-label={i18n.t("common.loading")} />
                {:else}
                  <Icon icon={CircleSlashIcon} data-icon="inline-start" />
                {/if}
                {st.t("source.pr.close")}
              </Button>
            {:else if isClosed}
              <Button variant="outline" size="sm" disabled={busy} onclick={togglePrState}>
                {#if busyAction === "pr-state"}
                  <Spinner data-icon="inline-start" aria-label={i18n.t("common.loading")} />
                {:else}
                  <Icon icon={CircleDotIcon} data-icon="inline-start" />
                {/if}
                {st.t("source.pr.reopen")}
              </Button>
            {/if}
          </div>
        </div>

        {#if isOpen}
          <div class="space-y-2 border-t border-border/50 pt-3">
            <span class={cn(text.section)}>{st.t("source.pr.review")}</span>
            <Textarea placeholder={st.t("source.pr.reviewBody")} bind:value={reviewBody} rows={2} />
            <div class="flex flex-wrap gap-2">
              {#if caps?.reviewThreads}
                <!-- Unresolved threads go to the agent; resolving them stays
                     the reviewer's call. -->
                <TooltipSimple title={st.t("source.fix.threadsTip")}>
                  {#snippet children(tp)}
                    <Button {...tp} variant="outline" size="sm" class="gap-1" disabled={busy} onclick={() => runFix("threads")}>
                      {#if busyAction === "fix-threads"}
                        <Spinner data-icon="inline-start" aria-label={i18n.t("common.loading")} />
                      {:else}
                        <Icon icon={WrenchIcon} data-icon="inline-start" />
                      {/if}
                      {st.t("source.fix.threads")}
                    </Button>
                  {/snippet}
                </TooltipSimple>
              {/if}
              {#if caps?.reviewVerdicts.includes("approve")}
              <Button variant="outline" size="sm" disabled={busy} class="gap-1 text-emerald-600 dark:text-emerald-400" onclick={() => submitReview("approve")}>
                {#if busyAction === "pr-review-approve"}
                  <Spinner data-icon="inline-start" aria-label={i18n.t("common.loading")} />
                {:else}
                  <Icon icon={CheckIcon} data-icon="inline-start" />
                {/if}
                {st.t("source.pr.approve")}
              </Button>
              {/if}
              {#if caps?.reviewVerdicts.includes("request-changes")}
              <Button variant="outline" size="sm" disabled={busy} class="gap-1 text-red-600 dark:text-red-400" onclick={() => submitReview("request-changes")}>
                {#if busyAction === "pr-review-request-changes"}
                  <Spinner data-icon="inline-start" aria-label={i18n.t("common.loading")} />
                {:else}
                  <Icon icon={XIcon} data-icon="inline-start" />
                {/if}
                {st.t("source.pr.requestChanges")}
              </Button>
              {/if}
              <Button variant="outline" size="sm" disabled={busy || !reviewBody.trim()} onclick={() => submitReview("comment")}>
                {#if busyAction === "pr-review-comment"}
                  <Spinner data-icon="inline-start" aria-label={i18n.t("common.loading")} />
                {/if}
                {st.t("source.pr.comment")}
              </Button>
            </div>
          </div>

          <!-- Why GitHub won't merge this yet, and what can be done about it.
               Shown before the controls so the state is read before the click. -->
          {#if mergeInfo?.state?.autoMergeEnabled}
            <div class={cn("flex items-start gap-2 rounded-lg border border-sky-500/40 bg-sky-500/5 px-3 py-2", text.meta)}>
              <Icon icon={ClockIcon} class="mt-px size-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
              <span class="flex-1">{st.t("source.merge.autoArmed")}</span>
              <!-- Armed auto-merge was a one-way door: this turns it back off. -->
              <Button variant="ghost" size="sm" disabled={busy} onclick={() => prAction(sourceChangeDisableAutoMerge, "source.toast.autoMergeOff")}>
                {#if busyAction === "source.toast.autoMergeOff"}
                  <Spinner data-icon="inline-start" aria-label={i18n.t("common.loading")} />
                {/if}
                {st.t("source.merge.autoDisable")}
              </Button>
            </div>
          {:else if mergeBlocked || mergeStatus === "BEHIND" || mergeStatus === "DIRTY"}
            <div class={cn("space-y-1.5 rounded-lg border border-amber-500/40 bg-amber-500/5 px-3 py-2", text.meta)}>
              <div class="flex items-start gap-2">
                <Icon icon={ShieldIcon} class="mt-px size-3.5 shrink-0 text-amber-600 dark:text-amber-500" />
                <span class="font-medium">
                  {mergeStatus === "DIRTY"
                    ? st.t("source.merge.dirty")
                    : mergeStatus === "BEHIND"
                      ? st.t("source.merge.behind")
                      : st.t("source.merge.blocked")}
                </span>
              </div>
              <!-- The base branch's actual rules, so "blocked" isn't a dead end. -->
              {#if mergeBlocked}
                <ul class="ml-5 list-disc space-y-0.5 text-muted-foreground">
                  {#if (mergeInfo?.policy.requiredApprovals ?? 0) > 0}
                    <li>{st.t("source.merge.needsApprovals", { n: mergeInfo?.policy.requiredApprovals ?? 0 })}</li>
                  {/if}
                  {#if mergeInfo?.policy.requiresThreadResolution}
                    <li>{st.t("source.merge.needsThreads")}</li>
                  {/if}
                  {#if (mergeInfo?.policy.requiredChecks.length ?? 0) > 0}
                    <li>{st.t("source.merge.needsChecks", { checks: (mergeInfo?.policy.requiredChecks ?? []).join(", ") })}</li>
                  {/if}
                  {#if mergeInfo?.policy.dismissesStaleReviews}
                    <li>{st.t("source.merge.dismissesStale")}</li>
                  {/if}
                </ul>
              {/if}
              <!-- "Update it before merging" needs a way to update it. GitHub's own
                   Update-branch button; without this the message was a dead end. -->
              {#if mergeStatus === "BEHIND"}
                <div class="ml-5 flex gap-2 pt-0.5">
                  {#if caps?.updateBranch.includes("merge")}
                  <Button variant="outline" size="sm" class="gap-1" disabled={busy} onclick={() => prAction((p, n) => sourceChangeUpdateBranch(p, n, false), "source.toast.branchUpdated", "branch-update")}>
                    {#if busyAction === "branch-update"}
                      <Spinner data-icon="inline-start" aria-label={i18n.t("common.loading")} />
                    {:else}
                      <Icon icon={RefreshCwIcon} data-icon="inline-start" />
                    {/if}
                    {st.t("source.merge.updateBranch")}
                  </Button>
                  {/if}
                  {#if caps?.updateBranch.includes("rebase")}
                  <Button variant="ghost" size="sm" disabled={busy} title={st.t("source.merge.updateRebaseTip")} onclick={() => prAction((p, n) => sourceChangeUpdateBranch(p, n, true), "source.toast.branchUpdated", "branch-rebase")}>
                    {#if busyAction === "branch-rebase"}
                      <Spinner data-icon="inline-start" aria-label={i18n.t("common.loading")} />
                    {/if}
                    {st.t("source.merge.updateRebase")}
                  </Button>
                  {/if}
                </div>
              {/if}
            </div>
          {/if}

          <div class="flex flex-wrap items-center gap-2 border-t border-border/50 pt-3">
            <Combobox
              value={mergeMethod}
              groups={[{ items: mergeMethodItems }]}
              triggerClass={field.selectStandard}
              onChange={(v) => (mergeMethod = v as typeof mergeMethod)}
            />
            <label class="flex items-center gap-1.5 text-[13px]">
              <Switch checked={deleteBranch} onCheckedChange={(v) => (deleteBranch = v)} />
              {st.t("source.pr.deleteBranch")}
            </label>
            <div class="flex-1"></div>
            <!-- Escape hatches, in GitHub's recommended order: wait for the rules
                 (auto-merge) before overriding them (admin bypass). -->
            {#if canAutoMerge}
              <Button variant="outline" size="sm" disabled={busy} class="gap-1" title={st.t("source.merge.autoTip")} onclick={() => mergePr({ auto: true })}>
                {#if busyAction === "merge-auto"}
                  <Spinner data-icon="inline-start" aria-label={i18n.t("common.loading")} />
                {:else}
                  <Icon icon={ClockIcon} data-icon="inline-start" />
                {/if}
                {st.t("source.merge.auto")}
              </Button>
            {/if}
            {#if canBypass}
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                class="gap-1 text-amber-600 dark:text-amber-500"
                title={bypassConfirmed
                  ? st.t("source.merge.bypassTip")
                  : st.t("source.merge.bypassMaybeTip")}
                onclick={() => (adminConfirmOpen = true)}
              >
                <Icon icon={ShieldIcon} class="size-3.5" />{st.t("source.merge.bypass")}
              </Button>
            {/if}
            <Button size="sm" disabled={busy || mergeMethodItems.length === 0} onclick={requestMerge}>
              {st.t("source.pr.merge")}
            </Button>
          </div>
        {/if}

        <ConfirmDialog
          bind:open={mergeConfirmOpen}
          title={st.t("source.confirm.mergeTitle")}
          description={st.t("source.confirm.mergeDesc", { n: pr.number })}
          confirmLabel={st.t("source.pr.merge")}
          onconfirm={() => mergePr()}
        />
        <ConfirmDialog
          bind:open={adminConfirmOpen}
          title={st.t("source.confirm.bypassTitle")}
          description={`${st.t("source.confirm.bypassDesc", { branch: pr.baseBranch ?? "" })}${
            bypassConfirmed ? "" : `\n\n${st.t("source.confirm.bypassNeedsRight")}`
          }`}
          confirmLabel={st.t("source.merge.bypass")}
          danger
          onconfirm={() => mergePr({ admin: true })}
        />
      </div>
    {/if}
  </div>
{/snippet}

{#snippet issuesPane()}
  {#if issueDetail || issueLoading || issueError}
    {@render issueDetailView()}
  {:else}
    <SettingsSection bare title={st.t("source.issue.title")} description={st.t("source.issue.desc")}>
      {#snippet headerAction()}
        <div class="flex items-center gap-2">
          <Combobox
            value={issueState}
            groups={stateFilterGroups("workItem")}
            triggerClass={field.selectCompact}
            onChange={(v) => { issueState = v; void sourceControl.loadWorkItems(v); }}
          />
          <Button size="sm" onclick={openCreateIssue}>
            <Icon icon={PlusIcon} class={icon.button} />
            {st.t("source.issue.create")}
          </Button>
        </div>
      {/snippet}
      <div class="space-y-4">
        {#if showCreateIssue}
          <div class={cn("space-y-3 p-4", panel.card)}>
            <Input placeholder={st.t("source.pr.titleLabel")} bind:value={newIssueTitle} />
            <Textarea placeholder={st.t("source.pr.bodyLabel")} bind:value={newIssueBody} rows={4} />

            <!-- Labels + assignees as toggle chips: the repo's real sets, so an
                 issue filed here lands as triaged as one filed on github.com
                 instead of a bare title someone has to label later. -->
            {#if repoLabels.length > 0}
              <div class="space-y-1.5">
                <span class={cn(text.section)}>{st.t("source.issue.labels")}</span>
                <div class="flex flex-wrap gap-1.5">
                  {#each repoLabels as l (l.name)}
                    {@const on = newIssueLabels.includes(l.name)}
                    <button
                      type="button"
                      class={cn(
                        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors",
                        on ? "border-transparent text-foreground" : "border-border/60 text-muted-foreground hover:text-foreground",
                      )}
                      style:background-color={on ? `#${l.color}33` : undefined}
                      style:border-color={on ? `#${l.color}` : undefined}
                      onclick={() => (newIssueLabels = toggleIn(newIssueLabels, l.name))}
                    >
                      <span class="size-2 rounded-full" style:background-color={`#${l.color}`}></span>
                      {l.name}
                    </button>
                  {/each}
                </div>
              </div>
            {/if}

            {#if repoAssignees.length > 0}
              <div class="space-y-1.5">
                <span class={cn(text.section)}>{st.t("source.issue.assignees")}</span>
                <div class="flex flex-wrap gap-1.5">
                  {#each repoAssignees as who (who)}
                    {@const on = newIssueAssignees.includes(who)}
                    <button
                      type="button"
                      class={cn(
                        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors",
                        on
                          ? "border-primary/50 bg-primary/10 text-foreground"
                          : "border-border/60 text-muted-foreground hover:text-foreground",
                      )}
                      onclick={() => (newIssueAssignees = toggleIn(newIssueAssignees, who))}
                    >
                      <Icon icon={UserIcon} class="size-3" />{who}
                    </button>
                  {/each}
                </div>
              </div>
            {/if}

            <div class="flex justify-end gap-2">
              <Button variant="ghost" size="sm" onclick={() => (showCreateIssue = false)}>{i18n.t("common.cancel")}</Button>
              <Button size="sm" disabled={busy || !newIssueTitle.trim()} onclick={createIssue}>
                {#if busyAction === "issue-create"}
                  <Spinner data-icon="inline-start" aria-label={i18n.t("common.loading")} />
                {/if}
                {st.t("source.issue.create")}
              </Button>
            </div>
          </div>
        {/if}
        {@render searchField(issueSearch, (v) => { issueSearch = v; debouncedLoadIssues(); }, st.t("source.issue.searchPlaceholder"))}
        {#if sourceControl.workItemsLoading}
          {@render loadingRow()}
        {:else if sourceControl.workItems.length === 0}
          <div class="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border/60 px-6 py-14 text-center">
            <Icon icon={CircleDotIcon} class={cn(icon.empty, "text-muted-foreground/60")} />
            <p class={cn(text.subheading)}>{issueState === "open" ? st.t("source.issue.emptyOpen") : st.t("source.issue.empty")}</p>
            {#if issueState !== "all"}
              <Button variant="outline" size="sm" onclick={() => { issueState = "all"; void sourceControl.loadWorkItems("all", issueSearch.trim() || null); }}>
                {st.t("source.viewAll")}
              </Button>
            {/if}
          </div>
        {:else}
          <div class={cn("divide-y divide-border/50 overflow-hidden", panel.card)}>
            {#each sourceControl.workItems as issue (issue.number)}
              {@const issueGlyph = workItemStateIcon(issue.state)}
              <button class={cn(row.list, "group rounded-none gap-3")} onclick={() => selectIssue(issue.number)}>
                <Icon icon={issueGlyph} class={cn("size-4 shrink-0", workItemStateIconClass(issue.state))} />
                <div class="min-w-0 flex-1 space-y-0.5">
                  <div class={cn("truncate", text.bodyStrong)}>{issue.title}</div>
                  <div class={cn("truncate text-muted-foreground", text.meta)}>
                    #{issue.number}{issue.author ? ` · ${issue.author}` : ""}{issue.updatedAt ? ` · ${agoLong(issue.updatedAt)}` : ""}
                  </div>
                </div>
                {#each issue.labels.slice(0, 3) as label (label)}{@render pill(label, "muted")}{/each}
                {#if issue.comments > 0}
                  <span class={cn("inline-flex shrink-0 items-center gap-1 text-muted-foreground", text.indicator)}>
                    <Icon icon={MessageSquareIcon} class="size-3.5" />{issue.comments}
                  </span>
                {/if}
                <Icon icon={ChevronRightIcon} class="size-4 shrink-0 text-muted-foreground/50 transition-colors group-hover:text-muted-foreground" />
              </button>
            {/each}
          </div>
        {/if}
      </div>
    </SettingsSection>
  {/if}
{/snippet}

{#snippet issueDetailView()}
  <div class="space-y-4">
    <button class={cn("flex items-center gap-1 text-muted-foreground transition-colors hover:text-foreground", text.meta)} onclick={clearDetail}>
      <Icon icon={ArrowLeftIcon} class="size-3.5" /> {st.t("source.issue.title")}
    </button>
    {#if issueLoading}
      {@render loadingRow()}
    {:else if issueError}
      {@render detailError(issueError, clearDetail, () => selectedIssueRetry())}
    {:else if issueDetail}
      {@const issue = issueDetail}
      {@const issueOpen = issue.state.toUpperCase() === "OPEN"}
      {@const issueGlyph = workItemStateIcon(issue.state)}
      {#if editOpen}
        {@render editForm("workItem")}
      {:else}
      <div class="flex items-start gap-2.5">
        <Icon icon={issueGlyph} class={cn("mt-0.5 size-5 shrink-0", workItemStateIconClass(issue.state))} />
        <div class="min-w-0 flex-1">
          <h2 class={cn(text.heading, "break-words")}>{issue.title}</h2>
          <div class="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1">
            {@render pill(
              issueOpen ? st.t("source.issue.stateOpen") : st.t("source.issue.stateClosed"),
              issueOpen ? "ok" : "merged",
            )}
            <span class={cn("text-muted-foreground", text.meta)}>
              #{issue.number}{issue.author ? ` · ${issue.author}` : ""}{issue.createdAt ? ` · ${st.t("source.openedAgo", { rel: agoLong(issue.createdAt) })}` : ""}{issue.updatedAt && issue.updatedAt !== issue.createdAt ? ` · ${st.t("source.editedAgo", { rel: agoLong(issue.updatedAt) })}` : ""}
            </span>
          </div>
        </div>
        <Button variant="ghost" size="icon-sm" class={iconButton.action} onclick={() => startEdit(issue.title, issue.body)} aria-label={st.t("source.pr.edit")} title={st.t("source.pr.edit")}>
          <Icon icon={PencilIcon} class={icon.button} />
        </Button>
        <Button variant="ghost" size="icon-sm" class={iconButton.action} onclick={() => openExternal(issue.url)} aria-label={st.t("source.openOnProvider")}>
          <Icon icon={ExternalLinkIcon} class={icon.button} />
        </Button>
      </div>
      {/if}
      {#if issue.labels.length > 0}
        <div class="flex flex-wrap gap-1.5">
          {#each issue.labels as label (label)}{@render pill(label, "muted")}{/each}
        </div>
      {/if}

      <!-- Timeline: description + comments + events (labeled/assigned/closed/…),
           GitHub-style vertical rail, then a comment field. -->
      <div class={cn("overflow-hidden", panel.card)}>
        <div class={cn("flex items-center gap-1.5 border-b border-border/50 px-4 py-2.5", text.section)}>
          <Icon icon={MessageSquareIcon} class="size-3.5" />{st.t("source.pr.conversation")}
        </div>
        {@render timelineRail(
          timelineNodes(
            issue.body,
            issue.author,
            issue.createdAt,
            issueTimeline,
            issueTimelineFailed,
            issue.comments.map((c) => mkEvent({ event: "commented", actor: c.author, createdAt: c.createdAt, body: c.body })),
          ),
          issueTimelineLoading,
          null,
          null,
        )}
        <!-- Reply + issue tools (close/reopen, start-work) at the bottom. -->
        <div class="space-y-2.5 border-t border-border/50 p-4">
          <Textarea placeholder={st.t("source.pr.commentPlaceholder")} bind:value={issueCommentBody} rows={2} />
          <div class="flex flex-wrap items-center gap-2">
            <Button size="sm" disabled={busy || !issueCommentBody.trim()} onclick={postIssueComment}>
              {#if busyAction === "issue-comment"}
                <Spinner data-icon="inline-start" aria-label={i18n.t("common.loading")} />
              {/if}
              {st.t("source.pr.postComment")}
            </Button>
            <div class="flex-1"></div>
            <Button variant="outline" size="sm" disabled={busy} title={st.t("source.issue.startWorkTip")} onclick={() => requestWorktree("workItem", issue.number, issue.title)}>
              <Icon icon={GitBranchIcon} class={icon.button} />{st.t("source.issue.startWork")}
            </Button>
            {#if issueOpen}
              <Button variant="outline" size="sm" disabled={busy} class="gap-1 text-purple-600 dark:text-purple-400" onclick={toggleIssueState}>
                {#if busyAction === "issue-state"}
                  <Spinner data-icon="inline-start" aria-label={i18n.t("common.loading")} />
                {:else}
                  <Icon icon={CheckCircle2Icon} data-icon="inline-start" />
                {/if}
                {st.t("source.issue.close")}
              </Button>
            {:else}
              <Button variant="outline" size="sm" disabled={busy} onclick={toggleIssueState}>
                {#if busyAction === "issue-state"}
                  <Spinner data-icon="inline-start" aria-label={i18n.t("common.loading")} />
                {:else}
                  <Icon icon={CircleDotIcon} data-icon="inline-start" />
                {/if}
                {st.t("source.issue.reopen")}
              </Button>
            {/if}
          </div>
        </div>
      </div>
    {/if}
  </div>
{/snippet}

{#snippet actionsPane()}
  {#if runLog !== null || runError}
    <div class="space-y-3">
      <Button variant="ghost" size="sm" class="text-muted-foreground hover:text-foreground" onclick={clearDetail}>
        <Icon icon={ArrowLeftIcon} class="size-3.5" /> {st.t("source.actions.title")}
      </Button>
      {#if selectedRunTitle}<h2 class={cn(text.subheading, "truncate")}>{selectedRunTitle}</h2>{/if}
      {#if selectedRunId}
        <div class="flex flex-wrap gap-2">
          {#if caps?.pipelineRerun}
          <Button variant="outline" size="sm" disabled={busy} onclick={() => selectedRunId && rerunRun(selectedRunId, false)}>
            {#if busyAction === "run-rerun"}<Spinner data-icon="inline-start" aria-label={i18n.t("common.loading")} />{/if}
            {st.t("source.actions.rerun")}
          </Button>
          {/if}
          {#if caps?.pipelineRerunFailed}
          <Button variant="outline" size="sm" disabled={busy} onclick={() => selectedRunId && rerunRun(selectedRunId, true)}>
            {#if busyAction === "run-rerun-failed"}<Spinner data-icon="inline-start" aria-label={i18n.t("common.loading")} />{/if}
            {st.t("source.actions.rerunFailed")}
          </Button>
          {/if}
          {#if caps?.pipelineCancel}
          <Button variant="outline" size="sm" disabled={busy} onclick={() => selectedRunId && cancelRun(selectedRunId)}>
            {#if busyAction === "run-cancel"}<Spinner data-icon="inline-start" aria-label={i18n.t("common.loading")} />{/if}
            {st.t("source.actions.cancel")}
          </Button>
          {/if}
        </div>
      {/if}
      {#if runLogLoading}
        {@render loadingRow()}
      {:else if runError}
        {@render detailError(runError, clearDetail, () => selectedRunId && viewRunLog(selectedRunId, selectedRunTitle))}
      {:else}
        <pre class="scrollbar-sleek max-h-[70vh] overflow-auto rounded-xl border border-border/50 bg-[var(--ux-editor-surface,var(--ux-panel))] p-3.5 font-mono text-[12px] leading-relaxed text-foreground">{runLog}</pre>
      {/if}
    </div>
  {:else}
    <SettingsSection bare title={st.t("source.actions.title")} description={st.t("source.actions.desc")}>
      {#snippet headerAction()}
        <label class="flex items-center gap-2 text-[13px] text-muted-foreground">
          <Switch checked={runsBranchOnly} onCheckedChange={(v) => { runsBranchOnly = v; void sourceControl.loadPipelines(v); }} />
          {st.t("source.actions.branchOnly")}
        </label>
      {/snippet}
      <div class="space-y-3">
        {#if sourceControl.pipelinesLoading}
          {@render loadingRow()}
        {:else if sourceControl.pipelines.length === 0}
          {@render emptyState(PlayIcon, st.t("source.actions.empty"), st.t("source.actions.desc"))}
        {:else}
          <div class={cn("divide-y divide-border/50 overflow-hidden", panel.card)}>
            {#each sourceControl.pipelines as run (run.id)}
              <div class={cn(row.list, "rounded-none gap-3")}>
                <span
                  class={cn("size-2.5 shrink-0 rounded-full", run.conclusion === "success" ? "bg-emerald-500" : run.conclusion === "failure" || run.conclusion === "cancelled" ? "bg-red-500" : run.status === "completed" ? "bg-muted-foreground/50" : "bg-amber-500 animate-pulse")}
                ></span>
                <div class="min-w-0 flex-1">
                  <div class={cn("truncate", text.bodyStrong)}>{run.title || run.name}</div>
                  <div class={cn("truncate text-muted-foreground", text.meta)}>
                    {run.workflow ?? run.name}{run.branch ? ` · ${run.branch}` : ""}{run.event ? ` · ${run.event}` : ""}
                  </div>
                </div>
                <Button variant="ghost" size="sm" onclick={() => viewRunLog(run.id, run.title || run.name)}>{st.t("source.actions.viewLog")}</Button>
                <Button variant="ghost" size="icon-sm" class={iconButton.action} onclick={() => openExternal(run.url)} aria-label={st.t("source.openOnProvider")}>
                  <Icon icon={ExternalLinkIcon} class={icon.button} />
                </Button>
              </div>
            {/each}
          </div>
        {/if}
      </div>
    </SettingsSection>
  {/if}
{/snippet}
