// Usage: node scripts/release.mjs 0.2.0
// Sets the version in Cargo.toml (app + scanner) and package.json, commits,
// and tags v0.2.0. Pushing the tag (git push origin main --tags) publishes
// the release and every installed copy of LagLens offers the update.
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
run("git add Cargo.toml Cargo.lock package.json package-lock.json");
run(`git commit -m "Release v${version}"`);
run(`git tag v${version}`);
console.log(`\nTagged v${version}. Publish it with:  git push origin main --tags`);
