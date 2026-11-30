<script lang="ts">
  import { tick } from 'svelte'
  import { changes } from '../stores/changes.svelte'
  import { logs } from '../stores/logs.svelte'
  import { projects } from '../stores/projects.svelte'
  import { repo } from '../stores/repo.svelte'
  import Icon from './Icon.svelte'

  const run = $derived(logs.current)
  let body: HTMLDivElement | undefined = $state()
  let follow = $state(true)
  let now = $state(Date.now())

  const seconds = $derived(run ? Math.max(0, ((run.endedAt ?? now) - run.startedAt) / 1000) : 0)
  const label = $derived(
    !run
      ? changes.skipHooks
        ? 'Skipped on commit (--no-verify)'
        : 'Ready'
      : run.status === 'running'
        ? 'Running…'
        : run.status === 'passed'
          ? 'Passed'
          : run.status === 'failed'
            ? 'Failed'
            : 'No pre-commit hook found',
  )
  const tone = $derived(
    run?.status === 'failed'
      ? 'text-del'
      : run?.status === 'passed'
        ? 'text-add'
        : changes.skipHooks
          ? 'text-accent'
          : 'text-muted',
  )

  $effect(() => {
    if (run?.status !== 'running') return
    const t = setInterval(() => (now = Date.now()), 250)
    return () => clearInterval(t)
  })

  // keep the newest line in view while following
  $effect(() => {
    void run?.lines.length
    if (follow) void tick().then(() => body && (body.scrollTop = body.scrollHeight))
  })

  function onscroll() {
    if (!body) return
    follow = body.scrollHeight - body.scrollTop - body.clientHeight < 24
  }

  // strip terminal colour codes: the log is plain text
  // eslint-disable-next-line no-control-regex
  const plain = (line: string) => line.replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '')

  async function commitSkippingHooks() {
    await changes.commit(true)
    repo.refresh()
  }
</script>

<div class="flex h-full min-h-0 flex-col bg-surface">
  <div class="flex h-9 shrink-0 items-center gap-2 border-b border-border px-3 text-[12px]">
    {#if run?.status === 'running'}
      <span class="size-2 animate-pulse rounded-full bg-accent"></span>
    {:else if run?.status === 'passed'}
      <Icon name="check" size={13} class="text-add" />
    {:else if run?.status === 'failed'}
      <Icon name="x" size={13} class="text-del" />
    {:else}
      <Icon name="shield" size={13} class="text-muted" />
    {/if}
    <span class="font-medium">{run?.title ?? 'pre-commit hook'}</span>
    <span class={tone}>{label}</span>
    {#if run}<span class="text-faint">{seconds.toFixed(1)}s · {run.lines.length} lines</span>{/if}
    <div class="ml-auto flex items-center gap-2">
      <label
        class="flex cursor-pointer items-center gap-1.5 rounded px-1.5 py-0.5 text-[11.5px] select-none hover:bg-hover"
        title="Skip pre-commit and commit-msg hooks when committing (git commit --no-verify)"
      >
        <input
          type="checkbox"
          class="size-3.5 accent-[var(--accent)]"
          checked={changes.skipHooks}
          disabled={changes.busy}
          onchange={(e) => (changes.skipHooks = e.currentTarget.checked)}
        />
        <span>Skip hooks on commit</span>
      </label>
      <button
        class="btn btn-primary h-6 px-2 text-[11.5px]"
        disabled={changes.busy || !projects.current}
        title="Run the repository's pre-commit hook without committing"
        onclick={() => changes.runChecks()}
      >
        <Icon name="refresh" size={12} />
        {run ? 'Run again' : 'Run pre-commit'}
      </button>
      {#if run?.status === 'failed' && changes.canCommit}
        <button
          class="btn btn-outline h-6 px-2 text-[11.5px]"
          disabled={changes.busy}
          title="Commit now with --no-verify, bypassing the failed hook"
          onclick={commitSkippingHooks}>Commit anyway</button
        >
      {/if}
      {#if run}
        <button
          class="btn h-6 px-2 text-[11.5px]"
          disabled={run.status === 'running'}
          onclick={() => logs.clear(projects.current?.path)}>Clear</button
        >
      {/if}
    </div>
  </div>
  <div
    bind:this={body}
    {onscroll}
    class="min-h-0 flex-1 overflow-auto px-3 py-2 font-mono text-[12px] leading-relaxed"
    role="log"
    aria-live="polite"
  >
    {#if run}
      {#each run.lines as line, i (i)}
        <div
          class="break-words whitespace-pre-wrap {run.status === 'failed' &&
          i === run.lines.length - 1
            ? 'text-del'
            : ''}"
        >
          {plain(line)}
        </div>
      {:else}
        <div class="text-faint">
          {run.status === 'running'
            ? 'Waiting for output…'
            : run.status === 'none'
              ? 'No pre-commit hook is configured in this repository.'
              : 'No output.'}
        </div>
      {/each}
    {:else}
      <div class="flex h-full flex-col items-center justify-center gap-2 font-sans text-center">
        <p class="text-[12.5px] text-muted">
          {#if changes.skipHooks}
            Git hooks are currently <b class="text-fg">skipped</b> (<code
              class="font-mono text-[11.5px]">--no-verify</code
            >) when committing.
          {:else}
            Git hooks (<code class="font-mono text-[11.5px]">pre-commit</code> /
            <code class="font-mono text-[11.5px]">commit-msg</code>) will run automatically on
            commit.
          {/if}
        </p>
        <div class="flex items-center gap-2">
          <button
            class="btn btn-outline h-7 px-3 text-[12px]"
            disabled={changes.busy || !projects.current}
            onclick={() => changes.runChecks()}
          >
            <Icon name="terminal" size={13} />
            Run pre-commit now
          </button>
          <button
            class="btn h-7 px-3 text-[12px]"
            disabled={changes.busy}
            onclick={() => (changes.skipHooks = !changes.skipHooks)}
          >
            {changes.skipHooks ? 'Enable hooks on commit' : 'Skip hooks on commit'}
          </button>
        </div>
      </div>
    {/if}
  </div>
</div>
