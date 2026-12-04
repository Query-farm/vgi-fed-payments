/** Public payment microdata with explicit edition keys and unselected survey weights. */
import { dateDay, decimal128, float64, int32, timestampMillis, utf8 } from "@query-farm/vgi";
import { integer, str } from "./data/publications.ts";
import { hash, provenance, SourceError } from "./data/source.ts";
import { asTable, PROVENANCE, rowsFunction } from "./data/table.ts";
import { date, decimal, number } from "./data/values.ts";
import { archiveMember, parseCsv } from "./data/workbook.ts";
import { registry } from "./datasets.ts";
import inventory from "./variables.json";

const WEIGHTS = [
  "ind_weight",
  "ind_weight_all",
  "daily_weight",
  "daily_weight_all",
  "dow_weight",
  "dow_weight_all",
] as const;
const LEVEL_PARTS: Record<string, string> = { respondent: "indlevel", day: "daylevel", transaction: "tranlevel" };
export const missing = (value: string | undefined): string | null =>
  value === undefined || ["", "NA", "#N/A", "."].includes(value) ? null : value;

export function paymentDate(raw: string | null): Date | null {
  if (raw === null) return null;
  const slash = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw);
  return date(slash ? `${slash[3]}-${slash[1]?.padStart(2, "0")}-${slash[2]?.padStart(2, "0")}` : raw, "payment date");
}

export function paymentLayout(headers: string[], level: string) {
  if (!LEVEL_PARTS[level]) throw new SourceError(`Unknown record level: ${level}`);
  if (new Set(headers).size !== headers.length || headers.some((h) => !h))
    throw new SourceError("Payment CSV headers must be unique and nonblank");
  const required = [
    "id",
    ...(level === "respondent" ? [] : ["diary_day", "date"]),
    ...(level === "transaction" ? ["tran", "amnt", "pi"] : []),
  ];
  for (const name of required)
    if (!headers.includes(name)) throw new SourceError(`Payment ${level} CSV is missing required column ${name}`);
  return new Map(headers.map((name, i) => [name, i]));
}

export const paymentRecords = rowsFunction<{ edition: number; record_level: string; file_id: string; member: string }>({
  name: "payment_records",
  title: "Payment Microdata",
  category: "research",
  paged: true,
  description:
    "Read public respondent, diary-day or transaction records with edition keys, exact amounts and original survey weights.",
  docs: "Read public respondent, diary-day or transaction CSVs from one survey edition. Discover exact file and archive-member identifiers in the publication directory before querying. Respondent IDs remain text. Include edition when joining survey files. Published respondent/day/transaction identifiers are not enforced as unique: the reviewed 2025 transaction CSV contains repeated natural keys. record_id identifies the exact source row within a content version, and every published row is preserved. Transaction records include expenditures, transfers and income; use the source codebook to select the analytical population. Amounts are exact nominal US dollars in `DECIMAL(38,6)` without inflation adjustment. Weights retain their original names and are never selected or applied automatically; transaction files usually require a join to day or respondent weights using the appropriate edition keys. Read the edition codebook to select the correct weight and population. Absent fields and source missing codes become NULL in typed columns; record_json preserves every original field and missing code. A matching variable name across years does not guarantee matching questionnaire wording or categories.",
  keywords: "consumer payments, survey, diary, microdata, weights, transactions, respondents",
  args: { edition: int32, record_level: utf8(), file_id: utf8(), member: utf8() },
  argDefaults: { member: "" },
  argDocs: {
    edition: "Survey edition, 2020–2025.",
    record_level: "respondent, day or transaction.",
    file_id: "Exact file identifier from the matching dcpc_ edition.",
    member: "Exact public CSV member of a ZIP, or empty for a direct CSV.",
  },
  argConstraints: {
    edition: { ge: 2020, le: 2025 },
    record_level: { choices: ["respondent", "day", "transaction"] },
    file_id: { pattern: "^[0-9a-f]{20}$" },
  },
  columns: [
    integer("edition", "Survey edition, part of every public-record key."),
    str("record_level", "respondent, day or transaction."),
    str(
      "record_id",
      "SHA-256 identity of edition, level, artifact content hash, member and source row; unique within a file version.",
    ),
    str(
      "respondent_id",
      "Source id retained as text; use edition for file joins and consult codebooks for longitudinal linkage.",
    ),
    { name: "diary_day", type: int32, sql: "INTEGER", description: "Original diary-day number when present." },
    str("transaction_id", "Original tran identifier within respondent, edition and diary day.", true),
    { name: "payment_date", type: dateDay(), sql: "DATE", description: "Source diary/transaction date, when present." },
    str("payment_instrument_code", "Original pi code; consult the edition codebook.", true),
    {
      name: "amount_usd",
      type: decimal128(38, 6),
      sql: "DECIMAL(38,6)",
      description: "Original amnt in nominal US dollars; null when absent or missing.",
    },
    ...WEIGHTS.map((name) => ({
      name,
      type: float64(),
      sql: "DOUBLE",
      description: `Original ${name} value, unmodified and unapplied; null when absent or missing.`,
    })),
    str("record_json", "Original column names and source strings; source missing codes are retained."),
    integer("source_row", "One-based CSV row including its header."),
    str("archive_member", "Exact archive member, or empty for direct CSV."),
    ...PROVENANCE,
  ],
  load: async (a, window) => {
    const { artifact, file } = await registry.artifact(`dcpc_${a.edition}`, a.file_id);
    const filename = a.member || new URL(file.url).pathname;
    if (!/\.csv$/i.test(filename) || !filename.includes(LEVEL_PARTS[a.record_level] ?? "__unsupported__"))
      throw new SourceError("Select the public CSV file/member for the requested record_level");
    const csv = parseCsv(
      new TextDecoder("utf-8", { fatal: true }).decode(
        a.member ? archiveMember(artifact.bytes, a.member) : artifact.bytes,
      ),
    );
    const header = csv[0];
    if (!header) throw new SourceError("Payment CSV has no header");
    const positions = paymentLayout(header, a.record_level);
    return (function* () {
      const end = Math.min(csv.length - 1, window.offset + window.limit);
      for (let i = window.offset; i < end; i++) {
        const values = csv[i + 1];
        if (!values || values.length !== header.length)
          throw new SourceError(`Payment CSV width differs at source row ${i + 2}`);
        const get = (name: string) => {
          const p = positions.get(name);
          return p === undefined ? null : missing(values[p]);
        };
        const id = get("id");
        if (id === null) throw new SourceError(`Missing respondent id at source row ${i + 2}`);
        const day = number(get("diary_day"), "diary_day");
        if (day !== null && (!Number.isInteger(day) || day < 0 || day > 31)) throw new SourceError("Invalid diary_day");
        yield {
          edition: a.edition,
          record_level: a.record_level,
          record_id: hash(JSON.stringify([a.edition, a.record_level, artifact.sha256, a.member, i + 2])),
          respondent_id: id,
          diary_day: day,
          transaction_id: get("tran"),
          payment_date: paymentDate(get("date")),
          payment_instrument_code: get("pi"),
          amount_usd: decimal(get("amnt"), "amnt", 6),
          ...Object.fromEntries(WEIGHTS.map((name) => [name, number(get(name), name)])),
          record_json: JSON.stringify(Object.fromEntries(header.map((name, c) => [name, values[c] ?? null]))),
          source_row: i + 2,
          archive_member: a.member,
          ...provenance(artifact),
        };
      }
    })();
  },
  examples: [
    {
      sql: "SELECT respondent_id, diary_day, transaction_id, amount_usd FROM fed_payments.research.payment_records(2025, 'transaction', '779699975edbc500fc8a', member := 'dcpc_2025_tranlevel_public.csv') ORDER BY respondent_id, diary_day, transaction_id LIMIT 20",
      description: "Inspect published payment transactions using edition-specific record keys",
    },
  ],
});

