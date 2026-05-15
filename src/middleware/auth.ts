import { Request, Response, NextFunction } from "express";

// Extend Express Request to carry the user ID
declare global {
  namespace Express {
    interface Request {
      user?: { userId: string };
    }
  }
}

// Simple middleware: reads user ID from the x-user-id header.
// No auth layer — caller is responsible for providing a valid user ID.
export function authenticate(req: Request, res: Response, next: NextFunction) {
  const userId = req.headers["x-user-id"];

  if (!userId || typeof userId !== "string") {
    res.status(400).json({ error: "Missing x-user-id header" });
    return;
  }

  req.user = { userId };
  next();
}
