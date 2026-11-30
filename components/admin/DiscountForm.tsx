"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const QUICK_PERCENT_OPTIONS = [5, 10, 15, 20];
const QUICK_FLAT_OPTIONS = [50, 100, 200];

type DiscountMode = "PERCENT" | "FLAT";

export default function DiscountForm({
  sessionId,
  currentDiscountPercent,
  currentDiscountFlat,
  currentDiscountShort,
}: {
  sessionId: string;
  currentDiscountPercent: number;
  currentDiscountFlat: number;
  /** e.g. "10%" or "₹100", null when no discount is applied. */
  currentDiscountShort: string | null;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<DiscountMode>(currentDiscountFlat > 0 ? "FLAT" : "PERCENT");
  const [customValue, setCustomValue] = useState(
    String((currentDiscountFlat > 0 ? currentDiscountFlat : currentDiscountPercent) || ""),
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function applyDiscount(discountMode: DiscountMode, value: number) {
    setSubmitting(true);
    setError(null);

    const res = await fetch(`/api/admin/sessions/${sessionId}/discount`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        discountMode === "FLAT" ? { discountFlat: value } : { discountPercent: value },
      ),
    });

    setSubmitting(false);

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "Could not apply discount");
      return;
    }

    setMode(discountMode);
    setCustomValue(String(value || ""));
    router.refresh();
  }

  function quickButtonClass(active: boolean) {
    return `rounded-md border px-3 py-1.5 text-sm font-medium transition disabled:opacity-50 ${
      active
        ? "border-blue-600 bg-blue-600 text-white"
        : "border-slate-300 text-slate-700 hover:bg-slate-50"
    }`;
  }

  return (
    <div className="print:hidden">
      <p className="mb-2 text-sm font-medium text-slate-700">
        Discount{currentDiscountShort ? ` (currently ${currentDiscountShort})` : ""}
      </p>

      <div className="flex flex-wrap items-center gap-2">
        {QUICK_PERCENT_OPTIONS.map((percent) => (
          <button
            key={`p${percent}`}
            onClick={() => applyDiscount("PERCENT", percent)}
            disabled={submitting}
            className={quickButtonClass(currentDiscountPercent === percent)}
          >
            {percent}%
          </button>
        ))}
        {QUICK_FLAT_OPTIONS.map((amount) => (
          <button
            key={`f${amount}`}
            onClick={() => applyDiscount("FLAT", amount)}
            disabled={submitting}
            className={quickButtonClass(currentDiscountFlat === amount)}
          >
            ₹{amount}
          </button>
        ))}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <div className="flex overflow-hidden rounded-md border border-slate-300 text-sm">
          {(["PERCENT", "FLAT"] as const).map((m) => (
            <button
              key={m}
              onClick={() => setMode(m)}
              disabled={submitting}
              className={`px-3 py-1.5 font-medium transition ${
                mode === m ? "bg-slate-800 text-white" : "bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {m === "PERCENT" ? "%" : "₹"}
            </button>
          ))}
        </div>

        <input
          type="number"
          min={0}
          max={mode === "PERCENT" ? 100 : undefined}
          step={1}
          value={customValue}
          onChange={(e) => setCustomValue(e.target.value)}
          placeholder={mode === "PERCENT" ? "Custom %" : "Custom ₹"}
          className="w-28 rounded-md border border-slate-300 px-2 py-1.5 text-sm"
        />
        <button
          onClick={() => applyDiscount(mode, Number(customValue) || 0)}
          disabled={submitting}
          className="rounded-md bg-slate-800 px-3 py-1.5 text-sm font-medium text-white transition hover:bg-slate-700 disabled:opacity-50"
        >
          Apply
        </button>

        {currentDiscountShort && (
          <button
            onClick={() => applyDiscount("PERCENT", 0)}
            disabled={submitting}
            className="rounded-md border border-red-300 px-3 py-1.5 text-sm font-medium text-red-600 transition hover:bg-red-50 disabled:opacity-50"
          >
            Remove
          </button>
        )}
      </div>
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
    </div>
  );
}
