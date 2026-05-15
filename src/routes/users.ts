import { Router, Request, Response } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { authenticate } from "../middleware/auth";
import { Currency } from "../generated/prisma/client";

const router = Router();
router.use(authenticate);

const updateSchema = z.object({
  email: z.email().optional(),
  defaultCurrency: z.enum(Currency).optional(),
});

// GET /users/me
router.get("/me", async (req: Request, res: Response) => {
  const user = await prisma.user.findUnique({
    where: { id: req.user!.userId },
    select: { id: true, name: true, email: true, defaultCurrency: true, createdAt: true },
  });

  if (!user) {
    res.status(404).json({ error: "User not found" });
    return;
  }

  res.json(user);
});

// PUT /users/me — update email and/or defaultCurrency
router.put("/me", async (req: Request, res: Response) => {
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error });
    return;
  }

  const { email, defaultCurrency } = parsed.data;

  const updateData: Record<string, unknown> = {};
  if (email) updateData["email"] = email;
  if (defaultCurrency) updateData["defaultCurrency"] = defaultCurrency;

  const user = await prisma.user.update({
    where: { id: req.user!.userId },
    data: updateData,
    select: { id: true, name: true, email: true, defaultCurrency: true, updatedAt: true },
  });

  res.json(user);
});

// DELETE /users/me
router.delete("/me", async (req: Request, res: Response) => {
  await prisma.user.delete({ where: { id: req.user!.userId } });
  res.json({ message: "Account deleted" });
});

export default router;
