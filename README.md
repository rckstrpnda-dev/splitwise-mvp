# MVP Splitwise API

A RESTful expense-sharing API built with **Node.js**, **Express**, **Prisma**, and **PostgreSQL** — inspired by Splitwise.

---

## Table of Contents

- [Getting Started](#getting-started)
- [Authentication](#authentication)
- [API Reference](#api-reference)
  - [Health Check](#health-check)
  - [Users](#user-endpoints)
  - [Expenses](#expense-endpoints)
  - [Balances](#balance-endpoints)
- [Supported Currencies](#supported-currencies)
- [Using the Postman Collection](#using-the-postman-collection)

---

## Getting Started

### Prerequisites
- Node.js 18+
- PostgreSQL database (or Prisma Postgres)

### Installation

```bash
npm install
```

### Environment Variables

Create a `.env` file in the root directory:

```env
DATABASE_URL="your-postgres-connection-string"
PORT=3000
```

### Run the Server

```bash
npm run dev
```

Server starts at `http://localhost:3000`.

---

## Authentication

There is no auth layer. All protected endpoints simply require a **`x-user-id`** header containing the ID of the acting user.

```
x-user-id: <userId>
```

> 💡 Only `/health` skips this header entirely.

---

## API Reference

### Health Check

#### `GET /health`

Checks if the server is running.

**Response `200`:**
```json
{ "status": "ok" }
```

---

### User Endpoints

> All user endpoints require the `x-user-id` header.

#### `GET /users/me`

Get the current user's profile.

**Response `200`:**
```json
{
  "id": "clxyz123",
  "name": "Alice Smith",
  "email": "alice@example.com",
  "defaultCurrency": "USD",
  "createdAt": "2026-05-15T06:00:00.000Z"
}
```

---

#### `PUT /users/me`

Update the current user's email and/or default currency. All fields are optional.

**Request Body:**
```json
{
  "email": "alice_new@example.com",
  "defaultCurrency": "EUR"
}
```

| Field             | Type   | Required | Description                          |
|-------------------|--------|----------|--------------------------------------|
| `email`           | string | ❌       | New email address                    |
| `defaultCurrency` | enum   | ❌       | `USD`, `GBP`, `INR`, `AED`, or `EUR` |

**Response `200`:**
```json
{
  "id": "clxyz123",
  "name": "Alice Smith",
  "email": "alice_new@example.com",
  "defaultCurrency": "EUR",
  "updatedAt": "2026-05-15T07:00:00.000Z"
}
```

**Error Responses:**
- `400` — Validation failed

---

#### `DELETE /users/me`

Permanently delete the current user's account. Cascades to all related data.

**Response `200`:**
```json
{ "message": "Account deleted" }
```

---

### Expense Endpoints

> All expense endpoints require the `x-user-id` header.

#### `POST /expenses`

Create a new expense and split it among users.

**Request Body:**
```json
{
  "name": "Dinner at Restaurant",
  "amount": 120.00,
  "currency": "USD",
  "date": "2026-05-15T18:00:00.000Z",
  "splits": [
    { "userId": "clxyz123", "percentage": 50 },
    { "userId": "clxyz456", "percentage": 50 }
  ]
}
```

| Field      | Type   | Required | Description                                        |
|------------|--------|----------|----------------------------------------------------|
| `name`     | string | ✅       | Expense description                                |
| `amount`   | number | ✅       | Total positive amount                              |
| `currency` | enum   | ✅       | `USD`, `GBP`, `INR`, `AED`, or `EUR`               |
| `date`     | string | ✅       | ISO 8601 datetime string                           |
| `splits`   | array  | ✅       | At least 1 entry. Percentages **must sum to 100**  |

> 💡 The creator is **not** automatically added to splits — include their `userId` explicitly if they share the expense.

**Response `201`:**
```json
{
  "id": "exp123",
  "name": "Dinner at Restaurant",
  "amount": "120.00",
  "currency": "USD",
  "date": "2026-05-15T18:00:00.000Z",
  "createdAt": "...",
  "updatedAt": "...",
  "createdBy": { "id": "clxyz123", "name": "Alice Smith", "email": "alice@example.com" },
  "splits": [
    {
      "id": "spl1",
      "percentage": "50.00",
      "amount": "60.00",
      "settled": false,
      "settledAt": null,
      "user": { "id": "clxyz123", "name": "Alice Smith", "email": "alice@example.com" }
    },
    {
      "id": "spl2",
      "percentage": "50.00",
      "amount": "60.00",
      "settled": false,
      "settledAt": null,
      "user": { "id": "clxyz456", "name": "Bob Jones", "email": "bob@example.com" }
    }
  ]
}
```

**Error Responses:**
- `400` — Validation failed, splits don't total 100%, or invalid user IDs

---

#### `GET /expenses`

List all expenses the user is involved in (as creator or split member). Excludes soft-deleted expenses. Sorted by date descending.

**Response `200`:** Array of expense objects (same shape as create response).

---

#### `GET /expenses/:id`

Get a single expense by ID. Only accessible if the user is the creator or a split member.

**URL Params:** `id` — the expense ID

**Response `200`:** Single expense object.

**Error Responses:**
- `404` — Expense not found or user not authorized

---

#### `PUT /expenses/:id`

Update an expense. **Only the creator** can update it. All fields are optional.

**URL Params:** `id` — the expense ID

**Request Body:**
```json
{
  "name": "Updated Dinner",
  "amount": 150.00,
  "currency": "USD",
  "date": "2026-05-15T19:00:00.000Z",
  "splits": [
    { "userId": "clxyz123", "percentage": 60 },
    { "userId": "clxyz456", "percentage": 40 }
  ]
}
```

> 💡 If `splits` is provided, all existing splits are **replaced** with the new ones. Amounts are recalculated from the new (or existing) total.

**Response `200`:** Updated expense object.

**Error Responses:**
- `400` — Validation failed or invalid user IDs in splits
- `404` — Expense not found or you are not the creator

---

#### `DELETE /expenses/:id`

Soft-delete an expense. **Only the creator** can delete it.

**URL Params:** `id` — the expense ID

**Response `200`:**
```json
{ "message": "Expense deleted" }
```

**Error Responses:**
- `404` — Expense not found or you are not the creator

---

### Balance Endpoints

> All balance endpoints require the `x-user-id` header.

#### `GET /balances`

Get the net balance summary for the current user with every other user. All amounts are converted to the user's `defaultCurrency`.

- **Positive net** → that person owes **you**
- **Negative net** → you owe **that person**

**Response `200`:**
```json
{
  "currency": "USD",
  "balances": [
    {
      "user": { "id": "clxyz456", "name": "Bob Jones", "email": "bob@example.com" },
      "net": 60.00,
      "currency": "USD",
      "summary": "Bob Jones owes you USD 60.00"
    },
    {
      "user": { "id": "clxyz789", "name": "Carol White", "email": "carol@example.com" },
      "net": -30.00,
      "currency": "USD",
      "summary": "You owe Carol White USD 30.00"
    }
  ]
}
```

---

## Supported Currencies

| Code  | Currency      |
|-------|---------------|
| `USD` | US Dollar     |
| `GBP` | British Pound |
| `INR` | Indian Rupee  |
| `AED` | UAE Dirham    |
| `EUR` | Euro          |

---

## Using the Postman Collection

1. Open **Postman** and click **Import**.
2. Select the `postman_collection.json` file in the project root.
3. The collection includes a `baseUrl` variable (default: `http://localhost:3000`) and a `userId` variable.
4. Set the `userId` collection variable to the ID of the user you want to act as.
5. All requests automatically send `x-user-id: {{userId}}` in the header.

---

## Project Structure

```
src/
├── index.ts              # Express app entry point
├── middleware/
│   └── auth.ts           # x-user-id header middleware
├── routes/
│   ├── users.ts          # /users/me (GET, PUT, DELETE)
│   ├── expenses.ts       # /expenses (CRUD)
│   └── balances.ts       # /balances
└── lib/
    ├── prisma.ts         # Prisma client singleton
    └── currencies.ts     # Currency conversion utility
prisma/
└── schema.prisma         # Database schema
```
