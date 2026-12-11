// Usage: node scripts/release.mjs 0.2.0
// Sets the version in Cargo.toml (app + scanner) and package.json, regenerates
// THIRD-PARTY-NOTICES.md, and commits.
// Push to main, then publish with GitHub → Actions → Release → Run workflow;
// every installed copy of Kakusei then offers the update.
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const version = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(version ?? "")) {
  console.error("Usage: node scripts/release.mjs <major.minor.patch>   e.g. 0.2.0");
  process.exit(1);
}
const run = (cmd) => execSync(cmd, { stdio: "inherit" });

if (execSync("git status --porcelain").toString().trim()) {
  console.error("Commit or stash your changes first.");
  process.exit(1);
}

const cargo = readFileSync("Cargo.toml", "utf8");
const updated = cargo.replace(/(\[workspace\.package\][^[]*?version\s*=\s*")[^"]+(")/, `$1${version}$2`);
if (updated === cargo) {
  console.error("Could not find [workspace.package] version in Cargo.toml (or it is already " + version + ").");
  process.exit(1);
}
writeFileSync("Cargo.toml", updated);

run(`npm version ${version} --no-git-tag-version --allow-same-version`);
run("cargo update --workspace");
// The licenses of the libraries that ship with this version.
run("node scripts/third-party-notices.mjs");
run("git add Cargo.toml Cargo.lock package.json package-lock.json THIRD-PARTY-NOTICES.md");
run(`git commit -m "Release v${version}"`);
console.log(`\nVersion set to ${version}. Next: git push, then GitHub → Actions → Release → Run workflow.`);
