import type { CatalogDescriptor } from "@query-farm/vgi";
import { publicationSchema } from "./data/publications.ts";
import { registry } from "./datasets.ts";
import { CATALOG_COMMENT, CATALOG_NAME, CATALOG_TAGS, SCHEMA_TAGS, SOURCE_URL } from "./meta.ts";
import { paymentRecords, variablesTable } from "./payments.ts";
export const CATALOG: CatalogDescriptor = {
  name: CATALOG_NAME,
  comment: CATALOG_COMMENT,
  tags: CATALOG_TAGS,
  sourceUrl: SOURCE_URL,
  schemas: [
    {
      path: ["research"],
      comment: "Payment microdata and observed edition schema changes.",
      functions: [paymentRecords],
      tables: [variablesTable],
      tags: {
        ...SCHEMA_TAGS,
        "vgi.title": "Payment Research",
        "vgi.categories": JSON.stringify([
          { name: "research", title: "Microdata", description: "Public payment records and original weights." },
          {
            name: "discovery",
            title: "Edition Schemas",
            description: "Observed variable availability across editions.",
          },
        ]),
        "vgi.example_queries": JSON.stringify(paymentRecords.meta.examples ?? []),
      },
    },
    publicationSchema(registry, {
      dataset: "dcpc_2023",
      sheet: "data",
      archiveDataset: "dcpc_2025",
      file: "17cc32cfa795a45c4540",
      archive: "779699975edbc500fc8a",
      member: "",
    }),
  ],
};
