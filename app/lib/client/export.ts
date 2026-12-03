"use client";

import type { PersonalExpense } from "./ledger";

// Both exports are built on the device from already-decrypted data.

const HEADERS = ["Date", "Category", "Note", "Amount (INR)"];

function rows(expenses: PersonalExpense[]) {
  return expenses.map((e) => [e.date, e.category, e.note, e.amount / 100] as const);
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

export function exportCSV(expenses: PersonalExpense[], filename: string) {
  const lines = [HEADERS, ...rows(expenses)].map((r) => r.map(csvCell).join(","));
  // BOM so Excel opens the ₹ symbol and Indian text correctly.
  download(new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }), filename);
}

export async function exportXLSX(expenses: PersonalExpense[], filename: string) {
  const ExcelJS = (await import("exceljs")).default; // loaded only when someone exports
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Expenses", { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = [
    { header: HEADERS[0], key: "date", width: 12 },
    { header: HEADERS[1], key: "category", width: 16 },
    { header: HEADERS[2], key: "note", width: 40 },
    { header: HEADERS[3], key: "amount", width: 14, style: { numFmt: "₹#,##,##0.00" } },
  ];
  ws.getRow(1).font = { bold: true };
  for (const e of expenses) {
    // Notes are written as plain strings, so a leading "=" stays text, never a formula.
    ws.addRow({ date: new Date(`${e.date}T00:00:00`), category: e.category, note: e.note, amount: e.amount / 100 });
  }
  ws.getColumn("date").numFmt = "dd-mmm-yyyy";
  const total = ws.addRow({ note: "Total", amount: { formula: `SUM(D2:D${expenses.length + 1})` } });
  total.font = { bold: true };
  const buf = await wb.xlsx.writeBuffer();
  download(
    new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
    filename,
  );
}
