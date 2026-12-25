import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import {
  expandedFromCollapsed, collapsedFromExpanded, normalizeAutoEnter,
  expandCommandVariables, useQuickCommandStore,
  type QuickCommand, type QuickCommandGroup,
} from './quickCommandStore'

const backend = vi.hoisted(() => ({
  LoadQuickCommands: vi.fn(),
  SaveQuickCommands: vi.fn(),
}))
vi.mock('../../bindings/github.com/ys-ll/uniterm/app', () => backend)

function group(id: string, sortOrder: number): QuickCommandGroup {
  return { id, name: id, sortOrder }
}

function cmd(id: string, groupId: string | undefined, sortOrder: number): QuickCommand {
  return { id, command: id, groupId, sortOrder }
}

async function loadStore(groups: QuickCommandGroup[], commands: QuickCommand[]) {
  backend.LoadQuickCommands.mockResolvedValue({ version: 1, groups, commands })
  const store = useQuickCommandStore()
  await store.load()
  return store
}

describe('expandedFromCollapsed', () => {
  it('expands all ids by default when nothing is collapsed', () => {
    const result = expandedFromCollapsed(['a', 'b', '__ungrouped__'], [])
    expect(result).toEqual(new Set(['a', 'b', '__ungrouped__']))
  })

  it('keeps collapsed ids closed and others open', () => {
    const result = expandedFromCollapsed(['a', 'b', 'c'], ['b'])
    expect(result).toEqual(new Set(['a', 'c']))
  })

  it('ignores collapsed ids that no longer exist', () => {
    const result = expandedFromCollapsed(['a'], ['a', 'deleted-group'])
    expect(result).toEqual(new Set())
  })
})

describe('collapsedFromExpanded', () => {
  it('lists every known id that is not expanded', () => {
    const result = collapsedFromExpanded(
      ['a', 'b', 'c', '__ungrouped__'],
      new Set(['a', '__ungrouped__'])
    )
    expect(result).toEqual(['b', 'c'])
  })

  it('collapses everything when nothing is expanded', () => {
    expect(collapsedFromExpanded(['a', 'b'], new Set())).toEqual(['a', 'b'])
  })

  it('ignores expanded ids outside the known set', () => {
    expect(collapsedFromExpanded(['a'], new Set(['a', 'ghost']))).toEqual([])
  })
})

describe('normalizeAutoEnter', () => {
  it('only stores an explicit false, so the default stays "append Enter"', () => {
    expect(normalizeAutoEnter(false)).toBe(false)
    expect(normalizeAutoEnter(true)).toBeUndefined()
    expect(normalizeAutoEnter(undefined)).toBeUndefined()
  })
})

describe('expandCommandVariables', () => {
  it('replaces every ${group} with the group name', () => {
    expect(expandCommandVariables('cd /srv/${group} && ls ${group}', 'prod')).toBe('cd /srv/prod && ls prod')
  })

  it('replaces with an empty string when the command has no group', () => {
    expect(expandCommandVariables('echo ${group}', undefined)).toBe('echo ')
  })

  it('leaves other text alone and is case-sensitive', () => {
    expect(expandCommandVariables('echo ${GROUP} ${host}', 'prod')).toBe('echo ${GROUP} ${host}')
    expect(expandCommandVariables('echo $group', 'prod')).toBe('echo $group')
  })
})

