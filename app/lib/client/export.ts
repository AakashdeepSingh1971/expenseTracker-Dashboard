"use client";

import type { PersonalExpense } from "./ledger";
import { groupByBook, sanitizeSheetName, type Book, type MonthBalance } from "@/lib/books";
import type { EntryKind } from "@/lib/categories";
import { formatMonth } from "@/lib/money";

// Both exports are built on the device from already-decrypted data.

const headers = (kind: EntryKind) => ["Type", "Ledger", "Date", kind === "credit" ? "Source" : "Category", "Note", "Amount (INR)"];

function rows(expenses: PersonalExpense[], books: Book[], kind: EntryKind) {
  const name = new Map(books.map((b) => [b.id, b.name]));
  const type = kind === "credit" ? "Cr" : "Dr";
  return expenses.map((e) => [type, name.get(e.bookId) ?? "", e.date, e.category, e.note, e.amount / 100] as const);
}

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Prefix cells that spreadsheet apps would run as formulas (CSV injection).
function csvCell(v: string | number) {
  let s = String(v);
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function exportCSV(expenses: PersonalExpense[], books: Book[], filename: string, kind: EntryKind = "debit") {
  const lines = [headers(kind), ...rows(expenses, books, kind)].map((r) => r.map(csvCell).join(","));
  // BOM so Excel opens the ₹ symbol and Indian text correctly.
  download(new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }), filename);
}

interface XlsxOptions {
  kind?: EntryKind;
  /** The month's brought forward / Cr / Dr / carried forward, added as a "Balance" sheet. */
  balance?: MonthBalance | null;
  month?: string;
  /** Also add every credit on an "Income" sheet (the full export from Settings). */
  credits?: PersonalExpense[];
}

/**
 * One sheet per ledger (rows + total). With more than one ledger, an "All ledgers" sheet comes first:
 * rows grouped by ledger, a subtotal under each group and a grand total that adds the subtotals.
 * When a month's balance is given, a "Balance" sheet comes first: brought forward + Cr − Dr = carried forward.
 */
