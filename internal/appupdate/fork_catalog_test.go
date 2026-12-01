package appupdate

import (
	"fmt"
	"strings"
	"testing"

	"github.com/Lee-xeo/Claude-Cage/internal/appupdate/catalog"
)

func TestForkCatalogTargetsRevisedRepoAndAdhocUnsignedAssets(t *testing.T) {
	if catalog.Repository != "Alumos/Claude-cage-revised" {
		t.Fatalf("unexpected repository: %q", catalog.Repository)
	}
	baseURL := "https://github.com/" + catalog.Repository + "/releases/download/v0.2.3/"
	macArmHash := strings.Repeat("1", 64)
	macIntelHash := strings.Repeat("2", 64)
	winUnsignedHash := strings.Repeat("3", 64)
	linuxHash := strings.Repeat("4", 64)
	r := release{
		Tag: "v0.2.3",
		Assets: []asset{
			{Name: "Cage-0.2.3-macos-arm64-adhoc.dmg", URL: baseURL + "Cage-0.2.3-macos-arm64-adhoc.dmg", Size: 10, State: "uploaded"},
			{Name: "Cage-0.2.3-macos-amd64-adhoc.dmg", URL: baseURL + "Cage-0.2.3-macos-amd64-adhoc.dmg", Size: 10, State: "uploaded"},
			{Name: "Cage-0.2.3-windows-amd64-setup-unsigned.exe", URL: baseURL + "Cage-0.2.3-windows-amd64-setup-unsigned.exe", Size: 10, State: "uploaded"},
			{Name: "Cage-0.2.3-linux-amd64.deb", URL: baseURL + "Cage-0.2.3-linux-amd64.deb", Size: 10, State: "uploaded"},
			{Name: "SHA256SUMS", URL: baseURL + "SHA256SUMS", Size: 512, State: "uploaded"},
		},
	}
	checksums := []byte(fmt.Sprintf("%s  Cage-0.2.3-macos-arm64-adhoc.dmg\n%s  Cage-0.2.3-macos-amd64-adhoc.dmg\n%s  Cage-0.2.3-windows-amd64-setup-unsigned.exe\n%s  Cage-0.2.3-linux-amd64.deb\n", macArmHash, macIntelHash, winUnsignedHash, linuxHash))

	for _, tc := range []struct {
		goos, goarch, wantName, wantHash string
	}{
		{"darwin", "arm64", "Cage-0.2.3-macos-arm64-adhoc.dmg", macArmHash},
		{"darwin", "amd64", "Cage-0.2.3-macos-amd64-adhoc.dmg", macIntelHash},
		{"windows", "amd64", "Cage-0.2.3-windows-amd64-setup-unsigned.exe", winUnsignedHash},
		{"linux", "amd64", "Cage-0.2.3-linux-amd64.deb", linuxHash},
	} {
		c, err := catalog.Select([]release{r}, "0.2.2", tc.goos, tc.goarch)
		if err != nil || c == nil {
			t.Fatalf("%s/%s: expected candidate, got c=%#v err=%v", tc.goos, tc.goarch, c, err)
		}
		if c.Archive.Name != tc.wantName {
			t.Fatalf("%s/%s: got asset %q, want %q", tc.goos, tc.goarch, c.Archive.Name, tc.wantName)
		}
		gotHash, err := c.SHA256(checksums)
		if err != nil || gotHash != tc.wantHash {
			t.Fatalf("%s/%s: checksum verification got=%q err=%v want=%q", tc.goos, tc.goarch, gotHash, err, tc.wantHash)
		}
	}

	// Signed standard name takes priority when both standard and adhoc exist.
	r.Assets = append(r.Assets, asset{
		Name:   "Cage-0.2.3-macos-arm64.dmg",
		URL:    baseURL + "Cage-0.2.3-macos-arm64.dmg",
		Size:   10,
		Digest: "sha256:" + strings.Repeat("9", 64),
		State:  "uploaded",
	})
	c, err := catalog.Select([]release{r}, "0.2.2", "darwin", "arm64")
	if err != nil || c == nil || c.Archive.Name != "Cage-0.2.3-macos-arm64.dmg" {
		t.Fatalf("expected signed asset precedence, got %#v err=%v", c, err)
	}
}
