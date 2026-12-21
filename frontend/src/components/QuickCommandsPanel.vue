<template>
  <div class="quick-commands-panel">
    <!-- Toolbar: search + actions -->
    <div class="qc-toolbar">
      <el-input
        ref="searchInputRef"
        v-model="searchQuery"
        :placeholder="t('quickCommands.searchPlaceholder')"
        clearable
       
        class="qc-search-input"
        @keydown="onListKeydown"
      />
      <button class="qc-icon-btn" :title="t('quickCommands.addCommand')" @click.stop="addMenuRef?.toggle($event.currentTarget)">
        <Plus :size="'0.9375rem'" />
      </button>
      <Menu ref="addMenuRef" v-model:visible="addMenuVisible" align="end">
        <MenuItem iconic :icon="Plus" @click="onAddCommand()">{{ t('quickCommands.addCommand') }}</MenuItem>
        <MenuItem iconic :icon="BookmarkPlus" @click="onAddGroup">{{ t('quickCommands.addGroup') }}</MenuItem>
      </Menu>
    </div>

    <!-- Command list -->
    <div class="qc-list" :class="{ 'qc-buttons': isButtonMode }" ref="listRef" tabindex="0" @keydown="onListKeydown">
      <template v-for="group in store.groups" :key="group.id">
        <div
          class="qc-group-header"
          :class="{ 'drag-over': dragOverGroupId === group.id }"
          @click="toggleGroup(group.id)"
          @contextmenu.prevent="onGroupContextMenu($event, group)"
          @dragover.prevent="onGroupDragOver($event, group.id)"
          @dragleave="onGroupDragLeave(group.id)"
          @drop.prevent="onGroupDrop(group.id, $event)"
        >
          <span class="qc-group-arrow">
            <el-icon size="0.875rem" v-if="expandedGroups.has(group.id)"><ChevronDown /></el-icon>
            <el-icon size="0.875rem" v-else><ChevronRight /></el-icon>
          </span>
          <span class="qc-group-name">{{ group.name }}</span>

        </div>

        <template v-if="expandedGroups.has(group.id)">
          <div
            v-for="cmd in store.getCommandsByGroup(group.id).filter(matchesSearch)"
            :key="cmd.id"
            class="qc-item"
            :class="[{ active: selectedId === cmd.id, 'qc-chip': isButtonMode, indented: !isButtonMode }, dropClass(cmd)]"
            :title="isButtonMode ? cmd.command : undefined"
            draggable="true"
            @dragstart="onCommandDragStart($event, cmd)"
            @dragend="onCommandDragEnd"
            @dragover.prevent="onCommandDragOver($event, cmd)"
            @drop.prevent="onCommandDrop($event, cmd)"
            @click="onCommandClick(cmd)"
            @contextmenu.prevent="onCommandContextMenu($event, cmd)"
            @mouseenter="hoveredId = cmd.id"
            @mouseleave="hoveredId = null"
          >
            <template v-if="!isButtonMode">
            <div class="qc-item-content">
              <div v-if="cmd.name" class="qc-item-name">{{ cmd.name }}</div>
              <div class="qc-item-cmd" :class="{ 'qc-item-cmd-only': !cmd.name }">{{ cmd.command }}</div>
            </div>
            <div v-if="selectedId === cmd.id || hoveredId === cmd.id" class="qc-item-actions">
              <button class="btn btn-ghost btn-icon qc-action-btn run" @click.stop="runCommand(cmd)" :title="t('quickCommands.run')">
                <Play :size="'1rem'" />
              </button>
              <button class="btn btn-ghost btn-icon qc-action-btn paste" @click.stop="pasteCommand(cmd)" :title="t('common.paste')">
                <Clipboard :size="'1rem'" />
              </button>
              <button class="btn btn-ghost btn-icon qc-action-btn" @click.stop="copyCommand(cmd)" :title="t('common.copy')">
                <Copy :size="'1rem'" />
              </button>
            </div>
            </template>
            <span v-else class="qc-chip-label">{{ cmd.name || cmd.command }}</span>
          </div>
        </template>
      </template>

      <!-- Flat ungrouped commands (only when no real groups exist) -->
      <template v-if="store.groups.length === 0">
        <div
          v-for="cmd in store.getCommandsByGroup(undefined).filter(matchesSearch)"
          :key="cmd.id"
          class="qc-item"
          :class="[{ active: selectedId === cmd.id, 'qc-chip': isButtonMode }, dropClass(cmd)]"
          :title="isButtonMode ? cmd.command : undefined"
          draggable="true"
          @dragstart="onCommandDragStart($event, cmd)"
          @dragend="onCommandDragEnd"
          @dragover.prevent="onCommandDragOver($event, cmd)"
          @drop.prevent="onCommandDrop($event, cmd)"
          @click="onCommandClick(cmd)"
          @contextmenu.prevent="onCommandContextMenu($event, cmd)"
          @mouseenter="hoveredId = cmd.id"
          @mouseleave="hoveredId = null"
        >
          <template v-if="!isButtonMode">
          <div class="qc-item-content">
            <div v-if="cmd.name" class="qc-item-name">{{ cmd.name }}</div>
            <div class="qc-item-cmd" :class="{ 'qc-item-cmd-only': !cmd.name }">{{ cmd.command }}</div>
          </div>
          <div v-if="selectedId === cmd.id || hoveredId === cmd.id" class="qc-item-actions">
            <button class="btn btn-ghost btn-icon qc-action-btn run" @click.stop="runCommand(cmd)" :title="t('quickCommands.run')">
              <Play :size="'1rem'" />
            </button>
            <button class="btn btn-ghost btn-icon qc-action-btn paste" @click.stop="pasteCommand(cmd)" :title="t('common.paste')">
              <Clipboard :size="'1rem'" />
            </button>
            <button class="btn btn-ghost btn-icon qc-action-btn" @click.stop="copyCommand(cmd)" :title="t('common.copy')">
              <Copy :size="'1rem'" />
            </button>
          </div>
          </template>
          <span v-else class="qc-chip-label">{{ cmd.name || cmd.command }}</span>
        </div>
      </template>

      <!-- Virtual (No Group) group - only when real groups exist -->
      <template v-if="store.groups.length > 0 && store.getCommandsByGroup(undefined).filter(matchesSearch).length > 0">
        <div
          class="qc-group-header"
          :class="{ 'drag-over': dragOverGroupId === '__ungrouped__' }"
          @click="toggleGroup('__ungrouped__')"
          @dragover.prevent="onGroupDragOver($event, '__ungrouped__')"
          @dragleave="onGroupDragLeave('__ungrouped__')"
          @drop.prevent="onGroupDrop('__ungrouped__', $event)"
        >
          <span class="qc-group-arrow">
            <el-icon size="0.875rem" v-if="expandedGroups.has('__ungrouped__')"><ChevronDown /></el-icon>
            <el-icon size="0.875rem" v-else><ChevronRight /></el-icon>
          </span>
          <span class="qc-group-name">{{ t('quickCommands.noGroup') }}</span>
        </div>
        <template v-if="expandedGroups.has('__ungrouped__')">
          <div
            v-for="cmd in store.getCommandsByGroup(undefined).filter(matchesSearch)"
            :key="cmd.id"
            class="qc-item"
            :class="[{ active: selectedId === cmd.id, 'qc-chip': isButtonMode, indented: !isButtonMode }, dropClass(cmd)]"
            :title="isButtonMode ? cmd.command : undefined"
            draggable="true"
            @dragstart="onCommandDragStart($event, cmd)"
            @dragend="onCommandDragEnd"
            @dragover.prevent="onCommandDragOver($event, cmd)"
            @drop.prevent="onCommandDrop($event, cmd)"
            @click="onCommandClick(cmd)"
            @contextmenu.prevent="onCommandContextMenu($event, cmd)"
            @mouseenter="hoveredId = cmd.id"
            @mouseleave="hoveredId = null"
          >
            <template v-if="!isButtonMode">
            <div class="qc-item-content">
              <div v-if="cmd.name" class="qc-item-name">{{ cmd.name }}</div>
              <div class="qc-item-cmd" :class="{ 'qc-item-cmd-only': !cmd.name }">{{ cmd.command }}</div>
            </div>
            <div v-if="selectedId === cmd.id || hoveredId === cmd.id" class="qc-item-actions">
              <button class="btn btn-ghost btn-icon qc-action-btn run" @click.stop="runCommand(cmd)" :title="t('quickCommands.run')">
                <Play :size="'1rem'" />
              </button>
              <button class="btn btn-ghost btn-icon qc-action-btn paste" @click.stop="pasteCommand(cmd)" :title="t('common.paste')">
                <Clipboard :size="'1rem'" />
              </button>
              <button class="btn btn-ghost btn-icon qc-action-btn" @click.stop="copyCommand(cmd)" :title="t('common.copy')">
                <Copy :size="'1rem'" />
              </button>
            </div>
            </template>
            <span v-else class="qc-chip-label">{{ cmd.name || cmd.command }}</span>
          </div>
        </template>
      </template>

      <!-- Empty state -->
      <div v-if="store.commands.length === 0" class="qc-empty">
        {{ t('quickCommands.empty') }}
      </div>
    </div>

    <!-- Context menu (right-click on commands / groups) -->
    <Menu ref="ctxMenuRef" v-model:visible="ctxMenuVisible" v-slot="{ current }">
      <template v-if="current && (current as CtxPayload).kind === 'command'">
        <MenuItem iconic :icon="Play" @click="runCommand((current as CtxPayload).cmd); ctxMenuVisible = false">{{ t('quickCommands.run') }}</MenuItem>
        <MenuItem iconic :icon="Clipboard" @click="pasteCommand((current as CtxPayload).cmd); ctxMenuVisible = false">{{ t('common.paste') }}</MenuItem>
        <MenuItem iconic :icon="Copy" @click="copyCommand((current as CtxPayload).cmd); ctxMenuVisible = false">{{ t('common.copy') }}</MenuItem>
        <MenuDivider />
        <MenuItem iconic :icon="Pencil" @click="editCommand((current as CtxPayload).cmd)">{{ t('quickCommands.editCommand') }}</MenuItem>
        <MenuItem iconic :icon="Trash2" class="danger" @click="deleteCommand((current as CtxPayload).cmd)">{{ t('quickCommands.deleteCommand') }}</MenuItem>
      </template>

      <template v-else-if="current && (current as CtxPayload).kind === 'group'">
        <MenuItem iconic :icon="Plus" @click="addCommand((current as CtxPayload).group.id)">{{ t('quickCommands.addCommand') }}</MenuItem>
        <MenuItem iconic :icon="Pencil" @click="renameGroup((current as CtxPayload).group)">{{ t('quickCommands.renameGroup') }}</MenuItem>
        <MenuItem iconic :icon="Copy" @click="copyGroup((current as CtxPayload).group)">{{ t('quickCommands.copyGroup') }}</MenuItem>
        <MenuDivider />
        <MenuItem iconic :icon="Trash2" class="danger" @click="deleteGroupDialog((current as CtxPayload).group)">{{ t('quickCommands.deleteGroup') }}</MenuItem>
      </template>
    </Menu>

    <!-- Delete group dialog -->
    <el-dialog append-to-body
      v-model="deleteGroupDialogVisible"
      :title="t('quickCommands.deleteGroupTitle')"
      width="25rem"
      :close-on-click-modal="false"
    >
      <p>{{ t('quickCommands.deleteGroupDesc') }}</p>
      <div class="delete-group-actions">
        <el-button @click="doDeleteGroup(false)">{{ t('quickCommands.moveToUngrouped') }}</el-button>
        <el-button type="danger" @click="doDeleteGroup(true)">{{ t('quickCommands.deleteCommands') }}</el-button>
      </div>
    </el-dialog>

    <!-- Group name dialog (add + rename + duplicate) -->
    <el-dialog append-to-body
      v-model="groupNameDialogVisible"
      :title="copyingGroup ? t('quickCommands.copyGroup') : renamingGroup ? t('quickCommands.renameGroup') : t('quickCommands.addGroup')"
      width="22.5rem"
      :close-on-click-modal="false"
    >
      <el-input v-model="groupNameInput" :placeholder="t('quickCommands.groupName')" maxlength="30" @keyup.enter="doSaveGroupName" />
      <template #footer>
        <el-button @click="groupNameDialogVisible = false">{{ t('common.cancel') }}</el-button>
        <el-button type="primary" :disabled="!groupNameInput.trim()" @click="doSaveGroupName">
          {{ t('common.save') }}
        </el-button>
      </template>
    </el-dialog>

    <!-- Command edit dialog -->
    <QuickCommandEditDialog
      v-model="editDialogVisible"
      :editing-id="editingCmdId"
      :initial-name="editingCmdName"
      :initial-command="editingCmdCommand"
      :initial-group-id="editingCmdGroupId"
      :initial-remark="editingCmdRemark"
      :initial-auto-enter="editingCmdAutoEnter"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import {
  Plus, Play, Clipboard, Copy, BookmarkPlus, Pencil, Trash2,
  ChevronDown, ChevronRight
} from '@lucide/vue'
import {
  useQuickCommandStore, type QuickCommand, type QuickCommandGroup,
  expandedFromCollapsed, collapsedFromExpanded, expandCommandVariables
} from '../stores/quickCommandStore'
import { useLocalStateStore } from '../stores/localStateStore'
import { matchesSearchText } from '../utils/pinyinSearch'
import { useTabStore } from '../stores/tabStore'
import { usePanelStore } from '../stores/panelStore'
import { queuedSessionWrite } from '../services/sessionWriter'
import { useI18n } from '../i18n'
import { msg } from '../services/message'
import { focusActivePanelTerminal } from '../composables/useFocusTerminal'
import { writeClipboard } from '../composables/useClipboardWrite'
import QuickCommandEditDialog from './QuickCommandEditDialog.vue'
import Menu from './Menu.vue'
import MenuItem from './MenuItem.vue'
import MenuDivider from './MenuDivider.vue'

