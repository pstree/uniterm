import { beforeEach, describe, it, expect, vi } from 'vitest'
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

// 拖拽排序：分组内移动 / 跨组搬移 / 位置不变时的幂等
describe('moveCommand', () => {
  function cmd(id: string, groupId?: string, sortOrder = 0): QuickCommand {
    return { id, command: id, groupId, sortOrder }
  }

  async function seed(commands: QuickCommand[]) {
    backend.LoadQuickCommands.mockResolvedValue({ version: 1, groups: [], commands })
    const store = useQuickCommandStore()
    await store.load()
    return store
  }

  beforeEach(() => {
    setActivePinia(createPinia())
    vi.resetAllMocks()
    backend.SaveQuickCommands.mockResolvedValue(undefined)
  })

  it('moves a command before another one inside the same group', async () => {
    const store = await seed([cmd('a', 'g', 0), cmd('b', 'g', 1), cmd('c', 'g', 2)])
    store.moveCommand('c', 'g', 'a')
    expect(store.getCommandsByGroup('g').map(c => c.id)).toEqual(['c', 'a', 'b'])
    expect(store.getCommandsByGroup('g').map(c => c.sortOrder)).toEqual([0, 1, 2])
    expect(backend.SaveQuickCommands).toHaveBeenCalled()
  })

  it('appends to the group end when no anchor is given', async () => {
    const store = await seed([cmd('a', 'g', 0), cmd('b', 'g', 1), cmd('c', 'g', 2)])
    store.moveCommand('a', 'g')
    expect(store.getCommandsByGroup('g').map(c => c.id)).toEqual(['b', 'c', 'a'])
  })

  it('moves between groups and renumbers both groups', async () => {
    const store = await seed([
      cmd('a', 'g1', 0), cmd('b', 'g1', 1),
      cmd('c', 'g2', 0),
    ])
    store.moveCommand('a', 'g2', 'c')
    expect(store.getCommandsByGroup('g2').map(c => c.id)).toEqual(['a', 'c'])
    expect(store.getCommandsByGroup('g1').map(c => c.id)).toEqual(['b'])
    expect(store.getCommandsByGroup('g1').map(c => c.sortOrder)).toEqual([0])
  })

  it('moves into the ungrouped list', async () => {
    const store = await seed([cmd('a', 'g', 0), cmd('b', undefined, 0)])
    store.moveCommand('a')
    expect(store.getCommandsByGroup(undefined).map(c => c.id)).toEqual(['b', 'a'])
  })

  it('is a no-op when the command is dropped before itself', async () => {
    const store = await seed([cmd('a', 'g', 0), cmd('b', 'g', 1)])
    store.moveCommand('a', 'g', 'a')
    expect(store.getCommandsByGroup('g').map(c => c.id)).toEqual(['a', 'b'])
  })
})

// 复制分组：新组名 + 组内命令整体克隆（新 id，顺序与 autoEnter 沿用）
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
      { id: 'a', command: 'ls ${group}', groupId: 'g', sortOrder: 0, autoEnter: false },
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
