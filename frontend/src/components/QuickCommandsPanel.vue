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

    <!-- Group tabs (buttons style, grouped commands, no active search) -->
    <div v-if="showAsTabs" class="qc-tabs" role="tablist">
      <div
        v-for="group in store.groups"
        :key="group.id"
        class="qc-tab"
        role="tab"
        :aria-selected="effectiveTabId === group.id"
        :class="{ active: effectiveTabId === group.id, 'drag-over': dragOverGroupId === group.id }"
        @click="selectTab(group.id)"
        @contextmenu.prevent="onGroupContextMenu($event, group)"
        @dragover="onGroupHeaderDragOver($event, group.id)"
        @dragleave="onGroupHeaderDragLeave($event, group.id)"
        @drop="onGroupHeaderDrop($event, group.id)"
      >{{ group.name }}</div>
      <div
        v-if="hasUngroupedCommands"
        class="qc-tab"
        role="tab"
        :aria-selected="effectiveTabId === '__ungrouped__'"
        :class="{ active: effectiveTabId === '__ungrouped__', 'drag-over': dragOverGroupId === '__ungrouped__' }"
        @click="selectTab('__ungrouped__')"
        @dragover="onGroupHeaderDragOver($event, '__ungrouped__')"
        @dragleave="onGroupHeaderDragLeave($event, '__ungrouped__')"
        @drop="onGroupHeaderDrop($event, '__ungrouped__')"
      >{{ t('quickCommands.noGroup') }}</div>
    </div>

    <!-- Command list -->
    <div class="qc-list" :class="{ 'qc-buttons': isButtonMode }" ref="listRef" tabindex="0" @keydown="onListKeydown">
      <template v-for="group in store.groups" :key="group.id">
        <div
          v-if="!showAsTabs"
          class="qc-group-header"
          :class="[groupDropClasses(group.id), { 'drag-over': dragOverGroupId === group.id }]"
          :draggable="!isButtonMode"
          @dragstart.stop="onGroupDragStart($event, group)"
          @dragend="onDragEnd"
          @click="onGroupHeaderClick(group.id)"
          @contextmenu.prevent="onGroupContextMenu($event, group)"
          @dragover="onGroupHeaderDragOver($event, group.id)"
          @dragleave="onGroupHeaderDragLeave($event, group.id)"
          @drop="onGroupHeaderDrop($event, group.id)"
        >
          <span class="qc-group-arrow">
            <el-icon size="0.875rem" v-if="expandedGroups.has(group.id)"><ChevronDown /></el-icon>
            <el-icon size="0.875rem" v-else><ChevronRight /></el-icon>
          </span>
          <span class="qc-group-name">{{ group.name }}</span>

        </div>

        <template v-if="showAsTabs ? effectiveTabId === group.id : expandedGroups.has(group.id)">
          <div
            v-for="cmd in store.getCommandsByGroup(group.id).filter(matchesSearch)"
            :key="cmd.id"
            class="qc-item"
            :class="[{ active: selectedId === cmd.id, 'qc-chip': isButtonMode, indented: !isButtonMode }, commandDropClasses(cmd.id)]"
            :title="isButtonMode ? displayCommand(cmd) : undefined"
            draggable="true"
            @dragstart="onCommandDragStart($event, cmd)"
            @dragend="onDragEnd"
            @dragover="onCommandDragOver($event, cmd)"
            @dragleave="onCommandDragLeave($event, cmd.id)"
            @drop="onCommandDrop($event, cmd)"
            @click="onCommandClick(cmd)"
            @contextmenu.prevent="onCommandContextMenu($event, cmd)"
            @mouseenter="hoveredId = cmd.id"
            @mouseleave="hoveredId = null"
          >
            <template v-if="!isButtonMode">
            <div class="qc-item-content">
              <div v-if="cmd.name" class="qc-item-name">{{ cmd.name }}</div>
              <div class="qc-item-cmd" :class="{ 'qc-item-cmd-only': !cmd.name }">{{ displayCommand(cmd) }}</div>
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
            <span v-else class="qc-chip-label">{{ cmd.name || displayCommand(cmd) }}</span>
          </div>
        </template>
      </template>

      <!-- Flat ungrouped commands (only when no real groups exist) -->
      <template v-if="store.groups.length === 0">
        <div
          v-for="cmd in store.getCommandsByGroup(undefined).filter(matchesSearch)"
          :key="cmd.id"
          class="qc-item"
          :class="[{ active: selectedId === cmd.id, 'qc-chip': isButtonMode }, commandDropClasses(cmd.id)]"
          :title="isButtonMode ? displayCommand(cmd) : undefined"
          draggable="true"
          @dragstart="onCommandDragStart($event, cmd)"
          @dragend="onDragEnd"
          @dragover="onCommandDragOver($event, cmd)"
          @dragleave="onCommandDragLeave($event, cmd.id)"
          @drop="onCommandDrop($event, cmd)"
          @click="onCommandClick(cmd)"
          @contextmenu.prevent="onCommandContextMenu($event, cmd)"
          @mouseenter="hoveredId = cmd.id"
          @mouseleave="hoveredId = null"
        >
          <template v-if="!isButtonMode">
          <div class="qc-item-content">
            <div v-if="cmd.name" class="qc-item-name">{{ cmd.name }}</div>
            <div class="qc-item-cmd" :class="{ 'qc-item-cmd-only': !cmd.name }">{{ displayCommand(cmd) }}</div>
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
          <span v-else class="qc-chip-label">{{ cmd.name || displayCommand(cmd) }}</span>
        </div>
      </template>

      <!-- Virtual (No Group) group - only when real groups exist -->
      <template v-if="store.groups.length > 0 && store.getCommandsByGroup(undefined).filter(matchesSearch).length > 0">
        <div
          v-if="!showAsTabs"
          class="qc-group-header"
          :class="[{ 'drag-over': dragOverGroupId === '__ungrouped__' }]"
          @click="onGroupHeaderClick('__ungrouped__')"
          @dragover="onGroupHeaderDragOver($event, '__ungrouped__')"
          @dragleave="onGroupHeaderDragLeave($event, '__ungrouped__')"
          @drop="onGroupHeaderDrop($event, '__ungrouped__')"
        >
          <span class="qc-group-arrow">
            <el-icon size="0.875rem" v-if="expandedGroups.has('__ungrouped__')"><ChevronDown /></el-icon>
            <el-icon size="0.875rem" v-else><ChevronRight /></el-icon>
          </span>
          <span class="qc-group-name">{{ t('quickCommands.noGroup') }}</span>
        </div>
        <template v-if="showAsTabs ? effectiveTabId === '__ungrouped__' : expandedGroups.has('__ungrouped__')">
          <div
            v-for="cmd in store.getCommandsByGroup(undefined).filter(matchesSearch)"
            :key="cmd.id"
            class="qc-item"
            :class="[{ active: selectedId === cmd.id, 'qc-chip': isButtonMode, indented: !isButtonMode }, commandDropClasses(cmd.id)]"
            :title="isButtonMode ? displayCommand(cmd) : undefined"
            draggable="true"
            @dragstart="onCommandDragStart($event, cmd)"
            @dragend="onDragEnd"
            @dragover="onCommandDragOver($event, cmd)"
            @dragleave="onCommandDragLeave($event, cmd.id)"
            @drop="onCommandDrop($event, cmd)"
            @click="onCommandClick(cmd)"
            @contextmenu.prevent="onCommandContextMenu($event, cmd)"
            @mouseenter="hoveredId = cmd.id"
            @mouseleave="hoveredId = null"
          >
            <template v-if="!isButtonMode">
            <div class="qc-item-content">
              <div v-if="cmd.name" class="qc-item-name">{{ cmd.name }}</div>
              <div class="qc-item-cmd" :class="{ 'qc-item-cmd-only': !cmd.name }">{{ displayCommand(cmd) }}</div>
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
            <span v-else class="qc-chip-label">{{ cmd.name || displayCommand(cmd) }}</span>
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
      :initial-cursor-pos="editingCmdCursorPos"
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
import { buildPastePayload, formatCommandWithCursor } from '../utils/quickCommandCursor'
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
// Drag-and-drop state for reordering groups and commands. The dragged id is
// tracked in component state because dataTransfer payloads are unreadable
// during dragover.
type DropPosition = 'before' | 'after'
const draggingCommandId = ref<string | null>(null)
const draggingGroupId = ref<string | null>(null)
const groupDropIndicator = ref<{ id: string; position: DropPosition } | null>(null)
const commandDropIndicator = ref<{ id: string; position: DropPosition } | null>(null)
const isSearchActive = computed(() => searchQuery.value.trim().length > 0)

