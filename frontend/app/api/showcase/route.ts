import { readFile } from "fs/promises";

// Serves the report the showcase launcher keeps updating (suite results, startup timings,
// throwaway demo account). Absent when the app was started some other way.
export const dynamic = "force-dynamic";

export async function GET() {
  const file = process.env.SHOWCASE_RESULTS;
  if (!file) return Response.json({ available: false });
  // The launcher may be mid-write; try a few times before giving up.
  for (let i = 0; i < 3; i++) {
    try {
      const report = JSON.parse(await readFile(file, "utf8"));
      return Response.json({ available: true, ...report }, { headers: { "Cache-Control": "no-store" } });
    } catch {
      await new Promise((r) => setTimeout(r, 50));
    }
  }
  return Response.json({ available: false });
}