import { useSettingsStore } from '../stores/settingsStore'

const { t } = useI18n()
const settingsStore = useSettingsStore()

const isButtonMode = computed(() => settingsStore.settings.quickCommandsDisplayMode === 'buttons')
const store = useQuickCommandStore()
const localState = useLocalStateStore()
const tabStore = useTabStore()
const panelStore = usePanelStore()

const selectedId = ref<string | null>(null)
const focusedId = ref<string | null>(null)
const listRef = ref<HTMLDivElement | null>(null)
const hoveredId = ref<string | null>(null)
const searchQuery = ref('')
const searchInputRef = ref<any>(null)
const expandedGroups = ref<Set<string>>(new Set())

function focusSearch() {
  const input = searchInputRef.value?.$el?.querySelector('input')
  if (input instanceof HTMLInputElement) {
    input.focus()
    input.select()
  }
}

defineExpose({ focusSearch })

const dragOverGroupId = ref<string | null>(null)
// 行内拖拽的落点：某条命令的前面 / 后面（画插入指示线用）。
const dropTarget = ref<{ id: string; position: 'before' | 'after' } | null>(null)

// All expandable ids: group ids plus the "__ungrouped__" sentinel.
function allExpandableIds(): string[] {
  return [...store.groups.map(g => g.id), '__ungrouped__']
}

