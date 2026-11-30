<script lang="ts">
  import { tick } from 'svelte'
  import { plural, splitPath, statusBadge } from '../format'
  import { changes } from '../stores/changes.svelte'
  import { stashes } from '../stores/stashes.svelte'
  import { ui } from '../stores/ui.svelte'
  import type { FileChange } from '../types'
  import Icon from './Icon.svelte'

  type Mode = 'all' | 'staged' | 'files'

  let mode = $state<Mode>('all')
  let message = $state('')
  let untracked = $state(false)
  let keepIndex = $state(false)
  let selected = $state<Record<string, boolean>>({})
  let fileFilter = $state('')
  let input: HTMLInputElement | undefined = $state()

  // Unique list of all changed files (combining staged + unstaged by path)
  const allFiles = $derived.by(() => {
    const byPath: Record<string, { file: FileChange; staged: boolean; unstaged: boolean }> = {}
    for (const f of changes.status.staged) {
      byPath[f.path] = { file: f, staged: true, unstaged: false }
    }
    for (const f of changes.status.unstaged) {
      const existing = byPath[f.path]
      if (existing) existing.unstaged = true
      else byPath[f.path] = { file: f, staged: false, unstaged: true }
    }
    return Object.values(byPath).sort((a, b) => a.file.path.localeCompare(b.file.path))
  })

  const filteredFiles = $derived.by(() => {
    const q = fileFilter.trim().toLowerCase()
    if (!q) return allFiles
    return allFiles.filter((e) => e.file.path.toLowerCase().includes(q))
  })

  const selectedPaths = $derived(
    allFiles.filter((e) => selected[e.file.path]).map((e) => e.file.path),
  )
  const hasStaged = $derived(changes.status.staged.length > 0)
  const nothing = $derived(changes.total === 0)
  const onlyUntracked = $derived(
    changes.total > 0 &&
      changes.status.staged.length === 0 &&
      changes.status.unstaged.every((f) => f.status === 'untracked'),
  )
  const selectedHasUntracked = $derived(
    allFiles.some((e) => selected[e.file.path] && e.file.status === 'untracked'),
  )

  const canSave = $derived(
    !nothing &&
      !stashes.busy &&
      (mode === 'all' ||
        (mode === 'staged' && hasStaged) ||
        (mode === 'files' && selectedPaths.length > 0)),
  )

  $effect(() => {
    if (ui.stashDialogOpen) {
      message = ''
      untracked = false
      keepIndex = false
      fileFilter = ''
      const pre = ui.stashPaths
      if (pre && pre.length) {
        mode = 'files'
        const next: Record<string, boolean> = {}
        for (const p of pre) next[p] = true
        selected = next
      } else {
        mode = 'all'
        selected = {}
      }
      tick().then(() => input?.focus())
    }
  })

  function close() {
    ui.stashDialogOpen = false
    ui.stashPaths = null
  }

  function selectAll(on: boolean) {
    const next = { ...selected }
    for (const e of filteredFiles) next[e.file.path] = on
    selected = next
  }

  function selectByKind(kind: 'staged' | 'unstaged') {
    const next: Record<string, boolean> = {}
    for (const e of allFiles) {
      if (kind === 'staged' ? e.staged : e.unstaged) next[e.file.path] = true
    }
    selected = next
  }

  async function save() {
    if (!canSave) return
    const opts = {
      message,
      staged_only: mode === 'staged',
      keep_index: mode !== 'staged' && hasStaged && keepIndex,
      include_untracked:
        mode === 'staged'
          ? false
          : mode === 'files'
            ? untracked || selectedHasUntracked
            : untracked || onlyUntracked,
      paths: mode === 'files' ? selectedPaths : [],
    }
    close()
    await stashes.create(opts)
  }

  function onkeydown(e: KeyboardEvent) {
    if (e.key === 'Escape') close()
    else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || e.target === input)) {
      e.preventDefault()
      save()
    }
  }
</script>

