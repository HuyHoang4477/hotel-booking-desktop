import type { CSSProperties } from "react";

const paths = {
    assistant: "M4 4h16v13H9l-5 4V4Zm4 5h8m-8 4h5",
    home: "m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-8H9v8H4a1 1 0 0 1-1-1Z",
    search: "m21 21-5-5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z",
    hotel: "M4 21V5h16v16M2 21h20M9 21v-5h6v5M8 9h1m6 0h1M8 12h1m6 0h1",
    bookings: "M8 3v4m8-4v4M3 10h18M5 5h14a2 2 0 0 1 2 2v13H3V7a2 2 0 0 1 2-2Zm3 9h2m4 0h2m-8 4h2",
    chart: "M4 3v18h17M8 16v-4m5 4V8m5 8V5",
    room: "M4 21V3h13v18M2 21h20M13 12h.01M17 7h4v14",
    users: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.87M15 3.13a4 4 0 0 1 0 7.75M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
    payment: "M2 8h20M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm2 11h4",
    settings: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm0-6v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2",
    arrow: "M5 12h14m-5-5 5 5-5 5",
    refresh: "M20 7v5h-5M4 17v-5h5M6 6a8 8 0 0 1 14 6M4 12a8 8 0 0 0 14 6",
    print: "M6 9V3h12v6M6 17H3v-7h18v7h-3M6 14h12v7H6Z",
    logout: "M9 3H3v18h6m5-14 5 5-5 5m-7-5h14",
    check: "m5 12 4 4L19 6",
    back: "m14 5-7 7 7 7",
    menu: "M4 7h16M4 12h16M4 17h16",
} as const;

export type DesktopIconName = keyof typeof paths;

export function DesktopIcon({
    name,
    size = 20,
    style,
}: {
    name: DesktopIconName;
    size?: number;
    style?: CSSProperties;
}) {
    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.65"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            style={style}
        >
            <path d={paths[name]} />
        </svg>
    );
}
