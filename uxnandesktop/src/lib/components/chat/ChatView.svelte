<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { Button } from '$lib/components/ui/button';
  import * as Dialog from '$lib/components/ui/dialog';
  import * as Popover from '$lib/components/ui/popover';
  import { Textarea } from '$lib/components/ui/textarea';
  import ConfirmDialog from '../ConfirmDialog.svelte';
  import SharePopover from '../SharePopover.svelte';
  import { sharesForClient } from '$lib/bridge/shares.svelte';
  import { openExternal } from '$lib/api';
  import { i18n } from '$lib/i18n';
  import { chat, text } from '$lib/design';
  import { cn } from '$lib/utils';
  import { Icon } from '$lib/components/ui/icon';
  import ViewIcon from '@hugeicons/core-free-icons/BrowserIcon';
  import MaximizeIcon from '@hugeicons/core-free-icons/Maximize01Icon';
  import RefreshIcon from '@hugeicons/core-free-icons/RefreshIcon';
  import CancelIcon from '@hugeicons/core-free-icons/Cancel01Icon';
  import { useChat } from '$lib/bridge/chat.svelte';
  import { useViewComposer } from './viewComposer.svelte';
  import {
    cachedView, claimViewFrame, clampViewHeight, createViewHost, formatViewAnnotations,
    releaseViewFrame, stageView,
    VIEW_HOST_METHODS, VIEW_MAX_HEIGHT, VIEW_MIN_HEIGHT, VIEW_THEME_VARIABLES,
    type ViewAnnotation, type ViewHostContext,
  } from '$lib/bridge/views';

  let { block }: { block: Record<string, unknown> } = $props();
  const chatStore = useChat();
  const insertIntoComposer = useViewComposer();
  const viewId = $derived(typeof block.viewId === 'string' && /^[0-9a-f]{32}$/.test(block.viewId) ? block.viewId : '');
  const title = $derived(typeof block.title === 'string' ? block.title.slice(0, 120) : i18n.t('chat.agentView'));
  let height = $state(untrack(() => typeof block.height === 'number' ? clampViewHeight(block.height) : 320));
  let url = $state('');
  let error = $state('');
  let loading = $state(false);
  let near = $state(false);
  let frameLive = $state(false);
  let expanded = $state(false);
  let annotating = $state(false);
  /** The notes the person has on this view, in the order of their markers. */
  let notes = $state<{ annotation: ViewAnnotation; note: string }[]>([]);
  /** The note being written (`index` null) or edited, its popover open. */
  let editing = $state<{ index: number | null; annotation: ViewAnnotation; note: string } | null>(null);
  let editorOpen = $state(false);
  let frame = $state<HTMLIFrameElement | null>(null);
  let card = $state<HTMLElement | null>(null);
  /** A link the page asked to open, waiting on the person's answer. */
  let pendingLink = $state<{ url: string; answer: (open: boolean) => void } | null>(null);
  let linkOpen = $state(false);
  let sentTheme = '';
  const frameSlot = Symbol('agent-view-frame');
  /** Shared links of the bridge this conversation runs on. */
  const shareStore = $derived(sharesForClient(chatStore.client));
  /** The prepared page — already self-contained — for "Export as HTML file". */
  const exportHtml = async (): Promise<string> =>
    (await cachedView(viewId, (method, params) => chatStore.client.call(method, params))).html;

  /** The host context the page applies: the surface it sits on (the chat card
   *  inline, the dialog it opens in when fullscreen), its text, and the app's
   *  border, ring, fonts and corners. Status colors and the chart palette are
   *  the bridge's own, so nothing about them is sent. */
  const themeContext = (displayMode: 'inline' | 'fullscreen'): ViewHostContext => {
    const style = getComputedStyle(document.documentElement);
    const read = (name: string) => style.getPropertyValue(name).trim();
    const surface = displayMode === 'fullscreen' ? 'popover' : 'card';
    // Tailwind inlines `--radius-*` and `--font-sans` (`@theme inline` in app.css), so they are not
    // on :root: read the values they are built from and derive the same results.
    const radius = read('--radius');
    const body = read('--ux-font-body');
    const mono = read('--ux-font-mono');
    const themeVariables: Record<string, string> = {
      '--color-background-primary': read(`--${surface}`),
      '--color-background-secondary': read('--muted'),
      '--color-text-primary': read(`--${surface}-foreground`),
      '--color-text-secondary': read('--muted-foreground'),
      '--color-border-primary': read('--border'),
      '--color-ring-primary': read('--ring'),
      // The sandboxed page cannot load the bundled Geist, so the stacks end in system fonts.
      '--font-sans': body ? `${body}, system-ui, sans-serif` : '',
      '--font-mono': mono ? `${mono}, monospace` : '',
      '--border-radius-sm': radius ? `calc(${radius} - 4px)` : '',
      '--border-radius-md': radius ? `calc(${radius} - 2px)` : '',
      '--border-radius-lg': radius,
    };
    const variables = Object.fromEntries(VIEW_THEME_VARIABLES.flatMap((key) => themeVariables[key] ? [[key, themeVariables[key]]] : []));
    return { theme: document.documentElement.classList.contains('dark') ? 'dark' : 'light', styles: { variables }, displayMode, platform: 'desktop', locale: i18n.locale };
  };
  const host = createViewHost({
    context: () => themeContext(expanded ? 'fullscreen' : 'inline'),
    send: (message) => frame?.contentWindow?.postMessage(message, '*'),
    onHeight: (measured) => { height = Math.max(VIEW_MIN_HEIGHT, Math.min(VIEW_MAX_HEIGHT, measured)); },
    onMessage: (message) => insertIntoComposer?.(message),
    onAnnotation: (annotation) => {
      if (!annotating) return;
      editing = { index: null, annotation, note: '' };
      editorOpen = true;
    },
    onMark: (index) => {
      const target = notes[index];
      if (!target) return;
      editing = { index, annotation: target.annotation, note: target.note };
      editorOpen = true;
    },
    markCount: () => notes.length,
    openLink: async (href) => {
      pendingLink?.answer(false);
      const open = await new Promise<boolean>((answer) => { pendingLink = { url: href, answer }; linkOpen = true; });
      if (!open) return false;
      await openExternal(href);
      return true;
    },
  });

  async function load() {
    if (!near || loading || url || !viewId) return;
    loading = true;
    error = '';
    try {
      const data = await cachedView(viewId, (method, params) => chatStore.client.call(method, params));
      url = await stageView(viewId, data.html);
      claimFrame();
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'Unable to load this view.';
    } finally { loading = false; }
  }
  function claimFrame() {
    if (!near || !url) return;
    frameLive = true;
    claimViewFrame(frameSlot, () => { frameLive = false; });
  }
  function receive(event: MessageEvent) {
    if (!frame?.contentWindow || event.source !== frame.contentWindow) return;
    void host.receive(event.data);
  }
  function frameReady(mode: 'inline' | 'fullscreen') {
    sentTheme = JSON.stringify(themeContext(mode));
    host.send(VIEW_HOST_METHODS.annotate, { on: annotating });
    sendMarks();
  }
  /** Tell the page which notes exist: it draws their numbered markers and
   *  lets go of the element it was holding for a note. */
  function sendMarks() {
    host.send(VIEW_HOST_METHODS.annotations, {
      marks: notes.map((n, i) => ({ selector: n.annotation.selector, label: String(i + 1) })),
    });
  }
  function setAnnotating(next: boolean) {
    annotating = next;
    host.send(VIEW_HOST_METHODS.annotate, { on: next });
  }
  /** Where the popover points: the picked element, in app coordinates. */
  const editorAnchor = $derived.by(() => {
    const at = editing?.annotation.rect;
    if (!at) return null;
    return {
      getBoundingClientRect: () => {
        const box = frame?.getBoundingClientRect();
        return new DOMRect((box?.left ?? 0) + at.x, (box?.top ?? 0) + at.y, at.width, at.height);
      },
    };
  });
  function closeEditor() {
    editorOpen = false;
    editing = null;
    sendMarks();
  }
  function saveNote() {
    if (!editing) return;
    const entry = { annotation: editing.annotation, note: editing.note.trim().slice(0, 1000) };
    notes = editing.index === null
      ? [...notes, entry]
      : notes.map((n, i) => (i === editing!.index ? entry : n));
    closeEditor();
  }
  function deleteNote() {
    if (editing?.index != null) notes = notes.filter((_, i) => i !== editing!.index);
    closeEditor();
  }
  /** Every note to the composer at once; the person decides to send. */
  function addNotesToMessage() {
    if (notes.length === 0) return;
    insertIntoComposer?.(formatViewAnnotations(title, notes));
    notes = [];
    setAnnotating(false);
    sendMarks();
  }
  function discardNotes() {
    notes = [];
    sendMarks();
  }
  function openExpanded() {
    expanded = true;
    claimFrame();
  }
  onMount(() => {
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) { near = true; void load(); claimFrame(); }
      else if (!expanded) { near = false; frameLive = false; releaseViewFrame(frameSlot); }
    }, { rootMargin: '240px' });
    if (card) observer.observe(card);
    window.addEventListener('message', receive);
    const themeObserver = new MutationObserver(() => {
      const mode = expanded ? 'fullscreen' : 'inline';
      const context = themeContext(mode);
      const value = JSON.stringify(context);
      if (sentTheme && value !== sentTheme) host.send(VIEW_HOST_METHODS.hostContextChanged, { ...context });
      sentTheme = value;
    });
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style'] });
    return () => { observer.disconnect(); themeObserver.disconnect(); window.removeEventListener('message', receive); releaseViewFrame(frameSlot); pendingLink?.answer(false); };
  });

  // `allow-scripts` alone: an opaque origin, which cannot reach the app or its
  // IPC (docs/agent-views.md → Isolation).
  const frameAttributes = { sandbox: 'allow-scripts', referrerpolicy: 'no-referrer', loading: 'lazy' } as const;
