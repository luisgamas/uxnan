<script lang="ts">
  import { untrack } from "svelte";
  import { Input } from "$lib/components/ui/input";
  import { Spinner } from "$lib/components/ui/spinner";
  import { Icon } from "$lib/components/ui/icon";
  import {
    sourceWorkItemList,
    sourceWorkItemView,
    sourceChangeList,
    sourceChangeView,
    sourceContext,
  } from "$lib/api";
  import { belongsElsewhere, itemBranch, parseItemReference, rankItemSearch } from "$lib/source/input";
  import { PRESENTATION, changeRef, sourceText, workItemRef } from "$lib/source/presentation";
  import type { ItemKind, SourceContext } from "$lib/types";
  import { cn } from "$lib/utils";
  import { icon, row, text } from "$lib/design";
  import { i18n } from "$lib/i18n";
  import GitPullRequestIcon from "@hugeicons/core-free-icons/GitPullRequestIcon";
  import CircleDotIcon from "@hugeicons/core-free-icons/CircleDotIcon";
  import SearchIcon from "@hugeicons/core-free-icons/Search01Icon";

  interface Item {
    number: number;
    title: string;
    url: string;
    author: string | null;
    meta: string;
    branch: string;
  }

  let {
    active = false,
    repoPath,
    kind,
    initialQuery = "",
    number = $bindable<number | null>(null),
    title = $bindable(""),
    url = $bindable(""),
    branch = $bindable(""),
  }: {
    active?: boolean;
    repoPath: string;
    kind: ItemKind;
    initialQuery?: string;
    number?: number | null;
    title?: string;
    url?: string;
    branch?: string;
  } = $props();

  let query = $state("");
  let items = $state<Item[]>([]);
  let loading = $state(false);
  let resolving = $state(false);
  let error = $state<string | null>(null);
  /** The project's source context: its repository (to refuse a URL from another
   *  one) and its provider (for `#`/`!` and the words). */
  let context = $state<SourceContext | null>(null);
  const st = $derived(sourceText(context?.provider));
  const ref = (n: number) => (kind === "change" ? changeRef(context?.provider, n) : workItemRef(n));
  let request = 0;

  const filtered = $derived.by(() => {
    return items
      .map((item, index) => ({ item, index, rank: rankItemSearch(item, query, kind) }))
      .filter((entry) => entry.rank !== null)
      .sort((a, b) => a.rank! - b.rank! || a.index - b.index)
      .map((entry) => entry.item);
  });

  const message = (e: unknown) =>
    e && typeof e === "object" && "message" in e
      ? String((e as { message: unknown }).message)
      : String(e);

  function choose(item: Item): void {
    number = item.number;
    title = item.title;
    url = item.url;
    branch = item.branch;
    error = null;
  }

  async function load(): Promise<void> {
    const id = ++request;
    loading = true;
    error = null;
    try {
      const read = await sourceContext(repoPath);
      let nextItems: Item[];
      if (kind === "change") {
        const rows = await sourceChangeList(repoPath, "open", null, 50);
        nextItems = rows.map((item) => ({
          number: item.number,
          title: item.title,
          url: item.url,
          author: item.author,
          meta: `${item.headBranch}${item.headBranch && item.baseBranch ? " → " : ""}${item.baseBranch}`,
          branch: itemBranch("change", item.number, item.title, item.headBranch),
        }));
      } else {
        const rows = await sourceWorkItemList(repoPath, "open", null, 50);
        nextItems = rows.map((item) => ({
          number: item.number,
          title: item.title,
          url: item.url,
          author: item.author,
          meta: item.labels.slice(0, 3).join(" · "),
          branch: itemBranch("workItem", item.number, item.title),
        }));
      }
      if (id !== request) return;
      context = read;
      items = nextItems;
    } catch (e) {
      if (id === request) error = message(e);
    } finally {
      if (id === request) loading = false;
    }
  }

  async function resolveTyped(): Promise<void> {
    const parsed = parseItemReference(query, kind);
    if (!parsed || resolving) {
      if (query.trim()) error = st.t("launcher.items.invalidReference");
      return;
    }
    if (belongsElsewhere(parsed, context?.repository ?? null)) {
      error = i18n.t("launcher.items.otherRepository");
      return;
    }
    const cached = items.find((item) => item.number === parsed.number);
    if (cached) {
      choose(cached);
      return;
    }
    resolving = true;
    error = null;
    try {
      let item: Item;
      if (kind === "change") {
        const detail = await sourceChangeView(repoPath, String(parsed.number));
        item = {
          number: detail.number,
          title: detail.title,
          url: detail.url,
          author: detail.author,
          meta: `${detail.headBranch}${detail.headBranch && detail.baseBranch ? " → " : ""}${detail.baseBranch}`,
          branch: itemBranch("change", detail.number, detail.title, detail.headBranch),
        };
      } else {
        const detail = await sourceWorkItemView(repoPath, String(parsed.number));
        item = {
          number: detail.number,
          title: detail.title,
          url: detail.url,
          author: detail.author,
          meta: detail.labels.slice(0, 3).join(" · "),
          branch: itemBranch("workItem", detail.number, detail.title),
        };
      }
      items = [item, ...items];
      choose(item);
    } catch (e) {
      error = message(e);
    } finally {
      resolving = false;
    }
  }

  $effect(() => {
    if (!active) return;
    void repoPath;
    void kind;
    void initialQuery;
    untrack(() => {
      query = initialQuery.trim();
      items = [];
      context = null;
      void load().then(() => {
        if (initialQuery.trim()) void resolveTyped();
      });
    });
  });
