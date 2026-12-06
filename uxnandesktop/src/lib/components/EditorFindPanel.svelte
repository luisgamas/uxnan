<script lang="ts">
  // The file editor's find / replace bar (Mod+F), drawn with the app's own
  // controls. CodeMirror still does the searching — the query, the match
  // highlights, next / previous, replace — through `@codemirror/search`; this
  // is only its face — the shared `FindBar` plus a replace row — mounted as the
  // editor's top panel (`lib/editorFind.svelte.ts`).

  import type { EditorView } from "@codemirror/view";
  import {
    SearchQuery,
    closeSearchPanel,
    findNext,
    findPrevious,
    replaceAll,
    replaceNext,
    setSearchQuery,
  } from "@codemirror/search";
  import { Button } from "$lib/components/ui/button";
  import { Input } from "$lib/components/ui/input";
  import { Icon } from "$lib/components/ui/icon";
  import { TooltipSimple } from "$lib/components/ui/tooltip";
  import FindBar, { type FindCount, type FindOption } from "./FindBar.svelte";
  import { divider, icon, iconButton, text } from "$lib/design";
  import { i18n } from "$lib/i18n";
  import { cn } from "$lib/utils";
  import ArrowRightIcon from "@hugeicons/core-free-icons/ArrowRight01Icon";

  let {
    view,
    live,
  }: {
    view: EditorView;
    /** What the editor tells the panel: the current query and a revision that
     *  moves with every document or selection change. */
    live: { query: SearchQuery; rev: number };
  } = $props();

  let replaceOpen = $state(false);

  /** CodeMirror focuses and selects the panel field marked `main-field` when
   *  Mod+F is pressed with the panel already open. */
  const MAIN_FIELD: Record<string, string> = { "main-field": "true" };

  const options = $derived(
    [
      live.query.caseSensitive && "case",
      live.query.wholeWord && "word",
      live.query.regexp && "regexp",
    ].filter(Boolean) as FindOption[],
  );

  /** Change the query (CodeMirror highlights the matches as it goes). */
  function update(change: Partial<{ search: string; replace: string; options: FindOption[] }>): void {
    const q = live.query;
    const opts = change.options ?? options;
    view.dispatch({
      effects: setSearchQuery.of(
        new SearchQuery({
          search: change.search ?? q.search,
          replace: change.replace ?? q.replace,
          caseSensitive: opts.includes("case"),
          wholeWord: opts.includes("word"),
          regexp: opts.includes("regexp"),
        }),
      ),
    });
  }

  /** Matches in the document and which one the selection is on — counted up to
   *  a ceiling, so a huge file never stalls the bar. */
  const MAX_COUNT = 999;
  const matches = $derived.by<FindCount | null>(() => {
    void live.rev;
    const q = live.query;
    if (!q.search || !q.valid) return null;
    const { from } = view.state.selection.main;
    const cursor = q.getCursor(view.state);
    let total = 0;
    let current = 0;
    for (let next = cursor.next(); !next.done; next = cursor.next()) {
      total += 1;
      if (!current && next.value.from >= from) current = total;
      if (total > MAX_COUNT) break;
    }
    return total > MAX_COUNT ? { total: MAX_COUNT, current, capped: true } : { total, current };
  });

  function close(): void {
    closeSearchPanel(view);
    view.focus();
  }

  function onReplaceKey(e: KeyboardEvent): void {
    if (e.key === "Enter") {
      e.preventDefault();
      replaceNext(view);
    } else if (e.key === "Escape") {
      e.preventDefault();
      close();
    }
  }
</script>

<div class={cn("flex flex-col gap-1.5 bg-background px-2 py-1.5", divider.bottom)}>
  <FindBar
    query={live.query.search}
    {options}
    count={matches}
    inputAttrs={MAIN_FIELD}
    onquery={(search) => update({ search })}
    onoptions={(next) => update({ options: next })}
    onnext={() => findNext(view)}
    onprevious={() => findPrevious(view)}
    onclose={close}
  >
    {#snippet leading()}
      <TooltipSimple title={i18n.t(replaceOpen ? "editor.search.hideReplace" : "editor.search.showReplace")}>
        {#snippet children(tp)}
          <Button
            {...tp}
            variant="ghost"
            size="icon-xs"
            class={cn(iconButton.xs, "text-muted-foreground")}
            aria-label={i18n.t("editor.search.showReplace")}
            aria-expanded={replaceOpen}
            onclick={() => (replaceOpen = !replaceOpen)}
          >
            <Icon icon={ArrowRightIcon} class={cn(icon.action, "transition-transform", replaceOpen && "rotate-90")} />
          </Button>
        {/snippet}
      </TooltipSimple>
    {/snippet}
  </FindBar>
  {#if replaceOpen}
    <div class="flex min-w-0 items-center gap-1.5 pl-[34px]">
      <Input
        density="compact"
        class={cn("h-7 min-w-0 flex-1", text.body)}
        placeholder={i18n.t("editor.search.replace")}
        aria-label={i18n.t("editor.search.replace")}
        value={live.query.replace}
        oninput={(e) => update({ replace: e.currentTarget.value })}
        onkeydown={onReplaceKey}
      />
      <Button variant="ghost" size="xs" disabled={!matches?.total} onclick={() => replaceNext(view)}>
        {i18n.t("editor.search.replaceOne")}
      </Button>
      <Button variant="ghost" size="xs" disabled={!matches?.total} onclick={() => replaceAll(view)}>
        {i18n.t("editor.search.replaceAll")}
      </Button>
    </div>
  {/if}
</div>
