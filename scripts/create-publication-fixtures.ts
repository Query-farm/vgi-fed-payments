/** Rebuild synthetic publication fixtures. No downloaded research records are committed. */
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { zipSync } from "fflate";
import * as XLSX from "xlsx";
import { hash } from "../src/data/source.ts";

const root = join(import.meta.dir, "../test/fixtures");
await mkdir(root, { recursive: true });
const landing =
  "https://www.atlantafed.org/research-and-data/surveys/survey-and-diary-of-consumer-payment-choice/2023-survey-and-diary";
const url =
  "https://www.atlantafed.org/-/media/Project/Atlanta/FRBA/Documents/research-and-data/surveys/consumer-payments/survey-diary-consumer-payment-choice/2023/dcpc_2023_tranlevel_public_xls.csv";
const portal = "https://www.atlantafed.org/research-and-data/surveys/survey-and-diary-of-consumer-payment-choice";
const workbook = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(
  workbook,
  XLSX.utils.aoa_to_sheet([
    ["id", "value", "weight", "missing"],
    ...Array.from({ length: 5000 }, (_, i) => [
      String(i).padStart(6, "0"),
      i === 0 ? "9007199254740993" : i,
      1.25,
      i % 2 ? null : "#N/A",
    ]),
  ]),
  "data",
);
XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([]), "Empty");
for (const [source, bytes] of [
  [portal, new TextEncoder().encode(`<html><a href="${url}">Synthetic public source</a></html>`)],
  [landing, new TextEncoder().encode(`<html><a href="${url}">Synthetic publication fixture</a></html>`)],
  [
    url,
    new TextEncoder().encode(
      "id,value,weight,missing\n" +
        Array.from({ length: 5000 }, (_, i) =>
          [String(i).padStart(6, "0"), i === 0 ? "9007199254740993" : i, "1.25", i % 2 ? "" : "#N/A"].join(","),
        ).join("\n"),
    ),
  ],
] as const) {
  await Bun.write(join(root, `${hash(source)}.bin`), bytes);
  await Bun.write(
    join(root, `${hash(source)}.json`),
    `${JSON.stringify({ url: source, retrievedAt: "2026-12-04T12:00:00.000Z", kind: "synthetic" }, null, 2)}\n`,
  );
}

// A small synthetic archive exercises the same parser and catalog path as published ZIP bundles.
const archiveUrl =
  "https://www.atlantafed.org/-/media/Project/Atlanta/FRBA/Documents/research-and-data/surveys/consumer-payments/survey-diary-consumer-payment-choice/2025/dcpc-2025-public-csv.zip";
const archiveLanding =
  "https://www.atlantafed.org/research-and-data/surveys/survey-and-diary-of-consumer-payment-choice";
const archiveBytes = zipSync({
  "dcpc_2025_tranlevel_public.csv": new TextEncoder().encode(
    "id,diary_day,date,tran,pi,amnt\n001,1,2025-10-01,01,1,12.34\n001,1,2025-10-01,02,3,NA\n002,2,2025-10-02,01,6,9007199254740993.25\n001,1,2025-10-01,01,2,42\n",
  ),
  "dcpc_2025_daylevel_public.csv": new TextEncoder().encode(
    "id,diary_day,date,daily_weight,daily_weight_all,ind_weight,ind_weight_all,dow_weight,dow_weight_all\n001,1,2025-10-01,1.25,1.5,.75,1,NA,NA\n002,2,2025-10-02,2,2.5,1,1.5,NA,NA\n",
  ),
  "dcpc_2025_indlevel_public.csv": new TextEncoder().encode("id,ind_weight,ind_weight_all\n001,.75,1\n002,1,1.5\n"),
});
const landingPath = join(root, `${hash(archiveLanding)}.bin`);
const oldHtml = `<html><a href="${url}">Synthetic base file</a></html>`;
await Bun.write(landingPath, oldHtml + `<a href="${archiveUrl}">Synthetic archive</a>`);
for (const source of [archiveLanding, archiveUrl]) {
  if (source === archiveUrl) await Bun.write(join(root, `${hash(source)}.bin`), archiveBytes);
  await Bun.write(
    join(root, `${hash(source)}.json`),
    `${JSON.stringify({ url: source, retrievedAt: "2026-12-04T12:00:00.000Z", kind: "synthetic" }, null, 2)}\n`,
  );
}
