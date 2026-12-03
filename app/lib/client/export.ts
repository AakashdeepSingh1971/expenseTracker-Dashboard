"use client";

import type { PersonalExpense } from "./ledger";
import { groupByBook, sanitizeSheetName, type Book } from "@/lib/books";

// Both exports are built on the device from already-decrypted data.

const HEADERS = ["Ledger", "Date", "Category", "Note", "Amount (INR)"];

function rows(expenses: PersonalExpense[], books: Book[]) {
  const name = new Map(books.map((b) => [b.id, b.name]));
  return expenses.map((e) => [name.get(e.bookId) ?? "", e.date, e.category, e.note, e.amount / 100] as const);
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

export function exportCSV(expenses: PersonalExpense[], books: Book[], filename: string) {
  const lines = [HEADERS, ...rows(expenses, books)].map((r) => r.map(csvCell).join(","));
  // BOM so Excel opens the ₹ symbol and Indian text correctly.
  download(new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }), filename);
}

/**
 * One sheet per ledger (rows + total). With more than one ledger, an "All ledgers" sheet comes first:
 * rows grouped by ledger, a subtotal under each group and a grand total that adds the subtotals.
 */
export async function exportXLSX(expenses: PersonalExpense[], books: Book[], filename: string) {
  const ExcelJS = (await import("exceljs")).default; // loaded only when someone exports
  type Sheet = import("exceljs").Worksheet;
  const wb = new ExcelJS.Workbook();
  const groups = groupByBook(expenses, books);
  const used = new Set<string>();
  const money = "₹#,##,##0.00";

  const newSheet = (name: string): Sheet => {
    const ws = wb.addWorksheet(sanitizeSheetName(name, used), { views: [{ state: "frozen", ySplit: 1 }] });
    ws.columns = [
      { header: "Date", key: "date", width: 13, style: { numFmt: "dd-mmm-yyyy" } },
      { header: "Category", key: "category", width: 16 },
      { header: "Note", key: "note", width: 40 },
      { header: "Amount (INR)", key: "amount", width: 15, style: { numFmt: money } },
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

  const buf = await wb.xlsx.writeBuffer();
  download(
    new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
    filename,
  );
}