// 按钮样式下分组标题改为 Tab：同一时间只展示当前选中分组的按钮。
const activeTabId = ref<string | null>(null)
const hasUngroupedCommands = computed(() => store.getCommandsByGroup(undefined).length > 0)
const showAsTabs = computed(() =>
  isButtonMode.value && !isSearchActive.value && store.groups.length > 0
)
const availableTabIds = computed<string[]>(() => {
  const ids = store.groups.map(g => g.id)
  if (hasUngroupedCommands.value) ids.push('__ungrouped__')
  return ids
})
watch(availableTabIds, (ids) => {
  if (!activeTabId.value || !ids.includes(activeTabId.value)) {
    activeTabId.value = ids[0] ?? null
  }
}, { immediate: true })
const effectiveTabId = computed(() =>
  activeTabId.value && availableTabIds.value.includes(activeTabId.value)
    ? activeTabId.value
    : availableTabIds.value[0] ?? null
)
function selectTab(id: string) {
  activeTabId.value = id
}
function onGroupHeaderClick(id: string) {
  if (isButtonMode.value) {
    activeTabId.value = id
    return
  }
  toggleGroup(id)
}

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
const editingCmdCursorPos = ref<number | undefined>(undefined)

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

// Display-only command text with the cursor marker rendered at its landing
// spot; stored/copied/sent commands stay clean.
function displayCommand(cmd: QuickCommand): string {
  return formatCommandWithCursor(cmd.command, cmd.cursorPos)
}

