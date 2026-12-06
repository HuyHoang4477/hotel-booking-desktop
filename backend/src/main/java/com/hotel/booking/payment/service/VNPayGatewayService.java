package com.hotel.booking.payment.service;

import com.hotel.booking.config.VNPayProperties;
import com.hotel.booking.common.exception.ServiceUnavailableException;
import java.security.MessageDigest;
import java.time.Instant;
import java.time.ZoneId;
import java.util.HexFormat;
import org.springframework.util.StringUtils;
import java.nio.charset.StandardCharsets;
import java.security.InvalidKeyException;
import java.security.NoSuchAlgorithmException;
import java.time.format.DateTimeFormatter;
import java.util.Map;
import java.util.TreeMap;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.stereotype.Service;

/**
 * Loi ky thuat cua tich hop VNPay: dung chung 1 thuat toan ky/xac thuc
 * HMAC-SHA512 cho ca chieu gui (buildPaymentUrl) va chieu nhan (verify cho
 * IPN/return) - muc 12 tai lieu thiet ke.
 *
 * VNPay yeu cau: sap xep tham so theo thu tu ALPHABET cua ten field, noi
 * bang "&", value phai duoc URL-encode (UTF-8) TRUOC KHI dua vao chuoi hash.
 */
@Service
public class VNPayGatewayService {

    private static final DateTimeFormatter DATE_FORMAT =
            DateTimeFormatter.ofPattern("yyyyMMddHHmmss").withZone(ZoneId.of("Asia/Ho_Chi_Minh"));

    private final VNPayProperties vnPayProperties;

    public VNPayGatewayService(VNPayProperties vnPayProperties) {
        this.vnPayProperties = vnPayProperties;
    }

    /**
     * @param amount        so tien VND (se tu nhan 100 theo dung quy uoc cua VNPay)
     * @param txnRef        vnp_TxnRef - duy nhat cho moi lan thu thanh toan
     * @param orderInfo     mo ta don hang hien thi tren trang VNPay
     * @param clientIp      IP cua nguoi dung thuc hien thanh toan
     * @return URL day du de redirect nguoi dung sang cong VNPay
     */
    public String buildPaymentUrl(java.math.BigDecimal amount, String txnRef, String orderInfo, String clientIp,
                                  String created, Instant expiresAt) {
        if (!isConfigured()) {
            throw new ServiceUnavailableException("VNPay chưa được cấu hình.");
        }

        Map<String, String> params = new TreeMap<>(); // TreeMap tu sap xep theo key (alphabet) - dung yeu cau VNPay
        params.put("vnp_Version", "2.1.0");
        params.put("vnp_Command", "pay");
        params.put("vnp_TmnCode", vnPayProperties.getTmnCode());
        params.put("vnp_Amount", amount.multiply(java.math.BigDecimal.valueOf(100)).toBigInteger().toString());
        params.put("vnp_CurrCode", "VND");
        params.put("vnp_TxnRef", txnRef);
        params.put("vnp_OrderInfo", orderInfo);
        params.put("vnp_OrderType", "other");
        params.put("vnp_Locale", "vn");
        params.put("vnp_ReturnUrl", vnPayProperties.getReturnUrl());
        params.put("vnp_IpAddr", clientIp);
        params.put("vnp_CreateDate", created);
        params.put("vnp_ExpireDate", formatDate(expiresAt));

        String hashData = buildHashData(params);
        String secureHash = hmacSHA512(vnPayProperties.getHashSecret(), hashData);

        String query = buildQueryString(params) + "&vnp_SecureHash=" + secureHash;
        return vnPayProperties.getPayUrl() + "?" + query;
    }

    /**
     * Xac thuc chu ky cua 1 request tra ve tu VNPay (IPN hoac Return).
     * Tinh lai hash tu toan bo tham so (TRU vnp_SecureHash/vnp_SecureHashType)
     * roi so sanh voi vnp_SecureHash duoc gui kem - dam bao du lieu khong bi
     * gia mao tren duong truyen (muc 12.3 tai lieu thiet ke).
     */
    public boolean isConfigured() {
        return StringUtils.hasText(vnPayProperties.getTmnCode()) && StringUtils.hasText(vnPayProperties.getHashSecret())
                && StringUtils.hasText(vnPayProperties.getReturnUrl());
    }

    public String formatDate(Instant time) {
        return DATE_FORMAT.format(time);
    }

    public Instant parseDate(String value) {
        return Instant.from(DATE_FORMAT.parse(value));
    }

    public boolean verifySignature(Map<String, String> allParams) {
        String receivedHash = allParams.get("vnp_SecureHash");
        if (!isConfigured() || !vnPayProperties.getTmnCode().equals(allParams.get("vnp_TmnCode"))
                || receivedHash == null) {
            return false;
        }

        Map<String, String> params = new TreeMap<>();
        allParams.forEach((name, value) -> {
            if (name.startsWith("vnp_")) params.put(name, value);
        });
        params.remove("vnp_SecureHash");
        params.remove("vnp_SecureHashType");

        String hashData = buildHashData(params);
        return verifyHash(receivedHash, hashData);
    }

    private String buildHashData(Map<String, String> sortedParams) {
        StringBuilder sb = new StringBuilder();
        boolean first = true;
        for (Map.Entry<String, String> entry : sortedParams.entrySet()) {
            if (entry.getValue() == null || entry.getValue().isEmpty()) {
                continue;
            }
            if (!first) {
                sb.append('&');
            }
            sb.append(urlEncode(entry.getKey())).append('=').append(urlEncode(entry.getValue()));
            first = false;
        }
        return sb.toString();
    }

    private String buildQueryString(Map<String, String> sortedParams) {
        // Cung cau truc voi buildHashData - VNPay dung chung 1 dinh dang cho ca
        // chuoi de ky lan chuoi query thuc te gui di.
        return buildHashData(sortedParams);
    }

    private String urlEncode(String value) {
        return java.net.URLEncoder.encode(value, StandardCharsets.UTF_8);
    }

    String sign(String data) {
        return hmacSHA512(vnPayProperties.getHashSecret(), data);
    }

    boolean verifyHash(String received, String data) {
        if (received == null || !received.matches("[0-9a-fA-F]{128}")) {
            return false;
        }
        return MessageDigest.isEqual(HexFormat.of().parseHex(received), HexFormat.of().parseHex(sign(data)));
    }

    private String hmacSHA512(String key, String data) {
        try {
            Mac hmac = Mac.getInstance("HmacSHA512");
            hmac.init(new SecretKeySpec(key.getBytes(StandardCharsets.UTF_8), "HmacSHA512"));
            byte[] bytes = hmac.doFinal(data.getBytes(StandardCharsets.UTF_8));
            StringBuilder hex = new StringBuilder();
            for (byte b : bytes) {
                hex.append(String.format("%02x", b));
            }
            return hex.toString();
        } catch (NoSuchAlgorithmException | InvalidKeyException e) {
            throw new IllegalStateException("Khong the tao chu ky HMAC-SHA512 cho VNPay", e);
        }
    }
}
