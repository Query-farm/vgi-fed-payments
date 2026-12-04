import { expect, test } from "bun:test";
import { missing, paymentDate, paymentLayout } from "../src/payments.ts";
import inventory from "../src/variables.json";

test("missing codes remain distinct from zero and respondent identifiers stay text", () => {
  expect(["", "NA", ".", "0", "001"].map(missing)).toEqual([null, null, null, "0", "001"]);
});
test("payment dates support explicit ISO and US calendar formats without timezone conversion", () => {
  expect(paymentDate("2025-10-01")?.toISOString()).toBe("2025-10-01T00:00:00.000Z");
  expect(paymentDate("10/1/2025")?.toISOString()).toBe("2025-10-01T00:00:00.000Z");
  expect(paymentDate(null)).toBeNull();
  expect(() => paymentDate("2025-02-30")).toThrow("calendar date");
});
test("each observation level requires its actual source keys", () => {
  expect(paymentLayout(["id", "ind_weight"], "respondent").get("id")).toBe(0);
  expect(() => paymentLayout(["id", "tran", "amnt"], "transaction")).toThrow("diary_day");
  expect(() => paymentLayout(["id", "id"], "respondent")).toThrow("unique");
});
test("all reviewed source editions satisfy the supported typed layout", () => {
  expect(inventory).toHaveLength(18);
  for (const edition of inventory) {
    expect(paymentLayout(edition.columns, edition.level).has("id")).toBe(true);
    expect(edition.sourceSha256).toMatch(/^[0-9a-f]{64}$/);
  }
});
