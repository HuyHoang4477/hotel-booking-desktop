package com.hotel.booking.admin.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.hotel.booking.common.exception.BadRequestException;
import com.hotel.booking.inventory.repository.HotelRepository;
import com.hotel.booking.user.entity.Role;
import com.hotel.booking.user.entity.RoleName;
import com.hotel.booking.user.entity.User;
import com.hotel.booking.user.entity.UserStatus;
import com.hotel.booking.user.repository.RoleRepository;
import com.hotel.booking.user.repository.UserRepository;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.password.PasswordEncoder;

@ExtendWith(MockitoExtension.class)
class AdminUserServiceTest {

    @Mock
    private UserRepository userRepository;
    @Mock
    private RoleRepository roleRepository;
    @Mock
    private HotelRepository hotelRepository;
    @Mock
    private PasswordEncoder passwordEncoder;

    private AdminUserService service;

    @BeforeEach
    void setUp() {
        service = new AdminUserService(userRepository, roleRepository, hotelRepository, passwordEncoder);
    }

    @Test
    void toggleLockRejectsLockingAdminAccount() {
        User admin = User.builder()
                .email("admin@luxstay.test")
                .fullName("Admin")
                .passwordHash("hash")
                .status(UserStatus.ACTIVE)
                .role(new Role(RoleName.ROLE_ADMIN))
                .build();
        when(userRepository.findById(1L)).thenReturn(Optional.of(admin));

        assertThrows(BadRequestException.class, () -> service.toggleLock(1L));
        assertEquals(UserStatus.ACTIVE, admin.getStatus());
        verify(userRepository, never()).save(any());
    }

    @Test
    void toggleLockAllowsUnlockingAlreadyLockedAdminAccount() {
        User admin = User.builder()
                .email("admin@luxstay.test")
                .fullName("Admin")
                .passwordHash("hash")
                .status(UserStatus.LOCKED)
                .role(new Role(RoleName.ROLE_ADMIN))
                .build();
        when(userRepository.findById(1L)).thenReturn(Optional.of(admin));
        when(userRepository.save(admin)).thenReturn(admin);

        User updated = service.toggleLock(1L);

        assertEquals(UserStatus.ACTIVE, updated.getStatus());
        verify(userRepository).save(admin);
    }

    @Test
    void toggleLockStillLocksNonAdminAccount() {
        User staff = User.builder()
                .email("staff@luxstay.test")
                .fullName("Staff")
                .passwordHash("hash")
                .status(UserStatus.ACTIVE)
                .role(new Role(RoleName.ROLE_STAFF))
                .build();
        when(userRepository.findById(2L)).thenReturn(Optional.of(staff));
        when(userRepository.save(staff)).thenReturn(staff);

        User updated = service.toggleLock(2L);

        assertEquals(UserStatus.LOCKED, updated.getStatus());
        verify(userRepository).save(staff);
    }
}
