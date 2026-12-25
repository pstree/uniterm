import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { SaveQuickCommands, LoadQuickCommands } from '../../bindings/github.com/ys-ll/uniterm/app'
import { warmPinyinCache } from '../utils/pinyinSearch'

export interface QuickCommand {
  id: string
  name?: string
  remark?: string
  command: string
  groupId?: string
  sortOrder: number
  // 运行时是否补回车执行：缺省（undefined）= true，显式 false 表示单击只上屏
  // 不执行，等用户自己敲回车。持久化到 quickCommands.json（后端 AutoEnter）。
  autoEnter?: boolean
  cursorPos?: number
}

// 归一化：只有显式 false 才写盘（省略即默认带回车），让老文件保持干净。
export function normalizeAutoEnter(v: boolean | undefined): boolean | undefined {
  return v === false ? false : undefined
}

export interface QuickCommandGroup {
  id: string
  name: string
  sortOrder: number
}

export interface QuickCommandData {
  version: number
  groups: QuickCommandGroup[]
  commands: QuickCommand[]
}

let idCounter = 0
function genId(prefix: string): string {
  return `${prefix}-${Date.now()}-${++idCounter}`
}

// Expand/collapse bookkeeping for the quick-commands panel, kept pure so it
// can be unit-tested. Mirrors the connections sidebar: only collapsed group
// ids are persisted, so new/unknown groups default to expanded.
export function expandedFromCollapsed(allIds: string[], collapsedIds: string[]): Set<string> {
  const collapsed = new Set(collapsedIds)
  return new Set(allIds.filter(id => !collapsed.has(id)))
}

export function collapsedFromExpanded(allIds: string[], expanded: Set<string>): string[] {
  return allIds.filter(id => !expanded.has(id))
}

// 命令里可以用 ${group} 引用所属分组的名称，执行/上屏/复制前替换成实际值。
// 未分组（或分组已删除）时替换为空串；区分大小写，避免误吞 shell 里的 ${GROUP}。
export function expandCommandVariables(text: string, groupName: string | undefined): string {
  if (!text.includes('${group}')) return text
  return text.split('${group}').join(groupName ?? '')
}

