import assert from "node:assert/strict";
import test from "node:test";
import { mergeLocaleCatalog } from "./merge-locales.mjs";

test("merges fork additions with upstream additions and updates", () => {
  const base = {
    a: "A",
    b: "B",
    c: "C",
  };
  const ours = {
    a: "A",
    b: "B",
    c: "C",
    forkKey: "Fork Value",
  };
  const theirs = {
    a: "A",
    b: "B-upstream",
    c: "C",
    upstreamKey: "Upstream Value",
  };

  assert.deepEqual(mergeLocaleCatalog(base, ours, theirs), {
    a: "A",
    b: "B-upstream",
    c: "C",
    upstreamKey: "Upstream Value",
    forkKey: "Fork Value",
  });
});

test("respects upstream deletion of keys untouched by fork", () => {
  const base = { keep: "K", removeMe: "R" };
  const ours = { keep: "K", removeMe: "R", forkKey: "F" };
  const theirs = { keep: "K", upstreamKey: "U" };

  assert.deepEqual(mergeLocaleCatalog(base, ours, theirs), {
    keep: "K",
    upstreamKey: "U",
    forkKey: "F",
  });
});

test("throws on conflicting edits to the same key instead of silently clobbering", () => {
  const base = { shared: "Original" };
  const ours = { shared: "Fork Edit" };
  const theirs = { shared: "Upstream Edit" };

  assert.throws(
    () => mergeLocaleCatalog(base, ours, theirs),
    /Locale conflict on key "shared"/,
  );
});

test("allows identical concurrent additions on both sides", () => {
  const base = { existing: "E" };
  const ours = { existing: "E", newKey: "Same" };
  const theirs = { existing: "E", newKey: "Same" };

  assert.deepEqual(mergeLocaleCatalog(base, ours, theirs), {
    existing: "E",
    newKey: "Same",
  });
});
