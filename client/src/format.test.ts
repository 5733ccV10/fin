import { describe, expect, test } from "bun:test";
import { moneyToText, parseDecimal, parseMoney, parseOptionalMoney, parseWhole } from "./format";

describe("parseMoney", () => {
  test("reads rupees and paise exactly", () => {
    expect(parseMoney("1,23,456.7", "Amount")).toBe(12345670);
    expect(parseMoney("₹ 0.29", "Amount")).toBe(29);
    expect(parseMoney("1005", "Amount")).toBe(100500);
    expect(parseMoney("-12.05", "Amount")).toBe(-1205);
  });

  test("rejects anything else", () => {
    for (const text of ["", "abc", "1.234", "1.", "1e5", "--1"]) {
      expect(() => parseMoney(text, "Amount")).toThrow("Amount must be");
    }
  });

  test("treats an empty optional amount as zero", () => {
    expect(parseOptionalMoney(" ", "Charges")).toBe(0);
  });
});

test("moneyToText reverses parseMoney", () => {
  for (const paise of [0, 5, 29, 100, 12345670, -1205, -5]) {
    expect(parseMoney(moneyToText(paise), "Amount")).toBe(paise);
  }
});

test("parseDecimal and parseWhole keep only plain numbers", () => {
  expect(parseDecimal("1,000.1234", "Units")).toBe("1000.1234");
  expect(() => parseDecimal("-1", "Units")).toThrow("Units must be");
  expect(parseWhole("75", "Lot size")).toBe(75);
  expect(() => parseWhole("7.5", "Lot size")).toThrow("Lot size must be");
});
