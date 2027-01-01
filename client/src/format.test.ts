import { describe, expect, test } from "bun:test";
import {
  dateToText,
  formatAmount,
  formatPercent,
  formatShort,
  formatSignedAmount,
  moneyToText,
  parseDecimal,
  parseMoney,
  parseOptionalMoney,
  parseWhole,
  readDate,
  shiftDate,
  shiftMonth,
} from "./format";

describe("parseMoney", () => {
  test("reads rupees and paise exactly", () => {
    expect(parseMoney("1,23,456.7", "Amount")).toBe(12345670);
    expect(parseMoney("₹ 0.29", "Amount")).toBe(29);
    expect(parseMoney("1005", "Amount")).toBe(100500);
    for (const text of ["50000", "50 000", "50,000", "₹50,000"]) {
      expect(parseMoney(text, "Amount")).toBe(5000000);
    }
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

test("amounts use Indian grouping and a clear sign", () => {
  expect(formatAmount(12345678900)).toBe("12,34,56,789.00");
  expect(formatAmount(-1205)).toBe("−12.05");
  expect(formatSignedAmount(1205)).toBe("+12.05");
  expect(formatSignedAmount(0)).toBe("0.00");
});

test("chart labels use thousands, lakhs and crores", () => {
  expect(formatShort(0)).toBe("0");
  expect(formatShort(95000)).toBe("950");
  expect(formatShort(5000000)).toBe("50 K");
  expect(formatShort(84000000)).toBe("8.4 L");
  expect(formatShort(-1250000000)).toBe("−1.25 Cr");
});

test("percentages keep one decimal and a clear sign", () => {
  expect(formatPercent(33.333)).toBe("33.3%");
  expect(formatPercent(-5)).toBe("−5.0%");
});

describe("readDate", () => {
  const reference = "2026-12-31";

  test("fills in the missing month and year", () => {
    expect(readDate("5", reference)).toBe("2026-12-05");
    expect(readDate("5/11", reference)).toBe("2026-11-05");
    expect(readDate("05/11/25", reference)).toBe("2025-11-05");
    expect(readDate("5-11-2025", reference)).toBe("2025-11-05");
  });

  test("rejects dates that don't exist", () => {
    for (const text of ["", "0", "31/11", "29/02/2026", "5/13", "5/11/202", "soon"]) {
      expect(readDate(text, reference)).toBe("");
    }
  });

  test("reverses dateToText", () => {
    expect(readDate(dateToText("2024-02-29"), reference)).toBe("2024-02-29");
  });
});

test("shiftDate crosses months and years", () => {
  expect(shiftDate("2026-12-31", 1)).toBe("2027-01-01");
  expect(shiftDate("2024-03-01", -1)).toBe("2024-02-29");
});

test("shiftMonth gives the first day of another month", () => {
  expect(shiftMonth("2026-12-31", 1)).toBe("2027-01-01");
  expect(shiftMonth("2027-01-15", -1)).toBe("2026-12-01");
  expect(shiftMonth("2027-01-31", 1)).toBe("2027-02-01");
});
