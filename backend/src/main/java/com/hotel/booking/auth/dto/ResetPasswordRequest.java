package com.hotel.booking.auth.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class ResetPasswordRequest {
    @NotBlank
    @Email(message = "Email khong dung dinh dang")
    private String email;

    @NotBlank
    @Pattern(regexp = "^\\d{6}$", message = "OTP phai gom 6 chu so")
    private String otpCode;

    @NotBlank(message = "Mat khau khong duoc de trong")
    @Size(min = 8, max = 100, message = "Mat khau phai tu 8 ky tu tro len")
    private String newPassword;
}