// Persist only collapsed ids (like the connections sidebar) so new or
// renamed groups stay expanded by default.
function persistCollapsedGroups() {
  localState.update({
    collapsedQuickCommandGroupIds: collapsedFromExpanded(allExpandableIds(), expandedGroups.value)
  })
}

const ctxMenuVisible = ref(false)
const ctxMenuRef = ref<InstanceType<typeof Menu> | null>(null)
// Right-click context menu payload (command or group), exposed via Menu slot `current`.
type CtxPayload =
  | { kind: 'command'; cmd: QuickCommand }
  | { kind: 'group'; group: QuickCommandGroup }

const deleteGroupDialogVisible = ref(false)
const deletingGroup = ref<QuickCommandGroup | null>(null)

const groupNameDialogVisible = ref(false)
const groupNameInput = ref('')
const renamingGroup = ref<QuickCommandGroup | null>(null)
// 复制分组：非空表示「把该组连同命令复制成新组」，对话框里填新组名。
const copyingGroup = ref<QuickCommandGroup | null>(null)

const editDialogVisible = ref(false)
const editingCmdId = ref<string | undefined>(undefined)
const editingCmdName = ref<string | undefined>(undefined)
const editingCmdCommand = ref('')
const editingCmdGroupId = ref<string | undefined>(undefined)
const editingCmdRemark = ref<string | undefined>(undefined)
const editingCmdAutoEnter = ref(true)

