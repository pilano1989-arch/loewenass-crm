// Optional maintenance: refresh the verified deploy-time fallback, never customer valuations.
import { createServer } from "vite";
import { mkdir, writeFile, rename } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const vite = await createServer({ appType: "custom", configFile: false, root, server: { middlewareMode: true, hmr: false } });
try {
  const { fetchFundHistory, historySources } = await vite.ssrLoadModule("/worker/fund-history-source.ts");
  const histories = {};
  for (const isin of Object.keys(historySources)) {
    const history = await fetchFundHistory(isin);
    const latest = history.points.at(-1).date;
    if (Date.now() - Date.parse(`${latest}T12:00:00Z`) > 7 * 86_400_000) throw Error(`Stale source for ${isin}: ${latest}`);
    histories[isin] = history;
    console.log(`${isin}: ${history.points.length} points, ${history.points[0].date} to ${latest}, ${history.basis}`);
  }
  await mkdir(root + "/data", { recursive: true });
  await writeFile(root + "/data/fund-history.json.tmp", JSON.stringify(histories) + "\n");
  await rename(root + "/data/fund-history.json.tmp", root + "/data/fund-history.json");
} finally {
  await vite.close();
}