</script>

<article bind:this={card} data-view-id={viewId} class={cn(chat.card, 'my-2 overflow-hidden p-0')} aria-label={`Agent view: ${title}`}>
  <header class="flex min-h-10 items-center gap-2 border-b border-border/60 px-3 py-1.5">
    <Icon icon={ViewIcon} class="size-4 shrink-0 text-muted-foreground" />
    <h3 class="min-w-0 flex-1 truncate text-[13px] font-medium">{title}</h3>
    {#if notes.length > 0}
      <span class="shrink-0 text-xs text-muted-foreground" aria-live="polite">{i18n.t('chat.viewNotesCount', { count: notes.length })}</span>
      <Button size="sm" class="h-7 px-2 text-xs" onclick={addNotesToMessage}>{i18n.t('chat.viewAddNotesToMessage')}</Button>
      <Button variant="ghost" size="icon-xs" aria-label={i18n.t('chat.viewDiscardNotes')} title={i18n.t('chat.viewDiscardNotes')} onclick={discardNotes}><Icon icon={CancelIcon} class="size-3.5" /></Button>
    {/if}
    <Button variant={annotating ? 'secondary' : 'ghost'} size="sm" class="h-7 px-2 text-xs" aria-pressed={annotating} title={i18n.t('chat.viewAnnotateHint')} onclick={() => setAnnotating(!annotating)}>{i18n.t('chat.viewAnnotate')}</Button>
    <SharePopover store={shareStore} source={viewId ? { viewId } : null} {title} {exportHtml} />
    <Button variant="ghost" size="icon-xs" aria-label={i18n.t('chat.viewExpand')} title={i18n.t('chat.viewExpand')} onclick={openExpanded}><Icon icon={MaximizeIcon} class="size-3.5" /></Button>
  </header>
  {#if error}
    <div class="flex min-h-20 items-center justify-between gap-3 px-3 py-4">
      <p class={cn(text.meta, 'min-w-0')}>{error}</p>
      <Button variant="outline" size="sm" onclick={() => { url = ''; void load(); }}><Icon icon={RefreshIcon} class="size-3.5" /> {i18n.t('chat.viewRetry')}</Button>
    </div>
  {:else if !near || loading}
    <div class="flex items-center justify-center bg-muted/30 text-xs text-muted-foreground" style={`height:${height}px`} aria-live="polite">{loading ? i18n.t('chat.viewLoading') : i18n.t('chat.viewWaiting')}</div>
  {:else if url && frameLive && !expanded}
    <iframe bind:this={frame} title={title} src={url} sandbox={frameAttributes.sandbox} referrerpolicy={frameAttributes.referrerpolicy} loading={frameAttributes.loading} class="block w-full border-0 bg-card" style={`height:${height}px`} onload={() => frameReady('inline')}></iframe>
  {:else if url && !expanded}
    <div class="flex items-center justify-center bg-muted/30 text-xs text-muted-foreground" style={`height:${height}px`}>{i18n.t('chat.viewPaused')}</div>
  {/if}
</article>

<Dialog.Root bind:open={expanded} onOpenChange={(open) => { expanded = open; }}>
  <Dialog.Content size="large" class="flex h-[min(90vh,900px)] flex-col overflow-hidden" showCloseButton>
    <Dialog.Header><Dialog.Title class="truncate">{title}</Dialog.Title></Dialog.Header>
    {#if url && frameLive}<iframe bind:this={frame} title={title} src={url} sandbox={frameAttributes.sandbox} referrerpolicy="no-referrer" loading="lazy" class="min-h-0 w-full flex-1 border-0 bg-popover" onload={() => frameReady('fullscreen')}></iframe>{:else if url}<div class="flex min-h-0 flex-1 items-center justify-center text-xs text-muted-foreground">{i18n.t('chat.viewPaused')}</div>{/if}
  </Dialog.Content>
</Dialog.Root>

<Popover.Root bind:open={editorOpen} onOpenChange={(open) => { if (!open) closeEditor(); }}>
  <Popover.Content customAnchor={editorAnchor} side="bottom" align="start" width="form" onOpenAutoFocus={(e) => e.preventDefault()}>
    {#if editing}
      <div class="flex flex-col gap-2">
        <p class="text-xs font-medium">
          {editing.index === null ? i18n.t('chat.viewNoteNew', { n: notes.length + 1 }) : i18n.t('chat.viewNoteEdit', { n: editing.index + 1 })}
          <span class="font-normal text-muted-foreground">· &lt;{editing.annotation.tag}&gt;{editing.annotation.text ? ` ${editing.annotation.text.slice(0, 60)}` : ''}</span>
        </p>
        <!-- svelte-ignore a11y_autofocus -->
        <Textarea bind:value={editing.note} maxlength={1000} rows={3} autofocus aria-label={i18n.t('chat.viewAnnotationLabel')} placeholder={i18n.t('chat.viewAnnotationPlaceholder')}
          onkeydown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); saveNote(); } }} />
        <div class="flex items-center justify-end gap-2">
          {#if editing.index !== null}
            <Button variant="ghost" size="sm" class="mr-auto text-destructive" onclick={deleteNote}>{i18n.t('chat.viewDeleteNote')}</Button>
          {/if}
          <Button variant="ghost" size="sm" onclick={closeEditor}>{i18n.t('common.cancel')}</Button>
          <Button size="sm" onclick={saveNote}>{i18n.t('chat.viewSaveNote')}</Button>
        </div>
      </div>
    {/if}
  </Popover.Content>
</Popover.Root>

<ConfirmDialog
  bind:open={linkOpen}
  ondismiss={() => { pendingLink?.answer(false); pendingLink = null; }}
  title={i18n.t('chat.viewOpenLinkTitle')}
  description={pendingLink?.url ?? ''}
  confirmLabel={i18n.t('chat.viewOpenLinkConfirm')}
  onconfirm={() => { pendingLink?.answer(true); pendingLink = null; }}
/>
