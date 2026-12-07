import express, { type Express } from "express";
import fs from "fs";
import path from "path";

export function serveStatic(app: Express) {
  const distPath = path.resolve(__dirname, "public");
  if (!fs.existsSync(distPath)) {
    throw new Error(
      `Could not find the build directory: ${distPath}, make sure to build the client first`,
    );
  }

  // Vite writes content-hashed filenames under /assets. Because the name
  // changes whenever the bytes change, these can be cached by the browser and
  // any CDN for a year without a revalidation round-trip.
  app.use(
    "/assets",
    express.static(path.join(distPath, "assets"), {
      immutable: true,
      maxAge: "1y",
      fallthrough: true,
    }),
  );

  // Everything else (icons, manifest, sw.js) keeps a short, revalidated life so
  // a deploy is visible immediately. `index: false` lets the SPA fallback below
  // own "/" and stamp the HTML with no-cache.
  app.use(express.static(distPath, { index: false }));

  // fall through to index.html if the file doesn't exist
  app.use("/{*path}", (_req, res) => {
    // The shell must never be cached as a document: it references hashed asset
    // names that stop existing after the next deploy.
    res.setHeader("Cache-Control", "no-cache");
    res.sendFile(path.resolve(distPath, "index.html"));
  });
}