onMounted(async () => {
  await store.load()
  await localState.init()
  expandedGroups.value = expandedFromCollapsed(
    allExpandableIds(),
    localState.state.collapsedQuickCommandGroupIds ?? []
  )
})


function toggleGroup(id: string) {
  if (expandedGroups.value.has(id)) expandedGroups.value.delete(id)
  else expandedGroups.value.add(id)
  persistCollapsedGroups()
}

function matchesSearch(cmd: QuickCommand): boolean {
  const q = searchQuery.value.trim()
  if (!q) return true
  return matchesSearchText(cmd.name || '', q) || matchesSearchText(cmd.command, q)
}

function getAllVisibleIds(): string[] {
  const ids: string[] = []
  for (const g of store.groups) {
    if (expandedGroups.value.has(g.id)) {
      for (const c of store.getCommandsByGroup(g.id).filter(matchesSearch)) {
        ids.push(c.id)
      }
    }
  }
  // ungrouped
  if (store.groups.length > 0) {
    if (expandedGroups.value.has('__ungrouped__')) {
      for (const c of store.getCommandsByGroup(undefined).filter(matchesSearch)) {
        ids.push(c.id)
      }
    }
  } else {
    for (const c of store.getCommandsByGroup(undefined).filter(matchesSearch)) {
      ids.push(c.id)
    }
  }
  return ids
}

