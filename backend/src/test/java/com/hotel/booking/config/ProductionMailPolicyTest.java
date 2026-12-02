package com.hotel.booking.config;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.mail.MailProperties;

class ProductionMailPolicyTest {
    @Test
    void productionRejectsGmailAndRequiresProviderCredentials() {
        MailProperties mail = new MailProperties();
        mail.setHost("SMTP.GMAIL.COM.");
        mail.setUsername("fixture");
        mail.setPassword("fixture-password");
        assertThatThrownBy(() -> new ProductionMailPolicy(mail)).isInstanceOf(IllegalStateException.class);

        mail.setHost("smtp.example.test");
        assertThatCode(() -> new ProductionMailPolicy(mail)).doesNotThrowAnyException();
        mail.setPassword("");
        assertThatThrownBy(() -> new ProductionMailPolicy(mail)).isInstanceOf(IllegalStateException.class);
    }
}
