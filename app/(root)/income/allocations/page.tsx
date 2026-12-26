"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { endOfMonth, format, startOfMonth, startOfYear, subMonths } from "date-fns";
import { ArrowLeft, CalendarDays, Edit3, Settings2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  getIncomeAllocationSummary,
  getIncomeAllocationSettings,
  reverseIncomeAllocation,
  saveIncomeAllocation,
} from "@/lib/actions/income-allocation.actions";
import { CURRENCY_SYMBOL } from "@/lib/constants";
import {
  IncomeAllocationLine,
  IncomeAllocationSettings,
  sumAllocationLines,
} from "@/lib/income-allocation";
import toast from "react-hot-toast";

type Summary = {
  totalIncome: number;
  totalAllocated: number;
  totalUnallocated: number;
  savingsAccumulated: number;
  emergencyAccumulated: number;
  byCategory: { categoryId: string; categoryName: string; color: string; amount: number; spent: number; remaining: number; currentRemaining: number }[];
  monthly: { month: string; income: number; allocated: number }[];
  history: any[];
};
type DatePreset = "this-month" | "last-month" | "this-year" | "custom";

const money = (amount: number, currency = "BDT") => currency === "BDT"
  ? `${CURRENCY_SYMBOL}${amount.toLocaleString("en-BD", { maximumFractionDigits: 2 })}`
  : new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 2 }).format(amount);
const dateRange = (preset: DatePreset) => {
  const now = new Date();
  if (preset === "last-month") {
    const month = subMonths(now, 1);
    return { start: format(startOfMonth(month), "yyyy-MM-dd"), end: format(endOfMonth(month), "yyyy-MM-dd") };
  }
  if (preset === "this-year") {
    return { start: format(startOfYear(now), "yyyy-MM-dd"), end: format(now, "yyyy-MM-dd") };
  }
  return { start: format(startOfMonth(now), "yyyy-MM-dd"), end: format(now, "yyyy-MM-dd") };
};

