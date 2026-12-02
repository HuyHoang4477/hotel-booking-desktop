package com.hotel.booking.notification;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.*;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import com.hotel.booking.config.ZaloProperties;
import com.hotel.booking.notification.entity.NotificationStatus;
import com.hotel.booking.notification.entity.NotificationType;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.web.client.RestTemplateBuilder;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;

class ZaloNotificationServiceTest {
    private final ZaloProperties props = new ZaloProperties();
    private MockRestServiceServer provider;
    private ZaloNotificationService service;

    @BeforeEach
    void setUp() {
        props.setEnabled(true);
        props.setAccessToken("test-token");
        props.setPaymentSuccessTemplateId("payment-template");
        service = new ZaloNotificationService(props, new RestTemplateBuilder().additionalCustomizers(
                template -> provider = MockRestServiceServer.bindTo(template).build()));
    }

    @Test
    void recordsAnAcceptedMessageWithNormalizedPhone() {
        provider.expect(requestTo(props.getApiBaseUrl()))
                .andExpect(header("access_token", "test-token"))
                .andExpect(jsonPath("$.phone").value("84987654321"))
                .andExpect(jsonPath("$.tracking_id").value("LuxStay1"))
                .andExpect(jsonPath("$.template_id").value("payment-template"))
                .andRespond(withSuccess("""
                        {"error":0,"data":{"msg_id":"accepted-message"}}
                        """, MediaType.APPLICATION_JSON));
        assertThat(send()).isEqualTo(NotificationStatus.ACCEPTED);
        provider.verify();
    }

    @Test
    void treatsProviderErrorInHttp200AsFailure() {
        provider.expect(requestTo(props.getApiBaseUrl()))
                .andRespond(withSuccess("""
                        {"error":-109,"message":"Invalid template"}
                        """, MediaType.APPLICATION_JSON));
        assertThatThrownBy(this::send).isInstanceOf(IllegalStateException.class);
        provider.verify();
    }

    @Test
    void skipsDisabledChannelWithoutSending() {
        props.setEnabled(false);
        assertThat(send()).isEqualTo(NotificationStatus.SKIPPED);
        provider.verify();
    }

    private NotificationStatus send() {
        return service.send("098 765 4321", NotificationType.PAYMENT_SUCCESS, "LuxStay1",
                Map.of("booking_code", "BK1", "amount", "1000000"));
    }
}
