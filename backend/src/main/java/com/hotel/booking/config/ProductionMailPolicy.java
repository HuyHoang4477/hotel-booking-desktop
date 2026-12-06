package com.hotel.booking.config;

import java.util.Locale;
import org.springframework.boot.autoconfigure.mail.MailProperties;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

@Component
@Profile("production")
public class ProductionMailPolicy {
    public ProductionMailPolicy(MailProperties mail) {
        String host = mail.getHost() == null ? "" : mail.getHost().strip().toLowerCase(Locale.ROOT);
        if (host.endsWith(".")) host = host.substring(0, host.length() - 1);
        if (!StringUtils.hasText(host) || isGmail(host)
                || !StringUtils.hasText(mail.getUsername()) || !StringUtils.hasText(mail.getPassword())) {
            throw new IllegalStateException("Production cần SMTP_HOST, SMTP_USERNAME và SMTP_PASSWORD của dịch vụ email giao dịch.");
        }
    }

    private boolean isGmail(String host) {
        return host.equals("gmail.com") || host.endsWith(".gmail.com")
                || host.equals("googlemail.com") || host.endsWith(".googlemail.com");
    }
}
