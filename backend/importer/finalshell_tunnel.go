package importer

import (
	"encoding/json"
	"fmt"
	"sort"
	"strings"

	"github.com/ys-ll/uniterm/backend/session"
)

// FinalShell keeps a connection's port forwards inside the same
// *_connect_config.json:
//
//	"port_forwarding_list": [
//	  {"id":1753870323,"name":"数据库","type":100,
//	   "port":33062,"ip":"127.0.0.1","dst_address":"10.0.0.5","dst_port":3306}
//	],
//	"remote_port_forwarding": {}
//
// `ip`/`port` is the listening side, `dst_address`/`dst_port` the destination.
// type 100 is the local-forward kind current builds write; remote forwards use
// the same entry shape, keyed by id, in remote_port_forwarding.
//
// Imported tunnels are created stopped (auto-start and auto-reconnect off): an
// import must not silently open listeners or reach out through the imported
// connection. The user starts the forwards they actually want.
const (
	finalShellForwardLocal = 100
	// Older 3.x exports omit the type; treat a missing one as local.
	finalShellForwardUnset = 0
)

// finalShellForwarding is one port-forwarding entry. `id` is deliberately not
// mapped: FinalShell's numeric ids are only unique inside its own file.
type finalShellForwarding struct {
	Name       string `json:"name"`
	ListenHost string `json:"ip"`
	ListenPort int    `json:"port"`
	TargetHost string `json:"dst_address"`
	TargetPort int    `json:"dst_port"`
	Type       int    `json:"type"`
}

// finalShellTunnels converts one connection's saved port forwards into tunnel
// definitions bound to the freshly generated connection id. Entries we cannot
// use (unknown kind, missing target) are counted and reported once per
// connection instead of aborting the import.
func finalShellTunnels(st *finalShellState, connName, connID string, conn finalShellConnection) []session.Tunnel {
	var out []session.Tunnel
	skipped := 0
	add := func(raw json.RawMessage, mode session.TunnelMode) {
		var f finalShellForwarding
		if err := json.Unmarshal(raw, &f); err != nil {
			skipped++
			return
		}
		if f.Type != finalShellForwardUnset && f.Type != finalShellForwardLocal && mode == session.TunnelLocal {
			skipped++
			return
		}
		targetHost := strings.TrimSpace(f.TargetHost)
		if f.ListenPort <= 0 || targetHost == "" || f.TargetPort <= 0 {
			skipped++
			return
		}
		listenHost := strings.TrimSpace(f.ListenHost)
		if listenHost == "" {
			listenHost = "127.0.0.1"
		}
		out = append(out, session.Tunnel{
			ID:            newTunnelID(),
			Name:          finalShellTunnelName(connName, f.Name, targetHost, f.TargetPort),
			Mode:          mode,
			SSHConnID:     connID,
			ListenHost:    listenHost,
			ListenPort:    f.ListenPort,
			TargetHost:    targetHost,
			TargetPort:    f.TargetPort,
			AutoStart:     false,
			AutoReconnect: false,
		})
	}
	for _, raw := range conn.PortForwardingList {
		add(raw, session.TunnelLocal)
	}
	// Map iteration order is random; walk the ids sorted so repeated imports
	// produce the same tunnel order.
	ids := make([]string, 0, len(conn.RemotePortForwarding))
	for id := range conn.RemotePortForwarding {
		ids = append(ids, id)
	}
	sort.Strings(ids)
	for _, id := range ids {
		add(conn.RemotePortForwarding[id], session.TunnelRemote)
	}
	if skipped > 0 {
		st.warns = append(st.warns, fmt.Sprintf("%s: skipped %d unsupported port forward(s)", connName, skipped))
	}
	return out
}

// finalShellTunnelName labels the tunnel with its connection: the tunnel list is
// flat, so "conn fwd" is what makes an imported tunnel identifiable.
func finalShellTunnelName(connName, forwardName, targetHost string, targetPort int) string {
	name := strings.TrimSpace(forwardName)
	if name == "" {
		name = fmt.Sprintf("%s:%d", targetHost, targetPort)
	}
	if connName = strings.TrimSpace(connName); connName == "" {
		return name
	}
	return connName + " " + name
}
