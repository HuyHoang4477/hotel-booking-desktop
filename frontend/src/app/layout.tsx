import type { Metadata } from "next";
import "./fonts.css";
import "./globals.css";
import { AuthProvider } from "@/lib/auth/AuthContext";
import { ConditionalLayout } from "@/components/ConditionalLayout";
import { ToastProvider } from "@/components/Toast";

export const metadata: Metadata = {
    title: {
        default: "LuxHotel — Đặt phòng khách sạn & resort cao cấp Việt Nam",
        template: "%s | LuxHotel",
    },
    description: "Tìm kiếm, so sánh và đặt phòng khách sạn, resort cao cấp tại Hạ Long, Hải Phòng, Hội An, Phú Quốc, Nha Trang, Đà Nẵng, Hà Nội, TP. Hồ Chí Minh với phòng trống theo thời gian thực và trợ lý AI.",
    keywords: [
        "LuxHotel",
        "đặt phòng khách sạn",
        "khách sạn Hạ Long",
        "khách sạn Hải Phòng",
        "khách sạn Hội An",
        "resort Phú Quốc",
        "khách sạn Nha Trang",
        "khách sạn Đà Nẵng",
        "hotel booking Vietnam",
    ],
    openGraph: {
        type: "website",
        locale: "vi_VN",
        siteName: "LuxHotel",
        title: "LuxHotel — Đặt phòng khách sạn & resort cao cấp Việt Nam",
        description: "Phòng trống theo thời gian thực, lọc đa tiêu chí thông minh và trợ lý AI đặt phòng.",
    },
    twitter: {
        card: "summary_large_image",
        title: "LuxHotel — Đặt phòng khách sạn & resort cao cấp",
        description: "Tìm kiếm và đặt phòng khách sạn nhanh chóng tại các điểm đến hàng đầu Việt Nam.",
    },
    robots: {
        index: true,
        follow: true,
    },
};

export default function RootLayout({
    children,
}: Readonly<{
    children: React.ReactNode;
}>) {
    return (
        <html lang="vi">
        <body className="flex min-h-screen flex-col antialiased">
        <AuthProvider>
            <ToastProvider>
                <ConditionalLayout>{children}</ConditionalLayout>
            </ToastProvider>
        </AuthProvider>
        </body>
        </html>
    );
}