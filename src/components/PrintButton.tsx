"use client";

export function PrintButton() {
  return (
    <button onClick={() => window.print()} className="rounded border px-3 py-2 print:hidden">
      Print / Save as PDF
    </button>
  );
}