export async function exportXLSX(expenses: PersonalExpense[], books: Book[], filename: string, opts: XlsxOptions = {}) {
  const kind = opts.kind ?? "debit";
  const ExcelJS = (await import("exceljs")).default; // loaded only when someone exports
  type Sheet = import("exceljs").Worksheet;
  const wb = new ExcelJS.Workbook();
  const groups = groupByBook(expenses, books);
  const used = new Set<string>();
  const money = "₹#,##,##0.00;-₹#,##,##0.00";

  if (opts.balance && opts.month) {
    const b = opts.balance;
    const ws = wb.addWorksheet(sanitizeSheetName("Balance", used));
    ws.columns = [{ key: "label", width: 28 }, { key: "amount", width: 16, style: { numFmt: money } }];
    ws.addRow({ label: formatMonth(opts.month) }).font = { bold: true };
    ws.addRow({ label: "Brought forward", amount: b.opening / 100 });
    ws.addRow({ label: "Credit (Cr), money in", amount: b.credit / 100 });
    ws.addRow({ label: "Debit (Dr), money out", amount: b.debit / 100 });
    const close = ws.addRow({ label: "Balance carried forward", amount: { formula: "B2+B3-B4", result: b.closing / 100 } });
    close.font = { bold: true };
  }

  const newSheet = (name: string): Sheet => {
    const ws = wb.addWorksheet(sanitizeSheetName(name, used), { views: [{ state: "frozen", ySplit: 1 }] });
    ws.columns = [
      { header: "Date", key: "date", width: 13, style: { numFmt: "dd-mmm-yyyy" } },
      { header: kind === "credit" ? "Source" : "Category", key: "category", width: 16 },
      { header: "Note", key: "note", width: 40 },
      { header: kind === "credit" ? "Credit (INR)" : "Debit (INR)", key: "amount", width: 15, style: { numFmt: money } },
    ];
    ws.getRow(1).font = { bold: true };
    return ws;
  };
  // Notes are written as plain strings, so a leading "=" stays text, never a formula.
  // Uses the numbers ExcelJS gives each new row, so blank spacer rows can't shift the SUM ranges.
  const addExpenseRows = (ws: Sheet, list: PersonalExpense[]) => {
    let first = 0;
    let last = 0;
    for (const e of list) {
      // ExcelJS stores dates as UTC. Local midnight in India is the previous day in UTC, so build the date in UTC.
      const [y, m, d] = e.date.split("-").map(Number);
      const row = ws.addRow({ date: new Date(Date.UTC(y, m - 1, d)), category: e.category, note: e.note, amount: e.amount / 100 });
      first ||= row.number;
      last = row.number;
    }
    return { first, last };
  };

  if (groups.length > 1) {
    const all = newSheet("All ledgers");
    const subtotalCells: string[] = [];
    for (const g of groups) {
      const heading = all.addRow({ date: g.book.name });
      heading.font = { bold: true };
      const { first, last } = addExpenseRows(all, g.rows);
      const sub = all.addRow({ note: `${g.book.name} subtotal`, amount: { formula: `SUM(D${first}:D${last})`, result: g.total / 100 } });
      sub.font = { bold: true };
      subtotalCells.push(`D${sub.number}`);
      all.addRow({});
    }
    const grand = groups.reduce((a, g) => a + g.total, 0);
    const total = all.addRow({ note: "Total, all ledgers", amount: { formula: subtotalCells.join("+"), result: grand / 100 } });
    total.font = { bold: true };
  }

  for (const g of groups) {
    const ws = newSheet(g.book.name);
    const { first, last } = addExpenseRows(ws, g.rows);
    const total = ws.addRow({ note: `${g.book.name} total`, amount: { formula: `SUM(D${first}:D${last})`, result: g.total / 100 } });
    total.font = { bold: true };
  }

  // Full export from Settings: every credit on one "Income" sheet, with its ledger and a total.
  if (opts.credits?.length) {
    const ws = wb.addWorksheet(sanitizeSheetName("Income", used), { views: [{ state: "frozen", ySplit: 1 }] });
    ws.columns = [
      { header: "Date", key: "date", width: 13, style: { numFmt: "dd-mmm-yyyy" } },
      { header: "Ledger", key: "ledger", width: 16 },
      { header: "Source", key: "category", width: 16 },
      { header: "Note", key: "note", width: 40 },
      { header: "Credit (INR)", key: "amount", width: 15, style: { numFmt: money } },
    ];
    ws.getRow(1).font = { bold: true };
    const name = new Map(books.map((b) => [b.id, b.name]));
    const sorted = [...opts.credits].sort((a, b) => a.date.localeCompare(b.date));
    for (const c of sorted) {
      const [y, m, d] = c.date.split("-").map(Number);
      ws.addRow({ date: new Date(Date.UTC(y, m - 1, d)), ledger: name.get(c.bookId) ?? "", category: c.category, note: c.note, amount: c.amount / 100 });
    }
    const sum = sorted.reduce((a, c) => a + c.amount, 0);
    ws.addRow({ note: "Total income", amount: { formula: `SUM(E2:E${sorted.length + 1})`, result: sum / 100 } }).font = { bold: true };
  }

  const buf = await wb.xlsx.writeBuffer();
  download(
    new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
    filename,
  );
}

/** Everything on the device in one CSV: debits then credits, told apart by the Type column (Dr / Cr). */
export function exportAllCSV(debits: PersonalExpense[], credits: PersonalExpense[], books: Book[], filename: string) {
  const head = ["Type", "Ledger", "Date", "Category or source", "Note", "Amount (INR)"];
  const lines = [head, ...rows(debits, books, "debit"), ...rows(credits, books, "credit")].map((r) => r.map(csvCell).join(","));
  download(new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }), filename);
}
