<script lang="ts">
  import { branches } from '../stores/branches.svelte'
  import { commits } from '../stores/commits.svelte'
  import { operations } from '../stores/operations.svelte'
  import { repo } from '../stores/repo.svelte'
  import { stashes } from '../stores/stashes.svelte'
  import { submodules } from '../stores/submodules.svelte'
  import { ui } from '../stores/ui.svelte'
  import type { BranchInfo, StashInfo, SubmoduleInfo } from '../types'
  import Icon, { type IconName } from './Icon.svelte'

  let query = $state('')
  const needle = $derived(query.trim().toLowerCase())

  const visibleLocal = $derived(
    needle ? repo.refs.local.filter((b) => b.name.toLowerCase().includes(needle)) : repo.refs.local,
  )
  const visibleRemote = $derived(
    needle
      ? repo.refs.remote.filter((b) => b.name.toLowerCase().includes(needle))
      : repo.refs.remote,
  )
  const visibleTags = $derived(
    needle ? repo.refs.tags.filter((t) => t.toLowerCase().includes(needle)) : repo.refs.tags,
  )
  const visibleStashes = $derived(
    needle
      ? repo.refs.stashes.filter((st) => st.message.toLowerCase().includes(needle))
      : repo.refs.stashes,
  )

  const sections = $derived([
    { id: 'Branches', icon: 'branch', count: visibleLocal.length, total: repo.refs.local.length },
    { id: 'Remotes', icon: 'cloud', count: visibleRemote.length, total: repo.refs.remote.length },
    { id: 'Tags', icon: 'tag', count: visibleTags.length, total: repo.refs.tags.length },
    { id: 'Stashes', icon: 'stash', count: visibleStashes.length, total: repo.refs.stashes.length },
    ...(repo.submodules.length
      ? [
          {
            id: 'Submodules',
            icon: 'folder',
            count: repo.submodules.length,
            total: repo.submodules.length,
          },
        ]
      : []),
  ] as { id: string; icon: IconName; count: number; total: number }[])
  let collapsed = $state<Record<string, boolean>>({ Remotes: false })

  // ---- multi-select for local or remote branches ----
  let selectKind = $state<'local' | 'remote' | null>(null)
  let selected = $state<Record<string, boolean>>({})
  let lastAnchor = $state<string | null>(null)

  const selectedNames = $derived.by(() => {
    if (!selectKind) return [] as string[]
    const pool = selectKind === 'local' ? repo.refs.local : repo.refs.remote
    const valid = new Set(pool.map((b) => b.name))
    return Object.entries(selected)
      .filter(([name, on]) => on && valid.has(name))
      .map(([name]) => name)
  })

  const deletableLocalNames = $derived(
    selectedNames.filter((name) => !repo.refs.local.some((b) => b.name === name && b.is_head)),
  )

  const localOnlyCount = $derived(visibleLocal.filter((b) => !b.upstream).length)

  function toggleSelectMode(kind: 'local' | 'remote') {
    if (selectKind === kind) {
      clearSelection()
    } else {
      selectKind = kind
      selected = {}
      lastAnchor = null
      collapsed[kind === 'local' ? 'Branches' : 'Remotes'] = false
    }
  }

  function clearSelection() {
    selectKind = null
    selected = {}
    lastAnchor = null
  }

  function toggleBranchSelection(
    kind: 'local' | 'remote',
    name: string,
    shiftKey: boolean,
    list: BranchInfo[],
  ) {
    if (selectKind !== kind) {
      selectKind = kind
      selected = { [name]: true }
      lastAnchor = name
      return
    }
    if (shiftKey && lastAnchor) {
      const names = list.map((b) => b.name)
      const a = names.indexOf(lastAnchor)
      const b = names.indexOf(name)
      if (a !== -1 && b !== -1) {
        const [lo, hi] = a < b ? [a, b] : [b, a]
        const next = { ...selected }
        for (let i = lo; i <= hi; i++) next[names[i]] = true
        selected = next
        lastAnchor = name
        return
      }
    }
    selected = { ...selected, [name]: !selected[name] }
    lastAnchor = name
  }

  function selectAllVisible(kind: 'local' | 'remote') {
    const list = kind === 'local' ? visibleLocal : visibleRemote
    const next: Record<string, boolean> = {}
    for (const b of list) {
      if (kind === 'local' && b.is_head) continue
      next[b.name] = true
    }
    selectKind = kind
    selected = next
  }

  function selectLocalOnly() {
    const next: Record<string, boolean> = {}
    for (const b of visibleLocal) {
      if (!b.upstream) next[b.name] = true
    }
    selectKind = 'local'
    selected = next
  }

  async function bulkDelete() {
    if (selectKind === 'local') {
      if (!deletableLocalNames.length) return
      const ok = await branches.removeMany(deletableLocalNames)
      if (ok) clearSelection()
    } else if (selectKind === 'remote') {
      if (!selectedNames.length) return
      const ok = await branches.deleteRemotes(selectedNames)
      if (ok) clearSelection()
    }
  }

  async function bulkPush() {
    if (selectKind !== 'local' || !selectedNames.length) return
    const ok = await branches.pushMany(selectedNames)
    if (ok) clearSelection()
  }

  function bulkCopy() {
    if (!selectedNames.length) return
    navigator.clipboard
      ?.writeText(selectedNames.join('\n'))
      .then(() => {
        ui.notice = { kind: 'ok', text: `Copied ${selectedNames.length} branch name(s).` }
      })
      .catch(() => {})
  }

  // ---- drag & drop: drop a branch on your current branch to merge it (or drag the current
  // branch onto another to rebase onto it), like Fork's sidebar.
  let dragOver = $state<string | null>(null)

  function dragStart(e: DragEvent, name: string) {
    e.dataTransfer?.setData('text/plain', name)
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
  }
  function drop(e: DragEvent, target: string, targetIsCurrent: boolean) {
    e.preventDefault()
    dragOver = null
    const src = e.dataTransfer?.getData('text/plain')
    if (!src || src === target) return
    const srcIsCurrent = repo.refs.local.some((b) => b.name === src && b.is_head)
    if (targetIsCurrent) operations.openDialog(src, 'merge')
    else if (srcIsCurrent) operations.openDialog(target, 'rebase')
    else
      ui.notice = {
        kind: 'error',
        text: `To combine “${src}” and “${target}”, check one of them out first, then drag the other onto it.`,
      }
  }
