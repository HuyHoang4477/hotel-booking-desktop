package com.hotel.booking.payment.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.*;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import com.hotel.booking.config.VNPayProperties;
import com.hotel.booking.payment.entity.Payment;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.HexFormat;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.web.client.RestTemplateBuilder;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;

class VNPayRefundGatewayTest {
    private static final String REFUND_URL = "https://sandbox.vnpayment.vn/merchant_webapi/api/transaction";
    private MockRestServiceServer provider;
    private VNPayRefundGateway gateway;

    @BeforeEach
    void setUp() {
        var props = new VNPayProperties();
        props.setTmnCode("DEMO2026");
        props.setHashSecret("test-key-vnpay");
        gateway = new VNPayRefundGateway(new RestTemplateBuilder().additionalCustomizers(
                template -> provider = MockRestServiceServer.bindTo(template).build()), new VNPayGatewayService(props), props);
    }

    @Test
    void acceptsSignedMatchingPartialRefund() throws Exception {
        provider.expect(requestTo(REFUND_URL))
                .andExpect(method(HttpMethod.POST))
                .andExpect(jsonPath("$.vnp_TransactionType").value("03"))
                .andExpect(jsonPath("$.vnp_RequestId").value("rq123"))
                .andExpect(jsonPath("$.vnp_Amount").value("80000000"))
                .andExpect(jsonPath("$.vnp_TransactionNo").value("123"))
                .andExpect(jsonPath("$.vnp_TransactionDate").value("20261202093000"))
                .andExpect(jsonPath("$.vnp_SecureHash").exists())
                .andRespond(withSuccess(response(false), MediaType.APPLICATION_JSON));

        assertThat(gateway.refund(payment())).isEqualTo("456");
        provider.verify();
    }

    @Test
    void rejectsTamperedResponse() throws Exception {
        provider.expect(requestTo(REFUND_URL)).andRespond(withSuccess(response(true), MediaType.APPLICATION_JSON));

        assertThatThrownBy(() -> gateway.refund(payment())).isInstanceOf(IllegalStateException.class);
        provider.verify();
    }

    private Payment payment() {
        return Payment.builder()
                .amount(new BigDecimal("1000000")).refundAmount(new BigDecimal("800000"))
                .transactionRef("original").refundRequestId("rq123").vnpTransactionNo("123")
                .vnpCreateDate("20261202093000").build();
    }

    private String response(boolean tampered) throws Exception {
        var mac = Mac.getInstance("HmacSHA512");
        mac.init(new SecretKeySpec("test-key-vnpay".getBytes(StandardCharsets.UTF_8), "HmacSHA512"));
        String payload = "rid|refund|00|ok|DEMO2026|original|80000000|NCB|20261202100000|456|03|00|refund";
        String signature = HexFormat.of().formatHex(mac.doFinal(payload.getBytes(StandardCharsets.UTF_8)));
        return """
                {"vnp_ResponseId":"rid","vnp_Command":"refund","vnp_ResponseCode":"00","vnp_Message":"ok",
                 "vnp_TmnCode":"DEMO2026","vnp_TxnRef":"original","vnp_Amount":"%s",
                 "vnp_BankCode":"NCB","vnp_PayDate":"20261202100000","vnp_TransactionNo":"456",
                 "vnp_TransactionType":"03","vnp_TransactionStatus":"00","vnp_OrderInfo":"refund","vnp_SecureHash":"%s"}
                """.formatted(tampered ? "80000001" : "80000000", signature);
    }
}