function matchesSearch(cmd: QuickCommand): boolean {
  const q = searchQuery.value.trim()
  if (!q) return true
  return matchesSearchText(cmd.name || '', q) || matchesSearchText(cmd.command, q)
}

function getAllVisibleIds(): string[] {
  const ids: string[] = []
  if (showAsTabs.value) {
    const tabId = effectiveTabId.value
    if (!tabId) return ids
    const groupId = tabId === '__ungrouped__' ? undefined : tabId
    for (const c of store.getCommandsByGroup(groupId).filter(matchesSearch)) {
      ids.push(c.id)
    }
    return ids
  }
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
function resolveCommandGroupName(cmd: QuickCommand): string | undefined {
  return cmd.groupId
    ? store.groups.find(g => g.id === cmd.groupId)?.name
    : undefined
}

function resolveCommandText(cmd: QuickCommand): string {
  return expandCommandVariables(cmd.command, resolveCommandGroupName(cmd))
}

// ${group} 展开会改变光标前的字符数，按相同方式折算 cursorPos，保证落点不错位。
function resolveCursorPos(cmd: QuickCommand): number | undefined {
  if (cmd.cursorPos === undefined) return undefined
  const groupName = resolveCommandGroupName(cmd)
  const prefix = Array.from(cmd.command).slice(0, cmd.cursorPos).join('')
  return Array.from(expandCommandVariables(prefix, groupName)).length
}

async function sendCommand(cmd: QuickCommand, mode: 'run' | 'paste') {
  const sids = getTargetSessionIds()
  if (sids.length === 0) return

  const command = resolveCommandText(cmd)
  for (const sid of sids) {
    // A command with a cursor landing spot always pastes without executing,
    // even from the run action: the user still has to fill the blank.
    if (mode === 'paste' || cmd.cursorPos !== undefined) {
      queuedSessionWrite(sid, buildPastePayload(command, resolveCursorPos(cmd)))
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
  editingCmdCursorPos.value = cmd.cursorPos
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
  editingCmdCursorPos.value = undefined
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

// Drag and drop
function clearDragState() {
  draggingCommandId.value = null
  draggingGroupId.value = null
  dragOverGroupId.value = null
  groupDropIndicator.value = null
  commandDropIndicator.value = null
}

function onDragEnd() {
  clearDragState()
}

function groupDropClasses(groupId: string) {
  const ind = groupDropIndicator.value
  if (!ind || ind.id !== groupId) return {}
  return { 'drop-before': ind.position === 'before', 'drop-after': ind.position === 'after' }
}

function commandDropClasses(cmdId: string) {
  const ind = commandDropIndicator.value
  if (!ind || ind.id !== cmdId) return {}
  return { 'drop-before': ind.position === 'before', 'drop-after': ind.position === 'after' }
}

function dropPosition(e: DragEvent, el: HTMLElement): DropPosition {
  const rect = el.getBoundingClientRect()
  // Chips wrap horizontally in button mode, so the split axis follows X.
  if (isButtonMode.value) {
    return e.clientX < rect.left + rect.width / 2 ? 'before' : 'after'
  }
  return e.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
}

function onCommandDragStart(e: DragEvent, cmd: QuickCommand) {
  if (!e.dataTransfer) return
  draggingCommandId.value = cmd.id
  e.dataTransfer.setData('application/qc-id', cmd.id)
  e.dataTransfer.effectAllowed = 'move'
}

function onGroupDragStart(e: DragEvent, group: QuickCommandGroup) {
  if (!e.dataTransfer) return
  draggingGroupId.value = group.id
  e.dataTransfer.setData('application/qc-group-id', group.id)
  e.dataTransfer.effectAllowed = 'move'
}

function onGroupHeaderDragOver(e: DragEvent, groupId: string) {
  if (draggingGroupId.value) {
    // Groups reorder among real groups only; the virtual ungrouped header and
    // the dragged group itself are not drop targets.
    if (groupId === '__ungrouped__' || groupId === draggingGroupId.value || isSearchActive.value) {
      groupDropIndicator.value = null
      return
    }
    e.preventDefault()
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
    dragOverGroupId.value = null
    groupDropIndicator.value = { id: groupId, position: dropPosition(e, e.currentTarget as HTMLElement) }
    return
  }
  if (draggingCommandId.value) {
    e.preventDefault()
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
    groupDropIndicator.value = null
    dragOverGroupId.value = groupId
  }
}

function onGroupHeaderDragLeave(e: DragEvent, groupId: string) {
  const related = e.relatedTarget as Node | null
  if (related && (e.currentTarget as HTMLElement).contains(related)) return
  if (dragOverGroupId.value === groupId) dragOverGroupId.value = null
  if (groupDropIndicator.value?.id === groupId) groupDropIndicator.value = null
}

function onGroupHeaderDrop(e: DragEvent, groupId: string) {
  if (draggingGroupId.value) {
    e.preventDefault()
    const srcId = draggingGroupId.value
    const position = groupDropIndicator.value?.id === groupId
      ? groupDropIndicator.value.position
      : dropPosition(e, e.currentTarget as HTMLElement)
    clearDragState()
    if (groupId === '__ungrouped__' || groupId === srcId || isSearchActive.value) return
    const rest = store.groups.filter(g => g.id !== srcId)
    const idx = rest.findIndex(g => g.id === groupId)
    if (idx < 0) return
    const beforeId = position === 'before' ? groupId : rest[idx + 1]?.id
    store.moveGroup(srcId, beforeId)
    return
  }
  if (draggingCommandId.value) {
    e.preventDefault()
    const cmdId = draggingCommandId.value
    clearDragState()
    const targetGroupId = groupId === '__ungrouped__' ? undefined : groupId
    store.moveCommand(cmdId, targetGroupId)
    // 拖进折叠的分组时展开它，否则命令搬走后在界面上「消失」了。
    if (targetGroupId && !expandedGroups.value.has(targetGroupId)) {
      expandedGroups.value.add(targetGroupId)
      persistCollapsedGroups()
    }
  }
}

function onCommandDragOver(e: DragEvent, cmd: QuickCommand) {
  // Reordering is disabled while a search filter hides part of the list: the
  // visible neighbors would not match the real sort order.
  if (!draggingCommandId.value || isSearchActive.value) return
  if (cmd.id === draggingCommandId.value) {
    commandDropIndicator.value = null
    return
  }
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
  dragOverGroupId.value = null
  commandDropIndicator.value = { id: cmd.id, position: dropPosition(e, e.currentTarget as HTMLElement) }
}

function onCommandDragLeave(e: DragEvent, cmdId: string) {
  const related = e.relatedTarget as Node | null
  if (related && (e.currentTarget as HTMLElement).contains(related)) return
  if (commandDropIndicator.value?.id === cmdId) commandDropIndicator.value = null
}

function onCommandDrop(e: DragEvent, cmd: QuickCommand) {
  if (!draggingCommandId.value || isSearchActive.value) return
  e.preventDefault()
  const srcId = draggingCommandId.value
  const position = commandDropIndicator.value?.id === cmd.id
    ? commandDropIndicator.value.position
    : dropPosition(e, e.currentTarget as HTMLElement)
  clearDragState()
  if (cmd.id === srcId) return
  const targetGroupId = cmd.groupId || undefined
  const siblings = store.getCommandsByGroup(targetGroupId).filter(c => c.id !== srcId)
  const idx = siblings.findIndex(c => c.id === cmd.id)
  if (idx < 0) return
  const beforeId = position === 'before' ? cmd.id : siblings[idx + 1]?.id
  store.moveCommand(srcId, targetGroupId, beforeId)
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

.qc-tabs {
  display: flex;
  gap: 0.25rem;
  padding: 0.25rem 0.5rem 0;
  overflow-x: auto;
  flex-shrink: 0;
}

.qc-tab {
  flex: 0 0 auto;
  white-space: nowrap;
  padding: 0.1875rem 0.625rem;
  border-radius: var(--radius-sm);
  font-family: var(--font-ui);
  font-size: 0.75rem;
  color: var(--text-secondary);
  cursor: pointer;
  user-select: none;
  transition: background 0.12s ease, color 0.12s ease;
}

.qc-tab:hover {
  background: var(--bg-hover);
}

.qc-tab.active {
  background: var(--accent-subtle);
  color: var(--accent);
  font-weight: 600;
}

.qc-tab.drag-over {
  box-shadow: inset 0 0 0 1px var(--accent);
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

/* Insertion line shown while dragging a group or command to reorder. */
.qc-group-header.drop-before,
.qc-item.drop-before {
  box-shadow: inset 0 2px 0 var(--accent);
}

.qc-group-header.drop-after,
.qc-item.drop-after {
  box-shadow: inset 0 -2px 0 var(--accent);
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

/* Chips wrap horizontally, so the insertion line sits on the left/right. */
.qc-list.qc-buttons .qc-item.drop-before {
  box-shadow: inset 2px 0 0 var(--accent);
}

.qc-list.qc-buttons .qc-item.drop-after {
  box-shadow: inset -2px 0 0 var(--accent);
}

.qc-chip-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--font-ui);
  font-size: 0.75rem;
}
</style>
