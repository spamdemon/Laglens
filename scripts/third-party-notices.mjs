// Writes THIRD-PARTY-NOTICES.md: every library that ships inside Kakusei (the
// Rust crates in the Windows app and the npm packages in its UI), with its
// license and the license and notice files that came with it.
//
// Run: npm run notices   (needs cargo, and node_modules from npm ci)
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const root = join(dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
const LICENSE_FILE = /^(licen[cs]e|copying|notice|unlicense|copyright)([-._].*)?$/i;

/** The license and notice files in a package folder, as text. */
function licenseFiles(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile() && LICENSE_FILE.test(e.name))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((e) => ({ name: e.name, text: readFileSync(join(dir, e.name), "utf8").replace(/\r\n/g, "\n").trim() }));
}

/** Rust crates the Windows app is built from (normal dependencies, not tests or build tools). */
function rustCrates() {
  const meta = JSON.parse(
    execFileSync("cargo", ["metadata", "--format-version", "1", "--filter-platform", "x86_64-pc-windows-msvc"], {
      cwd: root,
      maxBuffer: 256 * 1024 * 1024,
      encoding: "utf8",
    }),
  );
  const byId = new Map(meta.packages.map((p) => [p.id, p]));
  const nodes = new Map(meta.resolve.nodes.map((n) => [n.id, n]));
  const ours = new Set(meta.workspace_members);
  const app = meta.packages.find((p) => p.name === "kakusei");
  const seen = new Set();
  const todo = [app.id];
  while (todo.length) {
    const id = todo.pop();
    if (seen.has(id)) continue;
    seen.add(id);
    for (const d of nodes.get(id).deps) if (d.dep_kinds.some((k) => k.kind === null)) todo.push(d.pkg);
  }
  return [...seen]
    .filter((id) => !ours.has(id))
    .map((id) => byId.get(id))
    .map((p) => ({
      name: p.name,
      version: p.version,
      license: p.license ?? (p.license_file ? `see ${p.license_file}` : "not stated"),
      home: p.repository ?? p.homepage ?? `https://crates.io/crates/${p.name}`,
      files: licenseFiles(dirname(p.manifest_path)),
    }));
}

/** npm packages bundled into the UI (production dependencies). */
function npmPackages() {
  const lock = JSON.parse(readFileSync(join(root, "package-lock.json"), "utf8"));
  return Object.entries(lock.packages)
    .filter(([path, p]) => path && !p.dev && !p.optional && !p.link)
    .map(([path, p]) => {
      const dir = join(root, path);
      const pkg = existsSync(join(dir, "package.json")) ? JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) : {};
      const repo = typeof pkg.repository === "string" ? pkg.repository : pkg.repository?.url;
      return {
        name: path.replace(/^.*node_modules\//, ""),
        version: p.version,
        license: p.license ?? pkg.license ?? "not stated",
        home: (repo ?? pkg.homepage ?? `https://www.npmjs.com/package/${path.replace(/^.*node_modules\//, "")}`).replace(/^git\+/, ""),
        files: licenseFiles(dir),
      };
    });
}

/** The built-in emulator core (scripts/build-mgba-core.sh): mGBA and the two libraries inside it. */
function builtinCore() {
  const script = readFileSync(join(root, "scripts", "build-mgba-core.sh"), "utf8");
  const tag = script.match(/^MGBA_TAG=(.+)$/m)[1].trim();
  const commit = script.match(/^MGBA_COMMIT=(.+)$/m)[1].trim();
  const dir = join(root, "src-tauri", "cores", "licenses");
  const file = (name) => ({ name, text: readFileSync(join(dir, name), "utf8").replace(/\r\n/g, "\n").trim() });
  const inside = `in mGBA ${tag}`;
  return {
    tag,
    commit,
    parts: [
      { name: "mGBA (libretro core)", version: tag, license: "MPL-2.0", home: `https://github.com/mgba-emu/mgba/tree/${tag}`, files: [file("mGBA-MPL-2.0.txt")] },
      { name: "blip_buf", version: inside, license: "LGPL-2.1", home: "https://code.google.com/archive/p/blip-buf", files: [file("blip_buf-LGPL-2.1.txt")] },
      { name: "inih", version: inside, license: "BSD-3-Clause", home: "https://github.com/benhoyt/inih", files: [file("inih-BSD-3-Clause.txt")] },
    ],
  };
}

