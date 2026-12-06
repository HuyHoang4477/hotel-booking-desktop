package com.hotel.booking.security;

import com.hotel.booking.user.entity.RoleName;
import com.hotel.booking.user.entity.User;
import com.hotel.booking.user.entity.UserStatus;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;

import java.util.Collection;
import java.util.List;

/**
 * Adapter giua entity User va Spring Security UserDetails.
 * Authorities = ["ROLE_GUEST"] / ["ROLE_STAFF"] / ["ROLE_ADMIN"] (khop voi
 * ten enum RoleName de dung truc tiep hasRole("ADMIN") trong @PreAuthorize).
 */
public class CustomUserPrincipal implements UserDetails {
    private final User user;
    private final RoleName roleName;
    private final Long assignedHotelId;

    public CustomUserPrincipal(User user) {
        this.user = user;
        this.roleName = user.getRole().getName();
        this.assignedHotelId = user.getAssignedHotel() != null ? user.getAssignedHotel().getId() : null;
    }
    public User getUser() {
        return user;
    }
    public Long getUserId() {
        return user.getId();
    }
    public RoleName getRoleName() {
        return roleName;
    }
    public Long getAssignedHotelId() {
        return assignedHotelId;
    }

    @Override
    public Collection<? extends GrantedAuthority> getAuthorities() {
        return List.of(new SimpleGrantedAuthority(roleName.name()));
    }

    @Override
    public String getPassword() {
        return user.getPasswordHash();
    }

    @Override
    public String getUsername() {
        return user.getEmail();
    }
    @Override
    public boolean isAccountNonExpired() {
        return true;
    }
    @Override
    public boolean isAccountNonLocked() {
        return user.getStatus() != UserStatus.LOCKED;
    }

    @Override
    public boolean isCredentialsNonExpired() {
        return true;
    }

    @Override
    public boolean isEnabled() {
        return user.getStatus() == UserStatus.ACTIVE;
    }
}