function onListKeydown(e: KeyboardEvent) {
  const ids = getAllVisibleIds()
  if (ids.length === 0) return
  const idx = ids.indexOf(focusedId.value || '')

  if (e.key === 'ArrowDown') {
    e.preventDefault()
    const nextIdx = idx >= 0 && idx < ids.length - 1 ? idx + 1 : 0
    focusedId.value = ids[nextIdx]
    selectedId.value = ids[nextIdx]
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    const prevIdx = idx > 0 ? idx - 1 : ids.length - 1
    focusedId.value = ids[prevIdx]
    selectedId.value = ids[prevIdx]
  } else if (e.key === 'Enter') {
    e.preventDefault()
    if (focusedId.value) {
      const cmd = store.commands.find(c => c.id === focusedId.value)
      if (cmd) runCommand(cmd)
    }
  } else if (e.key === 'Delete') {
    e.preventDefault()
    if (focusedId.value) {
      const cmd = store.commands.find(c => c.id === focusedId.value)
      if (cmd) deleteCommand(cmd)
    }
  }
}

function selectCommand(id: string) {
  selectedId.value = id
  focusedId.value = id
}

// 单击命令即执行；autoEnter=false 的命令只上屏（不补回车），由用户自己回车。
// 之前是「双击执行」，改成单击后习惯性双击会连跑两次，这里把同一命令 400ms 内的
// 第二次点击吞掉，避免 rm/systemctl 之类的命令被误执行两遍。
const lastClickRunAt = new Map<string, number>()
const CLICK_RUN_DEBOUNCE_MS = 400

function onCommandClick(cmd: QuickCommand) {
  const now = Date.now()
  const prev = lastClickRunAt.get(cmd.id) ?? 0
  if (now - prev < CLICK_RUN_DEBOUNCE_MS) return
  lastClickRunAt.set(cmd.id, now)
  selectCommand(cmd.id)
  if (cmd.autoEnter === false) pasteCommand(cmd)
  else runCommand(cmd)
}

function getTargetSessionIds(): string[] {
  const activeTabId = tabStore.activeTabId
  if (!activeTabId) return []
  const tab = tabStore.tabs.find(t => t.id === activeTabId)
  if (!tab) return []

  // Broadcast mode: send to broadcasting SSH/local panels in the workspace
  if (tab.type === 'workspace' && tabStore.isBroadcasting(tab.id)) {
    const ids: string[] = []
    for (const pid of tabStore.getBroadcastPanelIdsInWorkspace(tab.id)) {
      const p = panelStore.getPanel(pid)
      if (p?.sessionId && (p.type === 'ssh' || p.type === 'local' || p.type === 'wsl')) {
        ids.push(p.sessionId)
      }
    }
    return ids
  }

  // Normal mode: send to active panel only
  const activePanelId = tab.type === 'workspace' ? tab.activePanelId : (tab.type === 'terminal' ? tab.panelId : null)
  if (!activePanelId) return []
  const panel = panelStore.getPanel(activePanelId)
  if (!panel?.sessionId) return []
  return [panel.sessionId]
}

// ${group} → 命令所属分组的名称（未分组时为空串），执行/上屏/复制都先展开。
function resolveCommandText(cmd: QuickCommand): string {
  const groupName = cmd.groupId
    ? store.groups.find(g => g.id === cmd.groupId)?.name
    : undefined
  return expandCommandVariables(cmd.command, groupName)
}

