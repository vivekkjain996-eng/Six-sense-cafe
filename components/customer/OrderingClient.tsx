"use client";

import { useEffect, useRef, useState } from "react";
import { playBellChime, playBellStrike, playChangeChime } from "@/lib/bellSound";
import { getDiscount } from "@/lib/discount";

interface MenuItemView {
  id: string;
  name: string;
  description: string | null;
  price: number;
  isVeg: boolean;
  isAvailable: boolean;
  imageUrl: string | null;
}

interface CategoryView {
  id: string;
  name: string;
  menuItems: MenuItemView[];
}

interface OrderItemView {
  id: string;
  itemNameSnapshot: string;
  quantity: number;
  lineTotal: number;
}

interface OrderView {
  id: string;
  status: string;
  placedAt: string;
  items: OrderItemView[];
}

interface SessionSummary {
  id: string;
  subtotal: number;
  discountPercent: number;
  discountFlat: number;
  grandTotal: number;
  orders: OrderView[];
  reorderNoticeAt: string | null;
  reorderNoticeMessage: string | null;
}

const POLL_INTERVAL_MS = 5000;

const STATUS_LABEL: Record<string, string> = {
  PENDING: "Order received",
  PREPARING: "Preparing",
  READY: "Ready",
  SERVED: "Served",
  CANCELLED: "Cancelled",
};

function statusBadgeClass(status: string) {
  if (status === "PENDING") return "bg-amber-100 text-amber-700";
  if (status === "CANCELLED") return "bg-red-100 text-red-700";
  if (status === "SERVED") return "bg-green-100 text-green-700";
  return "bg-blue-100 text-blue-700";
}

function statusAccentClass(status: string) {
  if (status === "PENDING") return "border-l-amber-400";
  if (status === "CANCELLED") return "border-l-red-400";
  if (status === "SERVED") return "border-l-green-400";
  return "border-l-blue-400";
}

