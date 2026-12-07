import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
    const base = process.env.APP_ORIGIN?.replace(/\/$/, "") || "http://localhost:3000";
    const now = new Date();
    return [
        { url: `${base}/`, lastModified: now, changeFrequency: "daily", priority: 1 },
        { url: `${base}/hotels`, lastModified: now, changeFrequency: "daily", priority: 0.9 },
        { url: `${base}/search`, lastModified: now, changeFrequency: "daily", priority: 0.8 },
    ];
}
