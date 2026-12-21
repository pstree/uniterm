<template>
  <div class="tunnels-panel">
    <!-- Toolbar -->
    <div class="tn-toolbar">
      <el-input
        v-model="searchQuery"
        :placeholder="t('tunnels.searchPlaceholder')"
        clearable
        class="tn-search-input"
      />
      <button class="tn-icon-btn" :title="t('tunnels.addTunnel')" @click="addTunnel">
        <Plus :size="'0.9375rem'" />
      </button>
    </div>

    <!-- 当前连接过滤条：连接被删除时 filterConn 为空，这里与列表一起恢复全量 -->
    <div v-if="filterConn" class="tn-filter-bar">
      <span class="tn-filter-text" :title="t('tunnels.filteredBy', { name: filterConn.name })">
        {{ t('tunnels.filteredBy', { name: filterConn.name }) }}
      </span>
      <button class="tn-filter-clear" :title="t('tunnels.showAllTunnels')" @click="store.setFilterConnId(null)">
        <X :size="'0.75rem'" />
      </button>
    </div>

    <!-- Flat list (grouping lives in the Settings page's data model only;
         the sidebar shows every tunnel in sortOrder) -->
    <div class="tn-list">
      <div
        v-for="tn in visibleTunnels"
        :key="tn.id"
        class="tn-item"
        :class="{ active: store.isActive(tn.id), running: statusOf(tn) === 'running', pending: statusOf(tn) === 'connecting' || statusOf(tn) === 'reconnecting', errored: statusOf(tn) === 'error' }"
        @dblclick="toggleRun(tn)"
        @contextmenu.prevent="onTunnelContextMenu($event, tn)"
      >
        <span class="tn-status" :title="store.statusTitle(tn.id)"></span>
        <div class="tn-item-content">
          <div class="tn-item-head">
            <div class="tn-item-name">{{ tn.name }}</div>
            <span class="tn-badge" :class="tn.mode">{{ t(`tunnels.mode.${tn.mode}`) }}</span>
          </div>
          <div class="tn-addr">
            <span class="tn-addr-label">{{ t('tunnels.localAddr') }}</span>
            <span class="tn-addr-value" :title="endpointsOf(tn).local">{{ endpointsOf(tn).local }}</span>
          </div>
          <div v-if="endpointsOf(tn).remote" class="tn-addr">
            <span class="tn-addr-label">{{ t('tunnels.remoteAddr') }}</span>
            <span class="tn-addr-value" :title="endpointsOf(tn).remote || ''">{{ endpointsOf(tn).remote }}</span>
          </div>
          <div v-if="statusOf(tn) === 'connecting' || statusOf(tn) === 'reconnecting'" class="tn-pending-label" :title="store.statusTitle(tn.id)">{{ store.statusLabel(tn.id) }}</div>
        </div>
        <button
          class="tn-run-btn"
          :title="store.isActive(tn.id) ? t('tunnels.stop') : t('tunnels.start')"
          @click.stop="toggleRun(tn)"
        >
          <Square v-if="store.isActive(tn.id)" :size="'0.8125rem'" />
          <Play v-else :size="'0.8125rem'" />
        </button>
      </div>

      <div v-if="store.tunnels.length === 0" class="tn-empty">{{ t('tunnels.empty') }}</div>
      <div v-else-if="filterConn && connTunnels.length === 0" class="tn-empty">{{ t('tunnels.emptyForConn') }}</div>
    </div>

    <!-- Row context menu -->
    <Menu ref="rowMenuRef" v-model:visible="rowMenuVisible">
      <template v-if="selectedTunnel">
        <MenuItem iconic :icon="store.isActive(selectedTunnel.id) ? Square : Play" @click="toggleRun(selectedTunnel); rowMenuVisible = false">
          {{ store.isActive(selectedTunnel.id) ? t('tunnels.stop') : t('tunnels.start') }}
        </MenuItem>
        <MenuDivider />
        <!-- Active tunnels must be stopped before editing their configuration. -->
        <MenuItem
          iconic
          :icon="Pencil"
          :class="{ disabled: selectedActive }"
          :title="selectedActive ? t('tunnels.editDisabledActive') : undefined"
          @click="editTunnel(selectedTunnel.id)"
        >{{ t('tunnels.editTunnel') }}</MenuItem>
        <MenuItem iconic :icon="Trash2" class="danger" @click="doDeleteTunnel(selectedTunnel)">{{ t('tunnels.deleteTunnel') }}</MenuItem>
      </template>
    </Menu>

    <TunnelEditDialog v-model="editDialogVisible" :editing-id="editingTunnelId" :initial-ssh-conn-id="newTunnelSshConnId" />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { Plus, Play, Square, Pencil, Trash2, X } from '@lucide/vue'
