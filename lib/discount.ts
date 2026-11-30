// Single source of truth for how a bill's discount is worked out and shown.
// Kept free of server-only imports so client components can use it too.

export interface DiscountFields {
  subtotal: number;
  discountPercent: number;
  discountFlat: number;
}

export interface DiscountInfo {
  /** Rupees taken off the subtotal (0 when there is no discount). */
  amount: number;
  /** Short form for messages, e.g. "10%" or "₹100". Null when no discount. */
  short: string | null;
  /** Bill row label, e.g. "Discount (10%)". Null when no discount. */
  label: string | null;
}

function formatRupees(value: number) {
  return Number.isInteger(value) ? `₹${value}` : `₹${value.toFixed(2)}`;
}

export function getDiscount({ subtotal, discountPercent, discountFlat }: DiscountFields): DiscountInfo {
  let amount = 0;
  let short: string | null = null;

  if (discountFlat > 0) {
    // Never discount below zero, e.g. if items were deleted after a flat
    // discount was applied.
    amount = Math.min(discountFlat, subtotal);
    short = formatRupees(discountFlat);
  } else if (discountPercent > 0) {
    amount = subtotal * (discountPercent / 100);
    short = `${discountPercent}%`;
  }

  return { amount, short, label: short ? `Discount (${short})` : null };
}
