import { Schema, model, models, Document } from "mongoose";

export interface ITransactionDocument extends Document {
  userId: string;
  type: "income" | "expense";
  category: string;
  amount: number;
  currency: string;
  date: Date;
  description?: string;
  projectId?: Schema.Types.ObjectId;
  milestoneId?: Schema.Types.ObjectId;
  paymentMethod?: string;
  status: "expected" | "received" | "paid" | "pending";
  allocationCategoryId?: string;
  allocationCategoryName?: string;
  allocations?: {
    categoryId: string;
    categoryName: string;
    color: string;
    amount: number;
  }[];
  allocationStatus?: "active" | "reversed";
  allocationHistory?: {
    action: "created" | "updated" | "reversed";
    allocations: {
      categoryId: string;
      categoryName: string;
      color: string;
      amount: number;
    }[];
    changedAt: Date;
  }[];
  createdAt: Date;
  updatedAt: Date;
}

const AllocationLineSchema = new Schema(
  {
    categoryId: { type: String, required: true },
    categoryName: { type: String, required: true },
    color: { type: String, default: "#64748b" },
    amount: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const AllocationHistorySchema = new Schema(
  {
    action: { type: String, enum: ["created", "updated", "reversed"], required: true },
    allocations: { type: [AllocationLineSchema], default: [] },
    changedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const TransactionSchema = new Schema<ITransactionDocument>(
  {
    userId: { type: String, required: true, index: true },
    type: {
      type: String,
      enum: ["income", "expense"],
      required: true,
      index: true,
    },
    category: { type: String, required: true, trim: true, index: true },
    amount: { type: Number, required: true },
    currency: { type: String, default: "BDT" },
    date: { type: Date, required: true, index: true },
    description: { type: String, trim: true },
    projectId: { type: Schema.Types.ObjectId, ref: "Project", index: true },
    milestoneId: { type: Schema.Types.ObjectId, ref: "Milestone", index: true },
    paymentMethod: { type: String, trim: true },
    status: {
      type: String,
      enum: ["expected", "received", "paid", "pending"],
      default: "received",
      index: true,
    },
    allocationCategoryId: { type: String, index: true },
    allocationCategoryName: { type: String },
    allocations: { type: [AllocationLineSchema], default: undefined },
    allocationStatus: { type: String, enum: ["active", "reversed"] },
    allocationHistory: { type: [AllocationHistorySchema], default: undefined },
  },
  { timestamps: true }
);

TransactionSchema.index({ userId: 1, type: 1, date: -1 });

export const Transaction =
  models.Transaction ||
  model<ITransactionDocument>("Transaction", TransactionSchema);
