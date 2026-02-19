import { NextResponse } from "next/server";
import { getProtocolDistribution, resolveKoios } from "@/app/lib/koios";

export const revalidate = 60;

function esc(s: string) {
  return s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

export async function GET(req: Request) {
  let data: any;
try {
  const { searchParams } = new URL(req.url);
  const network = searchParams.get("network") ?? "mainnet";

  const koiosBase = resolveKoios(network);
  data = await getProtocolDistribution(koiosBase);

  // Optional: show the network in the title
  data.network = network;
} catch {
  return new NextResponse(
    `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="120">
      <text x="20" y="60" font-family="ui-sans-serif" font-size="16">Failed to load protocol data</text>
    </svg>`,
    { headers: { "Content-Type": "image/svg+xml" }, status: 502 }
  );
}


  const title = `${(data.network ?? "mainnet").toUpperCase()} • Protocol Major Version (last ${data.sampleSize} blocks)`;
  const items: Array<{ protocol: string; pct: number }> = data.distribution ?? [];

  const width = 760;
  const height = 160;
  const left = 24;
  const top = 52;
  const barW = 520;
  const lineH = 22;

  const rows = items.slice(0, 6).map((it, idx) => {
    const y = top + idx * lineH;
    const w = Math.max(2, Math.round((it.pct / 100) * barW));
    return `
      <text x="${left}" y="${y}" font-family="ui-sans-serif" font-size="14">${esc(it.protocol)}</text>
      <rect class="bar" x="${left + 90}" y="${y - 12}" width="${w}" height="10" rx="4" />
      <text x="${left + 90 + barW + 10}" y="${y}" font-family="ui-sans-serif" font-size="14">${it.pct.toFixed(2)}%</text>
    `;
  }).join("");

  const updated = new Date(data.generatedAt).toLocaleString();

  const svg = `
  <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <defs>
      <linearGradient id="barGradient" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="#5b21b6"/>
        <stop offset="50%" stop-color="#7c3aed"/>
        <stop offset="100%" stop-color="#d8b4fe"/>
      </linearGradient>
    </defs>
    <style>
      .bar { fill: url(#barGradient); }
      text { fill: #0f172a; font-family: system-ui, -apple-system, Segoe UI, Roboto, Ubuntu, Cantarell, "Noto Sans", sans-serif; }
    </style>
    <rect x="0" y="0" width="${width}" height="${height}" fill="#ffffff" rx="14"/>
    <text x="${left}" y="30" font-family="ui-sans-serif" font-size="16" font-weight="600">${esc(title)}</text>
    ${rows}
    <text x="${left}" y="${height - 18}" font-family="ui-sans-serif" font-size="12" fill="#475569">
      Updated: ${esc(updated)}
    </text>
  </svg>
  `.trim();

  return new NextResponse(svg, {
    headers: {
      "Content-Type": "image/svg+xml",
      "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
    },
  });
}