const variables = rowsFunction({
  name: "variables_source",
  title: "Survey Variables",
  category: "discovery",
  offline: true,
  description: "Compare the observed CSV variable names across public payment survey editions and record levels.",
  docs: "Offline schema inventory reviewed from the publisher's public 2020–2025 CSV files. Each row identifies a variable's ordinal position, edition, level, source artifact and review time. Compare editions with a full join on record_level and variable_name to find additions or removals. These are observed structural changes, not a semantic harmonization of similarly named variables. Source codebooks remain authoritative for definitions, weights, response categories and missing codes. The source and member hashes identify the inspected bytes; a current download may have been revised since review. Run the explicit schema-refresh script to update this inventory.",
  keywords: "payment survey, dictionary, variables, harmonization, schema changes, weights",
  columns: [
    integer("edition", "Four-digit survey year of the public file."),
    str("record_level", "Respondent, day or transaction observation level."),
    str("variable_name", "Exact source CSV header."),
    integer("column_number", "One-based position in the reviewed source CSV."),
    str("source_url", "Publisher URL of the reviewed CSV or archive."),
    str("source_sha256", "SHA-256 of the downloaded source artifact."),
    str("archive_member", "CSV archive member, or empty for a direct file."),
    str("member_sha256", "SHA-256 of the inspected CSV bytes."),
    {
      name: "reviewed_at",
      type: timestampMillis(),
      sql: "TIMESTAMP_MS",
      nullable: false,
      description: "UTC retrieval time of the inspected schema; not survey publication time.",
    },
  ],
  load: () =>
    inventory.flatMap((entry) =>
      entry.columns.map((name, c) => ({
        edition: entry.edition,
        record_level: entry.level,
        variable_name: name,
        column_number: c + 1,
        source_url: entry.sourceUrl,
        source_sha256: entry.sourceSha256,
        archive_member: entry.member,
        member_sha256: entry.memberSha256,
        reviewed_at: Date.parse(entry.reviewedAt),
      })),
    ),
  examples: [
    {
      sql: "SELECT edition, record_level, count(*) AS variables FROM fed_payments.research.variables GROUP BY edition, record_level ORDER BY edition, record_level",
      description: "Compare variable coverage across survey editions and record levels",
    },
  ],
  executable: [
    {
      sql: "SELECT count(DISTINCT edition || '/' || record_level) AS edition_levels FROM fed_payments.research.variables",
      description: "Verify the inspected schema inventory covers all six editions and three record levels",
      expected_result: [[18]],
    },
  ],
});
export const variablesTable = asTable(variables, "variables", "research", ["edition", "record_level", "variable_name"]);
