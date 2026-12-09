// Run with `node --test packaging/windows/tests/dependency-licenses.test.mjs`.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, "dependency-licenses.mjs");
const REPO = join(HERE, "..", "..", "..");
const dirs = [];
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

const REGISTRY = "registry+https://github.com/rust-lang/crates.io-index";
const pkg = (name, license, source = REGISTRY, version = "1.0.0") => ({ id: `${name} ${version}`, name, version, license, source });
const padding = (n = 100) => Array.from({ length: n }, (_, i) => pkg(`pad${i}`, "MIT"));

/** Runs the script on `packages` (padded to 100 unless `pad` is false) and returns code, stderr and the report. */
function run(packages, { pad = true } = {}) {
  const all = pad ? [...packages, ...padding()] : packages;
  const dir = mkdtempSync(join(tmpdir(), "dep-licenses-"));
  dirs.push(dir);
  writeFileSync(join(dir, "meta.json"), JSON.stringify({ packages: all, resolve: { nodes: all.map((p) => ({ id: p.id })) } }));
  const out = spawnSync(process.execPath, [SCRIPT, join(dir, "meta.json"), join(dir, "out.txt")], { encoding: "utf8" });
  return { code: out.status, out: out.stdout, err: out.stderr, report: () => readFileSync(join(dir, "out.txt"), "utf8") };
}
const passes = (license, name = "x") => {
  const r = run([pkg(name, license)]);
  assert.equal(r.code, 0, `${license}: ${r.err}`);
};
const fails = (license, pattern, name = "x") => {
  const r = run([pkg(name, license)]);
  assert.equal(r.code, 1, `${license} should fail`);
  assert.match(r.err, pattern);
  assert.match(r.err, new RegExp(`${name} 1\\.0\\.0`), "names the crate and version");
  return r;
};

test("allowed licenses pass and are listed with name, version, license and source", () => {
  const r = run([pkg("serde", "MIT OR Apache-2.0"), pkg("option-ext", "MPL-2.0")]);
  assert.equal(r.code, 0, r.err);
  assert.match(r.report(), /^option-ext \| 1\.0\.0 \| MPL-2\.0 \| registry\+/m);
  assert.match(r.report(), /^serde \| 1\.0\.0 \| MIT OR Apache-2\.0 \| registry\+/m);
});

test("every allowlisted identifier passes on its own", () => {
  for (const id of ["MIT", "MIT-0", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "ISC", "Zlib", "Unicode-3.0", "0BSD", "Unlicense", "CC0-1.0", "BSL-1.0", "CDLA-Permissive-2.0"]) passes(id);
});

test("OR passes when one alternative is fully allowed; AND needs every side; parentheses group", () => {
  passes("MIT OR Apache-2.0");
  passes("Apache-2.0 AND MIT");
  passes("(Apache-2.0 OR MIT) AND BSD-3-Clause");
  passes("(MIT OR Apache-2.0) AND Unicode-3.0");
  passes("Zlib OR Apache-2.0 OR MIT");
  passes("MIT OR Weird-1.0"); // one fully allowed alternative is enough when nothing is GPL-family
  fails("Weird-1.0 AND MIT", /unknown license identifier Weird-1\.0/);
  fails("(MIT OR Apache-2.0) AND Weird-1.0", /Weird-1\.0/);
  fails("Weird-1.0 OR Other-2.0", /Weird-1\.0/);
});

test("the legacy `/` separator behaves like OR, with or without spaces", () => {
  passes("MIT/Apache-2.0");
  passes("Apache-2.0 / MIT");
  passes("Unlicense/MIT");
  fails("Weird-1.0/Other-2.0", /unknown license identifier/);
  passes("MIT/Weird-1.0");
});

test("WITH: the license and the exception must both be allowed", () => {
  passes("Apache-2.0 WITH LLVM-exception");
  passes("Apache-2.0 WITH LLVM-exception OR Apache-2.0 OR MIT");
  fails("Apache-2.0 WITH Classpath-exception-2.0", /unknown license identifier Classpath-exception-2\.0/);
  fails("Weird-1.0 WITH LLVM-exception", /Weird-1\.0/);
});

test("an unknown identifier, an unnamed license and an empty field fail and the expression is printed", () => {
  const r = fails("Weird-1.0", /unknown license identifier Weird-1\.0/);
  assert.match(r.err, /Weird-1\.0/);
  fails("SEE LICENSE IN LICENSE.md", /x 1\.0\.0/);
  fails("MIT AND", /invalid license expression/);
  fails("(MIT OR Apache-2.0", /invalid license expression/);
  fails("MIT Apache-2.0", /invalid license expression/);
  fails("mit", /unknown license identifier mit/);
  for (const license of [null, "", "  "]) {
    const r = run([pkg("nolicense", license)]);
    assert.equal(r.code, 1);
    assert.match(r.err, /nolicense 1\.0\.0: empty license field/);
  }
});

