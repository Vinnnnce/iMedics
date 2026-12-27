"use client";

import { useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { apiClient } from "@/lib/api-client";

interface CarePlan {
  id: string;
  goals: string;
  interventions: unknown;
  status: string;
  createdAt: string;
}
interface CareTask {
  id: string;
  title: string;
  instructions: string | null;
  dueAt: string | null;
  status: string;
}

function interventions(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is { description: string } => Boolean(item && typeof item === "object" && "description" in item))
    .map((item) => item.description);
}

export function PatientCarePlan() {
  const [carePlans, setCarePlans] = useState<CarePlan[]>([]);
  const [tasks, setTasks] = useState<CareTask[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    void apiClient.get<{ carePlans: CarePlan[]; tasks: CareTask[] }>("/patient/care-plan")
      .then((data) => { setCarePlans(data.carePlans); setTasks(data.tasks); })
      .catch((caught) => setError(caught instanceof Error ? caught.message : "Could not load your care plan"));
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">My care plan</h1>
        <p className="mt-2 text-sm text-muted-foreground">Active care goals and tasks shared with you by your care team.</p>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {carePlans.length === 0 && tasks.length === 0 && <p className="rounded-3xl border border-dashed p-5 text-sm text-muted-foreground">No active care plan or tasks have been shared.</p>}
      {carePlans.map((plan) => (
        <Card key={plan.id} className="rounded-3xl">
          <CardContent className="space-y-3 p-5">
            <div className="flex items-start justify-between gap-2">
              <p className="text-sm font-semibold">Care goal</p>
              <Badge variant="secondary" className="rounded-lg">{plan.status.toLowerCase()}</Badge>
            </div>
            <p className="text-sm">{plan.goals}</p>
            {interventions(plan.interventions).length > 0 && (
              <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                {interventions(plan.interventions).map((item) => <li key={item}>{item}</li>)}
              </ul>
            )}
          </CardContent>
        </Card>
      ))}
      {tasks.length > 0 && (
        <section className="space-y-3" aria-labelledby="care-tasks">
          <h2 id="care-tasks" className="text-base font-semibold">Care tasks</h2>
          {tasks.map((task) => (
            <Card key={task.id} className="rounded-xl">
              <CardContent className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="text-sm font-semibold">{task.title}</p>
                  <Badge variant="outline" className="rounded-lg">{task.status.toLowerCase().replace("_", " ")}</Badge>
                </div>
                {task.instructions && <p className="mt-1 text-sm text-muted-foreground">{task.instructions}</p>}
                {task.dueAt && <p className="mt-2 text-xs text-muted-foreground">Due {new Date(task.dueAt).toLocaleString()}</p>}
              </CardContent>
            </Card>
          ))}
        </section>
      )}
    </div>
  );
}
