import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
    return {
        rules: [
            {
                userAgent: "*",
                allow: ["/", "/hotels", "/search"],
                disallow: ["/admin", "/staff", "/api", "/desktop/settings", "/desktop/profile", "/desktop/bookings"],
            },
        ],
        sitemap: "/sitemap.xml",
    };
}
