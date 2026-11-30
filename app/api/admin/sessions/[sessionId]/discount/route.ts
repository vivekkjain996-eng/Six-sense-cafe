import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAdminSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { recalculateSessionTotal } from "@/lib/billing";

// Send exactly one of these. Either one replaces any existing discount, and
// sending 0 removes the discount.
const bodySchema = z.union([
  z.object({ discountPercent: z.number().min(0).max(100) }).strict(),
  z.object({ discountFlat: z.number().min(0) }).strict(),
]);

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ sessionId: string }> }) {
  const adminSession = await getAdminSession();
  if (!adminSession) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (adminSession.role === "WAITER") {
    return NextResponse.json({ error: "Only the owner can apply a discount" }, { status: 403 });
  }

  const { sessionId } = await params;

  const body = await req.json().catch(() => null);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Enter a discount between 0 and 100%, or a rupee amount of 0 or more" },
      { status: 400 },
    );
  }

  const session = await db.tableSession.findUnique({
    where: { id: sessionId },
    include: { table: true },
  });

  if (!session || session.table.restaurantId !== adminSession.restaurantId) {
    return NextResponse.json({ error: "Bill not found" }, { status: 404 });
  }

  if (session.status !== "OPEN") {
    return NextResponse.json({ error: "This bill is already closed" }, { status: 400 });
  }

  const data =
    "discountFlat" in parsed.data
      ? { discountFlat: parsed.data.discountFlat, discountPercent: 0 }
      : { discountPercent: parsed.data.discountPercent, discountFlat: 0 };

  if (data.discountFlat > session.subtotal) {
    return NextResponse.json(
      { error: `Discount can't be more than the bill subtotal (₹${session.subtotal.toFixed(2)})` },
      { status: 400 },
    );
  }

  await db.tableSession.update({ where: { id: sessionId }, data });
  await recalculateSessionTotal(sessionId);

  return NextResponse.json({ ok: true });
}
