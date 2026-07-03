# System Design Write-Up

## Seat Hold & TTL Mechanism

Each physical seat for a specific show is modeled as one row in `show_seats`,
carrying `status` (`available` / `held` / `booked`), `held_by`, and
`held_until`. When a customer selects seats and requests a hold, the API
opens a single transaction, locks the target rows, verifies they're actually
free, and sets `status = held` with `held_until = now() + TTL` (default 10
minutes, configurable). No separate cache or queue is needed for the hold
itself — the row *is* the lock state.

Two complementary paths keep the TTL honest:

- **Read path (lazy expiry):** a database view, `effective_seat_status`,
  computes the *true* status on every read — a `held` row whose
  `held_until` has already passed is presented as `available`. This means
  the seat map the customer sees is never stale, even in the window
  between expiry and cleanup.
- **Write path (active release):** a cron job runs every 30 seconds,
  finds seats where `status = held AND held_until < now()`, and flips them
  back to `available`, clearing `held_by`/`held_until`. This is what
  actually frees the seat for someone else to *acquire* a hold on (the
  view alone only affects what's displayed, not what's lockable).

The frontend also calls a release endpoint on unmount if a customer
navigates away with an active selection, as a best-effort optimization —
but the cron sweep is authoritative, so the system degrades gracefully
even if that call never fires (e.g. tab crash).

## Concurrency Prevention

The core guarantee — two customers can never simultaneously hold or book
the same seat — comes entirely from PostgreSQL row-level locking, not
application-level mutexes or a distributed lock service:

```sql
SELECT * FROM show_seats WHERE id = ANY($1) ORDER BY id FOR UPDATE;
```

When a hold or booking request comes in, all target seat rows are locked
with `FOR UPDATE` inside one transaction, **sorted by primary key before
locking**. If two requests both try to act on overlapping seat sets, one
of them will block on the lock rather than proceed — Postgres serializes
them. The blocked transaction only continues once the first commits or
rolls back, at which point it re-reads the row (still inside the same
`SELECT ... FOR UPDATE`) and sees the *post-commit* state, correctly
rejecting seats that were just taken. Sorting by id before locking is what
prevents deadlocks: if two transactions ever lock the same two seats in
opposite orders, they can deadlock waiting on each other; locking in a
fixed global order eliminates that possibility entirely.

Booking (converting a hold into a confirmed booking) repeats this
lock-check-mutate pattern, additionally re-validating the seat is still
held *by the requesting customer* and *within its TTL* — closing the gap
where a hold could expire between the hold and booking calls.

This was chosen over a Redis-based TTL/lock layer because it needs no
extra infrastructure, and PostgreSQL's MVCC plus explicit locking already
gives strict correctness for this access pattern at the scale a
booking system like this operates at.

## Waitlist Auto-Assignment Flow

Waitlist entries are a FIFO queue per `(event_id, category)`, ordered by
`created_at`. Customers may only join when that category currently has
zero available seats — enforced at insert time.

When a booking is **cancelled**, each seat it held is freed and, for each
one, `offerNextWaitlistSeat(eventId, category, seatId)` runs:

1. Lock the seat row; if it isn't actually `available` (e.g. it was
   simultaneously reclaimed elsewhere), abort — nothing to offer.
2. Lock and read the oldest `waiting` entry for that event+category.
3. If found: put the seat into `held` state under that customer's name
   with `held_until = now() + offer TTL` (default 15 min), mark the
   waitlist entry `offered`, and email a time-limited confirmation link.
4. If the queue is empty, the seat is simply left `available` for normal
   browsing — no special-casing needed elsewhere in the booking flow.

Reusing the same "seat row = lock + state" pattern as ordinary holds
means a waitlist offer is indistinguishable from a normal hold to the
rest of the system (seat map, booking endpoint) — it just came from a
different trigger.

## Time-Limited Offer Handling

An offered seat behaves exactly like a regular hold, so it's swept by the
*same* cleanup cron rather than a second mechanism. On each run, the job
first checks `waitlist_entries` where `status = offered AND
offer_expires_at < now()`: it marks the entry `expired`, releases the
seat, and immediately calls `offerNextWaitlistSeat` again for that
event+category — cascading the offer to the next person in line. This
cascade check runs *before* the general expired-hold sweep in the same job
so a just-re-offered seat isn't incorrectly released a second time in the
same pass. If the customer instead clicks the emailed link in time, the
completion endpoint re-validates the offer's status and expiry, then
converts the held seat straight into a confirmed booking using the same
lock-and-check transaction as a normal booking.
