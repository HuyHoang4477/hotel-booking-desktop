package com.hotel.booking.notification.repository;

import com.hotel.booking.notification.entity.NotificationLog;
import java.time.Instant;
import java.util.Optional;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.jpa.repository.JpaRepository;

public interface NotificationLogRepository extends JpaRepository<NotificationLog, Long> {
    @Query(value = """
            select * from notification_log
            where status = 'PENDING' and next_attempt_at <= :now
            order by next_attempt_at, id
            limit 1 for update skip locked
            """, nativeQuery = true)
    Optional<NotificationLog> lockNextDue(Instant now);
}
