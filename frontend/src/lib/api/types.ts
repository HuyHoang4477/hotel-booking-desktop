/**
 * Kieu du lieu TypeScript khop 1-1 voi cac DTO Java o backend. Khi backend
 * doi field nao, sua tuong ung o day de TypeScript bao loi bien dich thay
 * vi de loi runtime an trong production.
 */

// ---------- Auth ----------
export interface RegisterRequest {
    fullName: string;
    email: string;
    password: string;
    phone?: string;
}

export interface LoginRequest {
    email: string;
    password: string;
}

export interface OtpVerifyRequest {
    email: string;
    otpCode: string;
}

export interface AuthResponse {
    accessToken: string;
    refreshToken: string;
    tokenType: string;
    userId: number;
    fullName: string;
    email: string;
    role: "ROLE_GUEST" | "ROLE_STAFF" | "ROLE_ADMIN";
    assignedHotelId?: number;
}

export interface MessageResponse {
    message: string;
}

// ---------- Inventory ----------
export interface HotelImageResponse {
    id: number;
    imageUrl: string;
    caption?: string;
    primary: boolean;
    displayOrder: number;
}

export interface HotelResponse {
    id: number;
    name: string;
    address: string;
    phone?: string;
    active: boolean;
    coverImageUrl?: string;
    images?: HotelImageResponse[];
    averageRating?: number | null;
    reviewCount?: number;
}

export interface CreateHotelRequest {
    name: string;
    address: string;
    phone?: string;
}

export interface RoomTypeResponse {
    id: number;
    hotelId: number;
    hotelName: string;
    name: string;
    description?: string;
    standardOccupancy: number;
    maxOccupancy: number;
    basePricePerNight: number;
    imageUrl?: string;
    amenityIds?: number[];
}

export interface CreateRoomTypeRequest {
    hotelId: number;
    name: string;
    description?: string;
    standardOccupancy: number;
    maxOccupancy: number;
    basePricePerNight: number;
    imageUrl?: string;
    amenityIds?: number[];
}

export interface RoomResponse {
    id: number;
    roomTypeId: number;
    roomNumber: string;
    floor?: number;
    status: "AVAILABLE" | "OCCUPIED" | "CLEANING" | "MAINTENANCE";
}

export interface CreateRoomRequest {
    roomTypeId: number;
    roomNumber: string;
    floor?: number;
}

// ---------- Availability ----------
export interface AvailabilitySearchResponse {
    hotelId: number;
    hotelName: string;
    roomTypeId: number;
    roomTypeName: string;
    standardOccupancy: number;
    maxOccupancy: number;
    availableRooms: number;
    nights: number;
    pricePerNight: number;
    totalPrice: number;
    imageUrl?: string;
}

// ---------- Booking ----------
export type BookingStatus =
    | "PENDING_PAYMENT"
    | "CONFIRMED"
    | "CHECKED_IN"
    | "CHECKED_OUT"
    | "CANCELLED"
    | "EXPIRED";

export interface HoldBookingRequest {
    roomTypeId: number;
    checkIn: string; // yyyy-MM-dd
    checkOut: string; // yyyy-MM-dd
    guestCount: number;
}

export interface BookingResponse {
    id: number;
    code: string;
    roomTypeId: number;
    roomTypeName: string;
    hotelName: string;
    checkIn: string;
    checkOut: string;
    guestCount: number;
    totalPrice: number;
    cancellationFee?: number;
    status: BookingStatus;
    holdExpiresAt?: string; // ISO instant
    assignedRoomId?: number | null;
    assignedRoomNumber?: string | null;
}

// ---------- Payment ----------
export interface CreatePaymentResponse {
    paymentId: number;
    transactionRef: string;
    paymentUrl: string;
}

export type RefundStatus = "PENDING" | "PROCESSING" | "SUCCEEDED" | "REVIEW";

export interface PaymentResponse {
    id: number;
    bookingId: number;
    bookingCode: string;
    amount: number;
    method: "VNPAY" | "MOMO" | "CASH";
    status: "PENDING" | "SUCCESS" | "FAILED" | "REFUNDED";
    transactionRef: string;
    paidAt?: string;
    refundStatus: RefundStatus | null;
    refundAmount: number | null;
    refundReference: string | null;
    refundedAt: string | null;
}

