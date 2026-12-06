ALTER TABLE payment
    ADD COLUMN vnp_create_date VARCHAR(14),
    ADD COLUMN refund_amount NUMERIC(12, 2),
    ADD COLUMN refund_status VARCHAR(20),
    ADD COLUMN refund_request_id VARCHAR(32),
    ADD COLUMN refund_reference VARCHAR(50),
    ADD COLUMN refunded_at TIMESTAMP;

CREATE UNIQUE INDEX uq_payment_refund_request ON payment (refund_request_id) WHERE refund_request_id IS NOT NULL;
CREATE INDEX idx_payment_refund_queue ON payment (refund_status, id) WHERE refund_status IS NOT NULL;

ALTER TABLE notification_log
    ADD COLUMN payment_id BIGINT REFERENCES payment(id),
    ADD COLUMN attempts INT NOT NULL DEFAULT 0,
    ADD COLUMN next_attempt_at TIMESTAMP;

CREATE INDEX idx_notification_delivery ON notification_log (next_attempt_at, id) WHERE status = 'PENDING';
CREATE UNIQUE INDEX uq_notification_booking_delivery ON notification_log (booking_id, channel, type)
    WHERE next_attempt_at IS NOT NULL AND payment_id IS NULL;
CREATE UNIQUE INDEX uq_notification_payment_delivery ON notification_log (payment_id, channel, type)
    WHERE payment_id IS NOT NULL;

-- The previous implementation always reported a disabled Zalo send as successful.
UPDATE notification_log SET status = 'UNVERIFIED' WHERE channel = 'ZALO' AND status = 'SENT';
