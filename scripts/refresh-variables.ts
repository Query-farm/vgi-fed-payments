/** Explicitly refresh the public edition schema inventory; stores headers, never respondent data. */
import { join } from "node:path";
import { hash } from "../src/data/source.ts";
import { archiveMember, archiveMembers, parseCsv } from "../src/data/workbook.ts";
import { registry } from "../src/datasets.ts";

const inventory = [];
for (let edition = 2020; edition <= 2025; edition++) {
  const files = await registry.files(`dcpc_${edition}`);
  for (const [level, part] of [
    ["respondent", "indlevel"],
    ["day", "daylevel"],
    ["transaction", "tranlevel"],
  ] as const) {
    let file = files.find((f) => f.format === "csv" && f.url.includes(part));
    let member = "";
    if (!file) {
      file = files.find(
        (f) =>
          f.format === "zip" &&
          (f.url.endsWith("-public-csv.zip") || f.url.endsWith("-diary-of-consumer-payment-choice.zip")),
      );
      if (!file) throw new Error(`No public CSV source for ${edition}/${level}`);
      const archive = await registry.sources.get(file.url);
      const matches = archiveMembers(archive.bytes).filter((m) => m.name.includes(part) && /\.csv$/i.test(m.name));
      if (matches.length !== 1 || !matches[0]) throw new Error(`Ambiguous CSV archive members for ${edition}/${level}`);
      member = matches[0].name;
    }
    const artifact = await registry.sources.get(file.url);
    const data = member ? archiveMember(artifact.bytes, member) : artifact.bytes;
    const columns = parseCsv(new TextDecoder("utf-8", { fatal: true }).decode(data))[0];
    if (!columns?.includes("id") || new Set(columns).size !== columns.length)
      throw new Error(`Invalid headers for ${edition}/${level}`);
    inventory.push({
      edition,
      level,
      sourceUrl: file.url,
      sourceSha256: artifact.sha256,
      member,
      memberSha256: hash(data),
      reviewedAt: artifact.retrievedAt,
      columns,
    });
    console.error(`Reviewed ${edition}/${level}: ${columns.length} variables`);
  }
}
await Bun.write(join(import.meta.dir, "../src/variables.json"), `${JSON.stringify(inventory, null, 2)}\n`);
