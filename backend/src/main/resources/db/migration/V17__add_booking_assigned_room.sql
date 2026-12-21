ALTER TABLE booking
    ADD COLUMN assigned_room_id BIGINT REFERENCES room(id);

CREATE INDEX idx_booking_assigned_room ON booking (assigned_room_id) WHERE assigned_room_id IS NOT NULL;
