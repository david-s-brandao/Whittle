<script lang="ts">
  import { tick } from 'svelte'
  import { branches } from '../stores/branches.svelte'
  import { ui } from '../stores/ui.svelte'
  import Icon from './Icon.svelte'

  let value = $state('')
  let input: HTMLInputElement | undefined = $state()

  $effect(() => {
    const b = ui.renameBranch
    if (b) {
      value = b
      tick().then(() => {
        input?.focus()
        input?.select()
      })
    }
  })

  const current = $derived(ui.renameBranch)
  const clean = $derived(value.trim())
  const disabled = $derived(!clean || clean === current || branches.busy)

  async function submit() {
    if (!current || disabled) return
    const target = clean
    ui.renameBranch = null
    await branches.rename(current, target)
  }

  function onkeydown(e: KeyboardEvent) {
    if (e.key === 'Escape') ui.renameBranch = null
    else if (e.key === 'Enter') submit()
  }
</script>

{#if current}
  <div
    class="backdrop"
    role="presentation"
    onmousedown={(e) => e.target === e.currentTarget && (ui.renameBranch = null)}
  >
    <div
      class="modal w-[420px]"
      role="dialog"
      aria-modal="true"
      aria-label="Rename branch"
      tabindex="-1"
      {onkeydown}
    >
      <div class="flex items-center gap-2.5 border-b border-border px-5 py-3.5">
        <Icon name="pencil" class="text-accent" />
        <div class="text-[15px] font-semibold">Rename branch</div>
      </div>
      <div class="space-y-3 px-5 py-5">
        <p class="text-[12.5px] text-muted">
          Rename local branch <span class="font-mono text-fg">{current}</span>.
        </p>
        <div>
          <label class="label" for="rename-branch-input">New name</label>
          <input
            id="rename-branch-input"
            bind:this={input}
            bind:value
            placeholder="feature/new-name"
            class="input font-mono"
          />
        </div>
      </div>
      <div class="flex justify-end gap-2 border-t border-border bg-surface-2 px-5 py-3">
        <button class="btn btn-outline h-8" onclick={() => (ui.renameBranch = null)}>Cancel</button>
        <button class="btn btn-primary h-8 px-4 font-semibold" {disabled} onclick={submit}
          >Rename</button
        >
      </div>
    </div>
  </div>
{/if}
