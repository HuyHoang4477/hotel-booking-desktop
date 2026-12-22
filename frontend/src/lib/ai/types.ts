export type AiAction = "chat" | "search" | "compare" | "staff" | "reports" | "faq";
export interface SearchFilters {
  location?: string; hotelId?: number; checkIn?: string; checkOut?: string;
  guests?: number; rooms?: number; maxPricePerNight?: number; maxTotalPrice?: number;
}
export interface AiRoom {
  hotelId: number; hotelName: string; roomTypeId: number; roomTypeName: string;
  standardOccupancy: number; maxOccupancy: number; availableRooms: number; nights: number;
  pricePerNight: number; totalForRequestedRooms: number; requestedRooms: number;
  bookingPath: string | null; reason: string; withinBudget?: boolean;
}
export interface AiInsight {
  level: "info" | "warning" | "positive";
  title: string;
  detail: string;
}
export interface AiAlternative {
  type: "budget" | "date_shift" | "recommendation";
  label: string;
  detail: string;
  suggestedFilters: SearchFilters;
  bookingPath?: string | null;
}
export interface AiResult {
  kind: "clarification" | "results" | "no_results" | "faq" | "unsupported" | "comparison" | "staff" | "report";
  answer: string; state?: Record<string, unknown>; rooms?: AiRoom[];
  missing?: string[];
  insights?: AiInsight[];
  alternatives?: AiAlternative[];
  sources?: { title: string; path: string }[];
  table?: { columns: string[]; rows: string[][] };
  metrics?: { label: string; value: string }[];
  comparison?: { recommendedRoomTypeId?: number | null; differencePercentagePoints?: number | null } | null;
  retrievedAt?: string; requestId?: string;
}
