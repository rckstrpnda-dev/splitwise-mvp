import { Router, Request, Response } from "express";
import { z } from "zod";
import { Currency, Prisma } from "../generated/prisma/client";
import { authenticate } from "../middleware/auth";
import { prisma } from "../lib/prisma";

const Decimal = Prisma.Decimal;

const router = Router();
router.use(authenticate);

// ─── Validation Schemas ───────────────────────────────────────────────────────

const splitSchema = z.object({
  userId: z.string(),
  percentage: z.number().positive().max(100),
});

const createExpenseSchema = z.object({
  name: z.string().min(1),
  amount: z.number().positive(),
  currency: z.enum(Currency),
  date: z.date(),
  splits: z
    .array(splitSchema)
    .min(1)
    .refine(
      (s) => {
        const total = s.reduce((sum, x) => sum + x.percentage, 0);
        return Math.abs(total - 100) < 0.01;
      },
      { message: "Split percentages must add up to 100" }
    ),
});

const updateExpenseSchema = z.object({
  name: z.string().min(1).optional(),
  amount: z.number().positive().optional(),
  currency: z.enum(Currency).optional(),
  date: z.date().optional(),
  splits: z
    .array(splitSchema)
    .min(1)
    .refine(
      (s) => {
        const total = s.reduce((sum, x) => sum + x.percentage, 0);
        return Math.abs(total - 100) < 0.01;
      },
      { message: "Split percentages must add up to 100" }
    )
    .optional(),
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

const EXPENSE_SELECT = {
  id: true,
  name: true,
  amount: true,
  currency: true,
  date: true,
  createdAt: true,
  updatedAt: true,
  createdBy: { select: { id: true, name: true, email: true } },
  splits: {
    select: {
      id: true,
      percentage: true,
      amount: true,
      settled: true,
      settledAt: true,
      user: { select: { id: true, name: true, email: true } },
    },
  },
} as const;

// ─── Routes ───────────────────────────────────────────────────────────────────

// POST /expenses
router.post("/", async (req: Request, res: Response) => {
  const parsed = createExpenseSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const { name, amount, currency, date, splits } = parsed.data;
  const createdById = req.user!.userId;

  // Verify all split users exist
  const userIds = splits.map((s) => s.userId);
  const users = await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true } });
  if (users.length !== userIds.length) {
    res.status(400).json({ error: "One or more member user IDs are invalid" });
    return;
  }

  const expense = await prisma.expense.create({
    data: {
      name,
      amount,
      currency,
      date: new Date(date),
      createdById,
      splits: {
        create: splits.map((s) => ({
          userId: s.userId,
          percentage: s.percentage,
          amount: new Decimal(amount).mul(s.percentage).div(100).toDecimalPlaces(2),
        })),
      },
    },
    select: EXPENSE_SELECT,
  });

  res.status(201).json(expense);
});

// GET /expenses — list all expenses the user is part of (as creator or member)
router.get("/", async (req: Request, res: Response) => {
  const userId = req.user!.userId;

  const expenses = await prisma.expense.findMany({
    where: {
      deletedAt: null,
      OR: [
        { createdById: userId },
        { splits: { some: { userId } } },
      ],
    },
    orderBy: { date: "desc" },
    select: EXPENSE_SELECT,
  });

  res.json(expenses);
});

// GET /expenses/:id
router.get("/:id", async (req: Request, res: Response) => {
  const userId = req.user!.userId;

  const expense = await prisma.expense.findFirst({
    where: {
      id: req.params.id as string,
      deletedAt: null,
      OR: [
        { createdById: userId },
        { splits: { some: { userId } } },
      ],
    },
    select: EXPENSE_SELECT,
  });

  if (!expense) {
    res.status(404).json({ error: "Expense not found" });
    return;
  }

  res.json(expense);
});

// PUT /expenses/:id — only creator can update
router.put("/:id", async (req: Request, res: Response) => {
  const parsed = updateExpenseSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const userId = req.user!.userId;
  const existing = await prisma.expense.findFirst({
    where: { id: req.params.id as string, deletedAt: null, createdById: userId },
  });

  if (!existing) {
    res.status(404).json({ error: "Expense not found or you are not the creator" });
    return;
  }

  const { name, amount, currency, date, splits } = parsed.data;
  const newAmount = amount ?? Number(existing.amount);

  const expense = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    if (splits) {
      const userIds = splits.map((s) => s.userId);
      const users = await tx.user.findMany({ where: { id: { in: userIds } }, select: { id: true } });
      if (users.length !== userIds.length) {
        throw new Error("One or more member user IDs are invalid");
      }
      await tx.expenseSplit.deleteMany({ where: { expenseId: existing.id } });
      await tx.expenseSplit.createMany({
        data: splits.map((s: any) => ({
          expenseId: existing.id,
          userId: s.userId,
          percentage: s.percentage,
          amount: new Decimal(newAmount).mul(s.percentage).div(100).toDecimalPlaces(2),
        })),
      });
    }

    return tx.expense.update({
      where: { id: existing.id },
      data: {
        ...(name && { name }),
        ...(amount && { amount }),
        ...(currency && { currency }),
        ...(date && { date: new Date(date) }),
      },
      select: EXPENSE_SELECT,
    });
  });

  res.json(expense);
});

// DELETE /expenses/:id — soft-delete, only creator
router.delete("/:id", async (req: Request, res: Response) => {
  const userId = req.user!.userId;

  const existing = await prisma.expense.findFirst({
    where: { id: req.params.id as string, deletedAt: null, createdById: userId },
  });

  if (!existing) {
    res.status(404).json({ error: "Expense not found or you are not the creator" });
    return;
  }

  await prisma.expense.update({
    where: { id: existing.id },
    data: { deletedAt: new Date() },
  });

  res.json({ message: "Expense deleted" });
});

export default router;
