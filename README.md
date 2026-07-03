# Ticket Booking System

A full-stack ticket booking platform for movies and concerts with visual seat
selection, TTL-based seat holds, concurrency-safe booking, an automatic
waitlist, QR-coded e-tickets, and email confirmations.

**Stack:** Node.js + Express + PostgreSQL (backend), React + Vite (frontend).

---

## 1. Setup Guide

### Prerequisites
- Node.js 18+
- PostgreSQL 14+ running locally or hosted (Supabase / Railway / Neon all have free tiers)
- A Gmail account (or any SMTP provider) for sending emails — for Gmail, create an [App Password](https://support.google.com/accounts/answer/185833)

### Backend

```bash
cd backend
cp .env.example .env
# edit .env: set DATABASE_URL, JWT_SECRET, SMTP_* credentials
npm install
npm run migrate   # creates all tables/types/views
npm run seed       # optional: creates demo admin/organiser/customer + one event
npm start           # http://localhost:5000
```

Demo accounts created by `npm run seed` (password for all: `Password123!`):
- `admin@example.com`
- `organiser@example.com`
- `customer@example.com`

### Frontend

```bash
cd frontend
cp .env.example .env   # set VITE_API_URL if backend isn't on localhost:5000
npm install
npm run dev              # http://localhost:5173
```

### Typical demo flow
1. Log in as **admin** → create a venue (row letters + seats/row + which rows are Premium).
2. Log in as **organiser** → create an event against that venue with per-category pricing.
3. Log in as **customer** → browse events → select seats → hold → confirm booking → check email for QR ticket.
4. To see the waitlist flow: book out all seats in a category with one customer, then join the waitlist with a second customer, then cancel the first customer's booking — the second customer gets an email offer.

---

## 2. Database Schema

See [`backend/src/db/schema.sql`](backend/src/db/schema.sql) for the full DDL. Summary:

| Table | Purpose |
|---|---|
| `users` | customer / organiser / admin, role-based auth |
| `venues` | venue + `seat_layout` JSONB template (seat labels + categories) |
| `seat_categories` | named categories per venue (Premium, Standard, ...) |
| `events` | a specific show at a venue, with per-category `pricing` JSONB |
| `show_seats` | **one row per physical seat per event** — this is the row locked during hold/booking. Tracks `status`, `held_by`, `held_until`, `booking_id` |
| `bookings` | confirmed/cancelled bookings, `seat_ids[]`, QR code data, `booking_ref` |
| `waitlist_entries` | per event+category FIFO queue, tracks offer state and expiry |

A `effective_seat_status` **view** computes real-time status by treating a
`held` seat whose `held_until` has passed as `available`, so reads never show
a stale hold even a few seconds before the cleanup job sweeps it.

---

## 3. Seat Hold, TTL & Concurrency Logic

**Placing a hold** (`POST /api/events/:id/seats/hold`):
1. Opens a Postgres transaction.
2. Locks all target `show_seats` rows with `SELECT ... FOR UPDATE`, **sorted by id** first — this fixed lock order prevents deadlocks when two requests try to hold overlapping seat sets in different orders.
3. Re-checks each seat is `available` (or `held` with an expired TTL) *after* acquiring the lock.
4. If any seat is unavailable, the whole transaction rolls back and the client is told which seats failed — no partial holds.
5. Otherwise all seats are set to `held`, with `held_by` = customer and `held_until` = now + `SEAT_HOLD_TTL_MINUTES`.

Because step 2 uses row-level exclusive locks, if two customers race for the
same seat, the second transaction simply **blocks** until the first commits,
then re-reads the row and correctly sees it as unavailable. Two customers can
never both succeed in holding/booking the same seat.

**TTL expiry (auto-release on abandonment)** is handled two ways:
- **Lazy (read path):** the `effective_seat_status` view always computes the true status live, so the UI never shows a phantom hold.
- **Active (write path):** a cron job (`backend/src/jobs/cleanup.js`, `node-cron`, every 30s) sweeps `show_seats` where `status = 'held' AND held_until < now()` and releases them back to `available`. This is what actually frees the row for other customers to hold.
- The frontend also proactively calls the release endpoint if a customer navigates away with seats selected but unbooked (best-effort; the cron job is the source of truth).

**Booking** (`POST /api/bookings`) re-locks and re-validates the seats belong
to the requesting customer and are still within their TTL before converting
`held → booked`, so a hold that expired between the hold call and the booking
call is rejected rather than silently honored.

---

## 4. Waitlist Auto-Assignment & Time-Limited Offers

- A customer can join a waitlist only if a category is genuinely sold out (`POST /api/events/:id/waitlist`), forming a FIFO queue per event+category.
- **On booking cancellation** (`POST /api/bookings/:id/cancel`), each freed seat triggers `offerNextWaitlistSeat(eventId, category, seatId)`:
  1. Locks the seat row; if it's not actually `available` (raced elsewhere), aborts silently.
  2. Locks and reads the oldest `waiting` entry for that event+category.
  3. If someone's waiting: sets the seat to `held` in their name with `held_until = now + WAITLIST_OFFER_TTL_MINUTES`, marks the waitlist entry `offered`, and emails them a time-limited link (`/waitlist/:id/complete`).
  4. If nobody's waiting, the seat is simply left `available` for normal browsing.
- **Completing an offer** (`POST /api/waitlist/:id/complete`) validates the entry is still `offered` and unexpired, then converts the held seat into a confirmed booking — same locking pattern as a normal booking.
- **Expired offers** are swept by the same cleanup cron: expired `offered` entries are marked `expired`, the seat is released, and the offer **cascades to the next person in line** automatically.

---

## 5. API Overview

All authenticated routes expect `Authorization: Bearer <token>`.

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/api/auth/register` | — | Create account (customer/organiser/admin) |
| POST | `/api/auth/login` | — | Returns JWT + user |
| GET | `/api/venues` | — | List venues |
| POST | `/api/venues` | admin | Create venue + seat layout |
| GET | `/api/events` | — | List events (`?type=&date=&q=`) |
| POST | `/api/events` | organiser/admin | Create event, materializes `show_seats` |
| GET | `/api/events/:id` | — | Event detail |
| GET | `/api/events/:id/summary` | organiser/admin | Booking count + revenue for an event |
| GET | `/api/events/:id/seats` | — | Real-time seat map |
| POST | `/api/events/:id/seats/hold` | customer | Hold seats (`{ seat_ids: [] }`) |
| POST | `/api/events/:id/seats/release` | customer | Release own held seats |
| POST | `/api/events/:id/waitlist` | customer | Join waitlist (`{ category }`) |
| POST | `/api/bookings` | customer | Convert held seats → confirmed booking |
| GET | `/api/bookings/mine` | customer | Booking history |
| POST | `/api/bookings/:id/cancel` | owner/admin | Cancel booking, triggers waitlist offer |
| GET | `/api/waitlist/mine` | customer | My waitlist entries |
| POST | `/api/waitlist/:id/complete` | customer | Complete a time-limited offer |

---

## 6. Deployment Notes

- Backend: deploy to Render/Railway, set all `.env` vars, run `npm run migrate` (and optionally `npm run seed`) once against the production DB.
- Frontend: deploy to Vercel, set `VITE_API_URL` to the deployed backend URL.
- Free-tier managed Postgres (Neon, Supabase, Railway) all work fine — no Postgres extensions are required beyond core (`FOR UPDATE`, views, enums).