async function sendCommand(cmd: QuickCommand, mode: 'run' | 'paste') {
  const sids = getTargetSessionIds()
  if (sids.length === 0) return

  const command = resolveCommandText(cmd)
  for (const sid of sids) {
    if (mode === 'paste') {
      queuedSessionWrite(sid, command)
      continue
    }
    const text = command.replace(/\r\n?/g, '\n')
    const lines = text.split('\n').filter(l => l.length > 0)
    for (let i = 0; i < lines.length; i++) {
      queuedSessionWrite(sid, lines[i] + '\r')
      if (i < lines.length - 1) await new Promise(r => setTimeout(r, 100))
    }
  }
  // Return focus to the terminal so the user can press Enter/edit without
  // an extra mouse click (issue #285). In broadcast mode, focus the active
  // panel — the one the user is looking at.
  focusActivePanelTerminal()
}

function runCommand(cmd: QuickCommand) { sendCommand(cmd, 'run') }
function pasteCommand(cmd: QuickCommand) { sendCommand(cmd, 'paste') }

async function copyCommand(cmd: QuickCommand) {
  if (await writeClipboard(resolveCommandText(cmd))) msg.success(t('quickCommands.copied'))
  else msg.error(t('quickCommands.copyFailed'))
}

function onCommandContextMenu(e: MouseEvent, cmd: QuickCommand) {
  e.stopPropagation()
  selectCommand(cmd.id)
  ctxMenuRef.value?.openAt(e.clientX, e.clientY, { kind: 'command', cmd })
}
function onGroupContextMenu(e: MouseEvent, group: QuickCommandGroup) {
  e.stopPropagation()
  ctxMenuRef.value?.openAt(e.clientX, e.clientY, { kind: 'group', group })
}

function editCommand(cmd: QuickCommand) {
  editingCmdId.value = cmd.id
  editingCmdName.value = cmd.name
  editingCmdCommand.value = cmd.command
  editingCmdGroupId.value = cmd.groupId
  editingCmdRemark.value = cmd.remark
  editingCmdAutoEnter.value = cmd.autoEnter !== false
  editDialogVisible.value = true
  ctxMenuVisible.value = false
}

function deleteCommand(cmd: QuickCommand) {
  store.deleteCommand(cmd.id)
  if (selectedId.value === cmd.id) selectedId.value = null
  if (focusedId.value === cmd.id) focusedId.value = null
  ctxMenuVisible.value = false
}

function addCommand(groupId?: string) {
  editingCmdId.value = undefined
  editingCmdName.value = undefined
  editingCmdCommand.value = ''
  editingCmdGroupId.value = groupId
  editingCmdRemark.value = undefined
  editingCmdAutoEnter.value = true
  editDialogVisible.value = true
  ctxMenuVisible.value = false
}

function addGroup() {
  renamingGroup.value = null
  copyingGroup.value = null
  groupNameInput.value = ''
  groupNameDialogVisible.value = true
}

const addMenuRef = ref<InstanceType<typeof Menu> | null>(null)
const addMenuVisible = ref(false)
function onAddCommand() {
  addMenuVisible.value = false
  addCommand()
}
function onAddGroup() {
  addMenuVisible.value = false
  addGroup()
}

function renameGroup(group: QuickCommandGroup) {
  renamingGroup.value = group
  copyingGroup.value = null
  groupNameInput.value = group.name
  groupNameDialogVisible.value = true
  ctxMenuVisible.value = false
}

// 复制分组：先让用户确认新组名（预填「xxx 副本」），确认后连命令一起复制。
function copyGroup(group: QuickCommandGroup) {
  renamingGroup.value = null
  copyingGroup.value = group
  groupNameInput.value = t('quickCommands.copyGroupDefault', { name: group.name })
  groupNameDialogVisible.value = true
  ctxMenuVisible.value = false
}

function doSaveGroupName() {
  const name = groupNameInput.value.trim()
  if (!name) return
  if (copyingGroup.value) {
    const g = store.duplicateGroup(copyingGroup.value.id, name)
    if (g) {
      expandedGroups.value.add(g.id)
      persistCollapsedGroups()
    }
  } else if (renamingGroup.value) {
    store.renameGroup(renamingGroup.value.id, name)
  } else {
    const g = store.addGroup(name)
    expandedGroups.value.add(g.id)
  }
  copyingGroup.value = null
  renamingGroup.value = null
  groupNameDialogVisible.value = false
}