export const useQuickCommandStore = defineStore('quickCommands', () => {
  const groups = ref<QuickCommandGroup[]>([])
  const commands = ref<QuickCommand[]>([])
  const loaded = ref(false)

  // Pre-convert pinyin search forms whenever the command/group lists change,
  // so pinyin search never converts while the user is typing (same pattern
  // as connectionStore).
  watch(
    () => [
      groups.value.map(g => g.name),
      commands.value.map(c => [c.name || '', c.command]),
    ] as const,
    ([groupNames, cmds]) => warmPinyinCache([...groupNames, ...cmds.flat()]),
    { immediate: true }
  )

  async function load() {
    if (loaded.value) return
    try {
      const data: QuickCommandData = await LoadQuickCommands()
      // sortOrder is authoritative for group order; the sort is stable so
      // legacy data with equal (e.g. all-zero) values keeps its array order.
      groups.value = (data.groups || []).slice().sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
      commands.value = data.commands || []
    } catch (e) {
      console.error('Failed to load quick commands:', e)
      groups.value = []
      commands.value = []
    }
    loaded.value = true
  }

  async function save() {
    try {
      await SaveQuickCommands({
        version: 1,
        groups: JSON.parse(JSON.stringify(groups.value)),
        commands: JSON.parse(JSON.stringify(commands.value)),
      })
    } catch (e) {
      console.error('Failed to save quick commands:', e)
    }
  }

  function addGroup(name: string): QuickCommandGroup {
    const group: QuickCommandGroup = {
      id: genId('qcg'),
      name,
      sortOrder: groups.value.reduce((max, g) => Math.max(max, g.sortOrder + 1), 0),
    }
    groups.value.push(group)
    save()
    return group
  }

  function renameGroup(id: string, name: string) {
    const g = groups.value.find(x => x.id === id)
    if (g) { g.name = name; save() }
  }

  // 复制分组：连同组内命令一起复制一份（新 id、保持原有顺序与自动回车设置）。
  // 命令里的 ${group} 在复制后会指向新组名，因此这一份副本可以独立改名使用。
  function duplicateGroup(sourceId: string, name: string): QuickCommandGroup | undefined {
    const src = groups.value.find(g => g.id === sourceId)
    if (!src) return undefined
    const group: QuickCommandGroup = {
      id: genId('qcg'),
      name: name || src.name,
      sortOrder: groups.value.reduce((max, g) => Math.max(max, g.sortOrder + 1), 0),
    }
    groups.value.push(group)
    getCommandsByGroup(sourceId).forEach((c, i) => {
      commands.value.push({
        id: genId('qcc'),
        name: c.name,
        remark: c.remark,
        command: c.command,
        groupId: group.id,
        sortOrder: i,
        autoEnter: c.autoEnter,
        cursorPos: c.cursorPos,
      })
    })
    save()
    return group
  }

  function deleteGroup(id: string, deleteCommands: boolean) {
    if (deleteCommands) {
      commands.value = commands.value.filter(c => c.groupId !== id)
    } else {
      // Append the orphaned commands to the end of the ungrouped list so
      // their sortOrder does not collide with existing ungrouped entries.
      let next = commands.value
        .filter(c => !c.groupId)
        .reduce((max, c) => Math.max(max, c.sortOrder + 1), 0)
      commands.value.forEach(c => {
        if (c.groupId === id) {
          c.groupId = undefined
          c.sortOrder = next++
        }
      })
    }
    groups.value = groups.value.filter(g => g.id !== id)
    save()
  }

  function addCommand(name: string | undefined, command: string, groupId?: string, remark?: string, cursorPos?: number, autoEnter?: boolean): QuickCommand {
    const target = groupId || undefined
    const nextOrder = commands.value
      .filter(c => (c.groupId || undefined) === target)
      .reduce((max, c) => Math.max(max, c.sortOrder + 1), 0)
    const cmd: QuickCommand = {
      id: genId('qcc'),
      name: name || undefined,
      remark: remark || undefined,
      command,
      groupId: target,
      sortOrder: nextOrder,
      autoEnter: normalizeAutoEnter(autoEnter),
    }
    if (cursorPos !== undefined) cmd.cursorPos = cursorPos
    commands.value.push(cmd)
    save()
    return cmd
  }

  function updateCommand(id: string, name: string | undefined, command: string, groupId?: string, remark?: string, cursorPos?: number, autoEnter?: boolean) {
    const c = commands.value.find(x => x.id === id)
    if (c) {
      const prevGroup = c.groupId || undefined
      const target = groupId || undefined
      c.name = name || undefined
      c.command = command
      // Assigning undefined too so clearing the marker in the editor drops the
      // field on save.
      if (cursorPos === undefined) delete c.cursorPos
      else c.cursorPos = cursorPos
      if (prevGroup !== target) {
        // Moving to another group appends at its end instead of keeping the
        // old sortOrder, which could place it in the middle of the target.
        const nextOrder = commands.value
          .filter(x => (x.groupId || undefined) === target && x.id !== id)
          .reduce((max, x) => Math.max(max, x.sortOrder + 1), 0)
        c.groupId = target
        c.sortOrder = nextOrder
        normalizeCommandOrder(prevGroup)
      }
      if (remark !== undefined) c.remark = remark || undefined
      c.autoEnter = normalizeAutoEnter(autoEnter)
      save()
    }
  }

  function deleteCommand(id: string) {
    commands.value = commands.value.filter(c => c.id !== id)
    save()
  }

  function getCommandsByGroup(groupId?: string): QuickCommand[] {
    return commands.value
      .filter(c => (c.groupId || undefined) === (groupId || undefined))
      .sort((a, b) => a.sortOrder - b.sortOrder)
  }

  // Rewrite sortOrder to 0..n-1 for one group's commands, keeping their
  // current sortOrder order.
  function normalizeCommandOrder(groupId?: string) {
    const target = groupId || undefined
    const ordered = commands.value
      .filter(c => (c.groupId || undefined) === target)
      .sort((a, b) => a.sortOrder - b.sortOrder)
    ordered.forEach((c, i) => { c.sortOrder = i })
  }

  // Move a command within its group or into another group, landing right
  // before beforeId (or at the group's end when beforeId is omitted).
  function moveCommand(cmdId: string, targetGroupId: string | undefined, beforeId?: string) {
    const cmd = commands.value.find(c => c.id === cmdId)
    if (!cmd) return
    const target = targetGroupId || undefined
    const source = cmd.groupId || undefined
    const targetList = commands.value
      .filter(c => (c.groupId || undefined) === target && c.id !== cmdId)
      .sort((a, b) => a.sortOrder - b.sortOrder)
    let insertAt = targetList.length
    if (beforeId) {
      const idx = targetList.findIndex(c => c.id === beforeId)
      if (idx >= 0) insertAt = idx
    }
    targetList.splice(insertAt, 0, cmd)
    cmd.groupId = target
    targetList.forEach((c, i) => { c.sortOrder = i })
    if (source !== target) normalizeCommandOrder(source)
    save()
  }

  // Move a group to a new position, landing right before beforeId (or at the
  // end when beforeId is omitted), then renumber sortOrder.
  function moveGroup(groupId: string, beforeId?: string) {
    const group = groups.value.find(g => g.id === groupId)
    if (!group) return
    const rest = groups.value.filter(g => g.id !== groupId)
    let insertAt = rest.length
    if (beforeId) {
      const idx = rest.findIndex(g => g.id === beforeId)
      if (idx >= 0) insertAt = idx
    }
    rest.splice(insertAt, 0, group)
    rest.forEach((g, i) => { g.sortOrder = i })
    groups.value = rest
    save()
  }

  return {
    groups, commands, loaded,
    load, save,
    addGroup, renameGroup, deleteGroup, duplicateGroup, moveGroup,
    addCommand, updateCommand, deleteCommand, moveCommand,
    getCommandsByGroup,
  }
})
