package com.hotel.booking.config;

import lombok.Getter;
import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

@Getter
@Setter
@Component
@ConfigurationProperties(prefix = "app.vnpay")
public class VNPayProperties {

    private String tmnCode;
    private String hashSecret;
    private String payUrl = "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html";
    private String returnUrl;
    private String appUrl;
    private String refundUrl = "https://sandbox.vnpayment.vn/merchant_webapi/api/transaction";
    private String refundIpAddress = "127.0.0.1";

    /** So phut giao dich VNPay het hieu luc ke tu luc tao (doc lap voi hold-duration cua Booking) */
    private int expireMinutes = 15;

    /** Chi bat o moi truong dev/sandbox local khi VNPay khong the goi IPN ve localhost. Mac dinh false. */
    private boolean confirmOnReturn = false;
}