function ItemImage({ src, alt }: { src: string | null; alt: string }) {
  const [broken, setBroken] = useState(false);

  if (!src || broken) {
    return (
      <div className="flex h-16 w-16 flex-shrink-0 items-center justify-center rounded-lg bg-amber-100 text-2xl">
        🍽️
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      onError={() => setBroken(true)}
      className="h-16 w-16 flex-shrink-0 rounded-lg border border-stone-100 object-cover"
    />
  );
}

export default function OrderingClient({
  sessionId,
  categories,
}: {
  sessionId: string;
  categories: CategoryView[];
}) {
  const [cart, setCart] = useState<Record<string, number>>({});
  const [summary, setSummary] = useState<SessionSummary | null>(null);
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [waiterCallState, setWaiterCallState] = useState<"idle" | "sending" | "sent">("idle");
  const [cooldownUntil, setCooldownUntil] = useState<number | null>(null);
  const [cooldownSecondsLeft, setCooldownSecondsLeft] = useState(0);
  const [changeCallState, setChangeCallState] = useState<"idle" | "sending" | "sent">("idle");
  const [changeCooldownUntil, setChangeCooldownUntil] = useState<number | null>(null);
  const [changeCooldownSecondsLeft, setChangeCooldownSecondsLeft] = useState(0);
  const [dismissedNoticeAt, setDismissedNoticeAt] = useState<string | null>(null);
  const [activeCategoryId, setActiveCategoryId] = useState(categories[0]?.id);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const allItems = categories.flatMap((c) => c.menuItems);

  useEffect(() => {
    if (!cooldownUntil) return;
    const interval = setInterval(() => {
      const secondsLeft = Math.max(0, Math.ceil((cooldownUntil - Date.now()) / 1000));
      setCooldownSecondsLeft(secondsLeft);
      if (secondsLeft <= 0) {
        setCooldownUntil(null);
        setWaiterCallState("idle");
      }
    }, 500);
    return () => clearInterval(interval);
  }, [cooldownUntil]);

  useEffect(() => {
    if (!changeCooldownUntil) return;
    const interval = setInterval(() => {
      const secondsLeft = Math.max(0, Math.ceil((changeCooldownUntil - Date.now()) / 1000));
      setChangeCooldownSecondsLeft(secondsLeft);
      if (secondsLeft <= 0) {
        setChangeCooldownUntil(null);
        setChangeCallState("idle");
      }
    }, 500);
    return () => clearInterval(interval);
  }, [changeCooldownUntil]);

  function ensureAudioCtx() {
    // Created inside a click handler so the browser counts it as triggered
    // by a user gesture — required before audio is allowed to play.
    if (!audioCtxRef.current) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      audioCtxRef.current = new AudioCtx();
    }
    return audioCtxRef.current;
  }

  async function callWaiter() {
    setWaiterCallState("sending");
    const ctx = ensureAudioCtx();

    const res = await fetch(`/api/sessions/${sessionId}/waiter-call`, { method: "POST" });
    if (res.ok) {
      setWaiterCallState("sent");
      setCooldownUntil(Date.now() + 60_000);
      playBellChime(ctx, 1);
    } else {
      setWaiterCallState("idle");
    }
  }

  async function callChange() {
    setChangeCallState("sending");
    const ctx = ensureAudioCtx();

    const res = await fetch(`/api/sessions/${sessionId}/change-call`, { method: "POST" });
    if (res.ok) {
      setChangeCallState("sent");
      setChangeCooldownUntil(Date.now() + 60_000);
      playChangeChime(ctx, 1);
    } else {
      setChangeCallState("idle");
    }
  }

  const lastSeenNoticeAtRef = useRef<string | null>(null);

  async function loadSummary() {
    const res = await fetch(`/api/sessions/${sessionId}`);
    if (res.ok) {
      const data: SessionSummary = await res.json();
      if (
        data.reorderNoticeAt &&
        data.reorderNoticeAt !== lastSeenNoticeAtRef.current &&
        lastSeenNoticeAtRef.current !== null
      ) {
        playBellStrike(ensureAudioCtx(), 0.7);
      }
      lastSeenNoticeAtRef.current = data.reorderNoticeAt;
      setSummary(data);
    }
  }

  useEffect(() => {
    loadSummary();
    const interval = setInterval(loadSummary, POLL_INTERVAL_MS);
    return () => clearInterval(interval);
  }, []);

  // Highlights whichever category pill matches the section currently
  // scrolled near the top, so the nav stays oriented on a long menu.
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting);
        if (visible.length === 0) return;
        const topMost = visible.reduce((a, b) =>
          a.boundingClientRect.top < b.boundingClientRect.top ? a : b,
        );
        setActiveCategoryId(topMost.target.id.replace("cat-", ""));
      },
      { rootMargin: "-70px 0px -70% 0px", threshold: 0 },
    );

    categories.forEach((category) => {
      const el = document.getElementById(`cat-${category.id}`);
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, [categories]);

  function scrollToCategory(id: string) {
    document.getElementById(`cat-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function setQuantity(menuItemId: string, quantity: number) {
    setCart((prev) => {
      const next = { ...prev };
      if (quantity <= 0) {
        delete next[menuItemId];
      } else {
        next[menuItemId] = quantity;
      }
      return next;
    });
  }

  const cartEntries = Object.entries(cart);
  const cartTotal = cartEntries.reduce((sum, [menuItemId, qty]) => {
    const item = allItems.find((i) => i.id === menuItemId);
    return sum + (item ? item.price * qty : 0);
  }, 0);

  async function placeOrder() {
    if (cartEntries.length === 0) return;
    setPlacing(true);
    setError(null);

    const res = await fetch(`/api/sessions/${sessionId}/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items: cartEntries.map(([menuItemId, quantity]) => ({ menuItemId, quantity })),
      }),
    });

    setPlacing(false);

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "Could not place order");
      return;
    }

    setCart({});
    await loadSummary();
  }

  const discount = summary
    ? getDiscount(summary)
    : { amount: 0, short: null, label: null };
  const showReorderNotice =
    summary?.reorderNoticeAt && summary.reorderNoticeAt !== dismissedNoticeAt;

  return (
    <>
      {showReorderNotice && (
        <div className="fixed inset-x-0 top-0 z-40 flex items-center justify-between gap-3 bg-red-600 px-4 py-3 text-white shadow-lg">
          <p className="text-sm font-medium">⚠️ {summary!.reorderNoticeMessage}</p>
          <button
            onClick={() => setDismissedNoticeAt(summary!.reorderNoticeAt)}
            className="flex-shrink-0 rounded-full bg-white/20 px-3 py-1 text-xs font-semibold hover:bg-white/30"
          >
            Dismiss
          </button>
        </div>
      )}

      <nav className="sticky top-0 z-20 flex h-14 items-center gap-2 overflow-x-auto border-b border-amber-200 bg-amber-50/95 px-4 backdrop-blur">
        {categories.map((category) => (
          <button
            key={category.id}
            onClick={() => scrollToCategory(category.id)}
            className={`flex-shrink-0 rounded-full border px-3 py-1.5 text-sm font-medium shadow-sm transition ${
              activeCategoryId === category.id
                ? "border-amber-500 bg-amber-500 text-white"
                : "border-amber-300 bg-white text-stone-700 hover:bg-amber-100"
            }`}
          >
            {category.name}
          </button>
        ))}
      </nav>

      {summary && summary.orders.length > 0 && (
        <button
          onClick={() => document.getElementById("your-bill")?.scrollIntoView({ behavior: "smooth", block: "start" })}
          className="sticky top-14 z-10 mx-4 mt-3 block w-[calc(100%-2rem)] rounded-xl bg-stone-900 px-4 py-2.5 text-left shadow-md transition hover:bg-stone-800"
        >
          <div className="flex items-center justify-between">
            <span className="text-sm text-amber-100">
              {summary.orders.length} order{summary.orders.length > 1 ? "s" : ""} on this bill — tap to view
            </span>
            <span className="text-lg font-bold text-amber-400">₹{summary.grandTotal.toFixed(2)}</span>
          </div>
          {discount.short && (
            <p className="mt-0.5 text-right text-xs font-medium text-green-400">
              {discount.short} discount applied — you saved ₹{discount.amount.toFixed(2)}
            </p>
          )}
        </button>
      )}

      <div className="mx-auto max-w-xl space-y-8 p-4">
        {summary && summary.orders.length > 0 && (
          <section id="your-bill" className="scroll-mt-32">
            <div className="mb-3 flex items-center gap-2">
              <span className="h-5 w-1.5 rounded-full bg-amber-400" />
              <h2 className="text-lg font-bold text-stone-800">Your Bill</h2>
            </div>

            <div className="space-y-3">
              {summary.orders.map((order) => (
                <div
                  key={order.id}
                  className={`rounded-xl border-l-4 bg-white p-4 shadow-sm ${statusAccentClass(order.status)}`}
                >
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs text-stone-400">
                      {new Date(order.placedAt).toLocaleTimeString([], {
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusBadgeClass(order.status)}`}
                    >
                      {STATUS_LABEL[order.status] ?? order.status}
                    </span>
                  </div>
                  <div className="space-y-1">
                    {order.items.map((item) => (
                      <div key={item.id} className="flex justify-between text-sm text-stone-700">
                        <span>
                          {item.quantity}x {item.itemNameSnapshot}
                        </span>
                        <span>₹{item.lineTotal.toFixed(2)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-3 space-y-1 rounded-xl bg-white p-4 shadow-sm">
              <div className="flex justify-between text-sm text-stone-600">
                <span>Subtotal</span>
                <span>₹{summary.subtotal.toFixed(2)}</span>
              </div>
              {discount.label && (
                <div className="flex justify-between text-sm text-green-700">
                  <span>{discount.label}</span>
                  <span>-₹{discount.amount.toFixed(2)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-dashed border-stone-200 pt-2 text-base font-bold text-stone-900">
                <span>Total</span>
                <span>₹{summary.grandTotal.toFixed(2)}</span>
              </div>
            </div>
          </section>
        )}

        {categories.map((category) => (
          <section key={category.id} id={`cat-${category.id}`} className="scroll-mt-20">
            <div className="mb-3 flex items-center gap-2">
              <span className="h-5 w-1.5 rounded-full bg-amber-400" />
              <h2 className="text-lg font-bold text-stone-800">{category.name}</h2>
            </div>
            <div className="space-y-3">
              {category.menuItems.map((item) => {
                const qty = cart[item.id] ?? 0;
                return (
                  <div
                    key={item.id}
                    className={`flex gap-3 rounded-xl border bg-white p-3 shadow-sm transition ${
                      item.isAvailable
                        ? "border-stone-200 hover:shadow-md"
                        : "border-stone-100 opacity-60"
                    }`}
                  >
                    <ItemImage src={item.imageUrl} alt={item.name} />

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          aria-label={item.isVeg ? "Veg" : "Non-veg"}
                          className={`inline-block h-3 w-3 flex-shrink-0 rounded-sm border-2 ${
                            item.isVeg ? "border-green-600" : "border-red-600"
                          }`}
                        />
                        <h3 className="truncate font-semibold text-stone-900">{item.name}</h3>
                      </div>
                      {item.description && (
                        <p className="mt-0.5 line-clamp-1 text-sm text-stone-500">{item.description}</p>
                      )}
                      {!item.isAvailable && (
                        <p className="mt-1 text-xs font-medium text-red-600">Currently unavailable</p>
                      )}

                      <div className="mt-1.5 flex items-center justify-between">
                        <span className="font-bold text-amber-700">₹{item.price.toFixed(2)}</span>

                        {item.isAvailable && (
                          <div className="flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 p-1">
                            <button
                              onClick={() => setQuantity(item.id, qty - 1)}
                              disabled={qty === 0}
                              className="flex h-8 w-8 items-center justify-center rounded-full bg-white font-bold text-amber-700 shadow-sm disabled:opacity-40"
                            >
                              −
                            </button>
                            <span className="w-6 text-center font-semibold text-stone-800">{qty}</span>
                            <button
                              onClick={() => setQuantity(item.id, qty + 1)}
                              className="flex h-8 w-8 items-center justify-center rounded-full bg-amber-500 font-bold text-white shadow-sm transition hover:bg-amber-600"
                            >
                              +
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>

      <div
        className={`fixed right-4 z-30 flex flex-col items-end gap-2 transition-all ${
          cartEntries.length > 0 ? "bottom-24" : "bottom-6"
        }`}
      >
        <button
          onClick={callChange}
          disabled={changeCallState !== "idle"}
          className={`flex items-center gap-1.5 rounded-full px-4 py-3 text-sm font-semibold shadow-xl transition-all disabled:cursor-not-allowed ${
            changeCallState === "sent"
              ? "bg-green-600 text-white"
              : "bg-stone-900 text-amber-400 hover:bg-stone-800"
          }`}
        >
          {changeCallState === "sending" && "Calling..."}
          {changeCallState === "sent" &&
            `✓ Change requested${changeCooldownSecondsLeft > 0 ? ` (${changeCooldownSecondsLeft}s)` : ""}`}
          {changeCallState === "idle" && "🔔 Coal Change"}
        </button>

        <button
          onClick={callWaiter}
          disabled={waiterCallState !== "idle"}
          className={`flex items-center gap-1.5 rounded-full px-4 py-3 text-sm font-semibold shadow-xl transition-all disabled:cursor-not-allowed ${
            waiterCallState === "sent"
              ? "bg-green-600 text-white"
              : "bg-stone-900 text-amber-400 hover:bg-stone-800"
          }`}
        >
          {waiterCallState === "sending" && "Calling..."}
          {waiterCallState === "sent" &&
            `✓ Waiter notified${cooldownSecondsLeft > 0 ? ` (${cooldownSecondsLeft}s)` : ""}`}
          {waiterCallState === "idle" && "🔔 Call Waiter"}
        </button>
      </div>

      {cartEntries.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 border-t border-amber-300 bg-gradient-to-r from-amber-500 to-orange-500 p-4 shadow-2xl">
          <div className="mx-auto flex max-w-xl items-center justify-between gap-4">
            <div className="text-white">
              <p className="text-sm opacity-90">
                {cartEntries.reduce((n, [, qty]) => n + qty, 0)} item(s)
              </p>
              <p className="text-lg font-bold">₹{cartTotal.toFixed(2)}</p>
            </div>
            {error && <p className="text-sm font-medium text-white">{error}</p>}
            <button
              onClick={placeOrder}
              disabled={placing}
              className="rounded-full bg-stone-900 px-6 py-2.5 font-semibold text-white shadow-lg transition hover:bg-stone-800 disabled:opacity-50"
            >
              {placing ? "Placing..." : "Place Order"}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
