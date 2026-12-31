"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "@/lib/api-client";
import { NOTIFICATIONS_CHANGED } from "@/lib/notifications/client-events";

const POLL_MS = 30_000;
const MAX_TOASTS = 3;

interface Feed {
  unread: number;
  notifications: { id: string; title: string; body: string | null; href: string | null; toast: boolean }[];
}

/** Unread count in the header, plus a pop-up for anything that arrives while the app is open. */
export function NotificationBell() {
  const router = useRouter();
  const [unread, setUnread] = useState(0);
  // Null until the first load, so existing unread items do not all pop up at once.
  const seen = useRef<Set<string> | null>(null);

  const refresh = useCallback(async () => {
    if (document.visibilityState === "hidden") return;
    const feed = await apiClient.get<Feed>("/notifications?unread=1&limit=20").catch(() => null);
    if (!feed?.notifications) return;
    setUnread(feed.unread);
    const known = seen.current;
    seen.current = new Set([...(known ?? []), ...feed.notifications.map((n) => n.id)]);
    if (!known) return;
    const fresh = feed.notifications.filter((n) => n.toast && !known.has(n.id)).slice(0, MAX_TOASTS);
    for (const item of fresh.reverse()) {
      const href = item.href;
      toast(item.title, {
        id: item.id,
        description: item.body ?? undefined,
        ...(href ? { action: { label: "Open", onClick: () => router.push(href) } } : {}),
      });
    }
    // Server-rendered lists and banners on the current page should show the change too.
    if (fresh.length > 0) router.refresh();
  }, [router]);

  useEffect(() => {
    const run = () => void refresh();
    run();
    const timer = window.setInterval(run, POLL_MS);
    window.addEventListener(NOTIFICATIONS_CHANGED, run);
    document.addEventListener("visibilitychange", run);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener(NOTIFICATIONS_CHANGED, run);
      document.removeEventListener("visibilitychange", run);
    };
  }, [refresh]);

  return (
    <Link
      href="/notifications"
      aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
      className="relative inline-flex size-10 items-center justify-center rounded-full border border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <Bell className="size-4.5" aria-hidden="true" />
      {unread > 0 && (
        <span aria-hidden="true" className="absolute -end-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-[11px] font-semibold text-white tabular-nums">
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </Link>
  );
}
