import { Router, Request, Response } from "express";
import { prisma } from "../lib/prisma";
import { authenticate } from "../middleware/auth";
import { convertCurrency } from "../lib/currencies";
import { Currency } from "../generated/prisma/client";

const router = Router();
router.use(authenticate);

// GET /balances
// Returns what the current user owes others and what others owe them.
router.get("/", async (req: Request, res: Response) => {
  const userId = req.user!.userId;

  const me = await prisma.user.findUnique({
    where: { id: userId },
    select: { defaultCurrency: true, name: true },
  });

  if (!me) {
    res.status(404).json({ error: "User not found" });
    return;
  }

  const targetCurrency = me.defaultCurrency;

  // What the current user owes (they are a split member but did not create the expense)
  const owedByMe = await prisma.expenseSplit.findMany({
    where: {
      userId,
      settled: false,
      expense: { deletedAt: null, createdById: { not: userId } },
    },
    select: {
      amount: true,
      expense: { select: { currency: true, createdById: true, createdBy: { select: { id: true, name: true, email: true } } } },
    },
  });

  // What others owe the current user (user created the expense, others are in splits)
  const owedToMe = await prisma.expenseSplit.findMany({
    where: {
      settled: false,
      userId: { not: userId },
      expense: { deletedAt: null, createdById: userId },
    },
    select: {
      amount: true,
      userId: true,
      expense: { select: { currency: true } },
      user: { select: { id: true, name: true, email: true } },
    },
  });

  // Aggregate into per-user net balances (positive = they owe you, negative = you owe them)
  const balanceMap = new Map<string, { user: { id: string; name: string; email: string }; net: number }>();

  for (const split of owedByMe) {
    const otherUser = split.expense.createdBy;
    const converted = convertCurrency(
      Number(split.amount),
      split.expense.currency as Currency,
      targetCurrency
    );
    const key = otherUser.id;
    const existing = balanceMap.get(key);
    if (existing) {
      existing.net -= converted;
    } else {
      balanceMap.set(key, { user: otherUser, net: -converted });
    }
  }

  for (const split of owedToMe) {
    const converted = convertCurrency(
      Number(split.amount),
      split.expense.currency as Currency,
      targetCurrency
    );
    const key = split.userId;
    const existing = balanceMap.get(key);
    if (existing) {
      existing.net += converted;
    } else {
      balanceMap.set(key, { user: split.user, net: converted });
    }
  }

  const balances = Array.from(balanceMap.values()).map((b) => ({
    user: b.user,
    net: Math.round(b.net * 100) / 100,
    currency: targetCurrency,
    summary:
      b.net > 0
        ? `${b.user.name} owes you ${targetCurrency} ${b.net.toFixed(2)}`
        : b.net < 0
          ? `You owe ${b.user.name} ${targetCurrency} ${Math.abs(b.net).toFixed(2)}`
          : `You are settled up with ${b.user.name}`,
  }));

  res.json({ currency: targetCurrency, balances });
});

export default router;