import { useTunnelStore, type Tunnel } from '../stores/tunnelStore'
import { matchesSearchText } from '../utils/pinyinSearch'
import { useConnectionStore } from '../stores/connectionStore'
import { useI18n } from '../i18n'
import { useTunnelCredentials } from '../composables/useTunnelCredentials'
import { tunnelEndpoints } from '../utils/tunnelDisplay'
import TunnelEditDialog from './TunnelEditDialog.vue'
import Menu from './Menu.vue'
import MenuItem from './MenuItem.vue'
import MenuDivider from './MenuDivider.vue'

const { t } = useI18n()
const store = useTunnelStore()
const connectionStore = useConnectionStore()
const { resolveTunnelCredentials } = useTunnelCredentials()

const searchQuery = ref('')

const rowMenuRef = ref<InstanceType<typeof Menu> | null>(null)
const rowMenuVisible = ref(false)
const selectedTunnel = ref<Tunnel | null>(null)

const editDialogVisible = ref(false)
const editingTunnelId = ref<string | undefined>(undefined)
const newTunnelSshConnId = ref<string | undefined>(undefined)

// Filtered connection already gone (deleted in another window / this one):
// treat as no filter so the list falls back to everything instead of staying
// stuck on an empty filtered view.
const filterConn = computed(() =>
  store.filterConnId ? connectionStore.connections.find(c => c.id === store.filterConnId) : undefined,
)

// Tunnels inside the current connection scope (before the search filter) —
// the empty state uses it to tell "none at all" from "none matching search".
const connTunnels = computed(() => {
  const all = [...store.tunnels].sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0))
  return filterConn.value ? all.filter(tn => tn.sshConnId === filterConn.value!.id) : all
})

const visibleTunnels = computed(() => connTunnels.value.filter(matchesSearch))

onMounted(async () => {
  await store.load()
  await connectionStore.load()
})

function matchesSearch(tn: Tunnel): boolean {
  const q = searchQuery.value.trim()
  if (!q) return true
  return matchesSearchText(tn.name, q)
}

const statusOf = (tn: Tunnel) => store.statusOf(tn.id)
const selectedActive = computed(() => !!selectedTunnel.value && store.isActive(selectedTunnel.value.id))
const endpointsOf = (tn: Tunnel) => tunnelEndpoints(tn, store.states[tn.id]?.localPort)

async function toggleRun(tn: Tunnel) {
  // Errors toast from the tunnel:state listener in the tunnel store, which
  // also covers auto-start failures and mid-run disconnects.
  if (store.isActive(tn.id)) {
    await store.stop(tn.id)
  } else {
    // Exit connection without saved credentials: prompt once for user/password
    // and pass them inline (backend fills only empty fields). Cancel aborts.
    const creds = await resolveTunnelCredentials(tn.sshConnId)
    if (!creds) return
    await store.start(tn.id, creds.user, creds.password)
  }
}

function onTunnelContextMenu(e: MouseEvent, tn: Tunnel) {
  selectedTunnel.value = tn
  rowMenuRef.value?.openAt(e.clientX, e.clientY)
}

function editTunnel(id: string) {
  rowMenuVisible.value = false
  // Disabled rows still fire click handlers (attr fallthrough); guard here.
  if (store.isActive(id)) return
  editingTunnelId.value = id
  editDialogVisible.value = true
}

function addTunnel() {
  editingTunnelId.value = undefined
  // While filtered, pre-pick the connection so the new tunnel lands in view.
  newTunnelSshConnId.value = filterConn.value?.id
  editDialogVisible.value = true
}

