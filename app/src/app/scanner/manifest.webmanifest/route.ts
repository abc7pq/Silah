export function GET() {
  return Response.json(
    {
      name: "ماسح صِلة",
      short_name: "ماسح صِلة",
      start_url: "/scanner",
      scope: "/scanner",
      display: "standalone",
      dir: "rtl",
      lang: "ar",
      background_color: "#FFFFFF",
      theme_color: "#0E3B43",
      icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
    },
    { headers: { "content-type": "application/manifest+json" } },
  );
}
