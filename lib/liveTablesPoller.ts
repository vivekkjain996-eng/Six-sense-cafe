"use client";

import type { LiveTable } from "@/lib/liveTables";

// One shared poll of /api/admin/tables/live per browser tab. The tables board
// and the call-alert listener both need this data; before, each ran its own
// timer, doubling server and database load from every open staff screen.

const POLL_INTERVAL_MS = 4000;

type Listener = (tables: LiveTable[]) => void;

const listeners = new Set<Listener>();
let timer: ReturnType<typeof setInterval> | null = null;
let inFlight: Promise<void> | null = null;

async function fetchAndBroadcast() {
  try {
    const res = await fetch("/api/admin/tables/live", { cache: "no-store" });
    if (!res.ok) return;
    const tables: LiveTable[] = await res.json();
    listeners.forEach((listener) => listener(tables));
  } catch {
    // Network blip: the next tick will try again.
  }
}

/**
 * Fetch fresh tables now and notify every subscriber. Call after a change
 * (status update, move, delete) so the screen updates right away instead of
 * waiting for the next tick.
 */
export function refreshLiveTables(): Promise<void> {
  // Always start a new request: one already in flight may have been sent
  // before the change being refreshed for, so its data could be stale.
  const request = fetchAndBroadcast().finally(() => {
    if (inFlight === request) inFlight = null;
  });
  inFlight = request;
  return request;
}

function tick() {
  // Skip a timed poll if the previous one hasn't come back yet (slow network).
  if (inFlight) return;
  refreshLiveTables();
}

// Helpers for updating the screen the moment staff click, before the server
// replies. Each returns a new array; the follow-up refresh replaces it with
// the server's truth (or reverts it if the request failed).

function mapSessions(
  tables: LiveTable[],
  fn: (session: NonNullable<LiveTable["session"]>) => NonNullable<LiveTable["session"]>,
): LiveTable[] {
  return tables.map((t) => (t.session ? { ...t, session: fn(t.session) } : t));
}

export function withOrderStatus(tables: LiveTable[], orderId: string, status: string): LiveTable[] {
  return mapSessions(tables, (s) => ({
    ...s,
    orders: s.orders.map((o) => (o.id === orderId ? { ...o, status } : o)),
  }));
}

export function withCallCleared(
  tables: LiveTable[],
  sessionId: string,
  kind: "waiter" | "change",
): LiveTable[] {
  return mapSessions(tables, (s) =>
    s.id !== sessionId
      ? s
      : kind === "waiter"
        ? { ...s, waiterCallRequestedAt: null }
        : { ...s, changeCallRequestedAt: null },
  );
}

export function withoutItem(tables: LiveTable[], itemId: string): LiveTable[] {
  return mapSessions(tables, (s) => ({
    ...s,
    orders: s.orders
      .map((o) => ({ ...o, items: o.items.filter((i) => i.id !== itemId) }))
      .filter((o) => o.items.length > 0),
  }));
}

export function subscribeLiveTables(listener: Listener): () => void {
  listeners.add(listener);
  if (!timer) {
    timer = setInterval(tick, POLL_INTERVAL_MS);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
}
