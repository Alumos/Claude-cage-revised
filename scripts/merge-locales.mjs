import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { isMainModule } from "./is-main-module.mjs";

const LOCALE_FILE_RE = /^ui\/src\/locales\/[^/]+\.json$/;

function assertStringCatalog(catalog, label) {
  if (!catalog || typeof catalog !== "object" || Array.isArray(catalog)) {
    throw new Error(`${label} catalog must be a JSON object`);
  }
  for (const [key, value] of Object.entries(catalog)) {
    if (typeof value !== "string") {
      throw new Error(`${label} catalog entry "${key}" must be a string`);
    }
  }
}

/**
 * Performs a 3-way merge of flat JSON translation catalogs.
 * Retains upstream ordering, additions, updates, and untouched deletions while
 * preserving every fork addition/modification and rejecting ambiguous dual edits.
 */
export function mergeLocaleCatalog(base, ours, theirs) {
  assertStringCatalog(base, "base");
  assertStringCatalog(ours, "ours");
  assertStringCatalog(theirs, "theirs");

  const merged = { ...theirs };

  for (const [key, baseValue] of Object.entries(base)) {
    if (!Object.hasOwn(ours, key) && Object.hasOwn(merged, key)) {
      if (merged[key] !== baseValue) {
        throw new Error(`Locale conflict on key "${key}": deleted in fork but modified upstream`);
      }
      delete merged[key];
    }
  }

  for (const [key, ourValue] of Object.entries(ours)) {
    const forkChanged = !Object.hasOwn(base, key) || base[key] !== ourValue;
    if (!forkChanged) {
      continue;
    }
    if (Object.hasOwn(theirs, key)) {
      const upstreamChanged = !Object.hasOwn(base, key) || theirs[key] !== base[key];
      if (upstreamChanged && theirs[key] !== ourValue) {
        throw new Error(`Locale conflict on key "${key}": modified in both fork and upstream`);
      }
    }
    merged[key] = ourValue;
  }

  return merged;
}

function readGitStage(stage, file, repoRoot) {
  try {
    const raw = execFileSync("git", ["show", `:${stage}:${file}`], {
      cwd: repoRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return JSON.parse(raw);
  } catch (error) {
    if (stage === 1 && /exists on disk, but not in|does not exist|Path .* not in/.test(String(error.stderr ?? ""))) {
      return {};
    }
    throw new Error(`Failed to read git stage :${stage}:${file}: ${error.message}`);
  }
}

export function resolveConflictedLocales(repoRoot = process.cwd()) {
  const unmerged = execFileSync("git", ["diff", "--name-only", "--diff-filter=U"], {
    cwd: repoRoot,
    encoding: "utf8",
  })
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const nonLocales = unmerged.filter((file) => !LOCALE_FILE_RE.test(file));
  if (nonLocales.length > 0) {
    throw new Error(`Refusing to auto-merge with non-locale conflicts present:\n${nonLocales.join("\n")}`);
  }

  const localeFiles = unmerged.filter((file) => LOCALE_FILE_RE.test(file));
  for (const file of localeFiles) {
    const base = readGitStage(1, file, repoRoot);
    const ours = readGitStage(2, file, repoRoot);
    const theirs = readGitStage(3, file, repoRoot);
    const merged = mergeLocaleCatalog(base, ours, theirs);
    writeFileSync(`${repoRoot}/${file}`, `${JSON.stringify(merged, null, 2)}\n`, "utf8");
    execFileSync("git", ["add", "--", file], { cwd: repoRoot });
  }
  return localeFiles;
}

if (isMainModule(import.meta.url)) {
  const resolved = resolveConflictedLocales();
  console.log(`Merged ${resolved.length} conflicted locale catalog(s).`);
}
