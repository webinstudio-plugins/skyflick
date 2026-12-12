import { createServer } from "node:http";
import process from "node:process";
import { readFile } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const moduleFile = fileURLToPath(import.meta.url);
const docs = path.join(path.dirname(moduleFile), "docs");
const mime = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".md": "text/markdown; charset=utf-8",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".txt": "text/plain; charset=utf-8",
};

export function boothServer() {
  return createServer((req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (!["GET", "HEAD"].includes(req.method)) return res.writeHead(405).end();
    let file;
    try {
      const requestPath = decodeURIComponent(req.url.split("?")[0]);
      file = path.resolve(docs, requestPath === "/" ? "index.html" : requestPath.replace(/^\/+/, ""));
    } catch {
      return res.writeHead(400).end();
    }
    if (!file.startsWith(docs + path.sep) || file.includes("\0")) return res.writeHead(403).end();
    readFile(file, (error, data) => {
      if (error) return res.writeHead(404).end("Not found");
      res.writeHead(200, { "Content-Type": mime[path.extname(file)] || "application/octet-stream" });
      res.end(data);
    });
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === moduleFile) {
  const server = boothServer();
  server.listen(Number(process.env.PORT || 3111), "127.0.0.1", () => {
    console.log("SkyFlick listening at http://127.0.0.1:" + server.address().port);
  });
}