test("GPL, AGPL and LGPL fail even next to an allowed alternative", () => {
  for (const license of ["GPL-3.0-only", "AGPL-3.0-or-later", "LGPL-2.1", "MIT OR GPL-2.0", "GPL-2.0-or-later WITH Classpath-exception-2.0", "Apache-2.0 OR LGPL-3.0+"]) {
    fails(license, /GPL-family/, "bad");
  }
});

test("MPL-2.0 is allowed only for the crate option-ext, any version", () => {
  const r = run([pkg("option-ext", "MPL-2.0", REGISTRY, "9.9.9")]);
  assert.equal(r.code, 0, r.err);
  assert.equal(run([pkg("option-ext", "MPL-2.0 OR MIT")]).code, 0);
  const other = fails("MPL-2.0", /MPL-2\.0 is allowed only for option-ext/, "other-mpl");
  assert.match(other.err, /other-mpl 1\.0\.0: .*MPL-2\.0/);
  fails("MPL-2.0 AND MIT", /MPL-2\.0 is allowed only for option-ext/, "other-mpl");
  fails("MPL-2.0", /MPL-2\.0 is allowed only for option-ext/, "option-ext-fork");
  fails("MPL-2.0", /MPL-2\.0 is allowed only for option-ext/, "xoption-ext");
  fails("MIT OR MPL-2.0", /MPL-2\.0 is allowed only for option-ext/, "other-mpl"); // anything else with MPL fails
});

test("a graph with fewer than 100 packages fails, including an empty one", () => {
  const small = run([pkg("a", "MIT"), pkg("b", "MIT")], { pad: false });
  assert.equal(small.code, 1);
  assert.match(small.err, /only 2 packages resolved, expected at least 100/);
  const empty = run([], { pad: false });
  assert.equal(empty.code, 1);
  assert.match(empty.err, /only 0 packages resolved, expected at least 100/);
  const noGraph = mkdtempSync(join(tmpdir(), "dep-licenses-"));
  dirs.push(noGraph);
  writeFileSync(join(noGraph, "m.json"), JSON.stringify({ packages: padding(150) }));
  const out = spawnSync(process.execPath, [SCRIPT, join(noGraph, "m.json"), join(noGraph, "o.txt")], { encoding: "utf8" });
  assert.equal(out.status, 1, "packages without a resolved graph do not count");
  assert.match(out.stderr, /only 0 packages resolved/);
});

test("packages outside the resolved Windows graph are not listed or judged", () => {
  const dir = mkdtempSync(join(tmpdir(), "dep-licenses-"));
  dirs.push(dir);
  const used = [...padding(), pkg("used", "MIT")];
  const meta = { packages: [...used, pkg("linux-only", "GPL-3.0")], resolve: { nodes: used.map((p) => ({ id: p.id })) } };
  writeFileSync(join(dir, "m.json"), JSON.stringify(meta));
  const out = spawnSync(process.execPath, [SCRIPT, join(dir, "m.json"), join(dir, "o.txt")], { encoding: "utf8" });
  assert.equal(out.status, 0, out.stderr);
  assert.doesNotMatch(readFileSync(join(dir, "o.txt"), "utf8"), /linux-only/);
});

test("missing arguments exit 2", () => {
  assert.equal(spawnSync(process.execPath, [SCRIPT], { encoding: "utf8" }).status, 2);
});

// The real graph: `cargo metadata --locked` reads Cargo.lock and the crates' manifests; it builds nothing. It tries the local
// registry first (--offline). A fresh machine, such as a hosted runner, has no registry cache, so it then retries with the
// network, still --locked. The assertions below are the same either way.
const cargo = spawnSync("cargo", ["--version"], { encoding: "utf8" });
test("the real Windows dependency graph passes today", { skip: cargo.status !== 0 && "cargo is not available" }, () => {
  const dir = mkdtempSync(join(tmpdir(), "dep-licenses-real-"));
  dirs.push(dir);
  const metadata = (extra) => spawnSync("cargo", ["metadata", "--locked", ...extra, "--format-version", "1", "--filter-platform", "x86_64-pc-windows-msvc"], { cwd: REPO, encoding: "utf8", maxBuffer: 1 << 28 });
  let meta = metadata(["--offline"]);
  if (meta.status !== 0) meta = metadata([]);
  assert.equal(meta.status, 0, meta.stderr);
  writeFileSync(join(dir, "meta.json"), meta.stdout);
  const out = spawnSync(process.execPath, [SCRIPT, join(dir, "meta.json"), join(dir, "out.txt")], { encoding: "utf8" });
  assert.equal(out.status, 0, out.stderr);
  assert.match(out.stdout, /dependency-licenses: \d{3,} packages/);
  assert.match(readFileSync(join(dir, "out.txt"), "utf8"), /^option-ext \| [\d.]+ \| MPL-2\.0 \|/m);
});
