package com.hotel.booking.payment.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.hotel.booking.config.VNPayProperties;
import com.hotel.booking.payment.entity.Payment;
import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.boot.web.client.RestTemplateBuilder;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestTemplate;

@Component
public class VNPayRefundGateway {
    private static final String[] RESPONSE_FIELDS = {
            "vnp_ResponseId", "vnp_Command", "vnp_ResponseCode", "vnp_Message", "vnp_TmnCode", "vnp_TxnRef",
            "vnp_Amount", "vnp_BankCode", "vnp_PayDate", "vnp_TransactionNo", "vnp_TransactionType",
            "vnp_TransactionStatus", "vnp_OrderInfo"
    };

    private final RestTemplate client;
    private final VNPayGatewayService signing;
    private final VNPayProperties properties;

    public VNPayRefundGateway(RestTemplateBuilder builder, VNPayGatewayService signing, VNPayProperties properties) {
        this.client = builder.connectTimeout(Duration.ofSeconds(5)).readTimeout(Duration.ofSeconds(10)).build();
        this.signing = signing;
        this.properties = properties;
    }

    public String refund(Payment payment) {
        String amount = payment.getRefundAmount().movePointRight(2).toBigIntegerExact().toString();
        String type = payment.getRefundAmount().compareTo(payment.getAmount()) == 0 ? "02" : "03";
        Map<String, String> request = new LinkedHashMap<>();
        request.put("vnp_RequestId", payment.getRefundRequestId());
        request.put("vnp_Version", "2.1.0");
        request.put("vnp_Command", "refund");
        request.put("vnp_TmnCode", properties.getTmnCode());
        request.put("vnp_TransactionType", type);
        request.put("vnp_TxnRef", payment.getTransactionRef());
        request.put("vnp_Amount", amount);
        request.put("vnp_TransactionNo", payment.getVnpTransactionNo());
        request.put("vnp_TransactionDate", payment.getVnpCreateDate());
        request.put("vnp_CreateBy", "LuxStay");
        request.put("vnp_CreateDate", signing.formatDate(Instant.now()));
        request.put("vnp_IpAddr", properties.getRefundIpAddress());
        request.put("vnp_OrderInfo", "Hoan tien giao dich " + payment.getTransactionRef());
        request.put("vnp_SecureHash", signing.sign(String.join("|", request.values())));

        var headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.setAccept(java.util.List.of(MediaType.APPLICATION_JSON));
        headers.set(HttpHeaders.USER_AGENT, "Mozilla/5.0 (compatible; LuxStayBackend/1.0)");
        JsonNode response = client.postForObject(properties.getRefundUrl(), new HttpEntity<>(request, headers), JsonNode.class);
        if (response == null) {
            throw new IllegalStateException("Missing VNPay refund response");
        }
        String signed = Arrays.stream(RESPONSE_FIELDS).map(key -> response.path(key).asText(""))
                .collect(Collectors.joining("|"));
        if (!signing.verifyHash(response.path("vnp_SecureHash").asText(null), signed)
                || !properties.getTmnCode().equals(response.path("vnp_TmnCode").asText())
                || !payment.getTransactionRef().equals(response.path("vnp_TxnRef").asText())
                || !"refund".equals(response.path("vnp_Command").asText())
                || !type.equals(response.path("vnp_TransactionType").asText())
                || !amount.equals(response.path("vnp_Amount").asText())
                || !"00".equals(response.path("vnp_ResponseCode").asText())
                || !"00".equals(response.path("vnp_TransactionStatus").asText())) {
            String code = response.path("vnp_ResponseCode").asText("unknown");
            String msg = response.path("vnp_Message").asText("");
            throw new IllegalStateException("VNPay refund rejected (code=" + code + (msg.isBlank() ? "" : ", msg=" + msg) + ")");
        }
        String reference = response.path("vnp_TransactionNo").asText();
        if (!reference.matches("[0-9]{1,15}")) {
            throw new IllegalStateException("Missing VNPay refund reference");
        }
        return reference;
    }
}
