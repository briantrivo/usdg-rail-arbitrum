import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { NETWORKS, probeAllNetworks } from "./arbRpc.mjs";
import { buildEscrowPayload } from "./invoiceEngine.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DOCS_INDEX = path.resolve(__dirname, "..", "docs", "index.html");

export function createServer() {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1");

    if (req.method === "GET" && url.pathname === "/api/live-probe") {
      try {
        const result = await probeAllNetworks();
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify(result));
      } catch (err) {
        res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ error: String(err.message || err) }));
      }
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/quote") {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      try {
        const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
        const payload = buildEscrowPayload({
          pixEndToEndId: body.pixEndToEndId || "E00000000202612070630ABC12345678",
          recipient: body.recipient || "0x3cfb0922bdbc730c3f167b9ac857b8a7652c8341",
          escrowAddress: body.escrowAddress || "0x1111111111111111111111111111111111111111",
          usdgTokenAddress: body.usdgTokenAddress || NETWORKS.arbitrumSepolia.usdgAddress,
          brlAmount: Number(body.brlAmount ?? 25000),
          brlPerUsd: Number(body.brlPerUsd ?? 5.65),
          feeBps: Number(body.feeBps ?? 25),
        });
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify(payload));
      } catch (err) {
        res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ error: String(err.message || err) }));
      }
      return;
    }

    if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
      if (fs.existsSync(DOCS_INDEX)) {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(fs.readFileSync(DOCS_INDEX, "utf8"));
        return;
      }
    }

    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Not found" }));
  });
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const port = Number(process.env.PORT || 4188);
  const server = createServer();
  server.listen(port, "127.0.0.1", () => {
    console.log(`USDGRail Studio listening at http://127.0.0.1:${port}`);
  });
}
