package com.hotel.booking.availability.service;

import com.hotel.booking.inventory.repository.RoomTypeRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Slf4j
@Component
@RequiredArgsConstructor
public class AvailabilityHorizonScheduler {
    private final RoomTypeRepository roomTypeRepository;
    private final AvailabilityService availabilityService;

    @EventListener(ApplicationReadyEvent.class)
    @Scheduled(cron = "${app.availability.rollover-cron:0 0 0 * * *}", zone = "Asia/Ho_Chi_Minh")
    public void extendHorizon() {
        for (Long roomTypeId : roomTypeRepository.findBookableIds()) {
            try {
                availabilityService.syncCapacityForRoomType(roomTypeId);
            } catch (RuntimeException ex) {
                log.error("Could not refresh availability for room type {}", roomTypeId, ex);
            }
        }
    }
}
