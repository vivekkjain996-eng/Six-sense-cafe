import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAdminSession } from "@/lib/auth";
import { db } from "@/lib/db";

const bodySchema = z.object({
  targetTableId: z.string().min(1),
});

// Moves an open bill (and every order on it) to a different table — used
// when a seated party shifts tables. The session row itself is re-pointed,
// so the customer's phone (which holds the session id) keeps adding to the
// same bill without rescanning.
export async function POST(req: NextRequest, { params }: { params: Promise<{ sessionId: string }> }) {
  const adminSession = await getAdminSession();
  if (!adminSession) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { sessionId } = await params;

  const body = await req.json().catch(() => null);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Select the table to move to" }, { status: 400 });
  }
  const { targetTableId } = parsed.data;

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
  if (session.tableId === targetTableId) {
    return NextResponse.json({ error: "The bill is already on that table" }, { status: 400 });
  }

  const targetTable = await db.restaurantTable.findUnique({
    where: { id: targetTableId },
    include: {
      sessions: {
        where: { status: "OPEN" },
        include: { _count: { select: { orders: true } } },
      },
    },
  });
  if (!targetTable || targetTable.restaurantId !== adminSession.restaurantId) {
    return NextResponse.json({ error: "Table not found" }, { status: 404 });
  }

  // Never mix two parties' bills: refuse if the target already has orders.
  if (targetTable.sessions.some((s) => s._count.orders > 0)) {
    return NextResponse.json(
      { error: `Table ${targetTable.tableNumber} already has an open bill. Close it first.` },
      { status: 409 },
    );
  }

  // Any open session left on the target has no orders (someone only scanned
  // the QR to browse). Remove it so the target ends up with exactly one open
  // session — otherwise scanning its QR could pick up the empty one.
  const emptyTargetSessionIds = targetTable.sessions.map((s) => s.id);

  await db.$transaction([
    db.tableSession.deleteMany({ where: { id: { in: emptyTargetSessionIds } } }),
    db.tableSession.update({
      where: { id: sessionId },
      data: { tableId: targetTableId },
    }),
    db.restaurantTable.update({
      where: { id: targetTableId },
      data: { status: session.table.status },
    }),
    db.restaurantTable.update({
      where: { id: session.tableId },
      data: { status: "AVAILABLE" },
    }),
  ]);

  return NextResponse.json({ ok: true, tableNumber: targetTable.tableNumber });
}
