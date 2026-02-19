// app/lib/koios.ts

const DEFAULT_KOIOS =
  process.env.KOIOS_BASE ?? "https://api.koios.rest/api/v1";

/**
 * Resolve Koios endpoint per network
 */
export function resolveKoios(network?: string) {
  switch (network) {
    case "preprod":
      return "https://preprod.koios.rest/api/v1";
    case "preview":
      return "https://preview.koios.rest/api/v1";
    // If you ever add "sanchonet" etc, add here.
    default:
      return DEFAULT_KOIOS; // mainnet (or overridden via env)
  }
}

/**
 * Canonical protocol distribution (major-only) based on the last N canonical blocks.
 *
 * Why this approach:
 * - Avoids epoch aggregation noise (forks/rollbacks) that can show multiple minor versions.
 * - Uses /block_info for proto_major because /blocks output can vary by instance/fields.
 */
export async function getProtocolDistribution(koiosBase: string = DEFAULT_KOIOS) {
  // Keep this modest; we’ll chunk block_info requests anyway.
  const SAMPLE_BLOCKS = 50;
  const CHUNK_SIZE = 25;

  // 1) Fetch latest canonical blocks (we only need hashes)
  // Note: Some Koios instances may have null block_height; ordering by block_time is safer.
  const blocksRes = await fetch(
    `${koiosBase}/blocks?limit=${SAMPLE_BLOCKS}&order=block_time.desc`,
    { headers: { accept: "application/json" }, next: { revalidate: 60 } }
  );

  if (!blocksRes.ok) {
    const txt = await blocksRes.text().catch(() => "");
    throw new Error(
      `Failed fetching blocks: ${blocksRes.status} ${txt.slice(0, 300)}`
    );
  }

  const blocks: any[] = await blocksRes.json();

  // Koios commonly returns `hash`, sometimes `block_hash` depending on instance/shape.
  const hashes: string[] = blocks
    .map((b) => b?.hash ?? b?.block_hash)
    .filter((h) => typeof h === "string");

  if (hashes.length === 0) {
    // Helpful for debugging if a Koios instance changes shape.
    // (Avoid logging too much in production.)
    console.log("sample /blocks row:", blocks?.[0]);
    throw new Error("No block hashes returned");
  }

  // 2) POST /block_info in chunks (avoids payload limits)
  async function fetchBlockInfoChunk(hs: string[]) {
    const r = await fetch(`${koiosBase}/block_info`, {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
      },
      body: JSON.stringify({ _block_hashes: hs }),
      next: { revalidate: 60 },
    });

    if (!r.ok) {
      const txt = await r.text().catch(() => "");
      throw new Error(
        `Failed fetching block_info: ${r.status} ${txt.slice(0, 300)}`
      );
    }

    return (await r.json()) as any[];
  }

  let infos: any[] = [];
  for (let i = 0; i < hashes.length; i += CHUNK_SIZE) {
    const chunk = hashes.slice(i, i + CHUNK_SIZE);
    const chunkInfos = await fetchBlockInfoChunk(chunk);
    infos = infos.concat(chunkInfos);
  }

  // 3) Aggregate by MAJOR only
  const counts: Record<string, number> = {};

  for (const b of infos) {
    const major = typeof b?.proto_major === "number" ? b.proto_major : null;
    if (major === null) continue;

    const key = `${major}.x`;
    counts[key] = (counts[key] ?? 0) + 1;
  }

  const total = Object.values(counts).reduce((a, v) => a + v, 0);

  if (total === 0) {
    // log one row to help diagnose unexpected Koios shape
    console.log("sample /block_info row:", infos?.[0]);
    throw new Error("No proto_major values found in block_info response");
  }

  const distribution = Object.entries(counts)
    .map(([protocol, count]) => ({
      protocol,
      pct: Number(((count / total) * 100).toFixed(2)),
    }))
    .sort((a, b) => b.pct - a.pct);

  return {
    sampleSize: total,
    distribution,
    generatedAt: new Date().toISOString(),
  };
}

