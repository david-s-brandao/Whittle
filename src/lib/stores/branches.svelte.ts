import { api } from '../api'
import { plural } from '../format'
import type { SyncError } from '../types'
import { changes } from './changes.svelte'
import { projects } from './projects.svelte'
import { repo } from './repo.svelte'
import { ui } from './ui.svelte'

function formatError(e: unknown): string {
  if (e && typeof e === 'object' && 'message' in e) return String((e as SyncError).message)
  return String(e)
}

/** Checkout / create / rename / push / delete branches. Results are reported through `ui.notice`. */
class Branches {
  busy = $state(false)

  async #run(
    okText: string | null,
    op: (path: string) => Promise<string | void>,
  ): Promise<boolean> {
    const path = projects.current?.path
    if (!path || this.busy) return false
    this.busy = true
    ui.notice = null
    try {
      const out = await op(path)
      ui.notice = { kind: 'ok', text: (typeof out === 'string' && out) || okText || 'Done.' }
      return true
    } catch (e) {
      ui.notice = { kind: 'error', text: formatError(e) }
      return false
    } finally {
      this.busy = false
      await Promise.all([repo.refresh(), changes.refresh()])
    }
  }

  checkout(name: string, remote = false) {
    return this.#run(`Switched to ${name}.`, (p) => api.checkoutBranch(p, name, remote))
  }

  create(name: string, switchTo: boolean) {
    return this.#run(
      switchTo ? `Created and switched to ${name}.` : `Created branch ${name}.`,
      (p) => api.createBranch(p, name, null, switchTo),
    )
  }

  rename(oldName: string, newName: string) {
    const next = newName.trim()
    if (!next || next === oldName) return Promise.resolve(false)
    return this.#run(`Renamed “${oldName}” to “${next}”.`, (p) =>
      api.renameBranch(p, oldName, next),
    )
  }

  async push(name: string, setUpstream = true, force = false) {
    if (force) {
      const ok = await api.confirm(
        `Force push “${name}”?\n\nThis rewrites the remote branch using --force-with-lease.`,
        'Force push branch',
        'Force push',
      )
      if (!ok) return false
    }
    const label = setUpstream ? `Published “${name}” to origin.` : `Pushed “${name}”.`
    return this.#run(label, (p) => api.pushBranch(p, name, setUpstream, force))
  }

  async pushMany(names: string[]) {
    const list = [...new Set(names)]
    if (!list.length) return false
    const path = projects.current?.path
    if (!path || this.busy) return false
    this.busy = true
    ui.notice = null
    const pushed: string[] = []
    const failed: { name: string; error: string }[] = []
    try {
      for (const name of list) {
        try {
          await api.pushBranch(path, name, true, false)
          pushed.push(name)
        } catch (e) {
          failed.push({ name, error: formatError(e) })
        }
      }
      if (!failed.length) {
        ui.notice = {
          kind: 'ok',
          text: `Published ${plural(pushed.length, 'branch', 'branches')} to origin.`,
        }
      } else {
        const parts: string[] = []
        if (pushed.length) parts.push(`Published ${pushed.length}.`)
        parts.push(`Failed (${failed.length}): ${failed.map((f) => `${f.name}: ${f.error}`).join('; ')}`)
        ui.notice = { kind: 'error', text: parts.join(' ') }
      }
      return failed.length === 0
    } finally {
      this.busy = false
      await repo.refresh()
    }
  }

  async deleteRemote(name: string) {
    const ok = await api.confirm(
      `Delete remote branch “${name}”?\n\nThis removes the branch on the remote server.`,
      'Delete remote branch',
      'Delete on remote',
    )
    if (!ok) return false
    return this.#run(`Deleted remote branch “${name}”.`, (p) => api.deleteRemoteBranch(p, name))
  }

  async deleteRemotes(names: string[]) {
    const list = [...new Set(names)]
    if (!list.length) return false
    const ok = await api.confirm(
      `Delete ${plural(list.length, 'remote branch', 'remote branches')} on the server?\n\n${list.slice(0, 8).join('\n')}${list.length > 8 ? `\n…and ${list.length - 8} more` : ''}`,
      'Delete remote branches',
      `Delete ${list.length} on remote`,
    )
    if (!ok) return false
    const path = projects.current?.path
    if (!path || this.busy) return false
    this.busy = true
    ui.notice = null
    const deleted: string[] = []
    const failed: { name: string; error: string }[] = []
    try {
      for (const name of list) {
        try {
          await api.deleteRemoteBranch(path, name)
          deleted.push(name)
        } catch (e) {
          failed.push({ name, error: formatError(e) })
        }
      }
      if (!failed.length) {
        ui.notice = {
          kind: 'ok',
          text: `Deleted ${plural(deleted.length, 'remote branch', 'remote branches')}.`,
        }
      } else {
        const parts: string[] = []
        if (deleted.length) parts.push(`Deleted ${deleted.length}.`)
        parts.push(`Failed (${failed.length}): ${failed.map((f) => `${f.name}: ${f.error}`).join('; ')}`)
        ui.notice = { kind: 'error', text: parts.join(' ') }
      }
      return failed.length === 0
    } finally {
      this.busy = false
      await repo.refresh()
    }
  }

  async remove(name: string) {
    const ok = await api.confirm(
      `Delete branch “${name}”?\n\nOnly the branch label is removed; git will refuse if it has commits that exist nowhere else.`,
      'Delete branch',
      'Delete',
    )
    if (!ok) return
    const path = projects.current?.path
    if (!path) return
    this.busy = true
    ui.notice = null
    try {
      const msg = await api.deleteBranch(path, name, false)
      ui.notice = { kind: 'ok', text: msg || `Deleted ${name}.` }
    } catch (e) {
      const text = String(e)
      if (text.includes('not fully merged')) {
        const force = await api.confirm(
          `“${name}” has commits that are not merged into any other branch.\n\nDeleting it will leave those commits unreachable (recoverable for a while via the reflog, using the hash git prints).`,
          'Delete unmerged branch',
          'Delete anyway',
        )
        if (force) {
          try {
            const msg = await api.deleteBranch(path, name, true)
            ui.notice = { kind: 'ok', text: msg || `Deleted ${name}.` }
          } catch (e2) {
            ui.notice = { kind: 'error', text: String(e2) }
          }
        }
      } else {
        ui.notice = { kind: 'error', text }
      }
    } finally {
      this.busy = false
      await repo.refresh()
    }
  }

  async removeMany(names: string[]) {
    const list = [...new Set(names)]
    if (!list.length) return false
    const ok = await api.confirm(
      `Delete ${plural(list.length, 'local branch', 'local branches')}?\n\n${list.slice(0, 8).join('\n')}${list.length > 8 ? `\n…and ${list.length - 8} more` : ''}\n\nUnmerged branches will ask for confirmation before force-deleting.`,
      'Delete branches',
      `Delete ${list.length}`,
    )
    if (!ok) return false
    const path = projects.current?.path
    if (!path || this.busy) return false
    this.busy = true
    ui.notice = null
    try {
      const res = await api.deleteBranches(path, list, false)
      const deleted = [...res.deleted]
      const failed = [...res.failed]
      if (res.unmerged.length) {
        const force = await api.confirm(
          `${plural(res.unmerged.length, 'branch has', 'branches have')} unmerged commits:\n\n${res.unmerged.slice(0, 8).join('\n')}${res.unmerged.length > 8 ? `\n…and ${res.unmerged.length - 8} more` : ''}\n\nForce-delete them anyway?`,
          'Delete unmerged branches',
          `Force-delete ${res.unmerged.length}`,
        )
        if (force) {
          const res2 = await api.deleteBranches(path, res.unmerged, true)
          deleted.push(...res2.deleted)
          failed.push(...res2.failed)
        }
      }
      if (!failed.length) {
        if (deleted.length) {
          ui.notice = {
            kind: 'ok',
            text: `Deleted ${plural(deleted.length, 'branch', 'branches')}.`,
          }
        }
      } else {
        const parts: string[] = []
        if (deleted.length) parts.push(`Deleted ${deleted.length}.`)
        parts.push(`Failed (${failed.length}): ${failed.map((f) => `${f.name}: ${f.error}`).join('; ')}`)
        ui.notice = { kind: 'error', text: parts.join(' ') }
      }
      return failed.length === 0
    } catch (e) {
      ui.notice = { kind: 'error', text: formatError(e) }
      return false
    } finally {
      this.busy = false
      await repo.refresh()
    }
  }
}

export const branches = new Branches()
