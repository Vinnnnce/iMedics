"use client";

import { useState, useEffect } from "react";
import { useRouter, useParams } from "next/navigation";
import { useForm, useFieldArray, useWatch, type Control } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
} from "@/components/ui/tabs";
import { AIAssistantPanel } from "@/components/ai-assistant-panel";
import { SymptomCard, MedicationCard } from "@/components/history-cards";
import {
  medicalHistorySchema,
  type MedicalHistoryFormData,
} from "@/lib/validations";
import { apiClient } from "@/lib/api-client";
import { Badge } from "@/components/ui/badge";
import { ageFromDob, formatClinicDateTime, formatDate, initials } from "@/lib/format";
import { isSectionRecorded } from "@/lib/history-progress";
import {
  ArrowLeft,
  ShieldAlert,
  Plus,
  Trash2,
  Save,
  CheckCircle2,
  AlertCircle,
  Activity,
  Pill,
  Bandage,
  HeartPulse,
  Users,
  History,
  Baby,
  Brain,
  Syringe,
} from "lucide-react";
import type { MedicalHistory, Patient } from "@prisma/client";


const TAB_SECTIONS = [
  { value: "complaint", label: "Complaint", icon: Activity },
  { value: "symptoms", label: "Symptoms", icon: AlertCircle },
  { value: "medications", label: "Medications", icon: Pill },
  { value: "wound", label: "Wound/Injury", icon: Bandage },
  { value: "chronic", label: "Chronic", icon: HeartPulse },
  { value: "family", label: "Family Hx", icon: Users },
  { value: "past", label: "Past Hx", icon: History },
  { value: "allergies", label: "Allergies", icon: AlertCircle },
  { value: "lifestyle", label: "Lifestyle", icon: Pill },
  { value: "reproductive", label: "Reproductive", icon: Baby },
  { value: "mental", label: "Mental Hx", icon: Brain },
  { value: "immunizations", label: "Immunizations", icon: Syringe },
] as const;

