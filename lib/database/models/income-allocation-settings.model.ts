import { Schema, model, models, Document } from "mongoose";
import {
  DEFAULT_ALLOCATION_CATEGORIES,
  IncomeAllocationCategory,
} from "@/lib/income-allocation";

export interface IIncomeAllocationSettingsDocument extends Document {
  userId: string;
  categories: IncomeAllocationCategory[];
  allocationMode: "automatic" | "manual";
  requireFullAllocation: boolean;
  currency: string;
  createdAt: Date;
  updatedAt: Date;
}

const CategorySchema = new Schema<IncomeAllocationCategory>(
  {
    id: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, default: "" },
    percentage: { type: Number, required: true, min: 0, max: 100 },
    color: { type: String, default: "#64748b" },
    active: { type: Boolean, default: true },
    targetAmount: { type: Number, min: 0 },
    order: { type: Number, default: 0 },
  },
  { _id: false },
);

const IncomeAllocationSettingsSchema = new Schema<IIncomeAllocationSettingsDocument>(
  {
    userId: { type: String, required: true, unique: true, index: true },
    categories: { type: [CategorySchema], default: DEFAULT_ALLOCATION_CATEGORIES },
    allocationMode: {
      type: String,
      enum: ["automatic", "manual"],
      default: "automatic",
    },
    requireFullAllocation: { type: Boolean, default: true },
    currency: { type: String, default: "BDT" },
  },
  { timestamps: true },
);

export const IncomeAllocationSettings =
  models.IncomeAllocationSettings ||
  model<IIncomeAllocationSettingsDocument>(
    "IncomeAllocationSettings",
    IncomeAllocationSettingsSchema,
  );
