"use client";

export function LoadingSpinner({
    size = "md",
    className = "",
    label = "Đang tải",
}: {
    size?: "sm" | "md" | "lg";
    className?: string;
    label?: string;
}) {
    const sizeClasses = {
        sm: "h-4 w-4 border-2",
        md: "h-8 w-8 border-[3px]",
        lg: "h-12 w-12 border-4",
    };

    return (
        <span className={`inline-flex items-center justify-center ${className}`} role="status">
            <span
                aria-hidden="true"
                className={`${sizeClasses[size]} animate-spin rounded-full border-gray-200 border-t-brand-400`}
            />
            <span className="sr-only">{label}</span>
        </span>
    );
}

export function PageLoading() {
    return (
        <div className="flex min-h-[60vh] items-center justify-center" role="status" aria-live="polite">
            <div className="text-center">
                <LoadingSpinner size="lg" label="Đang tải trang" />
                <p className="mt-4 text-sm text-gray-500">Đang tải...</p>
            </div>
        </div>
    );
}

export function SkeletonCard() {
    return (
        <div className="card-static p-6" aria-hidden="true">
            <div className="skeleton h-5 w-3/4 rounded-lg" />
            <div className="skeleton mt-3 h-4 w-1/2 rounded-lg" />
            <div className="skeleton mt-4 h-10 w-full rounded-lg" />
            <div className="skeleton mt-3 h-4 w-2/3 rounded-lg" />
        </div>
    );
}