</script>

<div class="flex flex-col gap-2">
  <div class="relative">
    <Icon icon={SearchIcon}
      class="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground/70"
    />
    <Input
      class="pl-8"
      bind:value={query}
      placeholder={st.t(kind === "change" ? "launcher.items.searchPr" : "launcher.items.searchIssue")}
      autocomplete="off"
      onkeydown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          void resolveTyped();
        }
      }}
    />
  </div>

  <div
    class="uxnan-scroll min-h-32 max-h-52 overflow-y-auto rounded-lg border border-border/50 bg-background/40 p-1"
    role="listbox"
    aria-label={st.t(kind === "change" ? "launcher.items.prList" : "launcher.items.issueList")}
  >
    {#if loading}
      <div class={cn("flex min-h-32 items-center justify-center gap-2", text.meta)}>
        <Spinner aria-label={i18n.t("common.loading")} />{i18n.t("common.loading")}
      </div>
    {:else if filtered.length === 0}
      <div class={cn("flex min-h-32 items-center justify-center px-5 text-center", text.meta)}>
        {i18n.t("launcher.items.empty")}
      </div>
    {:else}
      {#each filtered as item (item.number)}
        <button
          type="button"
          role="option"
          aria-selected={number === item.number}
          class={cn(
            row.choice,
            number === item.number ? row.choiceActive : row.choiceInactive,
            "items-start",
          )}
          onclick={() => choose(item)}
        >
          <Icon
            icon={kind === "change"
              ? context?.provider
                ? PRESENTATION[context.provider].changeIcon
                : GitPullRequestIcon
              : CircleDotIcon}
            class={cn(icon.button, "mt-0.5 shrink-0", number === item.number ? "text-primary" : "text-muted-foreground")}
          />
          <span class="min-w-0 flex-1">
            <span class={cn("block truncate", text.bodyStrong)}>{ref(item.number)} · {item.title}</span>
            <span class={cn("block truncate", text.meta)}>
              {[item.author, item.meta].filter(Boolean).join(" · ")}
            </span>
          </span>
        </button>
      {/each}
    {/if}
  </div>

  {#if resolving}
    <p class={cn("flex items-center gap-1.5", text.meta)}>
      <Spinner aria-label={i18n.t("common.loading")} />{i18n.t("launcher.items.resolving")}
    </p>
  {:else if error}
    <p class="text-xs leading-5 text-destructive">{error}</p>
  {:else if number !== null}
    <p class={cn("truncate", text.meta)}>{st.t("launcher.items.selected", { item: ref(number) })}: {title}</p>
  {:else}
    <p class={text.meta}>{i18n.t("launcher.items.inputHint")}</p>
  {/if}
</div>
