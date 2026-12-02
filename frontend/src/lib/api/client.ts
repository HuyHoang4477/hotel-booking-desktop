import { sessionFetch } from "@/lib/auth/session-fetch";
import { apiErrorMessage } from "@/lib/api/connection";
/**
 * API client dung chung cho toan bo frontend. Moi ham goi backend deu di
 * qua day de: (1) tu dong gan Authorization header khi co accessToken,
 * (2) parse loi theo dung dinh dang ErrorResponse cua backend
 *     (GlobalExceptionHandler - xem file Java tuong ung), (3) co 1 diem
 *     duy nhat de doi hanh vi fetch sau nay (vi du them retry, refresh
 *     token tu dong o buoc Auth).
 */

export const API_BASE_URL = process.env.HOTEL_API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080";

export interface FieldError {
    field: string;
    message: string;
}

/**
 * Loi nem ra khi backend tra ve response khong thanh cong (status ngoai
 * 2xx). Giu nguyen status + message + fieldErrors de UI hien thi dung
 * (vi du hien thi loi tung o input theo fieldErrors).
 */
export class ApiError extends Error {
    readonly status: number;
    readonly fieldErrors?: FieldError[];

    constructor(status: number, message: string, fieldErrors?: FieldError[]) {
        super(message);
        this.name = "ApiError";
        this.status = status;
        this.fieldErrors = fieldErrors;
    }
}

export interface ApiFetchOptions extends Omit<RequestInit, "body"> {
    /** JWT access token, neu endpoint yeu cau dang nhap */
    accessToken?: string;
    /** Body se tu dong JSON.stringify - khong can tu lam o noi goi */
    body?: unknown;
    /** Query params se tu dong noi vao URL dang ?key=value */
    query?: Record<string, string | number | boolean | undefined | null>;
}

function buildQueryString(query?: ApiFetchOptions["query"]): string {
    if (!query) return "";
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
        if (value !== undefined && value !== null && value !== "") {
            params.append(key, String(value));
        }
    }
    const qs = params.toString();
    return qs ? `?${qs}` : "";
}

/**
 * Goi API backend. Dung generic <T> de nguoi goi khai bao truoc kieu du
 * lieu tra ve (xem types.ts), giup toan bo luong du lieu duoc type-safe
 * tu API den component.
 */
export async function apiFetch<T>(path: string, options: ApiFetchOptions = {}): Promise<T> {
    const { accessToken, body, query, headers, ...rest } = options;

    const url = typeof window === "undefined"
        ? `${API_BASE_URL}${path}${buildQueryString(query)}`
        : `/api/backend${path.replace(/^\/api/, "")}${buildQueryString(query)}`;
    const request = typeof window === "undefined" ? fetch : sessionFetch;
    const isFormData = body instanceof FormData;
    let response: Response;
    try {
        response = await request(url, {
            ...rest,
            headers: {
                ...(!isFormData ? { "Content-Type": "application/json" } : {}),
                ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
                ...headers,
            },
            body: isFormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
            cache: "no-store",
            signal: rest.signal ?? AbortSignal.timeout(15000),
        });
    } catch (err) {
        if (rest.signal?.aborted) throw err;
        const status = err instanceof Error && err.name === "TimeoutError" ? 504 : 502;
        throw reportApiError(status);
    }

    if (response.status === 204) {
        return undefined as T;
    }

    const isJson = response.headers.get("content-type")?.includes("application/json");
    const payload = isJson ? await response.json().catch(() => null) : null;

    if (!response.ok) {
        throw reportApiError(response.status, payload?.message, payload?.fieldErrors);
    }

    return payload as T;
}


function reportApiError(status: number, message?: unknown, fields?: FieldError[]) {
    const error = new ApiError(status, apiErrorMessage(status, message), fields);
    if (typeof window !== "undefined" && status !== 401) {
        window.dispatchEvent(new CustomEvent("desktop:api-error", {
            detail: { message: error.message, status },
        }));
    }
    return error;
}