function doDeleteTunnel(tn: Tunnel) {
  rowMenuVisible.value = false
  store.deleteTunnel(tn.id)
}
</script>

<style scoped>
.tunnels-panel { display: flex; flex-direction: column; height: 100%; overflow: hidden; }
.tn-toolbar { display: flex; align-items: center; gap: 0.25rem; padding: 0.375rem; flex-shrink: 0; }
.tn-search-input { flex: 1; min-width: 0; }
.tn-icon-btn { width: 1.625rem; height: 1.625rem; display: flex; align-items: center; justify-content: center; border: none; border-radius: var(--radius-sm); background: transparent; color: var(--text-muted); flex-shrink: 0; }
.tn-icon-btn:hover { color: var(--text-primary); background: var(--bg-hover); }
.tn-filter-bar { display: flex; align-items: center; gap: 0.25rem; margin: 0 0.5rem 0.25rem; padding: 0.1875rem 0.25rem 0.1875rem 0.5rem; border-radius: var(--radius-sm); background: var(--accent-subtle); flex-shrink: 0; }
.tn-filter-text { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 0.6875rem; color: var(--text-secondary); }
.tn-filter-clear { display: inline-flex; align-items: center; justify-content: center; width: 1.125rem; height: 1.125rem; border: none; border-radius: var(--radius-sm); background: transparent; color: var(--text-muted); flex-shrink: 0; }
.tn-filter-clear:hover { background: var(--bg-hover); color: var(--text-primary); }
.tn-list { flex: 1; overflow-y: auto; padding: 0 0.5rem 0.5rem; }
.tn-item { display: flex; align-items: center; gap: 0.625rem; padding: 0.4375rem 0.375rem; min-height: 2.5rem; border-radius: var(--radius-sm); margin: 1px 0; user-select: none; }
.tn-item:hover { background: var(--bg-hover); }
.tn-status { width: 0.5rem; height: 0.5rem; border-radius: 50%; background: var(--text-disabled); flex-shrink: 0; }
.tn-item.running .tn-status { background: var(--success, #24c08a); box-shadow: 0 0 0 0.1875rem color-mix(in srgb, var(--success, #24c08a) 20%, transparent); }
.tn-item.errored .tn-status { background: var(--error, #e5604d); }
.tn-item.pending .tn-status { background: var(--warning, #e0a54b); }
.tn-pending-label { margin-top: 0.125rem; color: var(--warning, #e0a54b); font-size: 0.6875rem; }
.tn-item-content { flex: 1; min-width: 0; }
.tn-item-name { font-size: 0.75rem; color: var(--text-primary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.tn-item-head { display: flex; align-items: center; gap: 0.375rem; min-width: 0; }
.tn-item-head .tn-item-name { flex: 1; min-width: 0; }
.tn-item-head .tn-badge { flex-shrink: 0; }
.tn-addr { display: flex; align-items: center; gap: 0.375rem; margin-top: 0.125rem; min-width: 0; }
.tn-addr-label { width: 1.75rem; flex-shrink: 0; font-size: 0.625rem; color: var(--text-disabled); }
.tn-addr-value { min-width: 0; font-size: 0.6875rem; color: var(--text-muted); font-family: var(--font-mono, monospace); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.tn-badge { font-size: 0.625rem; font-weight: 600; padding: 0 0.3125rem; border-radius: var(--radius-sm); background: var(--bg-active, rgba(255,255,255,.06)); color: var(--text-muted); }
.tn-badge.local { color: #8fb6ff; }
.tn-badge.remote { color: #e0a54b; }
.tn-badge.dynamic { color: #24c08a; }
.tn-run-btn { width: 1.5rem; height: 1.5rem; display: inline-flex; align-items: center; justify-content: center; border: none; border-radius: var(--radius-sm); background: transparent; color: var(--text-muted); flex-shrink: 0; }
.tn-item.active .tn-run-btn { color: var(--error, #e5604d); }
.tn-item:not(.active) .tn-run-btn { color: var(--success, #24c08a); }
.tn-run-btn:hover { background: var(--bg-active, rgba(255,255,255,.08)); }
.tn-empty { padding: 1.5rem 0.75rem; text-align: center; color: var(--text-muted); font-size: 0.75rem; }
</style>
