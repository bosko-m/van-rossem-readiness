import { NextResponse } from "next/server";

const KOIOS_BASE = process.env.KOIOS_BASE ?? "https://api.koios.rest/api/v1";

type TipRow = { epoch_no: number };
type EpochProtoRow = { proto_major: number; proto_minor: number; blocks: number };

export const revalidate = 60;

export async function GET() {
  const tipRes = await fetch(`${KOIOS_BASE}/tip`, {
    headers: { accept: "application/json" },
    next: { revalidate: 60 },
  });

  if (!tipRes.ok) {
    return NextResponse.json({ error: "Koios /tip failed" }, { status: 502 });
  }

  const tipJson: TipRow[] = await tipRes.json();
  const epoch = tipJson?.[0]?.epoch_no;

  if (typeof epoch !== "number") {
    return NextResponse.json({ error: "Could not read epoch from /tip" }, { status: 502 });
  }

  const protoRes = await fetch(`${KOIOS_BASE}/epoch_block_protocols?_epoch_no=${epoch}`, {
    headers: { accept: "application/json" },
    next: { revalidate: 60 },
  });

  if (!protoRes.ok) {
    return NextResponse.json({ error: "Koios /epoch_block_protocols failed" }, { status: 502 });
  }

  const rows: EpochProtoRow[] = await protoRes.json();
  const total = rows.reduce((s, r) => s + (r.blocks ?? 0), 0) || 1;

  const distribution = rows
    .map((r) => {
      const key = `${r.proto_major}.${r.proto_minor}`;
      const pct = (r.blocks / total) * 100;
      return { protocol: key, blocks: r.blocks, pct: Number(pct.toFixed(2)) };
    })
    .sort((a, b) => b.blocks - a.blocks);

  const res = NextResponse.json({
    epoch,
    totalBlocks: total,
    distribution,
    generatedAt: new Date().toISOString(),
    note: "Distribution is by blocks in the current epoch (not node binary versions).",
  });

  res.headers.set("Cache-Control", "public, s-maxage=60, stale-while-revalidate=300");
  return res;
}

