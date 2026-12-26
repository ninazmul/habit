"use server";

import { auth } from "@clerk/nextjs/server";
import { endOfDay, startOfDay } from "date-fns";
import { revalidatePath } from "next/cache";
import { connectToDatabase } from "@/lib/database";
import { IncomeAllocationSettings } from "@/lib/database/models/income-allocation-settings.model";
import { Transaction } from "@/lib/database/models/transaction.model";
import { DEFAULT_INCOME_ALLOCATION_SETTINGS } from "@/lib/income-allocation";
import {
  IncomeAllocationLineSchema,
  IncomeAllocationSettingsSchema,
} from "@/validations/habit";

async function requireUserId() {
  const { userId } = await auth();
  if (!userId) throw new Error("Unauthorized");
  return userId;
}

async function ensureSettings(userId: string) {
  const settings = await IncomeAllocationSettings.findOneAndUpdate(
    { userId },
    { $setOnInsert: { ...DEFAULT_INCOME_ALLOCATION_SETTINGS, userId } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  ).lean();
  return JSON.parse(JSON.stringify(settings));
}

export async function getIncomeAllocationSettings() {
  const userId = await requireUserId();
  await connectToDatabase();
  return ensureSettings(userId);
}

export async function saveIncomeAllocationSettings(rawInput: unknown) {
  const userId = await requireUserId();
  const validated = IncomeAllocationSettingsSchema.parse(rawInput);
  await connectToDatabase();

  const settings = await IncomeAllocationSettings.findOneAndUpdate(
    { userId },
    { $set: validated, $setOnInsert: { userId } },
    { upsert: true, new: true, runValidators: true },
  ).lean();

  revalidatePath("/income");
  revalidatePath("/income/allocations");
  revalidatePath("/settings/income-allocation");
  return JSON.parse(JSON.stringify(settings));
}

export async function getIncomeAllocationSummary(start?: string, end?: string) {
  const userId = await requireUserId();
  await connectToDatabase();

  const dateQuery: Record<string, Date> = {};
  if (start) {
    const parsed = new Date(start);
    if (Number.isNaN(parsed.getTime())) throw new Error("Invalid start date");
    dateQuery.$gte = startOfDay(parsed);
  }
  if (end) {
    const parsed = new Date(end);
    if (Number.isNaN(parsed.getTime())) throw new Error("Invalid end date");
    dateQuery.$lte = endOfDay(parsed);
  }
  if (dateQuery.$gte && dateQuery.$lte && dateQuery.$gte > dateQuery.$lte) {
    throw new Error("Start date must be on or before end date");
  }

  const dateFilter = Object.keys(dateQuery).length ? { date: dateQuery } : {};
  const [income, expenses, allIncome, allExpenses] = await Promise.all([
    Transaction.find({ userId, type: "income", status: "received", ...dateFilter })
      .sort({ date: -1 })
      .lean(),
    Transaction.find({
      userId,
      type: "expense",
      allocationCategoryId: { $exists: true, $ne: "" },
      ...dateFilter,
    }).lean(),
    Transaction.find({ userId, type: "income", status: "received" }).lean(),
    Transaction.find({
      userId,
      type: "expense",
      allocationCategoryId: { $exists: true, $ne: "" },
    }).lean(),
  ]);

  const totals = new Map<string, { categoryId: string; categoryName: string; color: string; amount: number; spent: number }>();
  let totalIncomeCents = 0;
  let totalAllocatedCents = 0;
  const monthly = new Map<string, { month: string; income: number; allocated: number }>();

  for (const transaction of income) {
    totalIncomeCents += Math.round((transaction.amount || 0) * 100);
    const monthKey = new Date(transaction.date).toISOString().slice(0, 7);
    const month = monthly.get(monthKey) || { month: monthKey, income: 0, allocated: 0 };
    month.income = (Math.round(month.income * 100) + Math.round((transaction.amount || 0) * 100)) / 100;

    if (transaction.allocationStatus !== "reversed") {
      for (const line of transaction.allocations || []) {
        const category = totals.get(line.categoryId) || {
          categoryId: line.categoryId,
          categoryName: line.categoryName,
          color: line.color || "#64748b",
          amount: 0,
          spent: 0,
        };
        category.amount = (Math.round(category.amount * 100) + Math.round((line.amount || 0) * 100)) / 100;
        month.allocated = (Math.round(month.allocated * 100) + Math.round((line.amount || 0) * 100)) / 100;
        totalAllocatedCents += Math.round((line.amount || 0) * 100);
        totals.set(line.categoryId, category);
      }
    }
    monthly.set(monthKey, month);
  }

  for (const expense of expenses) {
    const categoryId = expense.allocationCategoryId || "";
    if (!categoryId) continue;
    const category = totals.get(categoryId) || {
      categoryId,
      categoryName: expense.allocationCategoryName || "Allocation category",
      color: "#64748b",
      amount: 0,
      spent: 0,
    };
    category.spent = (Math.round(category.spent * 100) + Math.round((expense.amount || 0) * 100)) / 100;
    totals.set(categoryId, category);
  }

  const accumulated = new Map<string, { categoryId: string; categoryName: string; amount: number; spent: number }>();
  for (const transaction of allIncome) {
    if (transaction.allocationStatus === "reversed") continue;
    for (const line of transaction.allocations || []) {
      const category = accumulated.get(line.categoryId) || {
        categoryId: line.categoryId,
        categoryName: line.categoryName,
        amount: 0,
        spent: 0,
      };
      category.amount = (Math.round(category.amount * 100) + Math.round((line.amount || 0) * 100)) / 100;
      accumulated.set(line.categoryId, category);
    }
  }
  for (const expense of allExpenses) {
    const category = accumulated.get(expense.allocationCategoryId || "");
    if (category) category.spent = (Math.round(category.spent * 100) + Math.round((expense.amount || 0) * 100)) / 100;
  }
  const accumulatedByCategory = [...accumulated.values()].map((category) => ({
    ...category,
    remaining: category.amount - category.spent,
  }));
  const accumulatedById = new Map(
    accumulatedByCategory.map((category) => [category.categoryId, category.remaining]),
  );
  const savingsAccumulated = accumulatedByCategory
    .filter((category) => category.categoryId.toLowerCase().includes("saving") || category.categoryName.toLowerCase().includes("saving"))
    .reduce((sum, category) => sum + Math.round(category.remaining * 100), 0) / 100;
  const emergencyAccumulated = accumulatedByCategory
    .filter((category) => category.categoryId.toLowerCase().includes("emergency") || category.categoryName.toLowerCase().includes("emergency"))
    .reduce((sum, category) => sum + Math.round(category.remaining * 100), 0) / 100;

  return {
    totalIncome: totalIncomeCents / 100,
    totalAllocated: totalAllocatedCents / 100,
    totalUnallocated: Math.max(0, totalIncomeCents - totalAllocatedCents) / 100,
    byCategory: [...totals.values()]
      .map((category) => ({
        ...category,
        remaining: category.amount - category.spent,
        currentRemaining: accumulatedById.get(category.categoryId) || 0,
      }))
      .sort((a, b) => b.amount - a.amount),
    savingsAccumulated,
    emergencyAccumulated,
    monthly: [...monthly.values()].sort((a, b) => a.month.localeCompare(b.month)),
    history: JSON.parse(JSON.stringify(income)),
  };
}

export async function saveIncomeAllocation(transactionId: string, rawLines: unknown) {
  const userId = await requireUserId();
  const lines = IncomeAllocationLineSchema.array().parse(rawLines);
  const totalCents = lines.reduce((sum, line) => sum + Math.round(line.amount * 100), 0);
  await connectToDatabase();

  const transaction = await Transaction.findOne({
    _id: transactionId,
    userId,
    type: "income",
    status: "received",
  });
  if (!transaction) throw new Error("Received income transaction not found");
  if (totalCents > Math.floor(transaction.amount * 100 + 0.000001)) {
    throw new Error("Allocation total cannot exceed the income amount");
  }

  const settings = await ensureSettings(userId);
  const configured = new Map<string, { name: string; color: string }>(
    settings.categories.filter((category: { active: boolean }) => category.active).map((category: { id: string; name: string; color: string }) => [
      category.id,
      { name: category.name, color: category.color },
    ]),
  );
  const previous = new Map<string, { name: string; color: string }>();
  for (const line of transaction.allocations || []) {
    previous.set(line.categoryId, { name: line.categoryName, color: line.color });
  }
  const seenCategoryIds = new Set<string>();
  const snapshot = lines.filter((line) => line.amount > 0).map((line) => {
    if (seenCategoryIds.has(line.categoryId)) throw new Error("Each allocation category can only be used once");
    seenCategoryIds.add(line.categoryId);
    const category = configured.get(line.categoryId) || previous.get(line.categoryId);
    if (!category) throw new Error("Allocation category is not available");
    return {
      categoryId: line.categoryId,
      categoryName: category.name,
      color: category.color,
      amount: Math.round(line.amount * 100) / 100,
    };
  });
  const action = transaction.allocationHistory?.length ? "updated" : "created";

  const updateResult = await Transaction.updateOne(
    { _id: transaction._id, userId, type: "income" },
    {
      $set: { allocations: snapshot, allocationStatus: "active" },
      $push: { allocationHistory: { action, allocations: snapshot, changedAt: new Date() } },
    },
  );
  if (!updateResult.matchedCount) throw new Error("Income transaction is no longer available");

  revalidatePath("/income");
  revalidatePath("/income/allocations");
  revalidatePath("/");
  return { success: true };
}

export async function reverseIncomeAllocation(transactionId: string) {
  const userId = await requireUserId();
  await connectToDatabase();

  const transaction = await Transaction.findOne({
    _id: transactionId,
    userId,
    type: "income",
    allocationStatus: "active",
  });
  if (!transaction || !transaction.allocations?.length) {
    throw new Error("Active allocation not found");
  }

  const updateResult = await Transaction.updateOne(
    { _id: transaction._id, userId, type: "income", allocationStatus: "active" },
    {
      $set: { allocationStatus: "reversed" },
      $push: {
        allocationHistory: {
          action: "reversed",
          allocations: transaction.allocations,
          changedAt: new Date(),
        },
      },
    },
  );
  if (!updateResult.modifiedCount) throw new Error("Allocation was already changed");

  revalidatePath("/income");
  revalidatePath("/income/allocations");
  revalidatePath("/");
  return { success: true };
}
