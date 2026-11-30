<script lang="ts">
  import { branches } from '../stores/branches.svelte'
  import { repo } from '../stores/repo.svelte'
  import { sync } from '../stores/sync.svelte'
  import { ui } from '../stores/ui.svelte'
  import Icon, { type IconName } from './Icon.svelte'

  const m = $derived(ui.pushMenu)
  const s = $derived(repo.summary)
  const branch = $derived(s?.branch ?? null)
  const hasUpstream = $derived(s?.has_upstream ?? false)
  const left = $derived(m ? Math.max(8, Math.min(m.x, window.innerWidth - 330)) : 0)

  function close() {
    ui.pushMenu = null
  }
  function run(fn: () => void) {
    try {
      fn()
    } finally {
      close()
    }
  }
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && close()} />

{#if m}
  <div class="fixed inset-0 z-50" role="presentation" onmousedown={close}>
    <div
      class="absolute w-80 overflow-hidden rounded-lg border border-border bg-surface py-1 shadow-xl"
      style="left: {left}px; top: {m.y}px"
      role="menu"
      tabindex="-1"
      onmousedown={(e) => e.stopPropagation()}
    >
      <div class="section-label px-3 pt-1.5 pb-1">
        {branch ? `Push “${branch}”` : 'Push options'}
      </div>
      {#snippet item(icon: IconName, title: string, hint: string, fn: () => void, danger = false)}
        <button
          role="menuitem"
          class="flex w-full items-start gap-2.5 px-3 py-1.5 text-left hover:bg-hover {danger
            ? 'hover:text-del'
            : ''}"
          onclick={() => run(fn)}
        >
          <Icon name={icon} size={15} class="mt-0.5 shrink-0 {danger ? 'text-del' : 'text-accent'}" />
          <span class="min-w-0">
            <span class="block text-[12.5px] font-medium">{title}</span>
            <span class="block text-[11.5px] text-muted">{hint}</span>
          </span>
        </button>
      {/snippet}
      {#if branch && !hasUpstream}
        {@render item(
          'cloud',
          `Publish “${branch}” to origin`,
          `Create origin/${branch} and set it as upstream (git push -u)`,
          () => branches.push(branch, true, false),
        )}
      {:else if branch}
        {@render item('push', 'Push', 'Upload commits to the tracked upstream branch', () =>
          sync.run('push'),
        )}
        {@render item(
          'cloud',
          `Push & set upstream to origin/${branch}`,
          'Create or update origin/' + branch + ' and track it (git push -u)',
          () => branches.push(branch, true, false),
        )}
      {/if}
      <div class="my-1 border-t border-border"></div>
      {@render item(
        'alert',
        'Force push (with lease)…',
        'Rewrite the remote branch safely (--force-with-lease)',
        () => sync.run('push', true),
        true,
      )}
    </div>
  </div>
{/if}