function deleteGroupDialog(group: QuickCommandGroup) {
  deletingGroup.value = group
  deleteGroupDialogVisible.value = true
  ctxMenuVisible.value = false
}

function doDeleteGroup(deleteCommands: boolean) {
  if (deletingGroup.value) store.deleteGroup(deletingGroup.value.id, deleteCommands)
  deleteGroupDialogVisible.value = false
  deletingGroup.value = null
}

// Drag and drop: 组内排序 + 跨组搬移（落在组标题上 = 追加到该组末尾）
function onCommandDragStart(e: DragEvent, cmd: QuickCommand) {
  if (!e.dataTransfer) return
  e.dataTransfer.setData('application/qc-id', cmd.id)
  e.dataTransfer.effectAllowed = 'move'
}

function onCommandDragEnd() {
  dropTarget.value = null
  dragOverGroupId.value = null
}

// 行内拖拽：落在行的前半 = 插到该行之前，后半 = 插到之后。
// 列表模式按上下半判定（与连接列表一致），按钮模式 chip 横向排列，按左右半判定。
function onCommandDragOver(e: DragEvent, cmd: QuickCommand) {
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
  const el = e.currentTarget as HTMLElement
  const rect = el.getBoundingClientRect()
  const inFirstHalf = isButtonMode.value
    ? e.clientX < rect.left + rect.width / 2
    : e.clientY < rect.top + rect.height / 2
  dropTarget.value = { id: cmd.id, position: inFirstHalf ? 'before' : 'after' }
  dragOverGroupId.value = null
}

function dropClass(cmd: QuickCommand): string | undefined {
  const target = dropTarget.value
  if (!target || target.id !== cmd.id) return undefined
  return target.position === 'before' ? 'drop-before' : 'drop-after'
}

function onCommandDrop(e: DragEvent, cmd: QuickCommand) {
  e.preventDefault()
  const position = dropTarget.value?.id === cmd.id ? dropTarget.value.position : 'after'
  dropTarget.value = null
  dragOverGroupId.value = null
  const cmdId = e.dataTransfer?.getData('application/qc-id')
  if (!cmdId || cmdId === cmd.id) return
  // 落点行所属分组即目标分组：跨组拖拽顺带改分组，位置按用户看到的落点算。
  // 先排除被拖的命令再定位锚点，避免同组内移动时下标错位。
  const siblings = store.getCommandsByGroup(cmd.groupId).filter(c => c.id !== cmdId)
  const idx = siblings.findIndex(c => c.id === cmd.id)
  const beforeId = position === 'before' ? cmd.id : siblings[idx + 1]?.id
  store.moveCommand(cmdId, cmd.groupId, beforeId)
}

function onGroupDragOver(e: DragEvent, groupId: string) {
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
  dragOverGroupId.value = groupId
  dropTarget.value = null
}

function onGroupDragLeave(groupId: string) {
  if (dragOverGroupId.value === groupId) {
    dragOverGroupId.value = null
  }
}

function onGroupDrop(groupId: string, e: DragEvent) {
  e.preventDefault()
  dragOverGroupId.value = null
  dropTarget.value = null
  const cmdId = e.dataTransfer?.getData('application/qc-id')
  if (!cmdId) return
  const targetGroupId = groupId === '__ungrouped__' ? undefined : groupId
  store.moveCommand(cmdId, targetGroupId)
  // 拖进折叠的分组时展开它，否则命令搬走后在界面上「消失」了。
  if (targetGroupId && !expandedGroups.value.has(targetGroupId)) {
    expandedGroups.value.add(targetGroupId)
    persistCollapsedGroups()
  }
}

// Search: expand all groups and auto-select first match
watch(searchQuery, (q) => {
  if (q.trim()) {
    store.groups.forEach(g => expandedGroups.value.add(g.id))
    expandedGroups.value.add('__ungrouped__')
  }
  const ids = getAllVisibleIds()
  if (ids.length > 0) {
    focusedId.value = ids[0]
    selectedId.value = ids[0]
  } else {
    focusedId.value = null
    selectedId.value = null
  }
})
</script>

