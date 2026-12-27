"use client";

import type { KeyboardEvent } from "react";

export function StarRating({
    value,
    onChange,
    size = "md",
}: {
    value: number;
    onChange?: (next: number) => void;
    size?: "sm" | "md" | "lg";
}) {
    const dim = size === "sm" ? "h-4 w-4" : size === "lg" ? "h-7 w-7" : "h-5 w-5";
    const safeValue = Number.isFinite(value) ? value : 0;

    const handleKeyDown = (star: number, e: KeyboardEvent<HTMLButtonElement>) => {
        if (!onChange) return;
        if (e.key === "ArrowRight" || e.key === "ArrowUp") {
            e.preventDefault();
            onChange(Math.min(5, star + 1));
        } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
            e.preventDefault();
            onChange(Math.max(1, star - 1));
        }
    };

    if (!onChange) {
        return (
            <div
                className="inline-flex items-center gap-0.5"
                role="img"
                aria-label={`Đánh giá ${safeValue.toFixed(1)} trên 5 sao`}
            >
                {[1, 2, 3, 4, 5].map((star) => {
                    const filled = star <= Math.round(safeValue);
                    return (
                        <svg
                            key={star}
                            className={`${dim} ${filled ? "text-amber-400" : "text-gray-200"}`}
                            viewBox="0 0 20 20"
                            fill="currentColor"
                            aria-hidden="true"
                        >
                            <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                        </svg>
                    );
                })}
            </div>
        );
    }

    return (
        <div className="inline-flex items-center gap-0.5" role="radiogroup" aria-label="Chọn số sao đánh giá">
            {[1, 2, 3, 4, 5].map((star) => {
                const filled = star <= Math.round(safeValue);
                const checked = Math.round(safeValue) === star;
                return (
                    <button
                        key={star}
                        type="button"
                        role="radio"
                        tabIndex={checked || (safeValue < 1 && star === 1) ? 0 : -1}
                        aria-checked={checked}
                        aria-label={`${star} sao`}
                        onClick={() => onChange(star)}
                        onKeyDown={(e) => handleKeyDown(star, e)}
                        className="rounded p-0.5 transition-transform hover:scale-110 focus:outline-none focus:ring-2 focus:ring-amber-400"
                    >
                        <svg
                            className={`${dim} ${filled ? "text-amber-400" : "text-gray-300 hover:text-amber-300"}`}
                            viewBox="0 0 20 20"
                            fill="currentColor"
                            aria-hidden="true"
                        >
                            <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                        </svg>
                    </button>
                );
            })}
        </div>
    );
}
