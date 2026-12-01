import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { isMainModule } from "./is-main-module.mjs";

const FORK_REPO = "Alumos/Claude-cage-revised";
const UPSTREAM_REPO = "Lee-xeo/Claude-Cage";

function readText(root, relPath) {
  const fullPath = join(root, relPath);
  if (!existsSync(fullPath)) {
    throw new Error(`Missing required fork file: ${relPath}`);
  }
  return readFileSync(fullPath, "utf8");
}

function assertIncludes(failures, root, relPath, needles, label) {
  let content;
  try {
    content = readText(root, relPath);
  } catch (error) {
    failures.push(`${label}: ${error.message}`);
    return "";
  }
  for (const needle of needles) {
    if (!content.includes(needle)) {
      failures.push(`${label}: ${relPath} is missing expected fork marker ${JSON.stringify(needle)}`);
    }
  }
  return content;
}

function assertExcludes(failures, content, relPath, forbidden, label) {
  if (!content) return;
  for (const item of forbidden) {
    if (content.includes(item)) {
      failures.push(`${label}: ${relPath} still contains forbidden upstream marker ${JSON.stringify(item)}`);
    }
  }
}

/**
 * Verifies every fork-specific feature and invariant so upstream merges can
 * never silently drop MeowX core support, selectable Debian mirrors, DoH defaults,
 * or fork update channel redirection.
 */
