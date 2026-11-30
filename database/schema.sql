BEGIN;

CREATE TABLE users (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'attendee' CHECK (role IN ('attendee', 'organizer')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE events (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    category TEXT NOT NULL,
    date TIMESTAMPTZ NOT NULL,
    location TEXT NOT NULL,
    total_seats INTEGER NOT NULL CHECK (total_seats > 0),
    available_seats INTEGER NOT NULL CHECK (available_seats >= 0 AND available_seats <= total_seats),
    price NUMERIC(10, 2) NOT NULL CHECK (price >= 0 AND price <> 'NaN'::numeric),
    organizer_id INTEGER NOT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE bookings (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    attendee_id INTEGER NOT NULL REFERENCES users(id),
    tickets_booked INTEGER NOT NULL CHECK (tickets_booked > 0),
    total_price NUMERIC(20, 2) NOT NULL CHECK (total_price >= 0 AND total_price <> 'NaN'::numeric),
    status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'cancelled')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE FUNCTION reject_event_delete_with_confirmed_bookings()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM bookings WHERE event_id = OLD.id AND status = 'confirmed') THEN
        RAISE check_violation
            USING CONSTRAINT = 'events_no_confirmed_bookings_on_delete',
                  MESSAGE = 'Cannot delete an event with confirmed bookings';
    END IF;
    RETURN OLD;
END;
$$;

CREATE TRIGGER events_confirmed_bookings_guard
BEFORE DELETE ON events
FOR EACH ROW EXECUTE FUNCTION reject_event_delete_with_confirmed_bookings();

CREATE INDEX events_organizer_id_idx ON events (organizer_id);
CREATE INDEX events_created_at_idx ON events (created_at DESC, id DESC);
CREATE INDEX bookings_event_id_idx ON bookings (event_id);
CREATE INDEX bookings_attendee_created_at_idx ON bookings (attendee_id, created_at DESC, id DESC);

COMMIT;
