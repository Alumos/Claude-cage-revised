import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { verifyForkCustomizations } from "./check-fork-customizations.mjs";

const REQUIRED_FIXTURE_FILES = [
  "scripts/meowx-core.json",
  "scripts/fetch-proxy-core.sh",
  "scripts/fetch-linux-proxy-core.sh",
  "scripts/build-windows.ps1",
  "scripts/bundle-cloud-kit.mjs",
  "scripts/build-meowx-core.mjs",
  "packaging/proxy-core.json",
  "packaging/linux/dependencies.json",
  "packaging/windows/dependencies.json",
  "internal/managedproxy/import.go",
  "internal/managedproxy/fetch.go",
  "internal/managedproxy/sharelink.go",
  "internal/managedproxy/meowx_test.go",
  "internal/cage/guest.go",
  "internal/workbench/host_mirrors.go",
  "internal/workbench/maintenance.go",
  "ui/src/debian-mirrors.mjs",
  "ui/src/settings.jsx",
  "internal/cage/config.go",
  "internal/managedproxy/store.go",
  "ui/src/initialization-dns.jsx",
  "internal/appupdate/catalog/catalog.go",
  "ui/src/about-settings.jsx",
  "desktop/Cage.swift",
  "desktop/linux/cage-desktop.c",
  "desktop/windows/MainWindow.cs",
  "desktop/Updates.swift",
  "desktop/windows/AppUpdater.cs",
];

function createFixtureCopy(t) {
  const dir = mkdtempSync(join(tmpdir(), "fork-guard-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const rel of REQUIRED_FIXTURE_FILES) {
    const dest = join(dir, rel);
    mkdirSync(dirname(dest), { recursive: true });
    cpSync(rel, dest);
  }
  return dir;
}

test("current repository passes all fork customization guardrails", () => {
  assert.deepEqual(verifyForkCustomizations(), []);
});

test("detects reverting updater repository back to upstream", (t) => {
  const dir = createFixtureCopy(t);
  const catalogPath = join(dir, "internal/appupdate/catalog/catalog.go");
  writeFileSync(
    catalogPath,
    readFileSync(catalogPath, "utf8").replaceAll("Alumos/Claude-cage-revised", "Lee-xeo/Claude-Cage"),
  );
  const failures = verifyForkCustomizations(dir);
  assert.ok(failures.some((msg) => msg.includes("fork-updater-catalog")));
});

test("detects dropping MeowX protocol or Cloudflare DoH default", (t) => {
  const dir = createFixtureCopy(t);
  const importPath = join(dir, "internal/managedproxy/import.go");
  writeFileSync(importPath, readFileSync(importPath, "utf8").replace("shadowquic", ""));
  const cfgPath = join(dir, "internal/cage/config.go");
  writeFileSync(cfgPath, readFileSync(cfgPath, "utf8").replace("https://cloudflare-dns.com/dns-query", "https://1.1.1.1/dns-query"));
  const failures = verifyForkCustomizations(dir);
  assert.ok(failures.some((msg) => msg.includes("meowx-protocols")));
  assert.ok(failures.some((msg) => msg.includes("default-doh-config")));
});
