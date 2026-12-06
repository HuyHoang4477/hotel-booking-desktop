package com.hotel.booking.notification;

import com.fasterxml.jackson.databind.JsonNode;
import com.hotel.booking.config.ZaloProperties;
import com.hotel.booking.notification.entity.NotificationStatus;
import com.hotel.booking.notification.entity.NotificationType;
import java.time.Duration;
import java.util.Map;
import org.springframework.boot.web.client.RestTemplateBuilder;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import org.springframework.web.client.RestTemplate;

@Service
public class ZaloNotificationService {
    private final RestTemplate client;
    private final ZaloProperties properties;

    public ZaloNotificationService(ZaloProperties properties, RestTemplateBuilder builder) {
        this.properties = properties;
        this.client = builder.connectTimeout(Duration.ofSeconds(5)).readTimeout(Duration.ofSeconds(10)).build();
    }

    public NotificationStatus send(String phone, NotificationType type, String trackingId, Map<String, String> data) {
        String template = type == NotificationType.BOOKING_CONFIRM
                ? properties.getBookingConfirmTemplateId() : properties.getPaymentSuccessTemplateId();
        String recipient = normalizePhone(phone);
        if (!properties.isEnabled() || !StringUtils.hasText(properties.getAccessToken())
                || !StringUtils.hasText(template) || recipient == null) {
            return NotificationStatus.SKIPPED;
        }

        var headers = new HttpHeaders();
        headers.set("access_token", properties.getAccessToken());
        headers.setContentType(MediaType.APPLICATION_JSON);
        var body = Map.of("phone", recipient, "template_id", template, "template_data", data, "tracking_id", trackingId);
        JsonNode response = client.postForObject(properties.getApiBaseUrl(), new HttpEntity<>(body, headers), JsonNode.class);
        if (response == null || response.path("error").asInt(Integer.MIN_VALUE) != 0
                || !StringUtils.hasText(response.path("data").path("msg_id").asText(null))) {
            throw new IllegalStateException("Zalo did not accept the message");
        }
        return NotificationStatus.ACCEPTED;
    }

    private String normalizePhone(String phone) {
        if (phone == null) return null;
        String digits = phone.replaceAll("[ +().-]", "");
        if (digits.matches("0[0-9]{9}")) digits = "84" + digits.substring(1);
        return digits.matches("84[0-9]{9}") ? digits : null;
    }
}
