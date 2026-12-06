// How each source provider presents itself — the ONLY place UI text and icons
// branch on a provider. Screens never compare a provider id to decide a label
// or an action: labels come from `sourceText(provider)`, actions from the
// context's `capabilities`. Adding a provider is adding a row here (and its
// `source.term.<id>.*` strings in every locale), not editing screens.

import type { SourceProviderId } from "$lib/types";
import { i18n } from "$lib/i18n";
import type { MessageKey } from "$lib/i18n/locales/en";
import GithubIcon from "@hugeicons/core-free-icons/GithubIcon";
import GitlabIcon from "@hugeicons/core-free-icons/GitlabIcon";
import GitPullRequestIcon from "@hugeicons/core-free-icons/GitPullRequestIcon";
import GitMergeIcon from "@hugeicons/core-free-icons/GitMergeIcon";
import SourceCodeIcon from "@hugeicons/core-free-icons/SourceCodeIcon";
import type { IconNode } from "$lib/components/ui/icon";

/** One provider's presentation. */
export interface ProviderPresentation {
  /** The provider's own name — a brand, never translated. */
  name: string;
  /** The CLI that owns the credentials. */
  cli: string;
  /** What to run to sign in. */
  signInCommand: string;
  /** Where to get the CLI. */
  installUrl: string;
  /** Prefix of a change request's number (`#12`, `!12`). Work items are `#`. */
  changePrefix: string;
  /** The provider's mark. */
  icon: IconNode;
  /** The icon of an open change request. */
  changeIcon: IconNode;
}

export const PRESENTATION: Record<SourceProviderId, ProviderPresentation> = {
  github: {
    name: "GitHub",
    cli: "gh",
    signInCommand: "gh auth login",
    installUrl: "https://cli.github.com",
    changePrefix: "#",
    icon: GithubIcon as IconNode,
    changeIcon: GitPullRequestIcon as IconNode,
  },
  gitlab: {
    name: "GitLab",
    cli: "glab",
    signInCommand: "glab auth login",
    installUrl: "https://gitlab.com/gitlab-org/cli",
    changePrefix: "!",
    icon: GitlabIcon as IconNode,
    changeIcon: GitMergeIcon as IconNode,
  },
};

/** Every provider Uxnan has an adapter for, in display order. */
export const PROVIDER_IDS: SourceProviderId[] = ["github", "gitlab"];

/** The icon for a repository whose host no signed-in CLI claims. */
export const UNKNOWN_PROVIDER_ICON = SourceCodeIcon as IconNode;

/** The localized nouns a provider uses. `none` is the provider-free wording
 *  for screens that serve every provider (Settings) or an unknown host. */
type TermProvider = SourceProviderId | "none";
const TERM_NAMES = [
  "Change",
  "change",
  "Changes",
  "changes",
  "CR",
  "CRs",
  "Pipelines",
  "pipelines",
  "pipeline",
  "cliName",
] as const;

/** The placeholder values a source string may use: `{provider}`, `{cli}`,
 *  `{signIn}`, `{ref}` (change-number prefix) and the localized nouns. */
export function sourceTerms(provider: SourceProviderId | null | undefined): Record<string, string> {
  const id: TermProvider = provider ?? "none";
  const terms: Record<string, string> = {};
  for (const name of TERM_NAMES) {
    terms[name] = i18n.t(`source.term.${id}.${name}` as MessageKey);
  }
  if (provider) {
    const p = PRESENTATION[provider];
    terms.provider = p.name;
    terms.cli = p.cli;
    terms.signIn = p.signInCommand;
    terms.ref = p.changePrefix;
  } else {
    terms.provider = i18n.t("source.term.none.provider");
    terms.cli = "gh / glab";
    terms.signIn = "gh auth login / glab auth login";
    terms.ref = "#";
  }
  return terms;
}

/** A translator bound to a provider's terms: `st.t(key, params)` fills the
 *  provider placeholders, then the caller's params. Reactive like `i18n.t`. */
export interface SourceText {
  t(key: MessageKey, params?: Record<string, string | number>): string;
  plural(n: number, one: MessageKey, other: MessageKey): string;
}

export function sourceText(provider: SourceProviderId | null | undefined): SourceText {
  return {
    t: (key, params) => i18n.t(key, { ...sourceTerms(provider), ...params }),
    plural: (n, one, other) => i18n.t(n === 1 ? one : other, { ...sourceTerms(provider), n }),
  };
}

/** A change request's reference as the provider writes it (`#12`, `!12`). */
export function changeRef(provider: SourceProviderId | null | undefined, n: number): string {
  return `${provider ? PRESENTATION[provider].changePrefix : "#"}${n}`;
}

/** A work item's reference (`#12` everywhere). */
export function workItemRef(n: number): string {
  return `#${n}`;
}

/** The provider's mark, or the neutral one for an unknown host. */
export function providerIcon(provider: SourceProviderId | null | undefined): IconNode {
  return provider ? PRESENTATION[provider].icon : UNKNOWN_PROVIDER_ICON;
}

/** The provider's name, or the host itself for one no CLI claims. */
export function providerLabel(provider: SourceProviderId | null | undefined, host: string): string {
  return provider ? PRESENTATION[provider].name : host;
}

/** Whether a repository host is the provider's public one, so the UI can name
 *  a self-hosted instance (`gitlab.acme.dev`) next to the provider. */
export function isPublicHost(provider: SourceProviderId | null | undefined, host: string): boolean {
  if (provider === "github") return host === "github.com";
  if (provider === "gitlab") return host === "gitlab.com";
  return false;
}
