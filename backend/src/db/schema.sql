-- ==========================================================
-- Ticket Booking System - PostgreSQL Schema
-- ==========================================================

CREATE TYPE user_role AS ENUM ('customer', 'organiser', 'admin');
CREATE TYPE seat_status AS ENUM ('available', 'held', 'booked');
CREATE TYPE booking_status AS ENUM ('confirmed', 'cancelled');
CREATE TYPE waitlist_status AS ENUM ('waiting', 'offered', 'expired', 'completed');
CREATE TYPE event_type AS ENUM ('movie', 'concert');

-- ----------------------------------------------------------
CREATE TABLE users (
    id            SERIAL PRIMARY KEY,
    name          VARCHAR(120) NOT NULL,
    email         VARCHAR(160) UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role          user_role NOT NULL DEFAULT 'customer',
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------
-- A venue has a seat layout template: list of {row, number, category}
-- stored as JSONB so venues can have arbitrary layouts (e.g. screen 1,
-- screen 2, main hall) without a rigid grid schema.
CREATE TABLE venues (
    id           SERIAL PRIMARY KEY,
    name         VARCHAR(160) NOT NULL,
    address      VARCHAR(255),
    created_by   INTEGER NOT NULL REFERENCES users(id),
    seat_layout  JSONB NOT NULL, -- [{ "seat_label": "A1", "category": "Premium" }, ...]
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------
CREATE TABLE seat_categories (
    id         SERIAL PRIMARY KEY,
    venue_id   INTEGER NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
    name       VARCHAR(60) NOT NULL,      -- e.g. Premium, Standard
    UNIQUE (venue_id, name)
);

-- ----------------------------------------------------------
CREATE TABLE events (
    id           SERIAL PRIMARY KEY,
    organiser_id INTEGER NOT NULL REFERENCES users(id),
    venue_id     INTEGER NOT NULL REFERENCES venues(id),
    title        VARCHAR(200) NOT NULL,
    type         event_type NOT NULL,
    event_date   DATE NOT NULL,
    event_time   TIME NOT NULL,
    -- per-category pricing for this specific show: { "Premium": 500, "Standard": 250 }
    pricing      JSONB NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------
-- One row per physical seat per event (a "show"). This is the row that
-- gets locked (SELECT ... FOR UPDATE) during hold/booking to guarantee
-- two customers can never hold/book the same seat concurrently.
CREATE TABLE show_seats (
    id           SERIAL PRIMARY KEY,
    event_id     INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    seat_label   VARCHAR(20) NOT NULL,     -- e.g. "A1"
    category     VARCHAR(60) NOT NULL,
    price        NUMERIC(10,2) NOT NULL,
    status       seat_status NOT NULL DEFAULT 'available',
    held_by      INTEGER REFERENCES users(id),
    held_until   TIMESTAMPTZ,              -- TTL for the hold
    booking_id   INTEGER,                  -- set once booked (FK added after bookings table)
    UNIQUE (event_id, seat_label)
);

CREATE INDEX idx_show_seats_event ON show_seats(event_id);
CREATE INDEX idx_show_seats_held_until ON show_seats(held_until) WHERE status = 'held';

-- ----------------------------------------------------------
CREATE TABLE bookings (
    id            SERIAL PRIMARY KEY,
    booking_ref   VARCHAR(20) UNIQUE NOT NULL, -- encoded into QR
    customer_id   INTEGER NOT NULL REFERENCES users(id),
    event_id      INTEGER NOT NULL REFERENCES events(id),
    seat_ids      INTEGER[] NOT NULL,
    total_amount  NUMERIC(10,2) NOT NULL,
    status        booking_status NOT NULL DEFAULT 'confirmed',
    qr_code_data  TEXT,               -- base64 QR image
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    cancelled_at  TIMESTAMPTZ
);

ALTER TABLE show_seats
    ADD CONSTRAINT fk_show_seats_booking
    FOREIGN KEY (booking_id) REFERENCES bookings(id);

-- ----------------------------------------------------------
-- Waitlist is per event + category. FIFO queue via position/created_at.
CREATE TABLE waitlist_entries (
    id            SERIAL PRIMARY KEY,
    event_id      INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    category      VARCHAR(60) NOT NULL,
    customer_id   INTEGER NOT NULL REFERENCES users(id),
    status        waitlist_status NOT NULL DEFAULT 'waiting',
    offered_seat_id INTEGER REFERENCES show_seats(id),
    offer_expires_at TIMESTAMPTZ,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_waitlist_event_cat_status ON waitlist_entries(event_id, category, status, created_at);

-- ----------------------------------------------------------
-- Helpful view: seats effectively available right now (treats stale
-- 'held' rows whose TTL has passed as available). Read paths use this
-- so the UI never shows a phantom hold that the cleanup job hasn't
-- swept yet.
CREATE VIEW effective_seat_status AS
SELECT
    s.*,
    CASE
        WHEN s.status = 'held' AND s.held_until < now() THEN 'available'
        ELSE s.status::text
    END AS effective_status
FROM show_seats s;
