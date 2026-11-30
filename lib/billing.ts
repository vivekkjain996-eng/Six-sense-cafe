import { db } from "@/lib/db";
import { getDiscount } from "@/lib/discount";

export async function recalculateSessionTotal(tableSessionId: string) {
  const [orders, session] = await Promise.all([
    db.order.findMany({
      where: { tableSessionId, status: { not: "CANCELLED" } },
      include: { items: true },
    }),
    db.tableSession.findUniqueOrThrow({ where: { id: tableSessionId } }),
  ]);

  const subtotal = orders.flatMap((o) => o.items).reduce((sum, item) => sum + item.lineTotal, 0);
  const discount = getDiscount({
    subtotal,
    discountPercent: session.discountPercent,
    discountFlat: session.discountFlat,
  });
  const grandTotal = subtotal - discount.amount + session.tax;

  await db.tableSession.update({
    where: { id: tableSessionId },
    data: { subtotal, grandTotal },
  });
}
