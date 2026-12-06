// Source-provider fixtures for component tests, in the exact shape the backend
// sends (`src-tauri/src/source/model.rs`): a fake that answered in another
// shape would hide the very bug it should catch.

import type { ProviderCapabilities, SourceContext, SourceProviderId } from "$lib/types";

/** What the GitHub adapter declares (`source::github::capabilities`). */
export const GITHUB_CAPS: ProviderCapabilities = {
  changeRequests: true,
  changeWrite: true,
  reviewVerdicts: ["approve", "request-changes", "comment"],
  reviewThreads: true,
  reviewers: true,
  draft: true,
  merge: true,
  updateBranch: ["merge", "rebase"],
  autoMerge: true,
  adminBypass: true,
  workItems: true,
  workItemWrite: true,
  linkedBranches: true,
  labels: true,
  assignees: true,
  pipelines: true,
  pipelineRerun: true,
  pipelineRerunFailed: true,
  pipelineCancel: true,
  notifications: true,
  rateLimit: true,
  clone: true,
};

/** What the GitLab adapter declares (`source::gitlab::capabilities`). */
export const GITLAB_CAPS: ProviderCapabilities = {
  ...GITHUB_CAPS,
  reviewVerdicts: ["approve", "comment"],
  reviewers: false,
  updateBranch: ["rebase"],
  adminBypass: false,
  linkedBranches: false,
  pipelineRerun: false,
  notifications: false,
  rateLimit: false,
};

/** A source context for `fullPath` on `host`, with no change request. */
export function sourceContextFor(
  provider: SourceProviderId,
  fullPath: string,
  host = provider === "github" ? "github.com" : "gitlab.com",
): SourceContext {
  const cut = fullPath.lastIndexOf("/");
  return {
    provider,
    repository: {
      host,
      namespace: fullPath.slice(0, cut),
      name: fullPath.slice(cut + 1),
      fullPath,
      webUrl: `https://${host}/${fullPath}`,
    },
    branch: "main",
    changeRequest: null,
    capabilities: provider === "github" ? GITHUB_CAPS : GITLAB_CAPS,
  };
}
