export interface IncomeAllocationCategory {
  id: string;
  name: string;
  description: string;
  percentage: number;
  color: string;
  active: boolean;
  targetAmount?: number;
  order: number;
}

export interface IncomeAllocationLine {
  categoryId: string;
  categoryName: string;
  color: string;
  amount: number;
}

export interface IncomeAllocationSettings {
  categories: IncomeAllocationCategory[];
  allocationMode: "automatic" | "manual";
  requireFullAllocation: boolean;
  currency: string;
}

export const DEFAULT_ALLOCATION_CATEGORIES: IncomeAllocationCategory[] = [
  { id: "parents", name: "Parents", description: "", percentage: 15, color: "#f97316", active: true, order: 0 },
  { id: "family", name: "Family", description: "", percentage: 10, color: "#ec4899", active: true, order: 1 },
  { id: "business", name: "Business / RIZMEC", description: "", percentage: 25, color: "#8b5cf6", active: true, order: 2 },
  { id: "savings", name: "Savings & Investments", description: "", percentage: 25, color: "#10b981", active: true, order: 3 },
  { id: "donations", name: "Donations / Charity", description: "", percentage: 5, color: "#06b6d4", active: true, order: 4 },
  { id: "personal", name: "Personal Expenses", description: "", percentage: 15, color: "#3b82f6", active: true, order: 5 },
  { id: "emergency", name: "Emergency Fund", description: "", percentage: 5, color: "#eab308", active: true, order: 6 },
];

export const DEFAULT_INCOME_ALLOCATION_SETTINGS: IncomeAllocationSettings = {
  categories: DEFAULT_ALLOCATION_CATEGORIES,
  allocationMode: "automatic",
  requireFullAllocation: true,
  currency: "BDT",
};

export function calculateIncomeAllocations(
  amount: number,
  categories: IncomeAllocationCategory[],
): IncomeAllocationLine[] {
  const totalCents = Math.round(amount * 100);
  if (!Number.isSafeInteger(totalCents) || totalCents <= 0) return [];

  const active = categories
    .filter((category) => category.active && category.percentage > 0)
    .sort((a, b) => a.order - b.order);
  const weights = active.map((category) => ({
    category,
    percentageCents: Math.round(category.percentage * 100),
  }));
  const percentageTotalCents = weights.reduce((sum, item) => sum + item.percentageCents, 0);
  if (percentageTotalCents > 10000) return [];
  const weighted = weights.map(({ category, percentageCents }) => {
    const rawCents = (totalCents * percentageCents) / 10000;
    return { category, cents: Math.floor(rawCents), remainder: rawCents % 1 };
  });
  const targetCents = Math.min(totalCents, Math.round((totalCents * percentageTotalCents) / 10000));
  let remainingCents = targetCents - weighted.reduce((sum, item) => sum + item.cents, 0);

  for (const item of [...weighted].sort((a, b) => b.remainder - a.remainder)) {
    if (remainingCents <= 0) break;
    item.cents += 1;
    remainingCents -= 1;
  }

  return weighted
    .filter((item) => item.cents > 0)
    .map(({ category, cents }) => ({
      categoryId: category.id,
      categoryName: category.name,
      color: category.color,
      amount: cents / 100,
    }));
}

export function sumAllocationLines(lines: IncomeAllocationLine[]) {
  return lines.reduce((sum, line) => sum + Math.round(line.amount * 100), 0) / 100;
}
