import { Currency } from "../generated/prisma/client";

// Static conversion rates relative to USD
const RATES: Record<Currency, number> = {
  USD: 1,
  GBP: 0.79,
  INR: 83.5,
  AED: 3.67,
  EUR: 0.92,
};

/**
 * Convert an amount from one currency to another using static rates.
 * All conversions go through USD as the base.
 */
export function convertCurrency(
  amount: number,
  from: Currency,
  to: Currency
): number {
  if (from === to) return amount;
  const inUSD = amount / RATES[from];
  const converted = inUSD * RATES[to];
  return Math.round(converted * 100) / 100; // round to 2 decimal places
}

export const SUPPORTED_CURRENCIES = Object.keys(RATES) as Currency[];
