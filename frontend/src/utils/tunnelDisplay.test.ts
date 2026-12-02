import { describe, it, expect } from 'vitest'
import { tunnelEndpoints, canCreateTunnel } from './tunnelDisplay'
import type { Tunnel } from '../stores/tunnelStore'
import type { ConnectionConfig } from '../types/session'

function tn(patch: Partial<Tunnel>): Tunnel {
  return { id: 't', name: 'n', mode: 'local', sshConnId: 'ssh-1', listenPort: 13306, ...patch }
}

describe('tunnelEndpoints', () => {
  it('local: 本地是监听侧，远端是目标', () => {
    expect(tunnelEndpoints(tn({
      mode: 'local', listenHost: '127.0.0.1', listenPort: 13306,
      targetHost: '10.0.1.20', targetPort: 3306,
    }))).toEqual({ local: '127.0.0.1:13306', remote: '10.0.1.20:3306' })
  })

  it('remote: 本地是目标（本机服务），远端是服务器监听口', () => {
    expect(tunnelEndpoints(tn({
      mode: 'remote', listenHost: '0.0.0.0', listenPort: 8022,
      targetHost: '127.0.0.1', targetPort: 22,
    }))).toEqual({ local: '127.0.0.1:22', remote: '0.0.0.0:8022' })
  })

  it('dynamic: 没有远端', () => {
    expect(tunnelEndpoints(tn({
      mode: 'dynamic', listenHost: '127.0.0.1', listenPort: 1080,
      targetHost: undefined, targetPort: undefined,
    }))).toEqual({ local: '127.0.0.1:1080', remote: null })
  })

  it('生效端口覆盖 local 的本地侧', () => {
    expect(tunnelEndpoints(tn({ mode: 'local', listenPort: 13306 }), 14433).local).toBe('127.0.0.1:14433')
  })

  it('生效端口覆盖 remote 的远端侧', () => {
    expect(tunnelEndpoints(tn({
      mode: 'remote', listenHost: '127.0.0.1', listenPort: 8022,
      targetHost: '127.0.0.1', targetPort: 22,
    }), 14433)).toEqual({ local: '127.0.0.1:22', remote: '127.0.0.1:14433' })
  })

  it('host 为空时兜底 127.0.0.1', () => {
    expect(tunnelEndpoints(tn({
      mode: 'local', listenHost: '', targetHost: '', targetPort: 3306,
    }))).toEqual({ local: '127.0.0.1:13306', remote: '127.0.0.1:3306' })
  })
})

describe('canCreateTunnel', () => {
  const make = (id: string, type: string) => ({ id, type } as unknown as ConnectionConfig)

  it('单个 SSH 连接可新建', () => {
    expect(canCreateTunnel([make('a', 'ssh')])).toBe(true)
  })
  it('多选不出现', () => {
    expect(canCreateTunnel([make('a', 'ssh'), make('b', 'ssh')])).toBe(false)
  })
  it('非 SSH 不出现', () => {
    expect(canCreateTunnel([make('a', 'rdp')])).toBe(false)
  })
  it('空选中不出现', () => {
    expect(canCreateTunnel([])).toBe(false)
  })
})
