// Makes the frozen sample lives again (src/life/sample-life.ts) from the engine of the day.
// Run it only on purpose: every preview and many tests are built on her, so their expectations move with her.
//   node scripts/freeze-sample.mjs
import { writeFileSync, readFileSync } from "node:fs";
const { autoplaySample } = await import("../src/life/demo.ts");
const path = new URL("../src/life/sample-life.ts", import.meta.url);
const old = readFileSync(path, "utf8");
const head = old.slice(0, old.indexOf("export const SAMPLE_LIFE"));
writeFileSync(
  path,
  `${head}export const SAMPLE_LIFE = ${JSON.stringify(autoplaySample())} as unknown as Life;\n\nexport const SAMPLE_THREADS_LIFE = ${JSON.stringify(autoplaySample(2))} as unknown as Life;\n`,
);
console.log("Froze the sample lives again. Expect previews and tests built on them to change.");
