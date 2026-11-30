"use client";

import { useState } from "react";
import type { LiveTable } from "@/lib/liveTables";

// Lets staff shift a seated party's open bill to another table. Only tables
// without orders on them are offered, since the server refuses to merge bills.
export default function MoveTableControl({
  sessionId,
  fromTable,
  tables,
  onMoved,
}: {
  sessionId: string;
  fromTable: LiveTable;
  tables: LiveTable[];
  onMoved: () => Promise<void> | void;
}) {
  const [moving, setMoving] = useState(false);

  const targets = tables.filter(
    (t) => t.id !== fromTable.id && (t.session?.orders.length ?? 0) === 0,
  );

  async function handleMove(targetTableId: string) {
    const target = tables.find((t) => t.id === targetTableId);
    if (!target) return;
    if (
      !window.confirm(
        `Move the whole bill from Table ${fromTable.tableNumber} to Table ${target.tableNumber}?`,
      )
    ) {
      return;
    }

    setMoving(true);
    const res = await fetch(`/api/admin/sessions/${sessionId}/move`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetTableId }),
    });
    setMoving(false);

    if (!res.ok) {
      const data = await res.json().catch(() => null);
      window.alert(data?.error ?? "Could not move the bill. Please try again.");
    } else {
      window.alert(
        `Bill moved to Table ${target.tableNumber}. Ask the guests to scan the QR code on Table ${target.tableNumber} for any further orders.`,
      );
    }
    await onMoved();
  }

  return (
    <select
      value=""
      disabled={moving || targets.length === 0}
      onChange={(e) => handleMove(e.target.value)}
      title={targets.length === 0 ? "No free table to move to" : "Move this bill to another table"}
      className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm font-medium text-slate-700 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100 disabled:opacity-50"
    >
      <option value="" disabled>
        {moving ? "Moving…" : "Move to table…"}
      </option>
      {targets.map((t) => (
        <option key={t.id} value={t.id}>
          Table {t.tableNumber}
        </option>
      ))}
    </select>
  );
}
