// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick, reactive } from 'vue'
import QuickCommandsPanel from './QuickCommandsPanel.vue'

const mock = vi.hoisted(() => ({
  store: null as unknown as Record<string, unknown>,
  settings: { settings: { quickCommandsDisplayMode: 'buttons' }, save: vi.fn() },
}))

vi.mock('./Menu.vue', () => ({ default: { name: 'Menu', render: () => null } }))
vi.mock('./MenuItem.vue', () => ({ default: { name: 'MenuItem', render: () => null } }))
vi.mock('./MenuDivider.vue', () => ({ default: { name: 'MenuDivider', render: () => null } }))
vi.mock('./QuickCommandEditDialog.vue', () => ({ default: { name: 'QuickCommandEditDialog', render: () => null } }))
vi.mock('../stores/quickCommandStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../stores/quickCommandStore')>()
  return { ...actual, useQuickCommandStore: () => mock.store }
})
vi.mock('../stores/settingsStore', () => ({ useSettingsStore: () => mock.settings }))
vi.mock('../stores/localStateStore', () => ({
  useLocalStateStore: () => ({
    state: { collapsedQuickCommandGroupIds: [] },
    init: async () => {},
    update: () => {},
  }),
}))
vi.mock('../stores/tabStore', () => ({ useTabStore: () => ({ activeTabId: null, tabs: [] }) }))
vi.mock('../stores/panelStore', () => ({ usePanelStore: () => ({ getPanel: () => undefined }) }))
vi.mock('../i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('../services/message', () => ({ msg: { success: vi.fn(), error: vi.fn() } }))
vi.mock('../services/sessionWriter', () => ({ queuedSessionWrite: vi.fn() }))
vi.mock('../composables/useFocusTerminal', () => ({ focusActivePanelTerminal: vi.fn() }))
vi.mock('../composables/useClipboardWrite', () => ({ writeClipboard: vi.fn().mockResolvedValue(true) }))
vi.mock('../../bindings/github.com/ys-ll/uniterm/app', () => ({
  LoadQuickCommands: vi.fn(),
  SaveQuickCommands: vi.fn(),
}))

const passThrough = defineComponent({
  setup(_, { slots }) {
    return () => h('div', slots.default?.())
  },
})

const ElInputStub = defineComponent({
  props: { modelValue: { type: String, default: '' } },
  emits: ['update:modelValue'],
  setup(props, { emit }) {
    return () => h('input', {
      class: 'stub-el-input',
      value: props.modelValue,
      onInput: (e: Event) => emit('update:modelValue', (e.target as HTMLInputElement).value),
    })
  },
})

function makeStore() {
  const groups = [
    { id: 'g1', name: 'G1', sortOrder: 0 },
    { id: 'g2', name: 'G2', sortOrder: 1 },
  ]
  const commands = [
    { id: 'c1', name: 'c1', command: 'cmd-one', groupId: 'g1', sortOrder: 0 },
    { id: 'c2', name: 'c2', command: 'cmd-two', groupId: 'g2', sortOrder: 0 },
    { id: 'u1', name: 'u1', command: 'cmd-ungrouped', sortOrder: 0 },
  ]
  const state = reactive({
    groups,
    commands,
    loaded: true,
    load: async () => {},
    save: async () => {},
    getCommandsByGroup(groupId?: string) {
      return state.commands
        .filter(c => (c.groupId || undefined) === (groupId || undefined))
        .sort((a, b) => a.sortOrder - b.sortOrder)
    },
  })
  return state
}

let container: HTMLElement | null = null
let app: ReturnType<typeof createApp> | null = null

async function mountPanel() {
  container = document.createElement('div')
  document.body.appendChild(container)
  app = createApp(QuickCommandsPanel)
  app.component('el-input', ElInputStub)
  app.component('el-icon', passThrough)
  app.component('el-dialog', passThrough)
  app.component('el-button', passThrough)
  app.mount(container)
  await nextTick()
  await Promise.resolve()
  await nextTick()
  return container
}

async function click(el?: Element | null) {
  if (!el) throw new Error('element not found')
  el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  await nextTick()
}

function itemTexts(root: HTMLElement) {
  return [...root.querySelectorAll('.qc-item')].map(el => el.textContent?.trim())
}

beforeEach(() => {
  mock.store = makeStore()
  mock.settings.settings.quickCommandsDisplayMode = 'buttons'
})

afterEach(() => {
  app?.unmount()
  container?.remove()
  app = null
  container = null
})

describe('QuickCommandsPanel group tabs', () => {
  it('buttons mode renders group tabs and only the active group commands', async () => {
    const root = await mountPanel()
    const tabs = root.querySelector('.qc-tabs')
    expect(tabs).not.toBeNull()
    expect(tabs?.textContent).toContain('G1')
    expect(tabs?.textContent).toContain('G2')
    expect(tabs?.textContent).toContain('quickCommands.noGroup')
    expect(itemTexts(root)).toEqual(['c1'])
  })

  it('clicking a tab switches the visible commands', async () => {
    const root = await mountPanel()
    const tabs = root.querySelectorAll('.qc-tab')
    await click(tabs[1])
    expect(itemTexts(root)).toEqual(['c2'])
    expect(root.querySelectorAll('.qc-tab')[1].classList.contains('active')).toBe(true)
  })

  it('falls back to the first tab when the selected group is deleted', async () => {
    const root = await mountPanel()
    await click(root.querySelectorAll('.qc-tab')[1])
    expect(itemTexts(root)).toEqual(['c2'])
    ;(mock.store.groups as { id: string }[]).splice(1, 1)
    await nextTick()
    expect(itemTexts(root)).toEqual(['c1'])
  })

  it('shows ungrouped commands in their own tab and falls back when they disappear', async () => {
    const root = await mountPanel()
    const tabs = root.querySelectorAll('.qc-tab')
    await click(tabs[tabs.length - 1])
    expect(itemTexts(root)).toEqual(['u1'])
    ;(mock.store.commands as { id: string }[]).splice(2, 1)
    await nextTick()
    expect(root.querySelectorAll('.qc-tab')).toHaveLength(2)
    expect(itemTexts(root)).toEqual(['c1'])
  })

  it('search shows matching commands from all groups and restores the tab on clear', async () => {
    const root = await mountPanel()
    await click(root.querySelectorAll('.qc-tab')[1])
    const input = root.querySelector('.stub-el-input') as HTMLInputElement
    input.value = 'c1'
    input.dispatchEvent(new Event('input'))
    await nextTick()
    expect(root.querySelector('.qc-tabs')).toBeNull()
    expect(itemTexts(root)).toEqual(['c1'])
    input.value = ''
    input.dispatchEvent(new Event('input'))
    await nextTick()
    expect(root.querySelector('.qc-tabs')).not.toBeNull()
    expect(itemTexts(root)).toEqual(['c2'])
  })

  it('list mode still toggles groups without rendering tabs', async () => {
    mock.settings.settings.quickCommandsDisplayMode = 'list'
    const root = await mountPanel()
    expect(root.querySelector('.qc-tabs')).toBeNull()
    expect(itemTexts(root)).toEqual(['c1cmd-one', 'c2cmd-two', 'u1cmd-ungrouped'])
    await click(root.querySelector('.qc-group-header'))
    expect(itemTexts(root)).toEqual(['c2cmd-two', 'u1cmd-ungrouped'])
  })
})
