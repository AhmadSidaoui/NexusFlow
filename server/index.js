import "dotenv/config";
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  createNode,
  deleteNode,
  getGraph,
  migrate,
  seedIfEmpty,
  setNodeAcquired,
  updateNode,
} from "./db.js";

const app = express();
const port = Number(process.env.PORT || 5174);
const host = process.env.HOST || "127.0.0.1";
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distPath = path.resolve(__dirname, "../dist");

app.use((request, response, next) => {
  const allowedOrigins = new Set([
    "http://127.0.0.1:5173",
    "http://localhost:5173",
    process.env.CLIENT_ORIGIN,
  ].filter(Boolean));
  const origin = request.headers.origin;

  if (origin && allowedOrigins.has(origin)) {
    response.setHeader("Access-Control-Allow-Origin", origin);
    response.setHeader("Vary", "Origin");
  }

  response.setHeader("Access-Control-Allow-Methods", "GET,POST,PATCH,DELETE,OPTIONS");
  response.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (request.method === "OPTIONS") {
    response.sendStatus(204);
    return;
  }

  next();
});

app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (_request, response) => {
  response.json({
    ok: true,
    persistence: process.env.DATABASE_URL ? "postgres" : "memory-readonly",
  });
});

app.get("/api/graph", async (_request, response, next) => {
  try {
    response.json(await getGraph());
  } catch (error) {
    next(error);
  }
});

app.post("/api/nodes", async (request, response, next) => {
  try {
    response.status(201).json(await createNode(request.body));
  } catch (error) {
    next(error);
  }
});

app.patch("/api/nodes/:id/acquired", async (request, response, next) => {
  try {
    response.json(await setNodeAcquired(request.params.id, request.body?.acquired));
  } catch (error) {
    next(error);
  }
});

app.patch("/api/nodes/:id", async (request, response, next) => {
  try {
    response.json(await updateNode(request.params.id, request.body));
  } catch (error) {
    next(error);
  }
});

app.delete("/api/nodes/:id", async (request, response, next) => {
  try {
    response.json(await deleteNode(request.params.id));
  } catch (error) {
    next(error);
  }
});

if (process.env.NODE_ENV === "production") {
  app.use(express.static(distPath));

  app.get("*", (_request, response) => {
    response.sendFile(path.join(distPath, "index.html"));
  });
}

app.use((error, _request, response, _next) => {
  const status = error.statusCode || 500;
  response.status(status).json({
    error: error.message || "Unexpected server error.",
  });
});

async function start() {
  await migrate();
  await seedIfEmpty();

  app.listen(port, host, () => {
    console.log(`API listening on http://${host}:${port}`);
    if (!process.env.DATABASE_URL) {
      console.log("DATABASE_URL is missing; API reads seed data but write endpoints require Postgres.");
    }
  });
}

start().catch((error) => {
  console.error(error);
  process.exit(1);
});
