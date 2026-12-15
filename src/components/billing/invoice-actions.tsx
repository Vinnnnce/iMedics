"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api-client";

export interface PaymentOption { id: string; receiptNumber: string; refundable: string; label: string }
const METHODS = [["CASH", "Cash"], ["POS", "POS terminal"], ["BANK_TRANSFER", "Bank transfer"], ["CARD", "Card"], ["INSURANCE", "Insurance"], ["OTHER", "Other"]] as const;
const selectClass = "h-9 w-full rounded-lg border border-input bg-background px-2 text-sm";

interface Props {
  invoiceId: string;
  status: string;
  /** Amount still owing, in naira, e.g. "1500.00". */
  balance: string;
  payments: PaymentOption[];
  /** Whether the person holds the finance permission needed to refund or void an issued invoice. */
  canRefund: boolean;
  /** Net money held, in naira; an issued invoice can only be voided when this is zero. */
  netPaid: string;
}

export function InvoiceActions({ invoiceId, status, balance, payments, canRefund, netPaid }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [amount, setAmount] = useState(balance);
  const [method, setMethod] = useState("CASH");
  const [reference, setReference] = useState("");
  const [refundPayment, setRefundPayment] = useState(payments[0]?.id ?? "");
  const [refundAmount, setRefundAmount] = useState("");
  const [refundReason, setRefundReason] = useState("");
  const [voidReason, setVoidReason] = useState("");
  // One key per attempt: a double-click or a retry after a network failure replays the same payment instead of collecting twice.
  const payKey = useRef(crypto.randomUUID());
  const refundKey = useRef(crypto.randomUUID());

  const run = async (name: string, fn: () => Promise<unknown>, done: string) => {
    setBusy(name);
    try {
      await fn();
      toast.success(done);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "That did not work");
    } finally {
      setBusy(null);
    }
  };
  const base = `/facility/his/billing/invoices/${invoiceId}`;
  const spin = (name: string) => busy === name && <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden="true" />;
  const open = status === "ISSUED" || status === "PARTIALLY_PAID";
  const refundOptions = payments.filter((p) => Number(p.refundable) > 0);
  const canVoid = status === "DRAFT" || (canRefund && open && Number(netPaid) === 0);

  return (
    <div className="space-y-4 print:hidden">
      {status === "DRAFT" && (
        <Button type="button" className="rounded-xl" disabled={busy !== null} onClick={() => run("issue", () => apiClient.post(`${base}/issue`), "Invoice issued.")}>
          {spin("issue")} Issue invoice
        </Button>
      )}

      {open && (
        <Card className="beeline-card"><CardContent className="p-4">
          <form className="space-y-3" aria-label="Record a payment" onSubmit={(e) => {
            e.preventDefault();
            run("pay", async () => {
              await apiClient.post(`${base}/payments`, { amount, method, ...(reference.trim() ? { reference: reference.trim() } : {}) }, { "Idempotency-Key": payKey.current });
              payKey.current = crypto.randomUUID();
              setReference("");
            }, "Payment recorded.");
          }}>
            <p className="text-sm font-medium">Record a payment</p>
            <div className="grid gap-2 sm:grid-cols-3">
              <div className="space-y-1"><label htmlFor="pay-amount" className="text-xs text-muted-foreground">Amount (₦)</label>
                <Input id="pay-amount" inputMode="decimal" required value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
              <div className="space-y-1"><label htmlFor="pay-method" className="text-xs text-muted-foreground">Method</label>
                <select id="pay-method" className={selectClass} value={method} onChange={(e) => setMethod(e.target.value)}>
                  {METHODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
              <div className="space-y-1"><label htmlFor="pay-ref" className="text-xs text-muted-foreground">Reference (optional)</label>
                <Input id="pay-ref" maxLength={120} value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Transfer or POS ref" /></div>
            </div>
            <Button type="submit" className="rounded-xl" disabled={busy !== null}>{spin("pay")} Take payment</Button>
          </form>
        </CardContent></Card>
      )}

      {canRefund && refundOptions.length > 0 && (
        <Card className="beeline-card"><CardContent className="p-4">
          <form className="space-y-3" aria-label="Refund a payment" onSubmit={(e) => {
            e.preventDefault();
            run("refund", async () => {
              await apiClient.post(`${base}/refunds`, { paymentId: refundPayment, amount: refundAmount, reason: refundReason }, { "Idempotency-Key": refundKey.current });
              refundKey.current = crypto.randomUUID();
              setRefundAmount(""); setRefundReason("");
            }, "Refund recorded.");
          }}>
            <p className="text-sm font-medium">Refund</p>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-1"><label htmlFor="rf-pay" className="text-xs text-muted-foreground">Payment</label>
                <select id="rf-pay" className={selectClass} value={refundPayment} onChange={(e) => setRefundPayment(e.target.value)}>
                  {refundOptions.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></div>
              <div className="space-y-1"><label htmlFor="rf-amt" className="text-xs text-muted-foreground">Amount (₦)</label>
                <Input id="rf-amt" inputMode="decimal" required value={refundAmount} onChange={(e) => setRefundAmount(e.target.value)} /></div>
            </div>
            <div className="space-y-1"><label htmlFor="rf-why" className="text-xs text-muted-foreground">Reason (required)</label>
              <Input id="rf-why" required minLength={3} maxLength={300} value={refundReason} onChange={(e) => setRefundReason(e.target.value)} /></div>
            <Button type="submit" variant="outline" className="rounded-xl" disabled={busy !== null}>{spin("refund")} Refund</Button>
          </form>
        </CardContent></Card>
      )}

      {canVoid && (
        <Card className="beeline-card"><CardContent className="p-4">
          <form className="space-y-3" aria-label={status === "DRAFT" ? "Discard this draft" : "Void this invoice"} onSubmit={(e) => {
            e.preventDefault();
            run("void", () => apiClient.post(`${base}/void`, { reason: voidReason }), status === "DRAFT" ? "Draft discarded." : "Invoice voided.");
          }}>
            <p className="text-sm font-medium">{status === "DRAFT" ? "Discard this draft" : "Void this invoice"}</p>
            <Input aria-label="Reason" required minLength={3} maxLength={300} placeholder="Reason (required)" value={voidReason} onChange={(e) => setVoidReason(e.target.value)} />
            <Button type="submit" variant="outline" className="rounded-xl" disabled={busy !== null}>{spin("void")} {status === "DRAFT" ? "Discard" : "Void"}</Button>
          </form>
        </CardContent></Card>
      )}
    </div>
  );
}
