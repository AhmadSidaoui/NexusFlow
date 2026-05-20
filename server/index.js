import "dotenv/config";
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { generateGraphPlan } from "./agent.js";
import {
  buildClearSessionCookie,
  buildSessionCookie,
  createSession,
  deleteSession,
  getUserFromRequest,
  registerUser,
  requireAuth,
  verifyUser,
} from "./auth.js";
import {
  clearGraph,
  createNode,
  createGeneratedGraph,
  deleteNode,
  getGraph,
  migrate,
  seedIfEmpty,
  setNodeAcquired,
  restoreGraphFromBackup,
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
  const isLocalDevOrigin = /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(origin || "");

  if (origin && (allowedOrigins.has(origin) || isLocalDevOrigin)) {
    response.setHeader("Access-Control-Allow-Origin", origin);
    response.setHeader("Vary", "Origin");
    response.setHeader("Access-Control-Allow-Credentials", "true");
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

app.get("/api/me", async (request, response, next) => {
  try {
    const user = await getUserFromRequest(request);
    response.json({ user: user ? { id: user.id, email: user.email } : null });
  } catch (error) {
    next(error);
  }
});

app.post("/api/auth/register", async (request, response, next) => {
  try {
    const user = await registerUser(request.body?.email, request.body?.password);
    const token = await createSession(user.id);
    response.setHeader("Set-Cookie", buildSessionCookie(token));
    response.status(201).json({ user });
  } catch (error) {
    next(error);
  }
});

app.post("/api/auth/login", async (request, response, next) => {
  try {
    const user = await verifyUser(request.body?.email, request.body?.password);
    const token = await createSession(user.id);
    response.setHeader("Set-Cookie", buildSessionCookie(token));
    response.json({ user });
  } catch (error) {
    next(error);
  }
});

app.post("/api/auth/logout", async (request, response, next) => {
  try {
    await deleteSession(request.user?.sessionToken || (await getUserFromRequest(request))?.sessionToken);
    response.setHeader("Set-Cookie", buildClearSessionCookie());
    response.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

app.use("/api/graph", requireAuth);
app.use("/api/nodes", requireAuth);
app.use("/api/agent", requireAuth);

app.get("/api/graph", async (request, response, next) => {
  try {
    response.json(await getGraph(request.user.id));
  } catch (error) {
    next(error);
  }
});

app.post("/api/nodes", async (request, response, next) => {
  try {
    response.status(201).json(await createNode(request.user.id, request.body));
  } catch (error) {
    next(error);
  }
});

app.post("/api/agent/generate-graph", async (request, response, next) => {
  try {
    const plan = await generateGraphPlan(request.body?.message);
    const graph = await createGeneratedGraph(request.user.id, plan);
    response.status(201).json({
      reply: plan.reply,
      generatedCount: plan.nodes.length,
      graph,
    });
  } catch (error) {
    next(error);
  }
});

app.delete("/api/graph", async (request, response, next) => {
  try {
    response.json(await clearGraph(request.user.id));
  } catch (error) {
    next(error);
  }
});

app.post("/api/graph/restore", async (request, response, next) => {
  try {
    response.json(await restoreGraphFromBackup(request.user.id));
  } catch (error) {
    next(error);
  }
});

app.patch("/api/nodes/:id/acquired", async (request, response, next) => {
  try {
    response.json(await setNodeAcquired(request.user.id, request.params.id, request.body?.acquired));
  } catch (error) {
    next(error);
  }
});

app.patch("/api/nodes/:id", async (request, response, next) => {
  try {
    response.json(await updateNode(request.user.id, request.params.id, request.body));
  } catch (error) {
    next(error);
  }
});

app.delete("/api/nodes/:id", async (request, response, next) => {
  try {
    response.json(await deleteNode(request.user.id, request.params.id));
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
