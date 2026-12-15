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
      groups.value = data.groups || []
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
      sortOrder: groups.value.length,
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
      sortOrder: groups.value.length,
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
      })
    })
    save()
    return group
  }

  function deleteGroup(id: string, deleteCommands: boolean) {
    if (deleteCommands) {
      commands.value = commands.value.filter(c => c.groupId !== id)
    } else {
      commands.value.forEach(c => { if (c.groupId === id) c.groupId = undefined })
    }
    groups.value = groups.value.filter(g => g.id !== id)
    save()
  }

  function addCommand(name: string | undefined, command: string, groupId?: string, remark?: string, autoEnter?: boolean): QuickCommand {
    const cmd: QuickCommand = {
      id: genId('qcc'),
      name: name || undefined,
      remark: remark || undefined,
      command,
      groupId,
      sortOrder: commands.value.filter(c => c.groupId === groupId).length,
      autoEnter: normalizeAutoEnter(autoEnter),
    }
    commands.value.push(cmd)
    save()
    return cmd
  }

  function updateCommand(id: string, name: string | undefined, command: string, groupId?: string, remark?: string, autoEnter?: boolean) {
    const c = commands.value.find(x => x.id === id)
    if (c) {
      c.name = name || undefined
      c.command = command
      c.groupId = groupId
      if (remark !== undefined) c.remark = remark || undefined
      c.autoEnter = normalizeAutoEnter(autoEnter)
      save()
    }
  }

  function deleteCommand(id: string) {
    commands.value = commands.value.filter(c => c.id !== id)
    save()
  }

  // 拖拽排序：把命令移到 targetGroupId 里、beforeCmdId 之前（不传 = 该组末尾），
  // 并重排受影响的组（源组 + 目标组）的 sortOrder，让磁盘上的顺序和界面一致。
  function moveCommand(cmdId: string, targetGroupId?: string, beforeCmdId?: string) {
    const cmd = commands.value.find(c => c.id === cmdId)
    if (!cmd || cmdId === beforeCmdId) return
    const fromGroup = cmd.groupId || undefined
    const toGroup = targetGroupId || undefined
    const orderedTarget = commands.value
      .filter(c => c.id !== cmdId && (c.groupId || undefined) === toGroup)
      .sort((a, b) => a.sortOrder - b.sortOrder)
    const at = beforeCmdId ? orderedTarget.findIndex(c => c.id === beforeCmdId) : -1
    cmd.groupId = toGroup
    orderedTarget.splice(at < 0 ? orderedTarget.length : at, 0, cmd)
    orderedTarget.forEach((c, i) => { c.sortOrder = i })
    if (fromGroup !== toGroup) {
      commands.value
        .filter(c => (c.groupId || undefined) === fromGroup)
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .forEach((c, i) => { c.sortOrder = i })
    }
    save()
  }

  function getCommandsByGroup(groupId?: string): QuickCommand[] {
    return commands.value
      .filter(c => (c.groupId || undefined) === (groupId || undefined))
      .sort((a, b) => a.sortOrder - b.sortOrder)
  }

  return {
    groups, commands, loaded,
    load, save,
    addGroup, renameGroup, deleteGroup, duplicateGroup,
    addCommand, updateCommand, deleteCommand, moveCommand,
    getCommandsByGroup,
  }
})
