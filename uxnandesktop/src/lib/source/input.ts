import type { ItemKind } from '$lib/types';
import { branchSlug } from '$lib/branchName';

/** A GitHub repository typed into Add project (cloned with `gh`).
 *  FOR-DEV: GitLab projects (`glab repo clone`, already in the adapter) are not
 *  recognized here yet (`FOR-DEV.md` → GitLab, *Clone a GitLab project*). */
export interface GitHubRepositoryInput {
  owner: string;
  repo: string;
  fullPath: string;
}

export type ProjectInputKind = 'github' | 'local' | 'unknown';

/** What the launcher's search ranks an item by. */
export interface ItemSearchValue {
  number: number;
  title: string;
  author?: string | null;
  meta?: string;
  branch?: string;
}

const PART = /^[A-Za-z0-9_.-]+$/;

function repository(owner: string, repo: string): GitHubRepositoryInput | null {
  const cleanOwner = owner.trim();
  const cleanRepo = repo.trim().replace(/\.git$/i, '');
  if (!cleanOwner || !cleanRepo || !PART.test(cleanOwner) || !PART.test(cleanRepo)) return null;
  return { owner: cleanOwner, repo: cleanRepo, fullPath: `${cleanOwner}/${cleanRepo}` };
}

/** Parse the GitHub forms accepted by Add project: `owner/repo`, HTTPS, SSH,
 *  and `ssh://`. Other hosts are deliberately rejected. */
export function parseGitHubRepositoryInput(value: string): GitHubRepositoryInput | null {
  const input = value.trim();
  if (!input) return null;

  const short = input.match(/^([^/:\s]+)\/([^/\s]+)$/);
  if (short) return repository(short[1], short[2]);

  const scp = input.match(/^git@github\.com:([^/\s]+)\/([^/\s]+)$/i);
  if (scp) return repository(scp[1], scp[2]);

  try {
    const url = new URL(input);
    if (url.hostname.toLowerCase() !== 'github.com') return null;
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts.length !== 2) return null;
    return repository(parts[0], parts[1]);
  } catch {
    return null;
  }
}

/** Classify the single Add project field without touching the filesystem. An
 * explicit path marker wins over the compact `owner/repo` GitHub form; the
 * dialog's Local and GitHub tabs remain available for genuinely ambiguous input. */
export function classifyProjectInput(value: string): ProjectInputKind {
  const input = value.trim();
  if (!input) return 'unknown';
  if (/^(?:[A-Za-z]:[\\/]|\\\\|\/|~[\\/]|\.{1,2}[\\/])/.test(input)) return 'local';
  if (parseGitHubRepositoryInput(input)) return 'github';
  return 'local';
}

/** A typed change-request / work-item reference. A bare number carries no
 *  kind until the backend resolves it; a full URL also carries the repository
 *  it belongs to, so the caller can refuse a cross-project launch. */
export interface ItemReference {
  kind: ItemKind | null;
  number: number;
  /** Host of a pasted URL (lowercased). */
  host?: string;
  /** `namespace/name` of a pasted URL. */
  fullPath?: string;
}

/** Parse a change-request / work-item reference in any provider's notation:
 *  `42`, `#42` (a number in the project), `!42` (a merge request), labeled
 *  `PR 8` / `MR 8` / `issue 9`, or a full URL — a pull request or issue page,
 *  or a `/-/merge_requests/n` / `/-/issues/n` page on any host (self-hosted
 *  instances included). */