<style scoped>
.quick-commands-panel {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}

.qc-toolbar {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.375rem;
  flex-shrink: 0;
}

.qc-search-input {
  flex: 1;
  min-width: 0;
}

.qc-icon-btn {
  width: 1.625rem;
  height: 1.625rem;
  display: flex;
  align-items: center;
  justify-content: center;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-muted);
  flex-shrink: 0;
}

.qc-icon-btn:hover {
  color: var(--text-primary);
  background: var(--bg-hover);
}

.qc-list {
  flex: 1;
  overflow-y: auto;
  padding: 0 0.5rem 0.5rem;
}

.qc-group-header {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.375rem;
  user-select: none;
  border-radius: var(--radius-sm);
  transition: background 0.12s ease;
  font-family: var(--font-ui);
  font-size: 0.75rem;
  color: var(--text-secondary);
}

.qc-group-header:hover {
  background: var(--bg-hover);
}

.qc-group-header.drag-over {
  background: var(--accent-subtle);
  box-shadow: inset 0 0 0 1px var(--accent);
}

.qc-group-arrow {
  display: inline-flex;
  align-items: center;
  width: 1rem;
  color: var(--text-disabled);
}

.qc-group-name {
  font-weight: 600;
  flex: 1;
}


.qc-item {
  display: flex;
  align-items: center;
  gap: 0.625rem;
  padding: 0.375rem 0.375rem;
  min-height: 2.25rem;
  border-radius: var(--radius-sm);
  transition: all 0.12s ease;
  margin-bottom: 0.125rem;
  user-select: none;
}

.qc-item.indented {
  padding-left: 1.625rem;
}

.qc-item:hover {
  background: var(--bg-hover);
}

.qc-item.active {
  background: var(--accent-subtle);
  box-shadow: inset 0 0 0 1px var(--accent);
}

.qc-item.active .qc-item-name {
  color: var(--accent);
}

/* 拖拽排序落点：列表模式画在落点行的上/下边缘，按钮模式 chip 横向排列，
   落点线改画在左/右边缘。用 inset 阴影画线，不挤动布局。 */
.qc-item.drop-before {
  box-shadow: inset 0 2px 0 0 var(--accent);
}

.qc-item.drop-after {
  box-shadow: inset 0 -2px 0 0 var(--accent);
}

.qc-item.qc-chip.drop-before {
  box-shadow: inset 2px 0 0 0 var(--accent);
}

.qc-item.qc-chip.drop-after {
  box-shadow: inset -2px 0 0 0 var(--accent);
}

.qc-item-content {
  flex: 1;
  min-width: 0;
  line-height: 1.4;
}

.qc-item-name {
  font-size: 0.75rem;
  color: var(--text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.qc-item-cmd {
  font-size: 0.75rem;
  color: var(--text-secondary);
  font-family: var(--font-mono, 'Consolas', 'Courier New', monospace);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.qc-item-cmd-only {
  font-size: 0.75rem;
}

.qc-item-actions {
  display: flex;
  gap: 0.125rem;
  flex-shrink: 0;
}

.qc-action-btn {
  width: 1.875rem;
  height: 1.875rem;
}

.qc-empty {
  padding: 1.5rem 0.75rem;
  text-align: center;
  color: var(--text-muted);
  font-size: 0.75rem;
}

.delete-group-actions {
  display: flex;
  gap: 0.5rem;
  margin-top: 0.75rem;
}

/* ── Buttons display style (panel more menu): name-only chips tiled
   horizontally, command text as tooltip ── */
.qc-list.qc-buttons {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  align-content: flex-start;
  justify-content: flex-start;
  gap: 0.25rem;
  padding: 0.25rem 0.5rem 0.5rem;
}

.qc-list.qc-buttons .qc-group-header {
  flex-basis: 100%;
  /* Group headers keep their list-mode height: the wrap container's row
     gap must not add extra headroom above/below them. */
  margin: 0;
  padding-top: 0.375rem;
  padding-bottom: 0.125rem;
}

.qc-list.qc-buttons .qc-item.qc-chip {
  display: inline-flex;
  align-items: center;
  width: auto;
  max-width: 12rem;
  margin: 0;
  padding: 0.125rem 0.5rem;
  cursor: pointer;
}

.qc-chip-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--font-ui);
  font-size: 0.75rem;
}
</style>
