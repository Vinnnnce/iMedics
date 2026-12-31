"use client";

import { useSyncExternalStore } from "react";
import { greetingForHour } from "@/lib/dashboard/greeting";

const subscribe = () => () => {};

/** "Good morning/afternoon/evening, name" by the viewer's own clock; the server cannot know it, so it says "Welcome". */
export function LocalGreeting({ name }: { name: string }) {
  const greeting = useSyncExternalStore(subscribe, () => greetingForHour(new Date().getHours()), () => "Welcome");
  return <>{greeting}, {name}</>;
}