export function verifyForkCustomizations(root = process.cwd()) {
  const failures = [];

  // 1. MeowX core pin & multi-platform build wiring.
  const meowxPin = assertIncludes(
    failures,
    root,
    "scripts/meowx-core.json",
    ['"repo": "https://github.com/mmwx-group/meowx-core"', '"coreVersion": "meowx-'],
    "meowx-pin",
  );
  if (meowxPin) {
    try {
      const parsed = JSON.parse(meowxPin);
      if (!parsed.sourceSha256 || !/^[0-9a-f]{64}$/.test(parsed.sourceSha256)) {
        failures.push("meowx-pin: scripts/meowx-core.json must contain a 64-char sha256 sourceSha256");
      }
    } catch (error) {
      failures.push(`meowx-pin: scripts/meowx-core.json invalid JSON: ${error.message}`);
    }
  }

  for (const scriptFile of ["scripts/fetch-proxy-core.sh", "scripts/fetch-linux-proxy-core.sh", "scripts/build-windows.ps1"]) {
    assertIncludes(failures, root, scriptFile, ["build-meowx-core.mjs"], "meowx-build");
  }
  assertIncludes(failures, root, "scripts/bundle-cloud-kit.mjs", ["buildMeowxCore", "build-meowx-core.mjs"], "meowx-cloud");
  assertIncludes(failures, root, "packaging/proxy-core.json", ['"repository": "https://github.com/mmwx-group/meowx-core"', '"builtFromSource": true'], "meowx-proxy-core-pin");
  assertIncludes(failures, root, "packaging/linux/dependencies.json", ["mmwx-group/meowx-core"], "meowx-linux-deps");
  assertIncludes(failures, root, "packaging/windows/dependencies.json", ["mmwx-group/meowx-core"], "meowx-win-deps");
  assertIncludes(failures, root, "scripts/build-meowx-core.mjs", ["GOAMD64", "CGO_ENABLED"], "meowx-builder");

  // 2. MeowX protocol support, subscription fetch UA/retry, and anytls+reality.
  assertIncludes(
    failures,
    root,
    "internal/managedproxy/import.go",
    ["miu", "snell", "shadowquic", "gost-relay", "trusttunnel", "sudoku"],
    "meowx-protocols",
  );
  assertIncludes(
    failures,
    root,
    "internal/managedproxy/fetch.go",
    ["MeowX/", "clash.meta/v1.19.33"],
    "meowx-subscription-ua",
  );
  assertIncludes(failures, root, "internal/managedproxy/sharelink.go", ['case "reality":', '"reality-opts"'], "meowx-sharelink");
  if (!existsSync(join(root, "internal/managedproxy/meowx_test.go"))) {
    failures.push("meowx-tests: missing internal/managedproxy/meowx_test.go");
  }

  // 3. Selectable Debian mirrors across guest/workbench/UI.
  assertIncludes(
    failures,
    root,
    "internal/cage/guest.go",
    ["ValidDebianMirror", "DebianPrepareScriptFor", '"tw"', '"tuna"', '"zju"', '"nju"', '"ustc"', '"official"'],
    "debian-mirrors-guest",
  );
  assertIncludes(
    failures,
    root,
    "internal/workbench/host_mirrors.go",
    ["mirrors.nju.edu.cn", "mirrors.ustc.edu.cn", "mirrors.zju.edu.cn", "mirrors.tuna.tsinghua.edu.cn", "debian.csie.ntu.edu.tw", "ValidDebianMirror"],
    "debian-mirrors-workbench",
  );
  assertIncludes(
    failures,
    root,
    "internal/workbench/maintenance.go",
    ["savedDebianMirror", "DebianPrepareScriptFor", "mirrors.zju.edu.cn", "mirrors.tuna.tsinghua.edu.cn", "debian.csie.ntu.edu.tw"],
    "debian-mirrors-maintenance",
  );
  assertIncludes(failures, root, "ui/src/debian-mirrors.mjs", ["mirrorOptions", '"tw"', '"tuna"', '"zju"', '"nju"', '"ustc"'], "debian-mirrors-ui");
  assertIncludes(failures, root, "ui/src/settings.jsx", ["mirrorOptions", "debian_mirror"], "debian-mirrors-settings");

  // 4. Default Cloudflare DoH hostname endpoint.
  assertIncludes(failures, root, "internal/cage/config.go", ['"https://cloudflare-dns.com/dns-query"'], "default-doh-config");
  assertIncludes(failures, root, "internal/managedproxy/store.go", ['"https://cloudflare-dns.com/dns-query"'], "default-doh-store");
  assertIncludes(failures, root, "ui/src/initialization-dns.jsx", ['"https://cloudflare-dns.com/dns-query"'], "default-doh-ui");

  // 5. Built-in update channel & repository links redirected to fork.
  const catalogGo = assertIncludes(
    failures,
    root,
    "internal/appupdate/catalog/catalog.go",
    [`Repository = "${FORK_REPO}"`, "-macos-arm64-adhoc.dmg", "-macos-amd64-adhoc.dmg", "-windows-amd64-setup-unsigned.exe"],
    "fork-updater-catalog",
  );
  assertExcludes(failures, catalogGo, "internal/appupdate/catalog/catalog.go", [UPSTREAM_REPO], "fork-updater-catalog");

  for (const refFile of [
    "ui/src/about-settings.jsx",
    "desktop/Cage.swift",
    "desktop/linux/cage-desktop.c",
    "desktop/windows/MainWindow.cs",
  ]) {
    const content = assertIncludes(failures, root, refFile, [FORK_REPO], "fork-repo-links");
    assertExcludes(failures, content, refFile, [UPSTREAM_REPO], "fork-repo-links");
  }

  assertIncludes(failures, root, "desktop/Updates.swift", ["self.canUpgradeUnsigned = canUpgradeUnsigned ?? { false }"], "fork-macos-updater");
  assertIncludes(failures, root, "desktop/windows/AppUpdater.cs", ["return false;"], "fork-windows-updater");

  return failures;
}

if (isMainModule(import.meta.url)) {
  const failures = verifyForkCustomizations();
  if (failures.length > 0) {
    console.error(`Fork customization checks failed:\n- ${failures.join("\n- ")}`);
    process.exit(1);
  }
  console.log("Verified all fork customizations (MeowX core, Debian mirrors, Cloudflare DoH, fork update channel).");
}