</script>

<svelte:window
  onkeydown={(e) => {
    if (e.key === 'Escape' && selectKind) clearSelection()
  }}
/>

{#snippet header(id: string, count: number, total: number)}
  <div class="group flex items-center pr-2 pl-1">
    <button
      class="flex h-7 flex-1 items-center gap-1 rounded-md px-1.5 text-left hover:bg-hover"
      onclick={() => (collapsed[id] = !collapsed[id])}
    >
      <Icon name={collapsed[id] ? 'chevron-right' : 'chevron-down'} size={13} class="text-faint" />
      <span class="section-label">{id}</span>
      <span class="ml-1 text-[11px] text-faint">
        {needle && count !== total ? `${count}/${total}` : count}
      </span>
    </button>
    {#if id === 'Submodules'}
      <button
        class="btn h-5 px-1.5 text-[11px]"
        title="Download and update every submodule"
        disabled={submodules.busy !== null}
        onclick={() => submodules.update(null)}>Update all</button
      >
    {/if}
    {#if id === 'Stashes'}
      <button
        class="icon-btn icon-btn-sm hover:text-accent"
        title="Stash current changes"
        onclick={() => ui.openStash()}><Icon name="plus" size={14} /></button
      >
    {/if}
    {#if id === 'Branches'}
      {#if repo.refs.local.length > 0}
        <button
          class="icon-btn icon-btn-sm {selectKind === 'local'
            ? 'bg-accent/15 text-accent'
            : 'hover:text-accent'}"
          title={selectKind === 'local'
            ? 'Exit multi-select (Esc)'
            : 'Select multiple branches to delete or publish (or Ctrl/Shift+Click)'}
          onclick={() => toggleSelectMode('local')}><Icon name="checklist" size={14} /></button
        >
      {/if}
      <button
        class="icon-btn icon-btn-sm hover:text-accent"
        title="Switch or create branch (Ctrl+B)"
        onclick={() => (ui.branchSwitcherOpen = true)}><Icon name="plus" size={14} /></button
      >
    {/if}
    {#if id === 'Remotes' && repo.refs.remote.length > 0}
      <button
        class="icon-btn icon-btn-sm {selectKind === 'remote'
          ? 'bg-accent/15 text-accent'
          : 'hover:text-accent'}"
        title={selectKind === 'remote'
          ? 'Exit multi-select (Esc)'
          : 'Select multiple remote branches to delete (or Ctrl/Shift+Click)'}
        onclick={() => toggleSelectMode('remote')}><Icon name="checklist" size={14} /></button
      >
    {/if}
  </div>
{/snippet}

{#snippet bulkBar(kind: 'local' | 'remote')}
  <div class="mx-2 my-1.5 space-y-1.5 rounded-md border border-border bg-surface p-2 text-[11.5px]">
    <div class="flex items-center gap-1">
      <span class="font-semibold text-fg">{selectedNames.length} selected</span>
      <div class="ml-auto flex items-center gap-1">
        <button
          type="button"
          class="rounded px-1.5 py-0.5 text-[11px] text-muted hover:bg-hover hover:text-fg"
          title={kind === 'local'
            ? 'Select all non-current visible branches'
            : 'Select all visible remote branches'}
          onclick={() => selectAllVisible(kind)}>All</button
        >
        {#if kind === 'local' && localOnlyCount > 0}
          <button
            type="button"
            class="rounded px-1.5 py-0.5 text-[11px] text-muted hover:bg-hover hover:text-fg"
            title="Select branches that don't exist on origin yet"
            onclick={selectLocalOnly}>Local ({localOnlyCount})</button
          >
        {/if}
        <button
          type="button"
          class="icon-btn icon-btn-sm"
          title="Done selecting (Esc)"
          onclick={clearSelection}><Icon name="x" size={12} /></button
        >
      </div>
    </div>
    <div class="flex flex-wrap items-center gap-1">
      {#if kind === 'local'}
        <button
          type="button"
          class="btn h-6 flex-1 justify-center px-2 text-[11px]"
          title="Push & set upstream on origin for all selected branches"
          disabled={!selectedNames.length || branches.busy}
          onclick={bulkPush}
        >
          <Icon name="push" size={12} class="text-accent" />
          Publish
        </button>
        <button
          type="button"
          class="btn btn-danger h-6 flex-1 justify-center px-2 text-[11px]"
          title={selectedNames.length && !deletableLocalNames.length
            ? 'Current branch cannot be deleted'
            : 'Delete selected local branches'}
          disabled={!deletableLocalNames.length || branches.busy}
          onclick={bulkDelete}
        >
          <Icon name="trash" size={12} />
          Delete{deletableLocalNames.length ? ` (${deletableLocalNames.length})` : ''}
        </button>
      {:else}
        <button
          type="button"
          class="btn btn-danger h-6 flex-1 justify-center px-2 text-[11px]"
          title="Delete selected branches on the remote server"
          disabled={!selectedNames.length || branches.busy}
          onclick={bulkDelete}
        >
          <Icon name="trash" size={12} />
          Delete on remote{selectedNames.length ? ` (${selectedNames.length})` : ''}
        </button>
      {/if}
      <button
        type="button"
        class="icon-btn icon-btn-sm"
        title="Copy selected branch names"
        disabled={!selectedNames.length}
        onclick={bulkCopy}><Icon name="copy" size={13} /></button
      >
    </div>
  </div>
{/snippet}

{#snippet stashRow(st: StashInfo)}
  <div
    role="presentation"
    class="group mx-2 flex h-7 items-center gap-2 rounded-md px-2.5 text-[12.5px] hover:bg-hover"
    title="{st.message}: click to see what's inside"
  >
    <button
      class="flex min-w-0 flex-1 items-center gap-2 text-left"
      onclick={() => stashes.preview(st)}
    >
      <Icon name="stash" size={14} class="shrink-0 text-faint" />
      <span class="truncate text-muted">{st.message}</span>
    </button>
    <span class="hidden shrink-0 items-center gap-0.5 group-hover:flex">
      <button
        class="btn h-5 px-1.5 text-[11px]"
        title="Apply the changes and keep the stash"
        disabled={stashes.busy}
        onclick={() => stashes.apply(st, false)}>Apply</button
      >
      <button
        class="btn h-5 px-1.5 text-[11px]"
        title="Apply the changes and remove the stash"
        disabled={stashes.busy}
        onclick={() => stashes.apply(st, true)}>Pop</button
      >
      <button
        class="icon-btn icon-btn-sm hover:text-del"
        title="Delete this stash"
        disabled={stashes.busy}
        onclick={() => stashes.drop(st)}><Icon name="trash" size={14} /></button
      >
    </span>
  </div>
{/snippet}

{#snippet submoduleRow(sm: SubmoduleInfo)}
  {@const dot =
    sm.status === 'clean'
      ? 'bg-add'
      : sm.status === 'uninitialized'
        ? 'border border-faint'
        : sm.status === 'dirty'
          ? 'bg-del'
          : 'bg-accent'}
  {@const hint =
    sm.status === 'clean'
      ? 'Up to date'
      : sm.status === 'uninitialized'
        ? 'Not downloaded yet'
        : sm.status === 'dirty'
          ? 'Has uncommitted changes inside'
          : 'Checked out at a different commit than this project records'}
  <div
    role="presentation"
    class="group mx-2 flex h-7 items-center gap-2 rounded-md px-2.5 text-[12.5px] hover:bg-hover"
    title="{sm.path}\n{hint}{sm.url ? `\n${sm.url}` : ''}"
  >
    <span class="size-2 shrink-0 rounded-full {dot}"></span>
    <span class="min-w-0 flex-1 truncate">{sm.path}</span>
    {#if submodules.busy === sm.path || submodules.busy === 'all'}
      <span class="shrink-0 text-[11px] text-accent">Updating…</span>
    {:else if sm.status !== 'clean'}
      <span class="hidden shrink-0 group-hover:flex">
        <button
          class="btn h-5 px-1.5 text-[11px]"
          title="Download and check out the commit this project expects"
          disabled={submodules.busy !== null}
          onclick={() => submodules.update(sm.path)}>Update</button
        >
      </span>
    {/if}
  </div>
{/snippet}

{#snippet tagRow(name: string)}
  <div
    role="presentation"
    class="group mx-2 flex h-7 items-center gap-2 rounded-md px-2.5 text-[12.5px] hover:bg-hover"
    title="{name}: click to find its commit in the history"
  >
    <button
      class="flex min-w-0 flex-1 items-center gap-2 text-left"
      onclick={() => {
        const id = repo.refs.labels.find((l) => l.kind === 'tag' && l.name === name)?.id
        ui.view = 'history'
        if (id) repo.revealCommit(id)
      }}
    >
      <Icon name="tag" size={14} class="shrink-0 text-faint" />
      <span class="truncate">{name}</span>
    </button>
    <span class="hidden shrink-0 items-center gap-0.5 group-hover:flex">
      <button
        class="icon-btn icon-btn-sm hover:text-accent"
        title="Push this tag to the remote"
        disabled={commits.busy}
        onclick={() => commits.pushTag(name, false)}><Icon name="push" size={14} /></button
      >
      <button
        class="icon-btn icon-btn-sm hover:text-del"
        title="Delete this tag locally"
        disabled={commits.busy}
        onclick={() => commits.deleteTag(name)}><Icon name="trash" size={14} /></button
      >
      <button
        class="icon-btn icon-btn-sm hover:text-del"
        title="Delete this tag on the remote"
        disabled={commits.busy}
        onclick={() => commits.deleteRemoteTag(name)}><Icon name="cloud" size={14} /></button
      >
    </span>
  </div>
{/snippet}

{#snippet branchRow(b: BranchInfo, remote: boolean)}
  {@const kind = remote ? 'remote' : 'local'}
  {@const inSelect = selectKind === kind}
  {@const isChecked = inSelect && !!selected[b.name]}
  {@const list = remote ? visibleRemote : visibleLocal}
  <div
    role="presentation"
    draggable={!inSelect}
    ondragstart={(e) => dragStart(e, b.name)}
    ondragover={(e) => {
      if (inSelect) return
      e.preventDefault()
      dragOver = b.name
    }}
    ondragleave={() => dragOver === b.name && (dragOver = null)}
    ondrop={(e) => !inSelect && drop(e, b.name, b.is_head)}
    class="group mx-2 flex h-7 items-center gap-2 rounded-md px-2.5 text-[12.5px] select-none {dragOver ===
    b.name
      ? 'ring-2 ring-accent'
      : ''} {isChecked
      ? 'bg-accent/15 text-fg'
      : b.is_head
        ? 'bg-accent/10 font-medium text-accent'
        : 'hover:bg-hover'}"
    title={inSelect
      ? `Click to toggle selection · Shift+Click for range`
      : b.is_head
        ? `${b.name} (current branch)${b.upstream ? ` · tracks ${b.upstream}` : ' · not published to origin yet'}\nClick to find in history · Ctrl/Shift+Click to multi-select · drag another branch here to merge`
        : `${b.name}${!remote && !b.upstream ? ' · local only (not on origin)' : ''}\nClick to find in history · double-click to check out · Ctrl/Shift+Click to multi-select · right-click for more`}
    onclick={(e) => {
      if (inSelect || e.ctrlKey || e.metaKey || e.shiftKey) {
        e.preventDefault()
        toggleBranchSelection(kind, b.name, e.shiftKey, list)
        return
      }
      const id = repo.refs.labels.find(
        (l) => (l.kind === (remote ? 'remote' : 'local') || l.kind === 'head') && l.name === b.name,
      )?.id
      if (!id) return
      ui.view = 'history'
      repo.revealCommit(id)
    }}
    ondblclick={() => !inSelect && !b.is_head && branches.checkout(b.name, remote)}
    oncontextmenu={(e) => {
      e.preventDefault()
      ui.branchMenu = {
        name: b.name,
        remote,
        current: b.is_head,
        upstream: b.upstream,
        x: e.clientX,
        y: e.clientY,
      }
    }}
  >
    {#if inSelect}
      <input
        type="checkbox"
        class="size-3.5 shrink-0 accent-[var(--accent)]"
        checked={isChecked}
        onclick={(e) => e.stopPropagation()}
        onchange={() => toggleBranchSelection(kind, b.name, false, list)}
      />
    {:else}
      <Icon
        name={remote ? 'cloud' : 'branch'}
        size={14}
        class="shrink-0 {b.is_head ? '' : 'text-faint'}"
      />
    {/if}
    <span class="truncate">{b.name}</span>
    {#if !inSelect}
      {#if !remote && !b.upstream}
        <span
          class="ml-auto shrink-0 rounded bg-hover px-1 text-[10px] text-faint group-hover:hidden"
          title="Local branch (not published to origin yet)">local</span
        >
      {/if}
      <span class="ml-auto hidden shrink-0 items-center gap-0.5 group-hover:flex">
        {#if !remote && !b.upstream}
          <button
            class="icon-btn icon-btn-sm hover:text-accent"
            title="Publish “{b.name}” to origin (git push -u)"
            disabled={branches.busy}
            onclick={(e) => {
              e.stopPropagation()
              branches.push(b.name, true, false)
            }}><Icon name="push" size={14} /></button
          >
        {/if}
        {#if !b.is_head}
          <button
            class="icon-btn icon-btn-sm hover:text-accent"
            title="Check out"
            disabled={branches.busy}
            onclick={(e) => {
              e.stopPropagation()
              branches.checkout(b.name, remote)
            }}><Icon name="check" size={14} /></button
          >
        {/if}
        <button
          class="icon-btn icon-btn-sm"
          title="More: publish, rename, merge, rebase{remote ? ', delete remote' : b.is_head ? '' : ', delete'}…"
          onclick={(e) => {
            e.stopPropagation()
            const r = e.currentTarget.getBoundingClientRect()
            ui.branchMenu = {
              name: b.name,
              remote,
              current: b.is_head,
              upstream: b.upstream,
              x: r.left,
              y: r.bottom + 4,
            }
          }}><Icon name="more" size={14} /></button
        >
      </span>
    {/if}
  </div>
{/snippet}

<nav class="flex h-full w-60 shrink-0 flex-col border-r border-border bg-surface-2">
  <div class="shrink-0 border-b border-border px-2.5 py-2">
    <div
      class="flex h-7 items-center gap-1.5 rounded-md border border-border bg-surface px-2 focus-within:border-accent"
    >
      <Icon name="search" size={13} class="shrink-0 text-faint" />
      <input
        bind:value={query}
        placeholder="Filter branches, tags…"
        class="min-w-0 flex-1 bg-transparent text-[12px] outline-none placeholder:text-faint"
      />
      {#if query}
        <button
          type="button"
          class="text-faint hover:text-fg"
          title="Clear filter"
          onclick={() => (query = '')}><Icon name="x" size={12} /></button
        >
      {/if}
    </div>
  </div>
  <div class="min-h-0 flex-1 overflow-y-auto py-2">
    {#each sections as s (s.id)}
      <div class="mb-1">
        {@render header(s.id, s.count, s.total)}
        {#if !collapsed[s.id]}
          {#if s.id === 'Branches'}
            {#if selectKind === 'local'}{@render bulkBar('local')}{/if}
            {#each visibleLocal as b (b.name)}{@render branchRow(b, false)}{/each}
          {:else if s.id === 'Remotes'}
            {#if selectKind === 'remote'}{@render bulkBar('remote')}{/if}
            {#each visibleRemote as b (b.name)}{@render branchRow(b, true)}{/each}
          {:else if s.id === 'Tags'}
            {#each visibleTags as t (t)}{@render tagRow(t)}{/each}
          {:else if s.id === 'Stashes'}
            {#each visibleStashes as st (st.id)}{@render stashRow(st)}{/each}
          {:else if s.id === 'Submodules'}
            {#each repo.submodules as sm (sm.path)}{@render submoduleRow(sm)}{/each}
          {/if}
          {#if s.count === 0}
            <div class="mx-2 px-2.5 py-1 text-[12px] text-faint">
              {needle ? 'No matches' : 'None'}
            </div>
          {/if}
        {/if}
      </div>
    {/each}
  </div>
</nav>
