import fs from "node:fs";
import path from "node:path";
import { pool, syncGraphNodeSequence } from "./dbCore.js";
import { getGraph } from "./graphCrud.js";

const restoreBackupFile =
  process.env.GRAPH_RESTORE_BACKUP_FILE ||
  path.resolve("db-backups", "graph-backup-2026-05-20T13-03-30-766Z.json");

export async function restoreGraphFromBackup(userId) {
  if (!pool) throw new Error("DATABASE_URL is required to restore graph nodes.");

  if (!fs.existsSync(restoreBackupFile)) {
    const error = new Error(`Restore backup was not found at ${restoreBackupFile}.`);
    error.statusCode = 404;
    throw error;
  }

  const backup = JSON.parse(fs.readFileSync(restoreBackupFile, "utf8"));
  const nodeRows = Array.isArray(backup?.tables?.graph_nodes) ? backup.tables.graph_nodes : [];
  const requirementRows = Array.isArray(backup?.tables?.graph_requirements)
    ? backup.tables.graph_requirements
    : [];

  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("delete from graph_nodes where user_id = $1", [userId]);
    const idMap = new Map();

    for (const node of nodeRows) {
      const result = await client.query(
        `insert into graph_nodes
          (user_id, label, type, x, y, icon, start_unlocked, acquired, summary, details, created_at, modified_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12)
         returning id`,
        [
          userId,
          String(node.label || "Restored node"),
          String(node.type || "Custom node"),
          Number(node.x),
          Number(node.y),
          String(node.icon || "CircleDot"),
          Boolean(node.start_unlocked),
          Boolean(node.acquired),
          String(node.summary || ""),
          JSON.stringify(Array.isArray(node.details) ? node.details : []),
          node.created_at || new Date().toISOString().slice(0, 10),
          node.modified_at || null,
        ],
      );
      idMap.set(Number(node.id), Number(result.rows[0].id));
    }

    for (const requirement of requirementRows) {
      const nodeId = idMap.get(Number(requirement.node_id));
      const requirementId = idMap.get(Number(requirement.requirement_id));
      if (!nodeId || !requirementId) continue;

      await client.query(
        `insert into graph_requirements (node_id, requirement_id, relationship_label)
         values ($1, $2, $3)
         on conflict do nothing`,
        [nodeId, requirementId, String(requirement.relationship_label || "required for")],
      );
    }

    await syncGraphNodeSequence(client);
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }

  return getGraph(userId);
}
