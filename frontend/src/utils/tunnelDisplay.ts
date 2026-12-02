import type { Tunnel } from '../stores/tunnelStore'
import type { ConnectionConfig } from '../types/session'

export interface TunnelEndpoints {
  local: string
  remote: string | null
}

// Host fallbacks mirror the backend defaults (empty listenHost == 127.0.0.1);
// empty target hosts only exist in legacy records, where the loopback default
// is the least surprising thing to show.
function host(value?: string): string {
  return (value || '').trim() || '127.0.0.1'
}

// The two address sides of a tunnel, always ordered local-first. For a remote
// forward the listening side lives on the SSH host, so "remote" is the listen
// address and "local" is the machine-side target — the opposite of local mode.
export function tunnelEndpoints(tn: Tunnel, effectiveListenPort?: number): TunnelEndpoints {
  const listen = `${host(tn.listenHost)}:${effectiveListenPort || tn.listenPort}`
  if (tn.mode === 'dynamic') return { local: listen, remote: null }
  const target = `${host(tn.targetHost)}:${tn.targetPort}`
  return tn.mode === 'remote'
    ? { local: target, remote: listen }
    : { local: listen, remote: target }
}

// 「新建隧道」入口的可见性：只有一个选中项且它是 SSH 连接。
export function canCreateTunnel(targets: ConnectionConfig[]): boolean {
  return targets.length === 1 && targets[0].type === 'ssh'
}
