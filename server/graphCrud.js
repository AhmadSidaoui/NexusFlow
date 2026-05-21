import { pool } from "./dbCore.js";
import { seedNodes } from "./seedData.js";
import { rowsToGraph, rowToNode } from "./graphMappers.js";

export async function getGraph(userId) {
  if (!pool) {
    return {
      nodes: seedNodes.map((node) => ({ ...node, acquired: node.startUnlocked })),
      links: seedNodes.flatMap((node) =>
        node.requires.map((requirementId) => ({
          source: requirementId,
          target: node.id,
          label: "required for",
        })),
      ),
      persistence: "memory",
    };
  }

  const [nodesResult, requirementsResult] = await Promise.all([
    pool.query("select * from graph_nodes where user_id = $1 order by created_at asc, id asc", [userId]),
    pool.query(
      `select graph_requirements.*
       from graph_requirements
       join graph_nodes node on node.id = graph_requirements.node_id
       join graph_nodes requirement on requirement.id = graph_requirements.requirement_id
       where node.user_id = $1 and requirement.user_id = $1
       order by graph_requirements.node_id asc, graph_requirements.requirement_id asc`,
      [userId],
    ),
  ]);

  return { ...rowsToGraph(nodesResult.rows, requirementsResult.rows), persistence: "postgres" };
}

function normalizeRequirementIds(payload, blockedId = null) {
  return Array.isArray(payload.requires)
    ? payload.requires
        .map((requirementId) => Number(requirementId))
        .filter((requirementId) => Number.isInteger(requirementId) && requirementId !== blockedId)
    : [];
}

function normalizeDetails(details) {
  return Array.isArray(details)
    ? details
    : String(details || "")
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);
}

export async function createNode(userId, payload) {
  if (!pool) throw new Error("DATABASE_URL is required to write graph nodes.");

  const label = String(payload.label || "").trim();
  if (!label) {
    const error = new Error("Node label is required.");
    error.statusCode = 400;
    throw error;
  }

  const requirementIds = normalizeRequirementIds(payload);
  const x = Number.isFinite(Number(payload.x)) ? Math.round(Number(payload.x)) : 50;
  const y = Number.isFinite(Number(payload.y)) ? Math.round(Number(payload.y)) : 50;
  const details = normalizeDetails(payload.details);
  const relationshipLabel = String(payload.relationshipLabel || "required for");

  const client = await pool.connect();
  try {
    await client.query("begin");
    const insertResult = await client.query(
      `insert into graph_nodes
        (user_id, label, type, x, y, icon, start_unlocked, acquired, summary, details, created_at)
       values ($1, $2, $3, $4, $5, $6, false, false, $7, $8::jsonb, current_date)
       returning *`,
      [
        userId,
        label,
        String(payload.type || "Custom node").trim(),
        x,
        y,
        String(payload.icon || "CircleDot"),
        String(payload.summary || `A custom graph node for ${label}.`),
        JSON.stringify(details),
      ],
    );
    const insertedRow = insertResult.rows[0];
    const id = Number(insertedRow.id);
    const links = [];

    for (const requirementId of requirementIds) {
      const result = await client.query(
        `insert into graph_requirements (node_id, requirement_id, relationship_label)
         select $1, id, $3
         from graph_nodes
         where id = $2 and user_id = $4
         on conflict do nothing`,
        [id, requirementId, relationshipLabel, userId],
      );
      if (result.rowCount) links.push({ source: requirementId, target: id, label: relationshipLabel });
    }

    await client.query("commit");
    return { node: rowToNode(insertedRow, requirementIds), links, persistence: "postgres" };
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

export async function updateNode(userId, id, payload) {
  if (!pool) throw new Error("DATABASE_URL is required to edit graph nodes.");

  const nodeId = Number(id);
  if (!Number.isInteger(nodeId)) {
    const error = new Error("Valid node id is required.");
    error.statusCode = 400;
    throw error;
  }

  const label = String(payload.label || "").trim();
  if (!label) {
    const error = new Error("Node label is required.");
    error.statusCode = 400;
    throw error;
  }

  const details = normalizeDetails(payload.details);
  const requirementIds = normalizeRequirementIds(payload, nodeId);
  const relationshipLabel = String(payload.relationshipLabel || "required for");

  const client = await pool.connect();
  try {
    await client.query("begin");
    const result = await client.query(
      `update graph_nodes
       set label = $1,
           type = $2,
           summary = $3,
           details = $4::jsonb,
           modified_at = current_date
       where id = $5 and user_id = $6
       returning id`,
      [
        label,
        String(payload.type || "Custom node").trim(),
        String(payload.summary || `A custom graph node for ${label}.`),
        JSON.stringify(details),
        nodeId,
        userId,
      ],
    );

    if (!result.rowCount) {
      const error = new Error("Node was not found.");
      error.statusCode = 404;
      throw error;
    }

    await client.query("delete from graph_requirements where node_id = $1", [nodeId]);

    for (const requirementId of [...new Set(requirementIds)]) {
      await client.query(
        `insert into graph_requirements (node_id, requirement_id, relationship_label)
         select $1, id, $3
         from graph_nodes
         where id = $2 and user_id = $4
         on conflict do nothing`,
        [nodeId, requirementId, relationshipLabel, userId],
      );
    }

    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }

  return getGraph(userId);
}

export async function setNodeAcquired(userId, id, acquired) {
  if (!pool) throw new Error("DATABASE_URL is required to persist acquired nodes.");

  const nodeId = Number(id);
  if (!Number.isInteger(nodeId)) {
    const error = new Error("Valid node id is required.");
    error.statusCode = 400;
    throw error;
  }

  await pool.query(
    "update graph_nodes set acquired = $1, modified_at = current_date where id = $2 and user_id = $3",
    [Boolean(acquired), nodeId, userId],
  );
  return getGraph(userId);
}

export async function deleteNode(userId, id) {
  if (!pool) throw new Error("DATABASE_URL is required to delete graph nodes.");

  const nodeId = Number(id);
  if (!Number.isInteger(nodeId)) {
    const error = new Error("Valid node id is required.");
    error.statusCode = 400;
    throw error;
  }

  await pool.query("delete from graph_nodes where id = $1 and user_id = $2", [nodeId, userId]);
  return getGraph(userId);
}

export async function clearGraph(userId) {
  if (!pool) throw new Error("DATABASE_URL is required to clear graph nodes.");

  await pool.query("delete from graph_nodes where user_id = $1", [userId]);
  return getGraph(userId);
}
