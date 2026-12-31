"use client";

import { useMemo, useState, useSyncExternalStore, useTransition } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Calendar } from "@/components/ui/calendar";
import { apiClient } from "@/lib/api-client";
import { DAY_NAMES } from "@/lib/format";

export interface ScheduleWindow {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  slotMinutes: number;
  bufferMinutes?: number;
}

const field = "h-9 rounded-lg border border-input bg-background px-2 text-sm";

const noSubscribe = () => () => {};
const deviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Edit and publish the weekly availability, in the doctor's own time zone. */
export function ScheduleEditor({ initial, initialTimeZone }: { initial: ScheduleWindow[]; initialTimeZone: string }) {
  const [timeZone, setTimeZone] = useState(initialTimeZone);
  // Unknown on the server, so it appears only after hydration.
  const device = useSyncExternalStore(noSubscribe, deviceZone, () => null);
  const zones = useMemo(() => [...new Set([timeZone, ...Intl.supportedValuesOf("timeZone")])], [timeZone]);
  const [windows, setWindows] = useState<ScheduleWindow[]>(initial);
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [selectedDate, setSelectedDate] = useState<Date | undefined>(undefined);

  const update = (index: number, patch: Partial<ScheduleWindow>) =>
    setWindows((current) => current.map((w, i) => (i === index ? { ...w, ...patch } : w)));

  const save = () => {
    setMessage(null);
    startTransition(async () => {
      try {
        await apiClient.put("/doctors/me/schedule", { slots: windows, timeZone });
        setMessage({ type: "ok", text: "Availability published." });
      } catch (e) {
        setMessage({ type: "error", text: e instanceof Error ? e.message : "Could not save your schedule" });
      }
    });
  };

  // Calendar preview: days of the week covered by at least one window.
  const coveredWeekdays = useMemo(
    () => new Set(windows.map((w) => w.dayOfWeek)),
    [windows],
  );
  const windowsForSelected = selectedDate
    ? windows.filter((w) => w.dayOfWeek === selectedDate.getDay())
    : [];

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="space-y-4">
        <div className="space-y-2">
          <label className="block text-xs text-muted-foreground">
            Your time zone (the hours below are in this zone)
            <select className={`${field} mt-1 block w-full sm:w-72`} value={timeZone} onChange={(e) => setTimeZone(e.target.value)}>
              {zones.map((zone) => <option key={zone} value={zone}>{zone.replaceAll("_", " ")}</option>)}
            </select>
          </label>
          {device && device !== timeZone && (
            <Button type="button" variant="outline" size="sm" className="rounded-lg" onClick={() => setTimeZone(device)}>
              Use this device&apos;s zone: {device.replaceAll("_", " ")}
            </Button>
          )}
        </div>

        {windows.length === 0 && (
          <Card className="beeline-card border-dashed">
            <CardContent className="flex flex-col items-center px-6 py-10 text-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-primary/10 text-primary">
                <Plus className="h-5 w-5" aria-hidden="true" />
              </div>
              <h2 className="mt-4 text-base font-semibold">No availability windows yet</h2>
              <p className="mt-1 max-w-md text-sm text-muted-foreground">
                Patients cannot book you until you add and publish at least one weekly window.
              </p>
            </CardContent>
          </Card>
        )}

        {windows.map((w, index) => (
          <Card key={index} className="beeline-card">
            <CardContent className="grid items-end gap-3 p-4 sm:grid-cols-2 xl:grid-cols-[minmax(8rem,1.3fr)_repeat(3,minmax(7rem,1fr))_auto]">
              <label className="w-full text-xs text-muted-foreground">
                Day
                <select className={`${field} mt-1 block w-full`} value={w.dayOfWeek} onChange={(e) => update(index, { dayOfWeek: Number(e.target.value) })}>
                  {DAY_NAMES.map((name, day) => (
                    <option key={name} value={day}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="w-full text-xs text-muted-foreground">
                From
                <input type="time" className={`${field} mt-1 block w-full`} value={w.startTime} onChange={(e) => update(index, { startTime: e.target.value })} />
              </label>
              <label className="w-full text-xs text-muted-foreground">
                To
                <input type="time" className={`${field} mt-1 block w-full`} value={w.endTime} onChange={(e) => update(index, { endTime: e.target.value })} />
              </label>
              <label className="w-full text-xs text-muted-foreground">
                Slot length
                <select className={`${field} mt-1 block w-full`} value={w.slotMinutes} onChange={(e) => update(index, { slotMinutes: Number(e.target.value) })}>
                  {[15, 20, 30, 45, 60].map((m) => (
                    <option key={m} value={m}>
                      {m} min
                    </option>
                  ))}
                </select>
              </label>
              <label className="w-full text-xs text-muted-foreground">
                Buffer
                <select className={`${field} mt-1 block w-full`} value={w.bufferMinutes ?? 0} onChange={(e) => update(index, { bufferMinutes: Number(e.target.value) })}>
                  {[0, 5, 10, 15, 20, 30, 60].map((m) => (
                    <option key={m} value={m}>
                      {m === 0 ? "None" : `${m} min`}
                    </option>
                  ))}
                </select>
              </label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full rounded-lg xl:w-auto"
                onClick={() => setWindows((c) => c.filter((_, i) => i !== index))}
                aria-label={`Remove ${DAY_NAMES[w.dayOfWeek]} availability window`}
              >
                <Trash2 className="h-4 w-4 mr-1" /> Remove
              </Button>
            </CardContent>
          </Card>
        ))}

        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="outline"
            className="rounded-lg"
            onClick={() => setWindows((c) => [...c, { dayOfWeek: 1, startTime: "09:00", endTime: "12:00", slotMinutes: 30, bufferMinutes: 0 }])}
          >
            <Plus className="h-4 w-4 mr-1" /> Add window
          </Button>
          <Button type="button" className="bg-foreground text-background rounded-lg" disabled={pending} onClick={save}>
            {pending ? "Publishing…" : "Publish availability"}
          </Button>
          {message && (
            <p
              role={message.type === "ok" ? "status" : "alert"}
              aria-live={message.type === "ok" ? "polite" : "assertive"}
              className={`text-sm ${message.type === "ok" ? "text-muted-foreground" : "text-destructive"}`}
            >
              {message.text}
            </p>
          )}
        </div>
        <p className="text-xs text-muted-foreground">Patients in Nigeria see these hours converted to Nigeria time. Publish to apply. Appointments already booked do not move.</p>
      </div>

      <Card className="beeline-card h-fit xl:sticky xl:top-6">
        <CardContent className="space-y-3 p-4">
          <div>
            <h2 className="text-sm font-semibold">Calendar preview</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Highlighted days match your published weekly windows. Select a day to preview its times.
            </p>
          </div>
          <Calendar
            mode="single"
            selected={selectedDate}
            onSelect={setSelectedDate}
            className="rounded-lg border p-2"
            modifiers={{
              covered: (date) => coveredWeekdays.has(date.getDay()),
            }}
            modifiersClassNames={{
              covered:
                "bg-primary/10 font-semibold text-foreground rounded-md",
            }}
          />
          {selectedDate ? (
            windowsForSelected.length > 0 ? (
              <div className="space-y-1">
                <p className="text-xs font-semibold text-foreground">
                  {selectedDate.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}
                </p>
                {windowsForSelected.map((w, i) => (
                  <p key={i} className="text-xs text-muted-foreground">
                    {w.startTime} – {w.endTime} · {w.slotMinutes}-minute slots
                  </p>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                {selectedDate.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })} is not part of your availability.
              </p>
            )
          ) : (
            <p className="text-xs text-muted-foreground">No day selected.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
