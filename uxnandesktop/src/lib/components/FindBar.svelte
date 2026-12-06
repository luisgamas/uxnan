<script lang="ts" module>
  /** A search option a surface can offer. */
  export type FindOption = "case" | "word" | "regexp";

  /** Where a search stands: the match in view (1-based, 0 = none chosen yet)
   *  and how many there are. `capped` = the surface stopped counting at
   *  `total`, so there are at least that many. */
  export interface FindCount {
    current: number;
    total: number;
    capped?: boolean;
  }
</script>

<script lang="ts">
  // The find bar every searchable surface draws — the file editor (with its
  // replace row), a terminal and a chat. Only the face: each surface does its
  // own searching (CodeMirror, xterm's search addon, the chat's own index) and
  // tells the bar the query, the options and the count.

  import type { Snippet } from "svelte";
  import { Button } from "$lib/components/ui/button";
  import { Input } from "$lib/components/ui/input";
  import { Icon } from "$lib/components/ui/icon";
  import { SegmentedToggles } from "$lib/components/ui/segmented";
  import { TooltipSimple } from "$lib/components/ui/tooltip";
  import { icon, iconButton, text } from "$lib/design";
  import { i18n } from "$lib/i18n";
  import { cn } from "$lib/utils";
  import ArrowDownIcon from "@hugeicons/core-free-icons/ArrowDown01Icon";
  import ArrowUpIcon from "@hugeicons/core-free-icons/ArrowUp01Icon";
  import XIcon from "@hugeicons/core-free-icons/Cancel01Icon";

  let {
    query,
    options,
    offered = ["case", "word", "regexp"],
    count,
    placeholder = i18n.t("find.find"),
    inputAttrs = {},
    onquery,
    onoptions,
    onnext,
    onprevious,
    onclose,
    leading,
    class: className,
  }: {
    query: string;
    /** The options switched on. */
    options: FindOption[];
    /** The options this surface can search with, in display order. */
    offered?: FindOption[];
    /** `null` while there is nothing to count (an empty query). */
    count: FindCount | null;
    placeholder?: string;
    /** Extra attributes for the field (the editor marks its main field). */
    inputAttrs?: Record<string, string>;
    onquery: (query: string) => void;
    onoptions: (options: FindOption[]) => void;
    onnext: () => void;
    onprevious: () => void;
    onclose: () => void;
    /** A control before the field (the editor's replace toggle). */
    leading?: Snippet;
    class?: string;
  } = $props();

  let field = $state<HTMLInputElement | null>(null);

  /** Put the caret in the field with its text selected — what pressing the
   *  find shortcut again does. */
  export function focus(): void {
    field?.focus();
    field?.select();
  }

  const TOGGLES: Record<FindOption, { glyph: string; tooltip: string; class?: string }> = {
    case: { glyph: "Aa", tooltip: i18n.t("find.matchCase") },
    word: { glyph: "ab", tooltip: i18n.t("find.byWord"), class: "underline underline-offset-2" },
    regexp: { glyph: ".*", tooltip: i18n.t("find.regexp"), class: "font-mono" },
  };

  const countLabel = $derived.by(() => {
    if (!count) return "";
    if (count.total === 0) return i18n.t("find.noResults");
    const total = count.capped ? `${count.total}+` : String(count.total);
    return i18n.t("find.count", { current: count.current || 1, total });
  });

  function onkeydown(e: KeyboardEvent): void {
    if (e.key === "Enter") {
      e.preventDefault();
      if (e.shiftKey) onprevious();
      else onnext();
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onclose();
    }
  }
</script>

{#snippet action(title: string, glyph: typeof XIcon, run: () => void, disabled = false)}
  <TooltipSimple {title}>
    {#snippet children(tp)}
      <Button
        {...tp}
        variant="ghost"
        size="icon-xs"
        class={cn(iconButton.xs, "text-muted-foreground")}
        aria-label={title}
        {disabled}
        onclick={run}
      >
        <Icon icon={glyph} class={icon.action} />
      </Button>
    {/snippet}
  </TooltipSimple>
{/snippet}

<!-- In a narrow pane the controls wrap under the field instead of squeezing it. -->
<div class={cn("flex min-w-0 flex-wrap items-center gap-1.5", className)} role="search">
  <div class="flex min-w-0 flex-[1_1_10rem] items-center gap-1.5">
    {@render leading?.()}
    <Input
      bind:ref={field}
      density="compact"
      class={cn("h-7 min-w-0 flex-1", text.body)}
      {placeholder}
      aria-label={i18n.t("find.find")}
      {...inputAttrs}
      value={query}
      oninput={(e) => onquery(e.currentTarget.value)}
      {onkeydown}
    />
  </div>
  <div class="ml-auto flex shrink-0 items-center gap-1.5">
    <span class={cn(text.meta, "min-w-16 text-right tabular-nums")} aria-live="polite">{countLabel}</span>
    {#if offered.length > 0}
      <SegmentedToggles
        value={options}
        label={i18n.t("find.options")}
        options={offered.map((value) => ({ value, ...TOGGLES[value] }))}
        onValueChange={(next) => onoptions(next as FindOption[])}
      />
    {/if}
    {@render action(i18n.t("find.previous"), ArrowUpIcon, onprevious, !count?.total)}
    {@render action(i18n.t("find.next"), ArrowDownIcon, onnext, !count?.total)}
    {@render action(i18n.t("find.close"), XIcon, onclose)}
  </div>
</div>
