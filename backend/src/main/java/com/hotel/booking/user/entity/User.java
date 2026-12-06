package com.hotel.booking.user.entity;


import com.hotel.booking.common.BaseEntity;
import com.hotel.booking.inventory.entity.Hotel;
import jakarta.persistence.*;
import lombok.*;

@Entity
@Table(name = "app_user")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class User extends BaseEntity {
    @Column(name = "full_name", nullable = false, length = 150)
    private String fullName;

    @Column(name = "email", nullable = false, unique = true, length = 150)
    private String email;

    @Column(name = "password_hash", nullable = false)
    private String passwordHash;

    @Column(name = "phone", length = 10)
    private String phone;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 20)
    private UserStatus status;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "role_id", nullable = false)
    private Role role;

    /** Token (JWT) cap truoc thoi diem nay bi coi la het hieu luc (sau doi/dat lai mat khau). */
    @Column(name = "password_changed_at")
    private java.time.Instant passwordChangedAt;

    public boolean isTokenRevoked(java.time.Instant issuedAt) {
        return passwordChangedAt != null && issuedAt != null
                && issuedAt.isBefore(passwordChangedAt.truncatedTo(java.time.temporal.ChronoUnit.SECONDS));
    }

    /*Chi dung cho STAFF. GUEST/ADMIN de null */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "assigned_hotel_id")
    private Hotel assignedHotel;

}
