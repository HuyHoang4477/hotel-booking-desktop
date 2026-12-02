ALTER TABLE room_type ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE room ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE room DROP CONSTRAINT uq_room_type_number;
CREATE UNIQUE INDEX uq_active_room_type_number ON room (room_type_id, room_number) WHERE is_active;
ALTER TABLE booking ADD COLUMN cancellation_fee NUMERIC(12, 2);

CREATE TABLE hotel_image_upload (
    hotel_image_id BIGINT PRIMARY KEY REFERENCES hotel_image(id) ON DELETE CASCADE,
    content_type VARCHAR(16) NOT NULL,
    content BYTEA NOT NULL
);