// ---------- Admin Dashboard ----------
export interface DashboardDayCell {
    date: string;
    totalRooms: number;
    availableRooms: number;
    bookedRooms: number;
}

export interface DashboardRoomTypeTimeline {
    roomTypeId: number;
    roomTypeName: string;
    days: DashboardDayCell[];
}

export interface DashboardTimelineResponse {
    hotelId: number;
    hotelName: string;
    roomTypes: DashboardRoomTypeTimeline[];
}

// ---------- Report ----------
export type ReportGroupBy = "MONTH" | "QUARTER" | "YEAR";

export interface OccupancyPeriod {
    periodLabel: string;
    totalRoomNights: number;
    bookedRoomNights: number;
    occupancyRatePercent: number;
}

export interface OccupancyReportResponse {
    hotelId: number;
    hotelName: string;
    groupBy: string;
    from: string;
    to: string;
    periods: OccupancyPeriod[];
}

export interface RevenueAmounts {
    collected: number;
    refunded: number;
    net: number;
}

export interface RevenueReportResponse extends Omit<OccupancyReportResponse, "periods"> {
    totals: RevenueAmounts;
    periods: { periodLabel: string; amounts: RevenueAmounts }[];
}

// ---------- Loi ----------
export interface ErrorResponse {
    timestamp: string;
    status: number;
    error: string;
    message: string;
    path: string;
    fieldErrors?: { field: string; message: string }[];
}

// ---------- Admin: Update DTOs ----------
export interface UpdateHotelRequest {
    name: string;
    address: string;
    phone?: string;
    active?: boolean;
}

export interface UpdateRoomTypeRequest {
    name: string;
    description?: string;
    standardOccupancy: number;
    maxOccupancy: number;
    basePricePerNight: number;
    imageUrl?: string;
    amenityIds?: number[];
}

export interface UpdateRoomRequest {
    roomNumber: string;
    floor?: number;
}

export interface UpdateRoomStatusRequest {
    status: "AVAILABLE" | "OCCUPIED" | "CLEANING" | "MAINTENANCE";
}

// ---------- Admin: User Management ----------
export interface UserResponse {
    id: number;
    fullName: string;
    email: string;
    phone?: string;
    status: "PENDING_VERIFICATION" | "ACTIVE" | "LOCKED";
    role: "ROLE_GUEST" | "ROLE_STAFF" | "ROLE_ADMIN";
    assignedHotelId?: number;
    assignedHotelName?: string;
    createdAt: string;
}

export interface CreateStaffRequest {
    fullName: string;
    email: string;
    password: string;
    phone?: string;
    assignedHotelId: number;
}

// ---------- Admin: Dashboard Summary ----------
export interface DashboardSummaryResponse {
    totalBookingsToday: number;
    totalBookingsAll: number;
    confirmedBookingsToday: number;
    pendingBookingsToday: number;
    revenueToday: number;
    revenueThisMonth: number;
    totalHotels: number;
    totalRooms: number;
    totalUsers: number;
}

// ---------- Walk-in Booking ----------
export interface WalkInBookingRequest {
    roomTypeId: number;
    checkIn: string;
    checkOut: string;
    guestCount: number;
    guestUserId?: number;
    guestEmail?: string;
}

// ---------- Reviews & Ratings ----------
export interface ReviewResponse {
    id: number;
    bookingId: number;
    bookingCode: string;
    hotelId: number;
    hotelName: string;
    roomTypeName: string;
    userId: number;
    guestName: string;
    rating: number;
    comment: string | null;
    hotelReply: string | null;
    repliedByName: string | null;
    repliedAt: string | null;
    createdAt: string;
    updatedAt: string;
}

export interface HotelReviewsResponse {
    hotelId: number;
    averageRating: number;
    totalReviews: number;
    ratingBreakdown: Record<string, number>;
    reviews: ReviewResponse[];
}

export interface CreateReviewRequest {
    bookingId: number;
    rating: number;
    comment?: string;
}

export interface UpdateReviewRequest {
    rating: number;
    comment?: string;
}