export function parseItemReference(value: string, expectedKind?: ItemKind): ItemReference | null {
  const input = value.trim();
  const accept = (kind: ItemKind | null, number: number, extra: Partial<ItemReference> = {}) => {
    if (!(number > 0)) return null;
    if (expectedKind && kind && kind !== expectedKind) return null;
    return { kind: kind ?? expectedKind ?? null, number, ...extra };
  };

  const bare = input.match(/^#?(\d+)$/);
  if (bare) return accept(null, Number(bare[1]));
  const bang = input.match(/^!(\d+)$/);
  if (bang) return accept('change', Number(bang[1]));

  const labeled = input.match(/^(pr|pull\s+request|mr|merge\s+request|issue)\s*[#!]?\s*(\d+)$/i);
  if (labeled) {
    const kind: ItemKind = labeled[1].toLowerCase() === 'issue' ? 'workItem' : 'change';
    return accept(kind, Number(labeled[2]));
  }

  try {
    const url = new URL(input);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    const parts = url.pathname.split('/').filter(Boolean);
    const host = url.host.toLowerCase();
    // `<namespace...>/<name>/-/merge_requests/<n>` (and issues / work items).
    const dash = parts.indexOf('-');
    if (dash >= 2 && parts.length >= dash + 3) {
      const section = parts[dash + 1];
      const kind: ItemKind | null =
        section === 'merge_requests'
          ? 'change'
          : section === 'issues' || section === 'work_items'
            ? 'workItem'
            : null;
      if (!kind) return null;
      return accept(kind, Number(parts[dash + 2]), { host, fullPath: parts.slice(0, dash).join('/') });
    }
    // `<owner>/<name>/pull/<n>` or `<owner>/<name>/issues/<n>`.
    if (parts.length >= 4) {
      const kind: ItemKind | null =
        parts[2] === 'pull' ? 'change' : parts[2] === 'issues' ? 'workItem' : null;
      const repo = repository(parts[0], parts[1]);
      if (!kind || !repo) return null;
      return accept(kind, Number(parts[3]), { host, fullPath: repo.fullPath });
    }
    return null;
  } catch {
    return null;
  }
}

/** Whether a parsed URL reference belongs to another repository than the one
 *  the launcher is scoped to (host and full path, case-insensitive). A
 *  reference without a URL is always this project's. */
export function belongsElsewhere(
  reference: ItemReference,
  repository: { host: string; fullPath: string } | null,
): boolean {
  if (!reference.fullPath || !repository) return false;
  return (
    reference.host !== repository.host.toLowerCase() ||
    reference.fullPath.toLowerCase() !== repository.fullPath.toLowerCase()
  );
}

/** Rank an item against the launcher's search field. Exact numeric
 * references lead, while ordinary text may match title, author, branch, or
 * metadata. A lone `#` or `!` is treated as an unfinished number and keeps the
 * list visible instead of collapsing it to an arbitrary row. */
export function rankItemSearch(item: ItemSearchValue, value: string, kind: ItemKind): number | null {
  const query = value.trim().toLowerCase();
  if (!query || query === '#' || query === '!') return 1;

  const reference = parseItemReference(query, kind);
  if (reference) return item.number === reference.number ? 0 : null;

  const terms = query
    .replace(/^[#!]\s*/, '')
    .split(/\s+/)
    .filter(Boolean);
  if (!terms.length) return 1;
  const haystack = [
    String(item.number),
    `#${item.number}`,
    `!${item.number}`,
    item.title,
    item.author ?? '',
    item.meta ?? '',
    item.branch ?? '',
  ]
    .join(' ')
    .toLowerCase();
  return terms.every((term) => haystack.includes(term)) ? 1 : null;
}

export function githubCloneDestination(parent: string, repo: string): string {
  const base = parent.trim().replace(/[\\/]+$/, '');
  if (!base) return '';
  const separator = base.includes('\\') && !base.includes('/') ? '\\' : '/';
  return `${base}${separator}${repo}`;
}

/** Derive the worktree branch from the selected item. Change requests keep
 * their real head branch; work items get a stable number + title slug (which
 * a provider that links branches by name, like GitLab's `<n>-…`, recognizes). */
export function itemBranch(
  kind: ItemKind,
  number: number,
  title: string,
  headBranch?: string | null,
): string {
  if (kind === 'change') return headBranch?.trim() || `pr-${number}`;
  const slug = branchSlug(title);
  return slug ? `${number}-${slug}` : `issue-${number}`;
}
