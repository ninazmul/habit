"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { ArrowDown, ArrowLeft, ArrowUp, Plus, RotateCcw, Save, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getIncomeAllocationSettings, saveIncomeAllocationSettings } from "@/lib/actions/income-allocation.actions";
import {
  DEFAULT_INCOME_ALLOCATION_SETTINGS,
  IncomeAllocationSettings,
} from "@/lib/income-allocation";
import toast from "react-hot-toast";

const CURRENCIES = [
  { code: "BDT", label: "BDT — Bangladeshi Taka" },
  { code: "USD", label: "USD — US Dollar" },
  { code: "EUR", label: "EUR — Euro" },
  { code: "GBP", label: "GBP — British Pound" },
  { code: "INR", label: "INR — Indian Rupee" },
];

export default function IncomeAllocationSettingsPage() {
  const [settings, setSettings] = useState<IncomeAllocationSettings>(DEFAULT_INCOME_ALLOCATION_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    getIncomeAllocationSettings()
      .then(setSettings)
      .catch((error) => {
        console.error(error);
        toast.error(error instanceof Error ? error.message : "Failed to load allocation settings");
      })
      .finally(() => setLoading(false));
  }, []);

  const activeTotal = useMemo(
    () => settings.categories.filter((category) => category.active).reduce((sum, category) => sum + Number(category.percentage || 0), 0),
    [settings.categories],
  );
  const updateCategory = (id: string, updates: Partial<IncomeAllocationSettings["categories"][number]>) => {
    setSettings((current) => ({
      ...current,
      categories: current.categories.map((category) => category.id === id ? { ...category, ...updates } : category),
    }));
  };

  const redistributeExcluded = () => {
    const active = settings.categories.filter((category) => category.active);
    if (!active.length) return toast.error("Enable at least one category first");
    const weightTotal = active.reduce((sum, category) => sum + category.percentage, 0);
    const shares = active.map((category) => ({
      id: category.id,
      percentage: weightTotal > 0 ? (category.percentage / weightTotal) * 100 : 100 / active.length,
    }));
    const rounded = shares.map((share) => Math.floor(share.percentage * 100) / 100);
    const remainder = Math.round((100 - rounded.reduce((sum, value) => sum + value, 0)) * 100) / 100;
    if (rounded.length) rounded[0] += remainder;
    setSettings((current) => ({
      ...current,
      requireFullAllocation: true,
      categories: current.categories.map((category) => {
        const index = shares.findIndex((share) => share.id === category.id);
        return index < 0 ? category : { ...category, percentage: rounded[index] };
      }),
    }));
  };

  const addCategory = () => {
    setSettings((current) => ({
      ...current,
      categories: [...current.categories, {
        id: `custom-${crypto.randomUUID()}`,
        name: "New category",
        description: "",
        percentage: 0,
        color: "#64748b",
        active: true,
        order: current.categories.length,
      }],
    }));
  };

  const moveCategory = (index: number, offset: number) => {
    const categories = [...settings.categories].sort((a, b) => a.order - b.order);
    const target = index + offset;
    if (target < 0 || target >= categories.length) return;
    [categories[index], categories[target]] = [categories[target], categories[index]];
    setSettings((current) => ({
      ...current,
      categories: categories.map((category, order) => ({ ...category, order })),
    }));
  };

  const save = () => startTransition(async () => {
    try {
      await saveIncomeAllocationSettings(settings);
      toast.success("Income allocation settings saved");
    } catch (error) {
      console.error(error);
      toast.error(error instanceof Error ? error.message : "Failed to save allocation settings");
    }
  });

  const restoreDefaults = () => {
    setSettings({
      ...DEFAULT_INCOME_ALLOCATION_SETTINGS,
      categories: DEFAULT_INCOME_ALLOCATION_SETTINGS.categories.map((category) => ({ ...category })),
    });
  };

  const orderedCategories = [...settings.categories].sort((a, b) => a.order - b.order);

  return (
    <div className="space-y-5 pb-10">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link href="/settings" className="mb-2 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-3.5 w-3.5" /> Settings
          </Link>
          <h1 className="text-2xl font-bold tracking-tight">Income allocation</h1>
          <p className="mt-1 text-xs text-muted-foreground">Set reusable defaults for new income. Existing allocations never change when these settings do.</p>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" onClick={restoreDefaults} disabled={loading}>
            <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> Restore defaults
          </Button>
          <Button type="button" size="sm" onClick={save} disabled={loading || isPending}>
            <Save className="mr-1.5 h-3.5 w-3.5" /> {isPending ? "Saving..." : "Save settings"}
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">New income behavior</CardTitle>
          <CardDescription className="text-xs">Choose how the income form starts. You can still opt in or adjust each transaction.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="allocation-mode" className="text-xs">Default workflow</Label>
            <select id="allocation-mode" className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs" value={settings.allocationMode} onChange={(event) => setSettings({ ...settings, allocationMode: event.target.value as "automatic" | "manual" })}>
              <option value="automatic">Automatic percentages</option>
              <option value="manual">Manual by default</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="allocation-currency" className="text-xs">Allocation currency</Label>
            <select id="allocation-currency" className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs" value={settings.currency} onChange={(event) => setSettings({ ...settings, currency: event.target.value })}>
              {CURRENCIES.map((currency) => <option key={currency.code} value={currency.code}>{currency.label}</option>)}
            </select>
          </div>
          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-border p-3 text-xs">
            <input type="checkbox" checked={settings.requireFullAllocation} onChange={(event) => setSettings({ ...settings, requireFullAllocation: event.target.checked })} />
            Require active percentages to total exactly 100%
          </label>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-3 pb-3">
          <div>
            <CardTitle className="text-sm">Allocation categories</CardTitle>
            <CardDescription className="mt-1 text-xs">Disable a category to leave its share unallocated; redistribution happens only when requested.</CardDescription>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={addCategory}><Plus className="mr-1 h-3.5 w-3.5" /> Add category</Button>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-secondary/50 px-3 py-2 text-xs">
            <span>Active allocation total: <strong className={activeTotal > 100 ? "text-destructive" : "text-foreground"}>{activeTotal.toFixed(2)}%</strong></span>
            <span className="text-muted-foreground">{Math.max(0, 100 - activeTotal).toFixed(2)}% left unallocated</span>
            <Button type="button" variant="ghost" size="sm" onClick={redistributeExcluded} className="h-7 text-xs">Redistribute to 100%</Button>
          </div>
          {loading ? <p className="py-8 text-center text-xs text-muted-foreground">Loading preferences...</p> : orderedCategories.map((category, index) => (
            <div key={category.id} className={`rounded-xl border p-3 ${category.active ? "border-border bg-card" : "border-dashed border-border/70 bg-secondary/20 opacity-75"}`}>
              <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_100px_100px_auto] sm:items-end">
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <input type="color" aria-label={`${category.name} color`} value={category.color} onChange={(event) => updateCategory(category.id, { color: event.target.value })} className="h-8 w-9 cursor-pointer rounded border-0 bg-transparent p-0" />
                    <Input value={category.name} aria-label="Category name" onChange={(event) => updateCategory(category.id, { name: event.target.value })} className="h-8 text-xs font-semibold" />
                  </div>
                  <Input value={category.description} aria-label="Category description" placeholder="Description (optional)" onChange={(event) => updateCategory(category.id, { description: event.target.value })} className="h-8 text-xs" />
                </div>
                <div className="space-y-1">
                  <Label className="text-[10px] text-muted-foreground">Allocation %</Label>
                  <Input type="number" min="0" max="100" step="0.01" value={category.percentage} disabled={!category.active} onChange={(event) => updateCategory(category.id, { percentage: Number(event.target.value) })} className="h-8 text-xs" />
                </div>
                <div className="space-y-1">
                  <Label className="text-[10px] text-muted-foreground">Target amount</Label>
                  <Input type="number" min="0" step="0.01" value={category.targetAmount ?? ""} placeholder="Optional" onChange={(event) => updateCategory(category.id, { targetAmount: event.target.value ? Number(event.target.value) : undefined })} className="h-8 text-xs" />
                </div>
                <div className="flex items-center justify-end gap-1">
                  <label className="mr-1 flex items-center gap-1.5 text-[10px] text-muted-foreground">
                    <input type="checkbox" checked={category.active} onChange={(event) => updateCategory(category.id, { active: event.target.checked })} /> Active
                  </label>
                  <Button type="button" variant="ghost" size="icon" aria-label="Move category up" onClick={() => moveCategory(index, -1)} className="h-8 w-8"><ArrowUp className="h-3.5 w-3.5" /></Button>
                  <Button type="button" variant="ghost" size="icon" aria-label="Move category down" onClick={() => moveCategory(index, 1)} className="h-8 w-8"><ArrowDown className="h-3.5 w-3.5" /></Button>
                  <Button type="button" variant="ghost" size="icon" aria-label="Delete category" onClick={() => setSettings((current) => ({ ...current, categories: current.categories.filter((item) => item.id !== category.id) }))} className="h-8 w-8 text-muted-foreground hover:text-destructive"><Trash2 className="h-3.5 w-3.5" /></Button>
                </div>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