describe('quick command ordering', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.resetAllMocks()
    backend.SaveQuickCommands.mockResolvedValue(undefined)
  })

  it('loads groups in sortOrder order', async () => {
    const store = await loadStore([group('g2', 2), group('g0', 0), group('g1', 1)], [])
    expect(store.groups.map(g => g.id)).toEqual(['g0', 'g1', 'g2'])
  })

  it('keeps array order for legacy groups with equal sortOrder', async () => {
    const store = await loadStore([group('g2', 0), group('g0', 0), group('g1', 0)], [])
    expect(store.groups.map(g => g.id)).toEqual(['g2', 'g0', 'g1'])
  })

  it('moves a group before another and renumbers sortOrder', async () => {
    const store = await loadStore([group('g1', 0), group('g2', 1), group('g3', 2)], [])
    store.moveGroup('g3', 'g1')
    expect(store.groups.map(g => g.id)).toEqual(['g3', 'g1', 'g2'])
    expect(store.groups.map(g => g.sortOrder)).toEqual([0, 1, 2])
    expect(backend.SaveQuickCommands).toHaveBeenCalled()
  })

  it('moves a group to the end when beforeId is omitted', async () => {
    const store = await loadStore([group('g1', 0), group('g2', 1), group('g3', 2)], [])
    store.moveGroup('g1')
    expect(store.groups.map(g => g.id)).toEqual(['g2', 'g3', 'g1'])
    expect(store.groups.map(g => g.sortOrder)).toEqual([0, 1, 2])
  })

  it('reorders commands within a group', async () => {
    const store = await loadStore(
      [group('g1', 0)],
      [cmd('c1', 'g1', 0), cmd('c2', 'g1', 1), cmd('c3', 'g1', 2)]
    )
    store.moveCommand('c3', 'g1', 'c1')
    expect(store.getCommandsByGroup('g1').map(c => c.id)).toEqual(['c3', 'c1', 'c2'])
    expect(store.getCommandsByGroup('g1').map(c => c.sortOrder)).toEqual([0, 1, 2])
  })

  it('appends a command to the end of its group when beforeId is omitted', async () => {
    const store = await loadStore(
      [group('g1', 0)],
      [cmd('c1', 'g1', 0), cmd('c2', 'g1', 1), cmd('c3', 'g1', 2)]
    )
    store.moveCommand('c1', 'g1')
    expect(store.getCommandsByGroup('g1').map(c => c.id)).toEqual(['c2', 'c3', 'c1'])
    expect(store.getCommandsByGroup('g1').map(c => c.sortOrder)).toEqual([0, 1, 2])
  })

  it('moves a command into another group before the target command', async () => {
    const store = await loadStore(
      [group('g1', 0), group('g2', 1)],
      [cmd('c1', 'g1', 0), cmd('c2', 'g1', 1), cmd('d1', 'g2', 0), cmd('d2', 'g2', 1)]
    )
    store.moveCommand('c1', 'g2', 'd2')
    expect(store.getCommandsByGroup('g2').map(c => c.id)).toEqual(['d1', 'c1', 'd2'])
    expect(store.getCommandsByGroup('g2').map(c => c.sortOrder)).toEqual([0, 1, 2])
    expect(store.getCommandsByGroup('g1').map(c => c.id)).toEqual(['c2'])
    expect(store.getCommandsByGroup('g1').map(c => c.sortOrder)).toEqual([0])
  })

  it('moves a command to the ungrouped list', async () => {
    const store = await loadStore(
      [group('g1', 0)],
      [cmd('c1', 'g1', 0), cmd('c2', 'g1', 1), cmd('u1', undefined, 0)]
    )
    store.moveCommand('c1', undefined)
    expect(store.getCommandsByGroup(undefined).map(c => c.id)).toEqual(['u1', 'c1'])
    expect(store.getCommandsByGroup(undefined).map(c => c.sortOrder)).toEqual([0, 1])
    expect(store.getCommandsByGroup('g1').map(c => c.id)).toEqual(['c2'])
  })

  it('appends a command edited into another group at its end', async () => {
    const store = await loadStore(
      [group('g1', 0), group('g2', 1)],
      [cmd('c1', 'g1', 0), cmd('d1', 'g2', 0), cmd('d2', 'g2', 1)]
    )
    store.updateCommand('c1', undefined, 'c1', 'g2')
    expect(store.getCommandsByGroup('g2').map(c => c.id)).toEqual(['d1', 'd2', 'c1'])
    expect(store.getCommandsByGroup('g2').map(c => c.sortOrder)).toEqual([0, 1, 2])
  })
})

describe('quick command cursor position', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.resetAllMocks()
    backend.SaveQuickCommands.mockResolvedValue(undefined)
  })

  it('stores cursorPos on add, including index 0', async () => {
    const store = await loadStore([], [])
    const added = store.addCommand(undefined, 'ssh host', undefined, undefined, 0)
    expect(added.cursorPos).toBe(0)
    expect(store.commands[0].cursorPos).toBe(0)
  })

  it('omits cursorPos when not provided', async () => {
    const store = await loadStore([], [])
    const added = store.addCommand(undefined, 'ls')
    expect('cursorPos' in added).toBe(false)
  })

  it('updates and clears cursorPos on edit', async () => {
    const store = await loadStore([], [{ id: 'c1', command: 'ssh host', sortOrder: 0, cursorPos: 4 }])
    store.updateCommand('c1', undefined, 'ssh host', undefined, undefined, 0)
    expect(store.commands[0].cursorPos).toBe(0)
    store.updateCommand('c1', undefined, 'ssh host', undefined, undefined)
    expect('cursorPos' in store.commands[0]).toBe(false)
  })
})

// 复制分组：新组名 + 组内命令整体克隆（新 id，顺序与 autoEnter / cursorPos 沿用）
describe('duplicateGroup', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.resetAllMocks()
    backend.SaveQuickCommands.mockResolvedValue(undefined)
  })

  it('copies the group and all of its commands', async () => {
    const groups: QuickCommandGroup[] = [
      { id: 'g', name: 'prod', sortOrder: 0 },
      { id: 'g2', name: 'dev', sortOrder: 1 },
    ]
    const commands: QuickCommand[] = [
      { id: 'a', command: 'ls ${group}', groupId: 'g', sortOrder: 0, autoEnter: false, cursorPos: 3 },
      { id: 'b', command: 'df -h', groupId: 'g', sortOrder: 1 },
      { id: 'c', command: 'uptime', groupId: 'g2', sortOrder: 0 },
    ]
    backend.LoadQuickCommands.mockResolvedValue({ version: 1, groups, commands })
    const store = useQuickCommandStore()
    await store.load()

    const copy = store.duplicateGroup('g', 'prod-copy')
    expect(copy?.name).toBe('prod-copy')
    const copied = store.getCommandsByGroup(copy!.id)
    expect(copied.map(c => c.command)).toEqual(['ls ${group}', 'df -h'])
    expect(copied.map(c => c.sortOrder)).toEqual([0, 1])
    expect(copied[0].autoEnter).toBe(false)
    expect(copied[0].cursorPos).toBe(3)
    expect(copied.some(c => c.id === 'a')).toBe(false)
    expect(store.commands).toHaveLength(5)
    expect(store.groups.map(g => g.name)).toEqual(['prod', 'dev', 'prod-copy'])
    expect(backend.SaveQuickCommands).toHaveBeenCalled()
  })

  it('returns undefined for an unknown group', async () => {
    backend.LoadQuickCommands.mockResolvedValue({ version: 1, groups: [], commands: [] })
    const store = useQuickCommandStore()
    await store.load()
    expect(store.duplicateGroup('nope', 'x')).toBeUndefined()
  })
})
