"use server";

import { auth } from "@clerk/nextjs/server";
import { connectToDatabase } from "@/lib/database";
import { Transaction } from "@/lib/database/models/transaction.model";
import { Milestone } from "@/lib/database/models/milestone.model";
import { Project } from "@/lib/database/models/project.model";
import { IncomeAllocationLineSchema, TransactionSchema } from "@/validations/habit";
import { IncomeAllocationSettings } from "@/lib/database/models/income-allocation-settings.model";
import { DEFAULT_INCOME_ALLOCATION_SETTINGS, calculateIncomeAllocations } from "@/lib/income-allocation";
import { revalidatePath } from "next/cache";
import { startOfMonth, endOfMonth } from "date-fns";
import { z } from "zod";

export async function getIncomeTransactions() {
  const { userId } = await auth();
  if (!userId) throw new Error("Unauthorized");

  await connectToDatabase();

  const transactions = await Transaction.find({ userId, type: "income" })
    .populate("projectId", "name")
    .sort({ date: -1 })
    .lean();

  return JSON.parse(JSON.stringify(transactions));
}

export async function getUpcomingReceivables() {
  const { userId } = await auth();
  if (!userId) return [];

  await connectToDatabase();

  const unpaidMilestones = await Milestone.find({
    userId,
    isPaid: false,
  })
    .populate("projectId", "name clientName")
    .sort({ dueDate: 1, createdAt: 1 })
    .lean();

  return JSON.parse(JSON.stringify(unpaidMilestones));
}

export async function getIncomeStats() {
  const { userId } = await auth();
  if (!userId) return { thisMonthReceived: 0, thisMonthExpected: 0, totalAllTime: 0 };

  await connectToDatabase();

  const now = new Date();
  const mStart = startOfMonth(now);
  const mEnd = endOfMonth(now);

  const [thisMonthTx, unpaidMilestones, allTx] = await Promise.all([
    Transaction.find({
      userId,
      type: "income",
      status: "received",
      date: { $gte: mStart, $lte: mEnd },
    }).lean(),
    Milestone.find({
      userId,
      isPaid: false,
    }).lean(),
    Transaction.find({
      userId,
      type: "income",
      status: "received",
    }).lean(),
  ]);

  const thisMonthReceived = thisMonthTx.reduce((sum, t) => sum + (t.amount || 0), 0);
  const thisMonthExpected = unpaidMilestones.reduce((sum, m) => sum + (m.amount || 0), 0);
  const totalAllTime = allTx.reduce((sum, t) => sum + (t.amount || 0), 0);

  return { thisMonthReceived, thisMonthExpected, totalAllTime };
}

export async function recordIncome(rawInput: unknown) {
  const { userId } = await auth();
  if (!userId) throw new Error("Unauthorized");

  const parsedInput = TransactionSchema.extend({
    allocateIncome: z.boolean().default(false),
    allocations: IncomeAllocationLineSchema.array().optional(),
  }).parse(rawInput);
  const { allocations: rawAllocations, allocateIncome, ...transactionInput } = parsedInput;
  const validated = TransactionSchema.omit({ allocationCategoryId: true }).parse(transactionInput);
  if (Math.abs(validated.amount * 100 - Math.round(validated.amount * 100)) >= 0.000001) {
    throw new Error("Income amounts can have at most two decimal places");
  }
  await connectToDatabase();

  const settingsResult = await IncomeAllocationSettings.findOne({ userId }).lean();
  const settings = Array.isArray(settingsResult) ? settingsResult[0] : settingsResult;
  const effectiveCategories = settings?.categories || DEFAULT_INCOME_ALLOCATION_SETTINGS.categories;
  const activePercentageCents = effectiveCategories
    .filter((category: { active: boolean }) => category.active)
    .reduce((sum: number, category: { percentage: number }) => sum + Math.round(category.percentage * 100), 0);
  if (allocateIncome && activePercentageCents > 10000) {
    throw new Error("Active allocation percentages cannot exceed 100%");
  }
  if (allocateIncome && settings?.requireFullAllocation && activePercentageCents !== 10000) {
    throw new Error("Active allocation percentages must total 100%");
  }
  let allocations = rawAllocations === undefined
    ? undefined
    : IncomeAllocationLineSchema.array().parse(rawAllocations);
  if (allocateIncome && allocations === undefined) {
    allocations = calculateIncomeAllocations(
      validated.amount,
      effectiveCategories,
    );
  }
  allocations ||= [];
  const allocationTotalCents = allocations.reduce(
    (sum, line) => sum + Math.round(line.amount * 100),
    0,
  );
  if (allocationTotalCents > Math.floor(validated.amount * 100 + 0.000001)) {
    throw new Error("Allocation total cannot exceed the income amount");
  }
  const categoryMap = new Map<string, { id: string; name: string; color: string; active: boolean }>(
    effectiveCategories
      .map((item: { id: string; name: string; color: string; active: boolean }) => [
        item.id,
        { id: item.id, name: item.name, color: item.color, active: item.active },
      ]),
  );
  const uniqueIds = new Set<string>();
  const allocationSnapshot = allocations.map((line) => {
    if (uniqueIds.has(line.categoryId)) throw new Error("Each allocation category can only be used once");
    uniqueIds.add(line.categoryId);
    const category = categoryMap.get(line.categoryId);
    if (!category || !category.active) throw new Error("Select an active allocation category");
    return {
      categoryId: category.id,
      categoryName: category.name,
      color: category.color,
      amount: Math.round(line.amount * 100) / 100,
    };
  });

  const transaction = await Transaction.create({
    userId,
    ...validated,
    currency: settings?.currency || validated.currency,
    type: "income",
    date: new Date(validated.date),
    ...(allocateIncome
      ? {
          allocations: allocationSnapshot,
          allocationStatus: "active",
          allocationHistory: [{
            action: "created",
            allocations: allocationSnapshot,
            changedAt: new Date(),
          }],
        }
      : {}),
  });

  revalidatePath("/");
  revalidatePath("/income");
  revalidatePath("/finance");

  return JSON.parse(JSON.stringify(transaction));
}

export async function deleteIncome(id: string) {
  const { userId } = await auth();
  if (!userId) throw new Error("Unauthorized");

  await connectToDatabase();

  const transaction = await Transaction.findOne({ _id: id, userId, type: "income" });
  if (transaction?.allocationHistory?.length) {
    throw new Error("Income with allocation history cannot be deleted");
  }
  await Transaction.deleteOne({ _id: id, userId, type: "income" });

  revalidatePath("/");
  revalidatePath("/income");
  revalidatePath("/finance");

  return { success: true };
}
