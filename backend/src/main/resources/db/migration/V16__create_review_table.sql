CREATE TABLE review (
    id            BIGSERIAL    PRIMARY KEY,
    booking_id    BIGINT       NOT NULL REFERENCES booking(id),
    hotel_id      BIGINT       NOT NULL REFERENCES hotel(id),
    user_id       BIGINT       NOT NULL REFERENCES app_user(id),
    rating        SMALLINT     NOT NULL CHECK (rating >= 1 AND rating <= 5),
    comment       TEXT,
    hotel_reply   TEXT,
    replied_by_id BIGINT       REFERENCES app_user(id),
    replied_at    TIMESTAMP,
    created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_review_booking UNIQUE (booking_id)
);

CREATE INDEX idx_review_hotel_created ON review (hotel_id, created_at DESC);
CREATE INDEX idx_review_user_created ON review (user_id, created_at DESC);