{#if ui.stashDialogOpen}
  <div
    class="backdrop"
    role="presentation"
    onmousedown={(e) => e.target === e.currentTarget && close()}
  >
    <div
      class="modal w-[520px] max-w-[95vw]"
      role="dialog"
      aria-modal="true"
      aria-label="Stash changes"
      tabindex="-1"
      {onkeydown}
    >
      <div class="flex items-center gap-2.5 border-b border-border px-5 py-3.5">
        <Icon name="stash" class="text-accent" />
        <div class="text-[15px] font-semibold">Stash changes</div>
      </div>

      <div class="space-y-4 px-5 py-5">
        {#if nothing}
          <p class="text-muted">There are no local changes to stash.</p>
        {:else}
          <div>
            <div class="label mb-1.5">What to stash</div>
            <div class="grid grid-cols-3 gap-1.5 rounded-lg bg-surface-2 p-1">
              <button
                type="button"
                class="rounded-md px-2.5 py-1.5 text-[12.5px] font-medium transition-colors {mode ===
                'all'
                  ? 'bg-surface text-fg shadow-xs'
                  : 'text-muted hover:text-fg'}"
                onclick={() => (mode = 'all')}
              >
                All ({allFiles.length})
              </button>
              <button
                type="button"
                disabled={!hasStaged}
                class="rounded-md px-2.5 py-1.5 text-[12.5px] font-medium transition-colors disabled:opacity-40 {mode ===
                'staged'
                  ? 'bg-surface text-fg shadow-xs'
                  : 'text-muted hover:text-fg'}"
                onclick={() => (mode = 'staged')}
              >
                Staged only ({changes.status.staged.length})
              </button>
              <button
                type="button"
                class="rounded-md px-2.5 py-1.5 text-[12.5px] font-medium transition-colors {mode ===
                'files'
                  ? 'bg-surface text-fg shadow-xs'
                  : 'text-muted hover:text-fg'}"
                onclick={() => (mode = 'files')}
              >
                Selected files{selectedPaths.length ? ` (${selectedPaths.length})` : ''}
              </button>
            </div>
          </div>

          {#if mode === 'files'}
            <div class="rounded-lg border border-border bg-surface-2/50">
              <div class="flex items-center gap-1.5 border-b border-border px-2.5 py-1.5">
                <Icon name="search" size={13} class="shrink-0 text-faint" />
                <input
                  bind:value={fileFilter}
                  placeholder="Filter files…"
                  class="min-w-0 flex-1 bg-transparent text-[12px] outline-none"
                />
                <button
                  type="button"
                  class="btn h-5 px-1.5 text-[11px]"
                  onclick={() => selectAll(true)}>All</button
                >
                <button
                  type="button"
                  class="btn h-5 px-1.5 text-[11px]"
                  onclick={() => selectAll(false)}>None</button
                >
                {#if hasStaged}
                  <button
                    type="button"
                    class="btn h-5 px-1.5 text-[11px]"
                    onclick={() => selectByKind('staged')}>Staged</button
                  >
                {/if}
                {#if changes.status.unstaged.length}
                  <button
                    type="button"
                    class="btn h-5 px-1.5 text-[11px]"
                    onclick={() => selectByKind('unstaged')}>Unstaged</button
                  >
                {/if}
              </div>
              <div class="max-h-44 overflow-y-auto py-1">
                {#each filteredFiles as entry (entry.file.path)}
                  {@const [letter, color, label] = statusBadge(entry.file.status)}
                  {@const [dir, name] = splitPath(entry.file.path)}
                  <label
                    class="flex cursor-pointer items-center gap-2 px-2.5 py-1 text-[12px] hover:bg-hover"
                  >
                    <input
                      type="checkbox"
                      class="size-3.5 shrink-0 accent-[var(--accent)]"
                      checked={!!selected[entry.file.path]}
                      onchange={(e) => {
                        selected = { ...selected, [entry.file.path]: e.currentTarget.checked }
                      }}
                    />
                    <span class="w-3 shrink-0 font-mono text-[11px] font-bold {color}" title={label}
                      >{letter}</span
                    >
                    <span class="min-w-0 flex-1 truncate">
                      <span class="text-faint">{dir}</span><span class="font-medium">{name}</span>
                    </span>
                    {#if entry.staged && entry.unstaged}
                      <span class="chip text-[10px]">both</span>
                    {:else if entry.staged}
                      <span class="chip chip-accent text-[10px]">staged</span>
                    {/if}
                  </label>
                {:else}
                  <div class="px-3 py-4 text-center text-[12px] text-faint">No matching files.</div>
                {/each}
              </div>
            </div>
          {:else if mode === 'staged'}
            <p class="text-[12.5px] text-muted">
              Stashes only the {plural(changes.status.staged.length, 'staged file')} (<code
                class="font-mono text-[11.5px]">git stash push --staged</code
              >). Unstaged edits remain in your working tree.
            </p>
          {:else}
            <p class="text-[12.5px] text-muted">
              Shelves {plural(allFiles.length, 'changed file')} and restores a clean working tree.
            </p>
          {/if}

          <div>
            <label class="label" for="stash-msg">Message (optional)</label>
            <input
              id="stash-msg"
              bind:this={input}
              bind:value={message}
              disabled={nothing}
              placeholder="What are you putting aside?"
              class="input"
            />
          </div>

          {#if mode !== 'staged'}
            <div class="space-y-2">
              <label class="flex cursor-pointer items-center gap-2 text-[12.5px] select-none">
                <input
                  type="checkbox"
                  class="size-3.5 accent-[var(--accent)]"
                  checked={mode === 'files'
                    ? untracked || selectedHasUntracked
                    : untracked || onlyUntracked}
                  disabled={nothing ||
                    (mode === 'files' ? selectedHasUntracked : onlyUntracked)}
                  onchange={(e) => (untracked = e.currentTarget.checked)}
                />
                Include untracked (new) files
                {#if mode === 'all' && onlyUntracked}
                  <span class="text-faint">(required: only new files changed)</span>
                {:else if mode === 'files' && selectedHasUntracked}
                  <span class="text-faint">(auto-enabled for selected new files)</span>
                {/if}
              </label>

              {#if hasStaged}
                <label class="flex cursor-pointer items-center gap-2 text-[12.5px] select-none">
                  <input
                    type="checkbox"
                    class="size-3.5 accent-[var(--accent)]"
                    bind:checked={keepIndex}
                  />
                  Keep staged changes in the index
                  <span class="font-mono text-[11px] text-faint">(--keep-index)</span>
                </label>
              {/if}
            </div>
          {/if}
        {/if}
      </div>

      <div class="flex justify-end gap-2 border-t border-border bg-surface-2 px-5 py-3">
        <button class="btn btn-outline h-8" onclick={close}>Cancel</button>
        <button class="btn btn-primary h-8 px-4 font-semibold" disabled={!canSave} onclick={save}>
          {#if mode === 'staged'}
            Stash staged
          {:else if mode === 'files'}
            Stash {selectedPaths.length ? plural(selectedPaths.length, 'file') : 'selected'}
          {:else}
            Stash changes
          {/if}
        </button>
      </div>
    </div>
  </div>
{/if}