const order = (a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version);
const rust = rustCrates().sort(order);
const npm = npmPackages().sort(order);
if (!npm.length) throw new Error("No npm packages found: run npm ci first.");
const core = builtinCore();

// Packages that ship the same license text share one copy of it.
const texts = new Map();
for (const p of [...rust, ...npm, ...core.parts])
  for (const f of p.files) {
    const t = texts.get(f.text) ?? { users: [] };
    t.users.push(`${p.name} ${p.version} (${f.name})`);
    texts.set(f.text, t);
  }
const missing = [...rust, ...npm].filter((p) => !p.files.length);

const row = (p) => `| [${p.name}](${p.home}) | ${p.version} | ${p.license.replace(/\|/g, "/")} |`;
const fence = (t) => {
  const ticks = "`".repeat(Math.max(3, ...[...t.matchAll(/`+/g)].map((m) => m[0].length + 1)));
  return `${ticks}text\n${t}\n${ticks}`;
};

const out = [
  "# Third-party notices",
  "",
  "Kakusei is made with the open-source libraries below. Each is the work of its authors and is used under the license shown;",
  "their license and notice files follow, one copy of each distinct text. This file is generated by `npm run notices` from",
  "`Cargo.lock` and `package-lock.json`.",
  "",
  "Libraries under the Mozilla Public License 2.0 are used unchanged; their source code is available from the links below.",
  "",
  `## Rust crates (${rust.length})`,
  "",
  "| Crate | Version | License |",
  "| --- | --- | --- |",
  ...rust.map(row),
  "",
  `## npm packages in the interface (${npm.length})`,
  "",
  "| Package | Version | License |",
  "| --- | --- | --- |",
  ...npm.map(row),
  "",
  "## Built-in emulator core",
  "",
  `Kakusei.exe includes mGBA's libretro core, built unchanged from mGBA's official source (release ${core.tag}, commit`,
  `${core.commit}) by \`scripts/build-mgba-core.sh\` in Kakusei's repository. It plays Game Boy, Game Boy Color and Game Boy`,
  "Advance games in Kakusei's window once an admin turns it on. blip_buf and inih are compiled into it.",
  "",
  "| Component | Version | License |",
  "| --- | --- | --- |",
  ...core.parts.map(row),
  "",
  `The complete source of the core, blip_buf and inih included, is at https://github.com/mgba-emu/mgba/tree/${core.tag}.`,
  "You may build it yourself, changed or not, with that script; add your build in Kakusei with **Add a core file…** on the",
  "Retro games page and Kakusei's window uses it instead of the built-in one.",
  "",
  "## License texts",
  "",
];
if (missing.length) {
  out.push(
    "These packages don't include a license file; they are used under the license their authors state above, whose standard text",
    "is among the texts below or at https://spdx.org/licenses/:",
    "",
    missing.map((p) => `${p.name} ${p.version} (${p.license})`).join(", "),
    "",
  );
}
for (const [text, t] of [...texts].sort((a, b) => a[1].users[0].localeCompare(b[1].users[0]))) {
  out.push(`### ${t.users.join(", ")}`, "", fence(text), "");
}
writeFileSync(join(root, "THIRD-PARTY-NOTICES.md"), out.join("\n"));
console.log(
  `THIRD-PARTY-NOTICES.md: ${rust.length} crates, ${npm.length} npm packages, mGBA ${core.tag} core, ${texts.size} license texts, ${missing.length} without a file.`,
);
