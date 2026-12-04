package com.hotel.booking.security;

import com.hotel.booking.config.JwtProperties;
import jakarta.annotation.PostConstruct;
import java.util.Arrays;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

/**
 * Fails fast on startup if production/docker profiles use the known placeholder JWT secret.
 */
@Component
public class JwtSecretValidator {
    private static final String INSECURE_DEFAULT_SECRET = "change-this-secret-in-production-min-32-chars";

    private final JwtProperties jwtProperties;
    private final Environment environment;

    public JwtSecretValidator(JwtProperties jwtProperties, Environment environment) {
        this.jwtProperties = jwtProperties;
        this.environment = environment;
    }

    @PostConstruct
    public void validate() {
        boolean strictProfile = Arrays.stream(environment.getActiveProfiles())
                .anyMatch(p -> p.equalsIgnoreCase("docker") || p.equalsIgnoreCase("prod") || p.equalsIgnoreCase("production"));
        if (strictProfile && INSECURE_DEFAULT_SECRET.equals(jwtProperties.getSecret())) {
            throw new IllegalStateException("Insecure default JWT_SECRET is not allowed in docker/prod profiles");
        }
    }
}