export default function MedicalHistoryPage() {
  const router = useRouter();
  const params = useParams<{ patientId: string }>();
  const patientId = params.patientId;

  const [patient, setPatient] = useState<Patient | null>(null);
  const [historyId, setHistoryId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<string>("complaint");
  const [savedAt, setSavedAt] = useState<Date | string | null>(null);

  const form = useForm<MedicalHistoryFormData>({
    resolver: zodResolver(medicalHistorySchema),
    defaultValues: {
      chiefComplaint: "",
      symptoms: [],
      medications: [],
      hasWound: false,
      woundLocation: "",
      woundType: "",
      woundTimeSinceInjury: "",
      woundCause: "",
      hasDiabetes: false,
      diabetesDuration: "",
      diabetesType: "",
      diabetesControl: "",
      hasStroke: false,
      strokeDate: "",
      strokeResidual: "",
      hasHeartAttack: false,
      heartAttackDate: "",
      heartAttackInterventions: "",
      familyHistory: [],
      pastHistory: [],
      allergies: [],
      smokingStatus: "",
      smokingQuantity: "",
      alcoholUse: "",
      physicalActivity: "",
      sleepPattern: "",
      pregnancies: undefined,
      deliveries: undefined,
      reproductiveComplications: "",
      mentalHealth: [],
      immunizations: [],
      status: "draft",
    },
  });

  // useWatch (rather than form.watch) re-renders on change and is compatible with the React compiler.
  const hasWound = useWatch({ control: form.control, name: "hasWound" });
  const chiefComplaintValue = useWatch({ control: form.control, name: "chiefComplaint" });
  const symptomsValue = useWatch({ control: form.control, name: "symptoms" });
  const values = useWatch({ control: form.control });

  const symptomsArray = useFieldArray({ control: form.control, name: "symptoms" });
  const medicationsArray = useFieldArray({ control: form.control, name: "medications" });
  const familyHistoryArray = useFieldArray({ control: form.control, name: "familyHistory" });
  const pastHistoryArray = useFieldArray({ control: form.control, name: "pastHistory" });
  const allergiesArray = useFieldArray({ control: form.control, name: "allergies" });
  const mentalHealthArray = useFieldArray({ control: form.control, name: "mentalHealth" });
  const immunizationsArray = useFieldArray({ control: form.control, name: "immunizations" });

  useEffect(() => {
    if (!patientId) return;
    async function loadData() {
      try {
        const patientData = await apiClient.get<Patient & { medicalHistories: MedicalHistory[] }>(
          `/patients/${patientId}`
        );
        setPatient(patientData);
        const historiesData = await apiClient.get<{ histories: MedicalHistory[] }>(
          `/patients/${patientId}/history`
        );
        if (historiesData.histories.length > 0) {
          const latest = historiesData.histories[0];
          setHistoryId(latest.id);
          setSavedAt(latest.updatedAt);
          const d = latest as unknown as MedicalHistoryFormData;
          form.reset({
            chiefComplaint: d.chiefComplaint || "",
            symptoms: asList<MedicalHistoryFormData["symptoms"][number]>(d.symptoms),
            medications: asList<MedicalHistoryFormData["medications"][number]>(d.medications),
            hasWound: d.hasWound || false,
            woundLocation: d.woundLocation || "",
            woundType: d.woundType || "",
            woundTimeSinceInjury: d.woundTimeSinceInjury || "",
            woundCause: d.woundCause || "",
            hasDiabetes: d.hasDiabetes || false,
            diabetesDuration: d.diabetesDuration || "",
            diabetesType: d.diabetesType || "",
            diabetesControl: d.diabetesControl || "",
            hasStroke: d.hasStroke || false,
            strokeDate: d.strokeDate || "",
            strokeResidual: d.strokeResidual || "",
            hasHeartAttack: d.hasHeartAttack || false,
            heartAttackDate: d.heartAttackDate || "",
            heartAttackInterventions: d.heartAttackInterventions || "",
            familyHistory: asList<MedicalHistoryFormData["familyHistory"][number]>(d.familyHistory),
            pastHistory: asList<MedicalHistoryFormData["pastHistory"][number]>(d.pastHistory),
            allergies: asList<MedicalHistoryFormData["allergies"][number]>(d.allergies),
            smokingStatus: d.smokingStatus || "",
            smokingQuantity: d.smokingQuantity || "",
            alcoholUse: d.alcoholUse || "",
            physicalActivity: d.physicalActivity || "",
            sleepPattern: d.sleepPattern || "",
            pregnancies: d.pregnancies ?? undefined,
            deliveries: d.deliveries ?? undefined,
            reproductiveComplications: d.reproductiveComplications || "",
            mentalHealth: asList<MedicalHistoryFormData["mentalHealth"][number]>(d.mentalHealth),
            immunizations: asList<MedicalHistoryFormData["immunizations"][number]>(d.immunizations),
            status: (d.status as "draft" | "complete") || "draft",
          });
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load patient data");
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, [patientId, form]);

  async function onSubmit(status: "draft" | "complete") {
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      const values = { ...form.getValues(), status };
      const result = await apiClient.post<{ id: string }>(
        `/patients/${patientId}/history`,
        values
      );
      setHistoryId(result.id);
      setSavedAt(new Date());
      setSuccess(status === "complete" ? "History marked as complete." : "Draft saved successfully.");
      setTimeout(() => setSuccess(null), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save history");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return <div className="flex items-center justify-center py-12"><p className="text-sm text-muted-foreground">Loading patient data...</p></div>;
  }
  if (!patient) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-12">
        <AlertCircle className="h-12 w-12 text-muted-foreground/50" />
        <p className="text-sm text-muted-foreground">Patient not found.</p>
        <Button variant="outline" onClick={() => router.push("/patients")}>Back to Patients</Button>
      </div>
    );
  }

  const recorded = TAB_SECTIONS.filter((tab) => isSectionRecorded(values, tab.value)).length;
  const allergies = (values.allergies ?? []).filter((a) => a.allergen?.trim());
  const facts = [
    ["Case number", patient.caseNumber],
    ["Age", `${ageFromDob(patient.dateOfBirth)} years`],
    ["Sex", patient.gender.charAt(0) + patient.gender.slice(1).toLowerCase()],
    ["Date of birth", formatDate(patient.dateOfBirth)],
    ["Blood group", patient.bloodGroup || "Not recorded"],
    ["Genotype", patient.genotype || "Not recorded"],
  ];
  const fullName = `${patient.firstName} ${patient.lastName}`;

  return (
    <div className="flex flex-col gap-4 xl:flex-row">
      <div className="@container min-w-0 flex-1 space-y-4">
        <Button variant="ghost" size="sm" className="-ml-2 gap-1" onClick={() => router.push(`/patients/${patientId}`)}>
          <ArrowLeft className="size-4" aria-hidden="true" /> Patient record
        </Button>

        <Card className="beeline-card">
          <CardContent className="space-y-4 p-4 sm:p-5">
            <div className="flex flex-wrap items-center gap-3">
              <span aria-hidden="true" className="flex size-12 shrink-0 items-center justify-center rounded-full bg-foreground/10 text-sm font-bold">
                {initials(fullName)}
              </span>
              <div className="min-w-0 flex-1">
                <h1 className="text-xl font-semibold tracking-tight">Medical History</h1>
                <p className="truncate text-sm text-muted-foreground">{fullName}</p>
              </div>
              <Badge variant="secondary" className="rounded-lg">{values.status === "complete" ? "Complete" : historyId ? "Draft" : "Not started"}</Badge>
            </div>
            <dl className="grid grid-cols-2 gap-3 border-t border-border pt-3 text-sm @md:grid-cols-3 @4xl:grid-cols-6">
              {facts.map(([term, detail]) => (
                <div key={term} className="min-w-0">
                  <dt className="text-xs text-muted-foreground">{term}</dt>
                  <dd className="truncate font-medium">{detail}</dd>
                </div>
              ))}
            </dl>
            <div
              className={`flex items-start gap-2 rounded-lg border p-3 text-sm ${allergies.length > 0 ? "border-destructive/40 bg-destructive/5" : "border-border bg-muted/50"}`}
            >
              <ShieldAlert className={`mt-0.5 size-4 shrink-0 ${allergies.length > 0 ? "text-destructive" : "text-muted-foreground"}`} aria-hidden="true" />
              <p>
                <span className="font-semibold">Allergies: </span>
                {allergies.length > 0 ? allergies.map((a) => (a.severity ? `${a.allergen} (${a.severity})` : a.allergen)).join(", ") : "none recorded"}
              </p>
            </div>
            <p className="text-xs text-muted-foreground">
              {recorded} of {TAB_SECTIONS.length} sections have entries{savedAt ? ` · Last saved ${formatClinicDateTime(savedAt)}` : ""}
            </p>
          </CardContent>
        </Card>

        {error && (
          <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
            <AlertCircle className="h-4 w-4 shrink-0" />{error}
          </div>
        )}
        {success && (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 text-sm text-emerald-600">
            <CheckCircle2 className="h-4 w-4 shrink-0" />{success}
          </div>
        )}

        <Form {...form}>
          <form className="space-y-4">
            <Tabs value={activeTab} onValueChange={setActiveTab} orientation="vertical" className="grid items-start gap-4 @3xl:grid-cols-[13rem_minmax(0,1fr)]">
              <TabsList
                aria-label="History sections"
                className="w-full justify-start gap-1 overflow-x-auto rounded-xl border border-border bg-card p-1.5 group-data-vertical/tabs:flex-row @3xl:sticky @3xl:top-4 @3xl:group-data-vertical/tabs:flex-col"
              >
                {TAB_SECTIONS.map((tab) => {
                  const Icon = tab.icon;
                  return (
                    <TabsTrigger key={tab.value} value={tab.value} className="h-auto min-h-11 flex-none gap-2 px-3 group-data-vertical/tabs:w-auto data-active:bg-muted @3xl:group-data-vertical/tabs:w-full">
                      <Icon className="size-4" aria-hidden="true" />
                      <span className="flex-1 text-left">{tab.label}</span>
                      {isSectionRecorded(values, tab.value) && <CheckCircle2 className="size-3.5 text-emerald-600" role="img" aria-label="Has entries" />}
                    </TabsTrigger>
                  );
                })}
              </TabsList>
              <div className="min-w-0">

              {/* A. Chief Complaint */}
              <TabsContent value="complaint">
                <Section title="Chief Complaint" icon={Activity}>
                  <FormField control={form.control} name="chiefComplaint" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Chief Complaint</FormLabel>
                      <FormControl>
                        <Textarea placeholder="Patient's primary reason for visit..." className="min-h-24" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                </Section>
              </TabsContent>

              {/* B. Symptoms */}
              <TabsContent value="symptoms">
                <Section title="Symptoms" icon={AlertCircle}
                  action={<Button type="button" variant="secondary" size="sm" className="gap-1" onClick={() => symptomsArray.append({ name: "", onset: "", worseningTime: "", reliefTime: "", character: "", severity: 0, duration: "", notes: "" })}><Plus className="h-3 w-3" />Add Symptom</Button>}>
                  <div className="space-y-4">
                    {symptomsArray.fields.length === 0 && <p className="text-sm text-muted-foreground">No symptoms added yet.</p>}
                    {symptomsArray.fields.map((field, index) => (
                      <SymptomCard key={field.id} index={index} form={form.control} onRemove={() => symptomsArray.remove(index)} />
                    ))}
                  </div>
                </Section>
              </TabsContent>

              {/* C. Medications */}
              <TabsContent value="medications">
                <Section title="Medications" icon={Pill}
                  action={<Button type="button" variant="secondary" size="sm" className="gap-1" onClick={() => medicationsArray.append({ name: "", dose: "", frequency: "", duration: "", status: "current" })}><Plus className="h-3 w-3" />Add Medication</Button>}>
                  <div className="space-y-4">
                    {medicationsArray.fields.length === 0 && <p className="text-sm text-muted-foreground">No medications added yet.</p>}
                    {medicationsArray.fields.map((field, index) => (
                      <MedicationCard key={field.id} index={index} form={form.control} onRemove={() => medicationsArray.remove(index)} />
                    ))}
                  </div>
                </Section>
              </TabsContent>

              {/* D. Wound/Injury */}
              <TabsContent value="wound">
                <Section title="Wound/Injury" icon={Bandage}>
                  <FormField control={form.control} name="hasWound" render={({ field }) => (
                    <FormItem className="flex items-center gap-3">
                      <FormControl><input type="checkbox" checked={field.value} onChange={(e) => field.onChange(e.target.checked)} className="h-4 w-4 rounded border-border" /></FormControl>
                      <FormLabel className="!mt-0">Patient has a wound or injury</FormLabel>
                    </FormItem>
                  )} />
                  {hasWound && (
                    <div className="mt-4 grid gap-4 sm:grid-cols-2">
                      <FormField control={form.control} name="woundLocation" render={({ field }) => (<FormItem><FormLabel>Location</FormLabel><FormControl><Input placeholder="e.g., Left arm" {...field} /></FormControl><FormMessage /></FormItem>)} />
                      <FormField control={form.control} name="woundType" render={({ field }) => (<FormItem><FormLabel>Type</FormLabel><FormControl><Input placeholder="e.g., Laceration" {...field} /></FormControl><FormMessage /></FormItem>)} />
                      <FormField control={form.control} name="woundTimeSinceInjury" render={({ field }) => (<FormItem><FormLabel>Time Since Injury</FormLabel><FormControl><Input placeholder="e.g., 2 days" {...field} /></FormControl><FormMessage /></FormItem>)} />
                      <FormField control={form.control} name="woundCause" render={({ field }) => (<FormItem><FormLabel>Cause</FormLabel><FormControl><Input placeholder="e.g., Fall" {...field} /></FormControl><FormMessage /></FormItem>)} />
                    </div>
                  )}
                </Section>
              </TabsContent>

              {/* E. Chronic Conditions */}
              <TabsContent value="chronic">
                <Section title="Chronic Conditions" icon={HeartPulse}>
                  <div className="space-y-6">
                    <ChronicConditionCard form={form.control} condition="diabetes" label="Diabetes" />
                    <ChronicConditionCard form={form.control} condition="stroke" label="Stroke" />
                    <ChronicConditionCard form={form.control} condition="heartAttack" label="Heart Attack" />
                  </div>
                </Section>
              </TabsContent>

              {/* F. Family History */}
              <TabsContent value="family">
                <Section title="Family History" icon={Users}
                  action={<Button type="button" variant="secondary" size="sm" className="gap-1" onClick={() => familyHistoryArray.append({ condition: "", relationship: "", ageAtOnset: "" })}><Plus className="h-3 w-3" />Add</Button>}>
                  <DynamicList fields={familyHistoryArray.fields} onRemove={familyHistoryArray.remove} label="Entry" testIdPrefix="family" render={(index) => (
                    <div className="grid gap-3 sm:grid-cols-3">
                      <FormField control={form.control} name={`familyHistory.${index}.condition`} render={({ field }) => (<FormItem><FormLabel>Condition</FormLabel><FormControl><Input placeholder="e.g., Hypertension" {...field} /></FormControl><FormMessage /></FormItem>)} />
                      <FormField control={form.control} name={`familyHistory.${index}.relationship`} render={({ field }) => (<FormItem><FormLabel>Relationship</FormLabel><FormControl><Input placeholder="e.g., Father" {...field} /></FormControl><FormMessage /></FormItem>)} />
                      <FormField control={form.control} name={`familyHistory.${index}.ageAtOnset`} render={({ field }) => (<FormItem><FormLabel>Age at Onset</FormLabel><FormControl><Input placeholder="e.g., 55" {...field} /></FormControl><FormMessage /></FormItem>)} />
                    </div>
                  )} />
                </Section>
              </TabsContent>

              {/* G. Past History */}
              <TabsContent value="past">
                <Section title="Past History" icon={History}
                  action={<Button type="button" variant="secondary" size="sm" className="gap-1" onClick={() => pastHistoryArray.append({ diagnosis: "", date: "", outcome: "" })}><Plus className="h-3 w-3" />Add</Button>}>
                  <DynamicList fields={pastHistoryArray.fields} onRemove={pastHistoryArray.remove} label="Entry" testIdPrefix="past" render={(index) => (
                    <div className="grid gap-3 sm:grid-cols-3">
                      <FormField control={form.control} name={`pastHistory.${index}.diagnosis`} render={({ field }) => (<FormItem><FormLabel>Diagnosis/Surgery</FormLabel><FormControl><Input placeholder="e.g., Appendectomy" {...field} /></FormControl><FormMessage /></FormItem>)} />
                      <FormField control={form.control} name={`pastHistory.${index}.date`} render={({ field }) => (<FormItem><FormLabel>Date</FormLabel><FormControl><Input type="date" {...field} /></FormControl><FormMessage /></FormItem>)} />
                      <FormField control={form.control} name={`pastHistory.${index}.outcome`} render={({ field }) => (<FormItem><FormLabel>Outcome</FormLabel><FormControl><Input placeholder="e.g., Full recovery" {...field} /></FormControl><FormMessage /></FormItem>)} />
                    </div>
                  )} />
                </Section>
              </TabsContent>

              {/* H. Allergies */}
              <TabsContent value="allergies">
                <Section title="Allergies" icon={AlertCircle}
                  action={<Button type="button" variant="secondary" size="sm" className="gap-1" onClick={() => allergiesArray.append({ type: "", allergen: "", reactionType: "", severity: "mild" })}><Plus className="h-3 w-3" />Add</Button>}>
                  <DynamicList fields={allergiesArray.fields} onRemove={allergiesArray.remove} label="Allergy" testIdPrefix="allergy" render={(index) => (
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <FormField control={form.control} name={`allergies.${index}.type`} render={({ field }) => (<FormItem><FormLabel>Type</FormLabel><FormControl><Input placeholder="e.g., Drug" {...field} /></FormControl><FormMessage /></FormItem>)} />
                      <FormField control={form.control} name={`allergies.${index}.allergen`} render={({ field }) => (<FormItem><FormLabel>Allergen</FormLabel><FormControl><Input placeholder="e.g., Penicillin" {...field} /></FormControl><FormMessage /></FormItem>)} />
                      <FormField control={form.control} name={`allergies.${index}.reactionType`} render={({ field }) => (<FormItem><FormLabel>Reaction Type</FormLabel><FormControl><Input placeholder="e.g., Rash" {...field} /></FormControl><FormMessage /></FormItem>)} />
                      <FormField control={form.control} name={`allergies.${index}.severity`} render={({ field }) => (<FormItem><FormLabel>Severity</FormLabel><Select onValueChange={field.onChange} value={field.value || ""}><FormControl><SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger></FormControl><SelectContent><SelectItem value="mild">Mild</SelectItem><SelectItem value="moderate">Moderate</SelectItem><SelectItem value="severe">Severe</SelectItem></SelectContent></Select><FormMessage /></FormItem>)} />
                    </div>
                  )} />
                </Section>
              </TabsContent>

              {/* I. Lifestyle */}
              <TabsContent value="lifestyle">
                <Section title="Lifestyle" icon={Pill}>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField control={form.control} name="smokingStatus" render={({ field }) => (<FormItem><FormLabel>Smoking Status</FormLabel><Select onValueChange={field.onChange} value={field.value || ""}><FormControl><SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger></FormControl><SelectContent><SelectItem value="never">Never</SelectItem><SelectItem value="former">Former</SelectItem><SelectItem value="current">Current</SelectItem></SelectContent></Select><FormMessage /></FormItem>)} />
                    <FormField control={form.control} name="smokingQuantity" render={({ field }) => (<FormItem><FormLabel>Smoking Quantity</FormLabel><FormControl><Input placeholder="e.g., 10/day" {...field} /></FormControl><FormMessage /></FormItem>)} />
                    <FormField control={form.control} name="alcoholUse" render={({ field }) => (<FormItem><FormLabel>Alcohol Use</FormLabel><Select onValueChange={field.onChange} value={field.value || ""}><FormControl><SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger></FormControl><SelectContent><SelectItem value="none">None</SelectItem><SelectItem value="occasional">Occasional</SelectItem><SelectItem value="moderate">Moderate</SelectItem><SelectItem value="heavy">Heavy</SelectItem></SelectContent></Select><FormMessage /></FormItem>)} />
                    <FormField control={form.control} name="physicalActivity" render={({ field }) => (<FormItem><FormLabel>Physical Activity</FormLabel><Select onValueChange={field.onChange} value={field.value || ""}><FormControl><SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger></FormControl><SelectContent><SelectItem value="sedentary">Sedentary</SelectItem><SelectItem value="light">Light</SelectItem><SelectItem value="moderate">Moderate</SelectItem><SelectItem value="active">Active</SelectItem></SelectContent></Select><FormMessage /></FormItem>)} />
                    <FormField control={form.control} name="sleepPattern" render={({ field }) => (<FormItem><FormLabel>Sleep Pattern</FormLabel><FormControl><Input placeholder="e.g., 7 hours/night" {...field} /></FormControl><FormMessage /></FormItem>)} />
                  </div>
                </Section>
              </TabsContent>

              {/* J. Reproductive History */}
              <TabsContent value="reproductive">
                <Section title="Reproductive History" icon={Baby}>
                  <div className="grid gap-4 sm:grid-cols-3">
                    <FormField control={form.control} name="pregnancies" render={({ field }) => (<FormItem><FormLabel>Pregnancies</FormLabel><FormControl><Input type="number" min="0" placeholder="0" value={field.value ?? ""} onChange={(e) => field.onChange(e.target.value ? parseInt(e.target.value) : undefined)} /></FormControl><FormMessage /></FormItem>)} />
                    <FormField control={form.control} name="deliveries" render={({ field }) => (<FormItem><FormLabel>Deliveries</FormLabel><FormControl><Input type="number" min="0" placeholder="0" value={field.value ?? ""} onChange={(e) => field.onChange(e.target.value ? parseInt(e.target.value) : undefined)} /></FormControl><FormMessage /></FormItem>)} />
                    <FormField control={form.control} name="reproductiveComplications" render={({ field }) => (<FormItem className="sm:col-span-3"><FormLabel>Complications</FormLabel><FormControl><Textarea placeholder="Any reproductive complications..." {...field} /></FormControl><FormMessage /></FormItem>)} />
                  </div>
                </Section>
              </TabsContent>

              {/* K. Mental Health */}
              <TabsContent value="mental">
                <Section title="Mental Health" icon={Brain}
                  action={<Button type="button" variant="secondary" size="sm" className="gap-1" onClick={() => mentalHealthArray.append({ condition: "", duration: "", treatment: "" })}><Plus className="h-3 w-3" />Add</Button>}>
                  <DynamicList fields={mentalHealthArray.fields} onRemove={mentalHealthArray.remove} label="Entry" testIdPrefix="mental" render={(index) => (
                    <div className="grid gap-3 sm:grid-cols-3">
                      <FormField control={form.control} name={`mentalHealth.${index}.condition`} render={({ field }) => (<FormItem><FormLabel>Condition</FormLabel><FormControl><Input placeholder="e.g., Anxiety" {...field} /></FormControl><FormMessage /></FormItem>)} />
                      <FormField control={form.control} name={`mentalHealth.${index}.duration`} render={({ field }) => (<FormItem><FormLabel>Duration</FormLabel><FormControl><Input placeholder="e.g., 2 years" {...field} /></FormControl><FormMessage /></FormItem>)} />
                      <FormField control={form.control} name={`mentalHealth.${index}.treatment`} render={({ field }) => (<FormItem><FormLabel>Treatment</FormLabel><FormControl><Input placeholder="e.g., CBT" {...field} /></FormControl><FormMessage /></FormItem>)} />
                    </div>
                  )} />
                </Section>
              </TabsContent>

              {/* L. Immunizations */}
              <TabsContent value="immunizations">
                <Section title="Immunizations" icon={Syringe}
                  action={<Button type="button" variant="secondary" size="sm" className="gap-1" onClick={() => immunizationsArray.append({ vaccine: "", date: "", status: "completed" })}><Plus className="h-3 w-3" />Add</Button>}>
                  <DynamicList fields={immunizationsArray.fields} onRemove={immunizationsArray.remove} label="Entry" testIdPrefix="immunization" render={(index) => (
                    <div className="grid gap-3 sm:grid-cols-3">
                      <FormField control={form.control} name={`immunizations.${index}.vaccine`} render={({ field }) => (<FormItem><FormLabel>Vaccine</FormLabel><FormControl><Input placeholder="e.g., Influenza" {...field} /></FormControl><FormMessage /></FormItem>)} />
                      <FormField control={form.control} name={`immunizations.${index}.date`} render={({ field }) => (<FormItem><FormLabel>Date</FormLabel><FormControl><Input type="date" {...field} /></FormControl><FormMessage /></FormItem>)} />
                      <FormField control={form.control} name={`immunizations.${index}.status`} render={({ field }) => (<FormItem><FormLabel>Status</FormLabel><Select onValueChange={field.onChange} value={field.value || ""}><FormControl><SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger></FormControl><SelectContent><SelectItem value="completed">Completed</SelectItem><SelectItem value="scheduled">Scheduled</SelectItem><SelectItem value="refused">Refused</SelectItem></SelectContent></Select><FormMessage /></FormItem>)} />
                    </div>
                  )} />
                </Section>
              </TabsContent>
              </div>
            </Tabs>

            <div className="sticky bottom-20 z-10 flex flex-wrap items-center justify-end gap-3 rounded-xl border border-border bg-card/95 p-3 backdrop-blur lg:bottom-4">
              <Button type="button" variant="outline" onClick={() => onSubmit("draft")} disabled={submitting} className="gap-1.5">
                <Save className="h-4 w-4" />{submitting ? "Saving..." : "Save Draft"}
              </Button>
              <Button type="button" onClick={() => onSubmit("complete")} disabled={submitting} className="gap-1.5">
                <CheckCircle2 className="h-4 w-4" />{submitting ? "Saving..." : "Mark as Complete"}
              </Button>
            </div>
          </form>
        </Form>
      </div>

      <div className="w-full shrink-0 xl:w-80">
        <AIAssistantPanel
          patientId={patientId}
          historyId={historyId || undefined}
          chiefComplaint={chiefComplaintValue || undefined}
          symptoms={symptomsValue}
        />
      </div>
    </div>
  );
}

// ── Section Card ─────────────────────────────────────────

function Section({ title, icon: Icon, action, children }: {
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Card className="beeline-card">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b border-border">
        <CardTitle className="flex items-center gap-2">
          <span className="flex size-8 items-center justify-center rounded-lg bg-foreground/10">
            <Icon className="size-4" />
          </span>
          {title}
        </CardTitle>
        {action}
      </CardHeader>
      <CardContent className="pt-4">{children}</CardContent>
    </Card>
  );
}

// ── Dynamic List Item Wrapper ───────────────────────────

function DynamicList({
  fields, onRemove, label, testIdPrefix, render,
}: {
  fields: { id: string }[];
  onRemove: (index: number) => void;
  label: string;
  testIdPrefix: string;
  render: (index: number) => React.ReactNode;
}) {
  if (fields.length === 0) {
    return <p className="text-sm text-muted-foreground">No entries added yet.</p>;
  }
  return (
    <div className="space-y-3">
      {fields.map((field, index) => (
        <div key={field.id} className="rounded-lg border border-border p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">{label} {index + 1}</span>
            <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${label.toLowerCase()} ${index + 1}`} onClick={() => onRemove(index)} data-testid={`button-remove-${testIdPrefix}-${index}`}>
              <Trash2 className="h-3 w-3" />
            </Button>
          </div>
          {render(index)}
        </div>
      ))}
    </div>
  );
}

// ── Chronic Condition Card ──────────────────────────────

const HAS_FIELD = {
  diabetes: "hasDiabetes",
  stroke: "hasStroke",
  heartAttack: "hasHeartAttack",
} as const;

/** Treat a loosely-typed JSON value from the API as a list. */
function asList<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function ChronicConditionCard({
  form, condition, label,
}: {
  form: Control<MedicalHistoryFormData>;
  condition: "diabetes" | "stroke" | "heartAttack";
  label: string;
}) {
  const hasField = HAS_FIELD[condition];
  const hasValue = useWatch({ control: form, name: hasField });
  return (
    <div className="space-y-3 rounded-lg border border-border p-4">
      <FormField control={form} name={hasField} render={({ field }) => (
        <FormItem className="flex items-center gap-3">
          <FormControl><input type="checkbox" checked={field.value as boolean} onChange={(e) => field.onChange(e.target.checked)} className="h-4 w-4 rounded border-border" /></FormControl>
          <FormLabel className="!mt-0">{label}</FormLabel>
        </FormItem>
      )} />
      {hasValue && (
        <div className="grid gap-4 sm:grid-cols-2">
          {condition === "diabetes" ? (
            <>
              <FormField control={form} name="diabetesDuration" render={({ field }) => (<FormItem><FormLabel>Duration</FormLabel><FormControl><Input placeholder="e.g., 5 years" {...field} /></FormControl><FormMessage /></FormItem>)} />
              <FormField control={form} name="diabetesType" render={({ field }) => (<FormItem><FormLabel>Type</FormLabel><Select onValueChange={field.onChange} value={field.value || ""}><FormControl><SelectTrigger><SelectValue placeholder="Select type" /></SelectTrigger></FormControl><SelectContent><SelectItem value="type1">Type 1</SelectItem><SelectItem value="type2">Type 2</SelectItem><SelectItem value="gestational">Gestational</SelectItem><SelectItem value="other">Other</SelectItem></SelectContent></Select><FormMessage /></FormItem>)} />
              <FormField control={form} name="diabetesControl" render={({ field }) => (<FormItem><FormLabel>Control</FormLabel><Select onValueChange={field.onChange} value={field.value || ""}><FormControl><SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger></FormControl><SelectContent><SelectItem value="good">Good</SelectItem><SelectItem value="fair">Fair</SelectItem><SelectItem value="poor">Poor</SelectItem></SelectContent></Select><FormMessage /></FormItem>)} />
            </>
          ) : condition === "stroke" ? (
            <>
              <FormField control={form} name="strokeDate" render={({ field }) => (<FormItem><FormLabel>Date</FormLabel><FormControl><Input type="date" {...field} /></FormControl><FormMessage /></FormItem>)} />
              <FormField control={form} name="strokeResidual" render={({ field }) => (<FormItem><FormLabel>Residual Effects</FormLabel><FormControl><Input placeholder="e.g., Left arm weakness" {...field} /></FormControl><FormMessage /></FormItem>)} />
            </>
          ) : (
            <>
              <FormField control={form} name="heartAttackDate" render={({ field }) => (<FormItem><FormLabel>Date</FormLabel><FormControl><Input type="date" {...field} /></FormControl><FormMessage /></FormItem>)} />
              <FormField control={form} name="heartAttackInterventions" render={({ field }) => (<FormItem><FormLabel>Interventions</FormLabel><FormControl><Input placeholder="e.g., Stent placement" {...field} /></FormControl><FormMessage /></FormItem>)} />
            </>
          )}
        </div>
      )}
    </div>
  );
}
