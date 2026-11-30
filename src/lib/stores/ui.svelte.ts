import type { CommitInfo } from '../types'

function savedView(): 'list' | 'board' | 'table' {
  try {
    const v = localStorage.getItem('whittle.issuesView')
    return v === 'board' || v === 'table' ? v : 'list'
  } catch {
    return 'list'
  }
}

/** Small cross-component UI state. */
class Ui {
  /** Main area tab. */
  view = $state<'history' | 'changes' | 'issues' | 'pulls'>('history')
  /** How the Issues tab shows issues: the classic list, a board of columns, or a table. */
  issuesView = $state<'list' | 'board' | 'table'>(savedView())
  branchSwitcherOpen = $state(false)
  stashDialogOpen = $state(false)
  /** Pre-selected file paths when opening the Stash dialog from ChangesView. */
  stashPaths = $state<string[] | null>(null)
  /** Local branch currently being renamed in the RenameBranchDialog. */
  renameBranch = $state<string | null>(null)
  /** Right-click menu on a commit. */
  commitMenu = $state<{ commit: CommitInfo; x: number; y: number } | null>(null)
  /** Small "name it" dialog for creating a branch or tag at a commit. */
  nameDialog = $state<{ kind: 'branch' | 'tag'; commit: CommitInfo } | null>(null)
  resetDialog = $state<CommitInfo | null>(null)
  /** Interactive rebase starting at this commit (it and everything newer can be edited). */
  interactiveRebase = $state<CommitInfo | null>(null)
  /** Blame / history of one file; `rev` null = the checked-out commit. */
  fileView = $state<{ path: string; rev: string | null; tab: 'blame' | 'history' } | null>(null)
  shortcutsOpen = $state(false)
  settingsOpen = $state(false)
  commandPaletteOpen = $state(false)
  /** Right-click / "more" menu of a branch, positioned in window coordinates. */
  branchMenu = $state<{
    name: string
    remote: boolean
    current?: boolean
    upstream?: string | null
    x: number
    y: number
  } | null>(null)
  /** Confirmation dialog for merging / rebasing. */
  mergeDialog = $state<{ mode: 'merge' | 'rebase'; branch: string | null } | null>(null)
  /** Options menu of the Pull button (merge / rebase / fast-forward only, autostash). */
  pullMenu = $state<{ x: number; y: number } | null>(null)
  /** Options menu of the Push button (publish to origin, push, force push). */
  pushMenu = $state<{ x: number; y: number } | null>(null)
  /** Transient message shown in the status banner (branch ops etc.). */
  notice = $state<{ kind: 'ok' | 'error'; text: string } | null>(null)

  openStash(paths: string[] | null = null) {
    this.stashPaths = paths && paths.length ? paths : null
    this.stashDialogOpen = true
  }
}

export const ui = new Ui()
