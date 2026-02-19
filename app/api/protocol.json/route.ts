import { NextResponse } from "next/server";
import { getProtocolDistribution, resolveKoios } from "@/app/lib/koios";

export const revalidate = 60;

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const network = searchParams.get("network") ?? "mainnet";

    const koiosBase = resolveKoios(network);
    const data = await getProtocolDistribution(koiosBase);

    const res = NextResponse.json({ network, ...data });
    res.headers.set("Cache-Control", "public, s-maxage=60, stale-while-revalidate=300");
    return res;
  } catch (e: any) {
    return NextResponse.json({ error: e?.message ?? "Failed" }, { status: 502 });
  }
}