export default function IncomeAllocationsPage() {
  const [preset, setPreset] = useState<DatePreset>("this-month");
  const [range, setRange] = useState(dateRange("this-month"));
  const [summary, setSummary] = useState<Summary | null>(null);
  const [settings, setSettings] = useState<IncomeAllocationSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [isPending, startTransition] = useTransition();
  const [selected, setSelected] = useState<any>(null);
  const [editLines, setEditLines] = useState<IncomeAllocationLine[]>([]);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [data, preferences] = await Promise.all([
        getIncomeAllocationSummary(range.start, range.end),
        getIncomeAllocationSettings(),
      ]);
      setSummary(data);
      setSettings(preferences);
    } catch (error) {
      console.error(error);
      toast.error(error instanceof Error ? error.message : "Failed to load allocation data");
    } finally {
      setLoading(false);
    }
  }, [range.start, range.end]);

  useEffect(() => { loadData(); }, [loadData]);

  const selectPreset = (next: DatePreset) => {
    setPreset(next);
    if (next !== "custom") setRange(dateRange(next));
  };
  const openEditor = (transaction: any) => {
    setSelected(transaction);
    setEditLines(transaction.allocationStatus === "reversed" ? [] : [...(transaction.allocations || [])]);
  };
  const updateLine = (categoryId: string, amount: number, name: string, color: string) => {
    setEditLines((current) => {
      const rest = current.filter((line) => line.categoryId !== categoryId);
      return amount > 0 ? [...rest, { categoryId, categoryName: name, color, amount }] : rest;
    });
  };
  const allocatedTotal = sumAllocationLines(editLines);
  const maxMonthly = useMemo(() => Math.max(1, ...(summary?.monthly.map((month) => month.income) || [])), [summary]);
  const currencyCode = settings?.currency || "BDT";

  const handleSave = () => {
    if (!selected) return;
    if (Math.round(allocatedTotal * 100) > Math.floor(selected.amount * 100 + 0.000001)) return toast.error("Allocation total cannot exceed the income amount");
    startTransition(async () => {
      try {
        await saveIncomeAllocation(selected._id, editLines);
        toast.success("Income allocation saved");
        setSelected(null);
        await loadData();
      } catch (error) {
        console.error(error);
        toast.error(error instanceof Error ? error.message : "Failed to save allocation");
      }
    });
  };
  const handleReverse = (transaction: any) => {
    startTransition(async () => {
      try {
        await reverseIncomeAllocation(transaction._id);
        toast.success("Allocation reversed");
        await loadData();
      } catch (error) {
        console.error(error);
        toast.error(error instanceof Error ? error.message : "Failed to reverse allocation");
      }
    });
  };

  return (
    <div className="space-y-5 pb-10">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Link href="/income" className="mb-2 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-3.5 w-3.5" /> Income
          </Link>
          <h1 className="text-2xl font-bold tracking-tight">Income allocation</h1>
          <p className="mt-1 text-xs text-muted-foreground">Track where received income is earmarked and how much has actually been spent.</p>
        </div>
        <Link href="/settings/income-allocation" className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-border px-3 text-xs hover:bg-secondary/60">
          <Settings2 className="h-3.5 w-3.5" /> Allocation settings
        </Link>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {(["this-month", "last-month", "this-year", "custom"] as DatePreset[]).map((value) => (
          <Button key={value} type="button" size="sm" variant={preset === value ? "default" : "outline"} onClick={() => selectPreset(value)} className="h-8 text-[11px]">
            {value === "this-month" ? "This Month" : value === "last-month" ? "Last Month" : value === "this-year" ? "This Year" : "Custom Range"}
          </Button>
        ))}
        {preset === "custom" && (
          <div className="flex items-center gap-2">
            <Label className="sr-only" htmlFor="range-start">From</Label>
            <Input id="range-start" type="date" value={range.start} onChange={(event) => setRange({ ...range, start: event.target.value })} className="h-8 w-auto text-xs" />
            <span className="text-xs text-muted-foreground">to</span>
            <Label className="sr-only" htmlFor="range-end">To</Label>
            <Input id="range-end" type="date" value={range.end} onChange={(event) => setRange({ ...range, end: event.target.value })} className="h-8 w-auto text-xs" />
          </div>
        )}
      </div>

      {loading || !summary ? (
        <p className="py-12 text-center text-xs text-muted-foreground">Loading allocation summaries...</p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              { title: "Income received", amount: summary.totalIncome, color: "text-emerald-500" },
              { title: "Amount allocated", amount: summary.totalAllocated, color: "text-primary" },
              { title: "Unallocated income", amount: summary.totalUnallocated, color: "text-amber-500" },
            ].map((item) => (
              <Card key={item.title}>
                <CardContent className="p-4">
                  <p className="text-xs font-medium text-muted-foreground">{item.title}</p>
                  <p className={`mt-2 text-2xl font-bold ${item.color}`}>{money(item.amount, currencyCode)}</p>
                </CardContent>
              </Card>
            ))}
          </div>

          <div className="grid gap-4 lg:grid-cols-5">
            <Card className="lg:col-span-3">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm">Category distribution</CardTitle>
                <CardDescription className="text-xs">Allocated totals compared with actual expenses associated with each category.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {!summary.byCategory.length ? <p className="py-6 text-center text-xs text-muted-foreground">No income allocations for this date range.</p> : summary.byCategory.map((category) => {
                  const percentage = summary.totalAllocated ? Math.min(100, (category.amount / summary.totalAllocated) * 100) : 0;
                  const targetAmount = settings?.categories.find((item) => item.id === category.categoryId)?.targetAmount;
                  return (
                    <div key={category.categoryId} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-3 text-xs">
                        <span className="flex min-w-0 items-center gap-2 font-medium">
                          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: category.color }} />
                          <span className="truncate">{category.categoryName}</span>
                        </span>
                        <span className="shrink-0">{money(category.amount, currencyCode)}</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-secondary" role="img" aria-label={`${category.categoryName}: ${percentage.toFixed(1)}% of allocated income`}>
                        <div className="h-full rounded-full" style={{ width: `${percentage}%`, backgroundColor: category.color }} />
                      </div>
                      <div className="flex justify-between text-[10px] text-muted-foreground">
                        <span>Spent in range {money(category.spent, currencyCode)}</span>
                        <span className={category.currentRemaining < 0 ? "text-destructive" : ""}>Current balance {money(category.currentRemaining, currencyCode)}</span>
                      </div>
                      {targetAmount !== undefined && (
                        <p className="text-[10px] text-muted-foreground">Category target: {money(targetAmount, currencyCode)}</p>
                      )}
                    </div>
                  );
                })}
              </CardContent>
            </Card>

            <Card className="lg:col-span-2">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm">Monthly trend</CardTitle>
                <CardDescription className="text-xs">Income received and allocated amount by month.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {!summary.monthly.length ? <p className="py-6 text-center text-xs text-muted-foreground">No income in this date range.</p> : summary.monthly.map((month) => (
                  <div key={month.month} className="space-y-1">
                    <div className="flex justify-between text-[10px]">
                      <span className="font-medium">{format(new Date(`${month.month}-01T00:00:00`), "MMM yyyy")}</span>
                      <span className="text-muted-foreground">{money(month.allocated, currencyCode)} / {money(month.income, currencyCode)}</span>
                    </div>
                    <div className="relative h-2 overflow-hidden rounded-full bg-secondary" role="img" aria-label={`${month.month}: ${money(month.allocated, currencyCode)} allocated of ${money(month.income, currencyCode)} received`}>
                      <div className="h-full rounded-full bg-emerald-500/30" style={{ width: `${(month.income / maxMonthly) * 100}%` }} />
                      <div className="absolute inset-y-0 left-0 h-full rounded-full bg-primary" style={{ width: `${(month.allocated / maxMonthly) * 100}%` }} />
                    </div>
                  </div>
                ))}
                <div className="flex gap-4 border-t border-border/60 pt-3 text-[10px] text-muted-foreground">
                  <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-primary" /> Allocated</span>
                  <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-emerald-500/30" /> Income received</span>
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-medium text-muted-foreground">Savings & investments accumulated</p>
                <p className="mt-2 text-xl font-bold text-emerald-500">{money(summary.savingsAccumulated, currencyCode)}</p>
                <p className="mt-1 text-[10px] text-muted-foreground">All-time allocations minus actual expenses linked to savings categories.</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-medium text-muted-foreground">Emergency fund accumulated</p>
                <p className="mt-2 text-xl font-bold text-amber-500">{money(summary.emergencyAccumulated, currencyCode)}</p>
                <p className="mt-1 text-[10px] text-muted-foreground">All-time allocations minus actual expenses linked to emergency categories.</p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm">Allocation history</CardTitle>
              <CardDescription className="text-xs">Per-income snapshots. Updating defaults never changes these records.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {!summary.history.length ? <p className="py-6 text-center text-xs text-muted-foreground">No received income for this date range.</p> : summary.history.map((transaction) => {
                const active = transaction.allocationStatus !== "reversed";
                return (
                  <div key={transaction._id} className="rounded-xl border border-border/80 p-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold">{transaction.description || transaction.category.replaceAll("_", " ")}</p>
                        <p className="mt-1 flex items-center gap-1 text-[10px] text-muted-foreground">
                          <CalendarDays className="h-3 w-3" /> {format(new Date(transaction.date), "MMM d, yyyy")} · Income {money(transaction.amount, transaction.currency || currencyCode)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Button type="button" size="sm" variant="outline" className="h-7 text-[10px]" onClick={() => openEditor(transaction)}>
                          <Edit3 className="mr-1 h-3 w-3" /> {transaction.allocationHistory?.length ? "Edit" : "Allocate"}
                        </Button>
                        {active && transaction.allocations?.length > 0 && (
                          <Button type="button" size="sm" variant="ghost" className="h-7 text-[10px] text-muted-foreground" disabled={isPending} onClick={() => handleReverse(transaction)}>
                            <Undo2 className="mr-1 h-3 w-3" /> Reverse
                          </Button>
                        )}
                        {!active && <span className="rounded bg-secondary px-2 py-1 text-[9px] uppercase text-muted-foreground">Reversed</span>}
                      </div>
                    </div>
                    {active && transaction.allocations?.length > 0 ? (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {transaction.allocations.map((line: IncomeAllocationLine) => (
                          <span key={line.categoryId} className="inline-flex items-center gap-1 rounded-full bg-secondary/70 px-2 py-1 text-[10px]">
                            <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: line.color }} /> {line.categoryName}: {money(line.amount, transaction.currency || currencyCode)}
                          </span>
                        ))}
                      </div>
                    ) : <p className="mt-2 text-[10px] text-muted-foreground">{active ? "No active allocation" : "Allocation reversed; income remains unchanged"}</p>}
                    {transaction.allocationHistory?.length > 0 && (
                      <details className="mt-3 border-t border-border/60 pt-2">
                        <summary className="cursor-pointer text-[10px] text-muted-foreground">View change history ({transaction.allocationHistory.length})</summary>
                        <div className="mt-2 space-y-2">
                          {transaction.allocationHistory.map((entry: any, index: number) => (
                            <div key={`${transaction._id}-allocation-${index}`} className="rounded-md bg-secondary/40 px-2.5 py-2">
                              <p className="text-[10px] font-medium capitalize">{entry.action} · {format(new Date(entry.changedAt), "MMM d, yyyy h:mm a")}</p>
                              <div className="mt-1 flex flex-wrap gap-1.5">
                                {(entry.allocations || []).map((line: IncomeAllocationLine, lineIndex: number) => (
                                  <span key={`${line.categoryId}-${lineIndex}`} className="text-[9px] text-muted-foreground">{line.categoryName}: {money(line.amount, transaction.currency || currencyCode)}</span>
                                ))}
                                {!entry.allocations?.length && <span className="text-[9px] text-muted-foreground">No allocated amount</span>}
                              </div>
                            </div>
                          ))}
                        </div>
                      </details>
                    )}
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </>
      )}

      <Dialog open={Boolean(selected)} onOpenChange={(open) => { if (!open) setSelected(null); }}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Allocate income</DialogTitle>
            <DialogDescription className="text-xs">Income amount: {selected ? money(selected.amount, selected.currency || currencyCode) : ""}. Changes here apply only to this transaction.</DialogDescription>
          </DialogHeader>
          {selected && (
            <div className="space-y-3">
              {(settings?.categories || []).filter((category) => category.active).sort((a, b) => a.order - b.order).map((category) => {
                const existing = editLines.find((line) => line.categoryId === category.id);
                return (
                  <div key={category.id} className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: category.color }} />
                    <div className="min-w-0 flex-1">
                      <Label htmlFor={`allocation-${category.id}`} className="block truncate text-xs">{category.name}</Label>
                      <span className="text-[10px] text-muted-foreground">Default {category.percentage}%{category.targetAmount ? ` · Target ${money(category.targetAmount, currencyCode)}` : ""}</span>
                    </div>
                    <Input id={`allocation-${category.id}`} type="number" min="0" max={selected.amount} step="0.01" value={existing?.amount ?? ""} onChange={(event) => updateLine(category.id, Math.max(0, Number(event.target.value) || 0), category.name, category.color)} className="h-8 w-28 text-right text-xs" />
                  </div>
                );
              })}
              {(selected.allocations || []).filter((line: IncomeAllocationLine) => !settings?.categories.some((category) => category.id === line.categoryId && category.active)).map((line: IncomeAllocationLine) => (
                <div key={line.categoryId} className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: line.color }} />
                  <Label htmlFor={`allocation-${line.categoryId}`} className="min-w-0 flex-1 truncate text-xs">{line.categoryName} (inactive)</Label>
                  <Input id={`allocation-${line.categoryId}`} type="number" min="0" max={selected.amount} step="0.01" value={editLines.find((item) => item.categoryId === line.categoryId)?.amount ?? ""} onChange={(event) => updateLine(line.categoryId, Math.max(0, Number(event.target.value) || 0), line.categoryName, line.color)} className="h-8 w-28 text-right text-xs" />
                </div>
              ))}
              <div className="flex justify-between border-t border-border pt-3 text-xs font-semibold">
                <span>Allocated / unallocated</span>
                <span>{money(allocatedTotal, selected.currency || currencyCode)} / {money(Math.max(0, selected.amount - allocatedTotal), selected.currency || currencyCode)}</span>
              </div>
              {allocatedTotal > selected.amount && <p className="text-xs text-destructive">Allocation total exceeds this income.</p>}
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="ghost" size="sm" onClick={() => setSelected(null)}>Cancel</Button>
                <Button type="button" size="sm" disabled={isPending || allocatedTotal > selected.amount} onClick={handleSave}>{isPending ? "Saving..." : "Save allocation"}</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
