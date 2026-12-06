// Shared list-item presentation: which icon and which tone a change request,
// work item or pipeline run gets. Both surfaces that list them — the inline
// source view (`SourceView.svelte`) and the dock's surface (`SourcePanel.svelte`)
// — read these, so a merged change is purple in exactly one place and can't
// drift between the two. The open icon is the provider's own
// (`$lib/source/presentation`).

import type { PipelineRun, SourceProviderId } from "$lib/types";
import { PRESENTATION } from "./presentation";
import GitPullRequestIcon from "@hugeicons/core-free-icons/GitPullRequestIcon";
import GitPullRequestDraftIcon from "@hugeicons/core-free-icons/GitPullRequestDraftIcon";
import GitPullRequestClosedIcon from "@hugeicons/core-free-icons/GitPullRequestClosedIcon";
import GitMergeIcon from "@hugeicons/core-free-icons/GitMergeIcon";
import CircleDotIcon from "@hugeicons/core-free-icons/CircleDotIcon";
import CheckCircle2Icon from "@hugeicons/core-free-icons/CheckmarkCircle02Icon";

/** The icon for a change request's state (merged / closed / draft / open). */
export function changeStateIcon(
  provider: SourceProviderId | null | undefined,
  state: string,
  isDraft: boolean,
) {
  const s = state.toUpperCase();
  if (s === "MERGED") return GitMergeIcon;
  if (s === "CLOSED") return GitPullRequestClosedIcon;
  if (isDraft) return GitPullRequestDraftIcon;
  return provider ? PRESENTATION[provider].changeIcon : GitPullRequestIcon;
}

/** The tone for that icon. */
export function changeStateIconClass(state: string, isDraft: boolean): string {
  const s = state.toUpperCase();
  if (s === "MERGED") return "text-purple-500";
  if (s === "CLOSED") return "text-red-500";
  if (isDraft) return "text-muted-foreground";
  return "text-emerald-500";
}

/** The icon for a work item's state (open / closed). */
export function workItemStateIcon(state: string) {
  return state.toUpperCase() === "OPEN" ? CircleDotIcon : CheckCircle2Icon;
}

/** The tone for that icon. */
export function workItemStateIconClass(state: string): string {
  return state.toUpperCase() === "OPEN" ? "text-emerald-500" : "text-purple-500";
}

/** The status dot for a pipeline run. In-flight runs pulse; a completed run
 *  without a conclusion (e.g. skipped) stays neutral rather than claiming green. */
export function pipelineDotClass(run: PipelineRun): string {
  if (run.conclusion === "success") return "bg-emerald-500";
  if (run.conclusion === "failure" || run.conclusion === "cancelled") return "bg-red-500";
  if (run.status === "completed") return "bg-muted-foreground";
  return "bg-amber-500 animate-pulse";
}
