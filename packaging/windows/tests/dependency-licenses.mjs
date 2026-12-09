// Dependency license report for the Windows build (issue #31, spec S8).
//
// Reads `cargo metadata --locked --format-version 1 --filter-platform x86_64-pc-windows-msvc`
// output and writes dependency-licenses.txt: name, version, license and source of every package the
// Windows build resolves. It exits 1 (and still writes the report) when a package has an empty license
// field, a GPL, AGPL or LGPL identifier anywhere, an identifier outside the explicit allowlist, MPL-2.0 on any
// crate but option-ext, or when fewer than 100 packages resolved. An OR expression passes when one alternative
// is fully allowed. Text in, text out: no network, nothing executed.
//
// Usage: node dependency-licenses.mjs <metadata.json> <output.txt>

import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Explicit allowlist: the licenses present in the audited graph. Anything else fails until a person reviews it.
const LICENSES = new Set([
  "MIT", "MIT-0", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "ISC", "Zlib", "Unicode-3.0", "0BSD", "Unlicense", "CC0-1.0", "BSL-1.0", "CDLA-Permissive-2.0",
]);
const EXCEPTIONS = new Set(["LLVM-exception"]);
// MPL-2.0 is file-level copyleft: accepted only for this exact crate (unmodified crates.io source, see NOTICE.txt).
const MPL_CRATES = new Set(["option-ext"]);
const MIN_PACKAGES = 100;
const KEYWORDS = new Set(["AND", "OR", "WITH"]);

/**
 * Judges one SPDX expression (OR, AND, WITH, parentheses; the legacy `/` counts as OR; AND binds tighter than OR).
 * @returns {string[]} reasons it is not acceptable; empty when it is.
 */
export function judgeExpression(expression, crate) {
  const tokens = expression.match(/[()/]|[^\s()/]+/g) ?? [];
  const ids = tokens.filter((t) => !"()/".includes(t) && !KEYWORDS.has(t));
  const reasons = [];
  for (const id of ids) {
    if (/GPL/i.test(id)) reasons.push(`GPL-family license ${id}`);
    else if (/^MPL/i.test(id) && !(id === "MPL-2.0" && MPL_CRATES.has(crate))) reasons.push(`${id} is allowed only for ${[...MPL_CRATES].join(", ")}`);
  }
  if (reasons.length) return reasons;

  let pos = 0;
  const unknown = new Set();
  const known = (id, set) => {
    const ok = set.has(id) || (id === "MPL-2.0" && MPL_CRATES.has(crate) && set === LICENSES);
    if (!ok) unknown.add(id);
    return ok;
  };
  const fail = () => { throw new Error("syntax"); };
  const term = () => {
    const t = tokens[pos++];
    if (t === "(") {
      const value = or();
      if (tokens[pos++] !== ")") fail();
      return value;
    }
    if (t === undefined || t === ")" || t === "/" || KEYWORDS.has(t)) fail();
    let value = known(t, LICENSES);
    if (tokens[pos] === "WITH") {
      pos++;
      const exception = tokens[pos++];
      if (exception === undefined || exception === "(" || exception === ")" || exception === "/" || KEYWORDS.has(exception)) fail();
      value = known(exception, EXCEPTIONS) && value;
    }
    return value;
  };
  const and = () => {
    let value = term();
    while (tokens[pos] === "AND") { pos++; value = term() && value; }
    return value;
  };
  const or = () => {
    let value = and();
    while (tokens[pos] === "OR" || tokens[pos] === "/") { pos++; value = and() || value; }
    return value;
  };
  let ok;
  try {
    ok = or();
    if (pos !== tokens.length) fail();
  } catch {
    return [`invalid license expression`];
  }
  if (ok) return [];
  return [...unknown].map((id) => `unknown license identifier ${id}`).concat(unknown.size ? [] : ["no allowed license alternative"]);
}

/** @returns {{ report: string, problems: string[], count: number }} */
export function licenseReport(metadata) {
  const resolved = new Set((metadata.resolve?.nodes ?? []).map((node) => node.id));
  const packages = metadata.packages
    .filter((pkg) => resolved.has(pkg.id))
    .sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
  const problems = [];
  const lines = [
    "# Rust dependency licenses (cargo metadata --locked --filter-platform x86_64-pc-windows-msvc)",
    "# name | version | license | source",
  ];
  if (packages.length < MIN_PACKAGES) problems.push(`only ${packages.length} packages resolved, expected at least ${MIN_PACKAGES}: the dependency graph is missing or incomplete`);
  for (const pkg of packages) {
    const license = (pkg.license ?? "").trim();
    const source = pkg.source ?? "workspace or path";
    lines.push(`${pkg.name} | ${pkg.version} | ${license || "(none)"} | ${source}`);
    if (!license) problems.push(`${pkg.name} ${pkg.version}: empty license field`);
    else for (const reason of judgeExpression(license, pkg.name)) problems.push(`${pkg.name} ${pkg.version}: ${reason} (license: ${license})`);
  }
  return { report: lines.join("\n") + "\n", problems, count: packages.length };
}

if (resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) {
  const [input, output] = process.argv.slice(2);
  if (!input || !output) {
    console.error("usage: node dependency-licenses.mjs <metadata.json> <output.txt>");
    process.exit(2);
  }
  const { report, problems, count } = licenseReport(JSON.parse(readFileSync(input, "utf8")));
  writeFileSync(output, report);
  if (problems.length) {
    for (const problem of problems) console.error(problem);
    console.error(`${problems.length} dependency license problem(s) among ${count} packages`);
    process.exit(1);
  }
  console.log(`dependency-licenses: ${count} packages, every license allowed`);
}
