CREATE TABLE tickets (
  id text PRIMARY KEY,
  code text NOT NULL UNIQUE,
  event_id text NOT NULL REFERENCES events (id),
  user_id text REFERENCES users (id),
  buyer_email text NOT NULL,
  channel text NOT NULL CHECK (channel IN ('web', 'partner')),
  price_cents integer NOT NULL CHECK (price_cents > 0),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'confirmed', 'declined', 'cancelled', 'refunded')),
  checked_in_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX tickets_event_id_status_idx ON tickets (event_id, status);

-- Fila do gateway simulado. O número do cartão nunca é gravado.
CREATE TABLE payments (
  ticket_id text PRIMARY KEY REFERENCES tickets (id),
  outcome text NOT NULL CHECK (outcome IN ('approved', 'declined')),
  due_at timestamptz NOT NULL,
  processed_at timestamptz
);

CREATE INDEX payments_due_at_idx ON payments (due_at) WHERE processed_at IS NULL;
