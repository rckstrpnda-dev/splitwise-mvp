import "dotenv/config";
import express from "express";
import userRoutes from "./routes/users";
import expenseRoutes from "./routes/expenses";
import balanceRoutes from "./routes/balances";

const app = express();
const PORT = process.env["PORT"] ?? 3000;

app.use(express.json());

// Routes
app.use("/users", userRoutes);
app.use("/expenses", expenseRoutes);
app.use("/balances", balanceRoutes);

// Health check`
app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

// Simple 404 handler
app.use((_req, res) => {
  res.status(404).json({ error: "Route not found" });
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});