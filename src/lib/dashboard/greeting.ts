export type Greeting = "Good morning" | "Good afternoon" | "Good evening";

export function greetingForHour(hour: number): Greeting {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

/** Greeting in the clinic timezone (Africa/Lagos), for server-rendered content. */
export function greetingFor(date: Date = new Date()): Greeting {
  return greetingForHour(
    Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Africa/Lagos" }).format(date)),
  );
}
