import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import handler from "./api/ledger.js";
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".woff2": "font/woff2",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json",
};
const port = Number(process.env.PORT) || 3000;
http
  .createServer(async (req, res) => {
    try {
      const pathname = new URL(req.url, "http://localhost").pathname;
      if (pathname === "/api/ledger") {
        let body = "";
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 16384) {
            res.writeHead(413).end();
            return;
          }
        }
        try {
          req.body = JSON.parse(body || "{}");
        } catch {
          res.writeHead(400).end();
          return;
        }
        return await handler(req, res);
      }
      const file = pathname === "/" ? "index.html" : pathname.slice(1);
      if (!/^[a-zA-Z0-9._-]+$/.test(file) || !types[path.extname(file)])
        throw Error();
      const bytes = await readFile(
        new URL("./public/" + file, import.meta.url),
      );
      res
        .writeHead(200, {
          "Content-Type": types[path.extname(file)],
          "Cache-Control": "no-cache",
        })
        .end(bytes);
    } catch {
      res.writeHead(404).end();
    }
  })
  .listen(port, "127.0.0.1", () =>
    console.log("Daftar Ghest listening on http://127.0.0.1:" + port),
  );
