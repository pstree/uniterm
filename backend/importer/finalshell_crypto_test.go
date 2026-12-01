package importer

import (
	"strings"
	"testing"
)

// TestFinalShellDecryptPassword pins the Go port to ciphertexts produced by the
// reference implementation (docs/finalshell_decrypt.py encrypted them and
// decoded them back), so a key-schedule drift fails loudly.
func TestFinalShellDecryptPassword(t *testing.T) {
	cases := []struct{ name, blob, want string }{
		{"plain ascii", "AxFjBSEsRw0bnw3Enu5BoQ==", "hunter2"},
		{"mixed width and symbols", "AMhvCU17A/o8TgbrI7sEx1a3kWrp3aXFiD4pUTzqG5U=", "p@ss word/中文"},
		{"single char", "AQEBAQEBAQEHLAHp5FEXHg==", "a"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got, err := finalShellDecryptPassword(tc.blob)
			if err != nil {
				t.Fatalf("decrypt %q: %v", tc.blob, err)
			}
			if got != tc.want {
				t.Fatalf("decrypt %q = %q, want %q", tc.blob, got, tc.want)
			}
		})
	}
}

func TestFinalShellDecryptEmptyPasswordAndUnpaddedBase64(t *testing.T) {
	for _, blob := range []string{"", "   "} {
		got, err := finalShellDecryptPassword(blob)
		if err != nil || got != "" {
			t.Fatalf("blank password should decrypt to empty, got %q, %v", got, err)
		}
	}
	unpadded := strings.TrimRight("AQEBAQEBAQEHLAHp5FEXHg==", "=")
	if got, err := finalShellDecryptPassword(unpadded); err != nil || got != "a" {
		t.Fatalf("unpadded base64 should still decrypt, got %q, %v", got, err)
	}
}

func TestFinalShellDecryptRejectsBrokenBlobs(t *testing.T) {
	cases := map[string]string{
		"not base64":   "%%%%",
		"header only":  "AQEBAQEBAQE=",
		"partial body": "AQEBAQEBAQEHBwc=",
	}
	for name, blob := range cases {
		t.Run(name, func(t *testing.T) {
			if got, err := finalShellDecryptPassword(blob); err == nil {
				t.Fatalf("expected an error, got %q", got)
			}
		})
	}
}
