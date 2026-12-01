package importer

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/ys-ll/uniterm/backend/session"
)

// writeFinalShellDir builds a conn directory from raw JSON files and returns
// its path.
func writeFinalShellDir(t *testing.T, files map[string]string) string {
	t.Helper()
	dir := t.TempDir()
	for name, content := range files {
		path := filepath.Join(dir, name)
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	return dir
}

func finalShellConn(name, host, parent, typ string) string {
	return `{"name":"` + name + `","host":"` + host + `","port":22,"user_name":"deploy","parent_id":"` +
		parent + `","conection_type":` + typ + `,"description":"desc","delete_time":0}`
}

func TestFinalShellImportsRootNestedAndGroups(t *testing.T) {
	dir := writeFinalShellDir(t, map[string]string{
		"folder.json":                            `{"id":"f1","name":"Production","parent_id":"root","delete_time":0}`,
		"sub/folder.json":                        `{"id":"f2","name":"East","parent_id":"f1","delete_time":0}`,
		"aa11_connect_config.json":               finalShellConn("Root Host", "10.0.0.1", "root", "100"),
		"sub/bb22_connect_config.json":           finalShellConn("Nested Host", "10.0.0.2", "f1", "100"),
		"sub/cc33_connect_config.json":           finalShellConn("Deep Host", "10.0.0.3", "f2", "100"),
		"sub/deleted_connect_config.json":        `{"name":"Deleted","host":"10.9.9.9","parent_id":"f1","conection_type":100,"delete_time":1795688478380}`,
		"sub/legacy_connect_config.json":         finalShellConn("Legacy SSH", "10.0.0.4", "root", "1"),
		"sub/rdp_connect_config.json":            `{"name":"Windows Box","host":"10.0.0.5","port":3389,"user_name":"admin","parent_id":"root","conection_type":101,"custom_size":true,"width":1280,"height":1024,"delete_time":0}`,
		"sub/unknown_connect_config.json":        finalShellConn("Weird", "10.0.0.6", "root", "7"),
		"sub/nohost_connect_config.json":         finalShellConn("No Host", "", "root", "100"),
		"sub/unrelated_connect_config.json.json": `{"keep":"not a connection"}`,
	})

	res, err := parseFinalShell(dir)
	if err != nil {
		t.Fatal(err)
	}

	if got := len(res.Connections); got != 5 {
		t.Fatalf("expected 5 connections, got %d: %+v", got, res.Connections)
	}
	groupsByName := map[string]string{}
	for _, g := range res.Groups {
		groupsByName[g.Name] = g.ID
	}
	byName := map[string]int{}
	for i, c := range res.Connections {
		byName[c.Name] = i
	}

	root := res.Connections[byName["Root Host"]]
	if root.Type != "ssh" || root.Host != "10.0.0.1" || root.Port != 22 || root.User != "deploy" ||
		root.AuthType != "password" || root.Remark != "desc" || root.GroupId != nil {
		t.Errorf("unexpected root connection: %+v", root)
	}

	nested := res.Connections[byName["Nested Host"]]
	if nested.GroupId == nil || *nested.GroupId != groupsByName["Production"] {
		t.Errorf("nested host should map to the Production group: %+v", nested)
	}

	deep := res.Connections[byName["Deep Host"]]
	if deep.GroupId == nil || *deep.GroupId != groupsByName["East"] {
		t.Errorf("deep host should map to the East group: %+v", deep)
	}
	if east := res.Groups; len(east) != 2 {
		t.Errorf("expected 2 groups, got %d", len(east))
	}

	legacy := res.Connections[byName["Legacy SSH"]]
	if legacy.Type != "ssh" || legacy.User != "deploy" {
		t.Errorf("legacy conection_type 1 should import as ssh: %+v", legacy)
	}

	rdp := res.Connections[byName["Windows Box"]]
	if rdp.Type != "rdp" || rdp.Port != 3389 || rdp.RdpFixedWidth != 1280 || rdp.RdpFixedHeight != 1024 {
		t.Errorf("rdp connection should keep port and custom size: %+v", rdp)
	}
	if rdp.AuthType != "" {
		t.Errorf("rdp connection should not get the ssh password auth type: %+v", rdp)
	}

	if len(res.Warnings) != 2 {
		t.Fatalf("expected 2 warnings (unknown type, empty host), got %v", res.Warnings)
	}
}

func TestFinalShellDefaults(t *testing.T) {
	dir := writeFinalShellDir(t, map[string]string{
		"a_connect_config.json": `{"name":"","host":"10.1.1.1","port":0,"user_name":"","parent_id":"","conection_type":100,"delete_time":0}`,
		"b_connect_config.json": `{"name":"RDP Defaults","host":"10.1.1.2","port":0,"parent_id":"","conection_type":101,"fullscreen":true,"delete_time":0}`,
	})

	res, err := parseFinalShell(dir)
	if err != nil {
		t.Fatal(err)
	}
	if len(res.Connections) != 2 {
		t.Fatalf("expected 2 connections, got %d", len(res.Connections))
	}

	sshConn := res.Connections[0]
	if sshConn.Name != "10.1.1.1" || sshConn.Port != 22 || sshConn.User != "root" {
		t.Errorf("ssh defaults (name=host, port 22, user root) not applied: %+v", sshConn)
	}
	rdpConn := res.Connections[1]
	if rdpConn.Port != 3389 || rdpConn.RdpFixedWidth != -1 || rdpConn.RdpFixedHeight != -1 {
		t.Errorf("rdp defaults (port 3389, fullscreen sentinel) not applied: %+v", rdpConn)
	}
}

// TestFinalShellImportsPasswords: every entry carries a self-decrypting blob in
// its "password" field, so the saved password lands on the connection. A blob
// that does not decrypt leaves the password empty and reports a warning rather
// than dropping the entry.
func TestFinalShellImportsPasswords(t *testing.T) {
	dir := writeFinalShellDir(t, map[string]string{
		"aa_connect_config.json": `{"name":"Good","host":"10.2.2.1","port":22,"user_name":"deploy","password":"AxFjBSEsRw0bnw3Enu5BoQ==","parent_id":"root","conection_type":100,"delete_time":0}`,
		"bb_connect_config.json": `{"name":"Bad","host":"10.2.2.2","port":22,"user_name":"deploy","password":"%%%%","parent_id":"root","conection_type":100,"delete_time":0}`,
		"cc_connect_config.json": `{"name":"None","host":"10.2.2.3","port":22,"user_name":"deploy","parent_id":"root","conection_type":100,"delete_time":0}`,
		"dd_connect_config.json": `{"name":"Windows Box","host":"10.2.2.4","port":3389,"user_name":"admin","password":"AQEBAQEBAQEHLAHp5FEXHg==","parent_id":"root","conection_type":101,"delete_time":0}`,
	})

	res, err := parseFinalShell(dir)
	if err != nil {
		t.Fatal(err)
	}
	if len(res.Connections) != 4 {
		t.Fatalf("expected 4 connections, got %d", len(res.Connections))
	}
	byName := map[string]session.ConnectionConfig{}
	for _, c := range res.Connections {
		byName[c.Name] = c
	}
	if got := byName["Good"]; got.Password != "hunter2" || got.AuthType != "password" {
		t.Errorf("ssh password should be decrypted and imported: %+v", got)
	}
	if got := byName["Windows Box"]; got.Password != "a" {
		t.Errorf("rdp password should be decrypted and imported: %+v", got)
	}
	if got := byName["Bad"]; got.Password != "" {
		t.Errorf("undecryptable password must stay empty: %+v", got)
	}
	if got := byName["None"]; got.Password != "" {
		t.Errorf("missing password must stay empty: %+v", got)
	}
	if len(res.Warnings) != 1 || !strings.Contains(res.Warnings[0], "password") {
		t.Errorf("expected one password warning, got %v", res.Warnings)
	}
}

// TestFinalShellImportsPortForwards: FinalShell keeps port forwards inside the
// connection JSON (port_forwarding_list / remote_port_forwarding) and each one
// becomes a tunnel bound to the imported connection, with listen/destination
// sides mapped onto uniterm's listen/target fields.
func TestFinalShellImportsPortForwards(t *testing.T) {
	dir := writeFinalShellDir(t, map[string]string{
		"aa11_connect_config.json": `{
			"name":"db-hop","host":"10.3.3.1","port":22,"user_name":"deploy","parent_id":"root",
			"conection_type":100,"delete_time":0,"forwarding_auto_reconnect":false,
			"port_forwarding_list":[
				{"port":33062,"ip":"127.0.0.1","dst_address":"10.0.0.5","name":"数据库","dst_port":3306,"id":1753870323,"type":100},
				{"port":8080,"ip":"","dst_address":"10.0.0.6","name":"","dst_port":80,"id":2,"type":100},
				{"port":1080,"ip":"127.0.0.1","dst_address":"","name":"socks","dst_port":0,"id":3,"type":200}
			],
			"remote_port_forwarding":{
				"9":{"port":9000,"ip":"127.0.0.1","dst_address":"10.0.0.9","name":"回程","dst_port":9000,"type":100}
			}
		}`,
		"bb22_connect_config.json": `{"name":"no-forwards","host":"10.3.3.2","port":22,"user_name":"deploy",
			"parent_id":"root","conection_type":100,"delete_time":0,"port_forwarding_list":[],"remote_port_forwarding":{}}`,
	})

	res, err := parseFinalShell(dir)
	if err != nil {
		t.Fatal(err)
	}
	if len(res.Connections) != 2 {
		t.Fatalf("expected 2 connections, got %d", len(res.Connections))
	}
	if got := len(res.Tunnels); got != 3 {
		t.Fatalf("expected 3 tunnels (2 local + 1 remote), got %d: %+v", got, res.Tunnels)
	}

	sshID := res.Connections[0].ID
	first := res.Tunnels[0]
	if first.SSHConnID != sshID {
		t.Errorf("tunnel should exit through the imported connection: %+v", first)
	}
	if first.Mode != session.TunnelLocal || first.ListenHost != "127.0.0.1" ||
		first.ListenPort != 33062 || first.TargetHost != "10.0.0.5" || first.TargetPort != 3306 {
		t.Errorf("local forward mapped wrong: %+v", first)
	}
	if first.Name != "db-hop 数据库" {
		t.Errorf("tunnel name = %q, want %q", first.Name, "db-hop 数据库")
	}
	// Imported tunnels always come up on their own, whatever FinalShell's own
	// forwarding_auto_reconnect flag says.
	if !first.AutoStart || !first.AutoReconnect {
		t.Errorf("imported tunnels must auto-start and auto-reconnect: %+v", first)
	}
	if res.Tunnels[1].AutoStart != true || res.Tunnels[2].AutoReconnect != true {
		t.Errorf("every imported tunnel needs both flags: %+v", res.Tunnels[1:])
	}
	if first.ID == "" || first.ID == res.Tunnels[1].ID {
		t.Errorf("tunnel ids must be unique and non-empty: %q / %q", first.ID, res.Tunnels[1].ID)
	}

	second := res.Tunnels[1]
	if second.ListenHost != "127.0.0.1" || second.Name != "db-hop 10.0.0.6:80" {
		t.Errorf("missing ip/name should fall back to 127.0.0.1 and the destination: %+v", second)
	}

	remote := res.Tunnels[2]
	if remote.Mode != session.TunnelRemote || remote.ListenPort != 9000 || remote.TargetHost != "10.0.0.9" {
		t.Errorf("remote forward mapped wrong: %+v", remote)
	}

	if len(res.Warnings) != 1 || !strings.Contains(res.Warnings[0], "unsupported port forward") {
		t.Errorf("expected one skip warning for the unusable entry, got %v", res.Warnings)
	}
}

func TestFinalShellSourceMustBeDirectory(t *testing.T) {
	if _, err := parseFinalShell(filepath.Join(t.TempDir(), "missing")); err == nil {
		t.Fatal("expected an error for a missing path")
	}
	plain := filepath.Join(t.TempDir(), "not-a-dir.txt")
	if err := os.WriteFile(plain, []byte("hello"), 0o644); err != nil {
		t.Fatal(err)
	}
	if _, err := parseFinalShell(plain); err == nil {
		t.Fatal("expected an error for a non-directory source")
	}
}
