import pg from "pg";
import { seedNodes } from "./seedData.js";

const { Pool } = pg;

const hasDatabase = Boolean(process.env.DATABASE_URL);

export const pool = hasDatabase
  ? new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl:
        process.env.PGSSL === "true" || process.env.DATABASE_URL?.includes("render.com")
          ? { rejectUnauthorized: false }
          : undefined,
    })
  : null;

async function syncGraphNodeSequence(client) {
  await client.query(`
    select setval(
      pg_get_serial_sequence('graph_nodes', 'id'),
      coalesce((select max(id) from graph_nodes), 1),
      true
    )
  `);
}

export async function migrate() {
  if (!pool) return;

  await pool.query(`
    create table if not exists graph_nodes (
      id serial primary key,
      label varchar(128) not null,
      type varchar(128) default 'Custom node',
      x int not null,
      y int not null,
      icon varchar(128) default 'CircleDot',
      start_unlocked boolean not null default false,
      acquired boolean not null default false,
      summary varchar(500) not null default '',
      details jsonb not null default '[]'::jsonb,
      created_at date not null default current_date,
      modified_at date
    );

    create table if not exists graph_requirements (
      node_id int not null references graph_nodes(id) on delete cascade,
      requirement_id int not null references graph_nodes(id) on delete cascade,
      relationship_label varchar(128) not null default 'required for',
      primary key (node_id, requirement_id)
    );
  `);
}

export async function seedIfEmpty() {
  if (!pool) return;

  const { rows } = await pool.query("select count(*)::int as count from graph_nodes");
  if (rows[0].count > 0) return;

  const client = await pool.connect();
  try {
    await client.query("begin");
    for (const node of seedNodes) {
      await client.query(
        `insert into graph_nodes
          (id, label, type, x, y, icon, start_unlocked, acquired, summary, details, created_at)
         values ($1, $2, $3, $4, $5, $6, $7, $7, $8, $9::jsonb, current_date)`,
        [
          node.id,
          node.label,
          node.type,
          node.x,
          node.y,
          node.icon,
          node.startUnlocked,
          node.summary,
          JSON.stringify(node.details),
        ],
      );
    }

    await syncGraphNodeSequence(client);

    for (const node of seedNodes) {
      for (const requirementId of node.requires) {
        await client.query(
          `insert into graph_requirements (node_id, requirement_id, relationship_label)
           values ($1, $2, $3)
           on conflict do nothing`,
          [node.id, requirementId, "required for"],
        );
      }
    }
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}


function rowsToGraph(nodeRows, requirementRows) {
  /*
    We first create a map of node ID to its requirements for efficient lookup,
    then we construct the nodes array by attaching the requirements to each node,
    and finally we create the links array based on the requirements.
  */
  const requiresByNode = new Map();
  for (const row of requirementRows) {
    const nodeId = Number(row.node_id);
    const requirements = requiresByNode.get(nodeId) || [];
    requirements.push(Number(row.requirement_id));
    requiresByNode.set(nodeId, requirements);
  }

  const nodes = nodeRows.map((row) => ({
    id: Number(row.id),
    label: row.label,
    type: row.type,
    x: Number(row.x),
    y: Number(row.y),
    icon: row.icon,
    startUnlocked: row.start_unlocked,
    acquired: row.acquired,
    summary: row.summary,
    details: Array.isArray(row.details) ? row.details : [],
    requires: requiresByNode.get(Number(row.id)) || [],
  }));

  const links = requirementRows.map((row) => ({
    source: Number(row.requirement_id),
    target: Number(row.node_id),
    label: row.relationship_label,
  }));

  return { nodes, links };
}

function rowToNode(row, requires = []) {
  return {
    id: Number(row.id),
    label: row.label,
    type: row.type,
    x: Number(row.x),
    y: Number(row.y),
    icon: row.icon,
    startUnlocked: row.start_unlocked,
    acquired: row.acquired,
    summary: row.summary,
    details: Array.isArray(row.details) ? row.details : [],
    requires,
  };
}


export async function getGraph() {
  /*
      If no database connection is available, we return the seed nodes directly from memory.
      This allows the application to function with a predefined graph structure even without a database,
      while still supporting full persistence and dynamic updates when a database is configured.
    */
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
    pool.query("select * from graph_nodes order by created_at asc"),
    pool.query("select * from graph_requirements order by node_id asc, requirement_id asc"),
  ]);

  return { ...rowsToGraph(nodesResult.rows, requirementsResult.rows), persistence: "postgres" };
}





export async function createNode(payload) {
  /*
    We perform validation on the input payload to ensure that required fields are present and correctly formatted.
    We also handle the creation of the new node and its associated requirements within a transaction 
    to maintain data integrity.
  */ 
  if (!pool) {
    throw new Error("DATABASE_URL is required to write graph nodes.");
  }

  const label = String(payload.label || "").trim();
  if (!label) {
    const error = new Error("Node label is required.");
    error.statusCode = 400;
    throw error;
  }

  const requirementIds = Array.isArray(payload.requires)
    ? payload.requires.map((id) => Number(id)).filter(Number.isInteger)
    : [];
  const x = Number.isFinite(Number(payload.x)) ? Math.round(Number(payload.x)) : 50;
  const y = Number.isFinite(Number(payload.y)) ? Math.round(Number(payload.y)) : 50;
  const details = Array.isArray(payload.details)
    ? payload.details
    : String(payload.details || "")
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);

  const client = await pool.connect();
  try {
    await client.query("begin");
    const insertResult = await client.query(
      `insert into graph_nodes
        (label, type, x, y, icon, start_unlocked, acquired, summary, details, created_at)
       values ($1, $2, $3, $4, $5, false, false, $6, $7::jsonb, current_date)
       returning *`,
      [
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
      await client.query(
        `insert into graph_requirements (node_id, requirement_id, relationship_label)
         values ($1, $2, $3)`,
        [id, requirementId, String(payload.relationshipLabel || "required for")],
      );
      links.push({
        source: requirementId,
        target: id,
        label: String(payload.relationshipLabel || "required for"),
      });
    }

    await client.query("commit");
    return {
      node: rowToNode(insertedRow, requirementIds),
      links,
      persistence: "postgres",
    };
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

export async function updateNode(id, payload) {
  if (!pool) {
    throw new Error("DATABASE_URL is required to edit graph nodes.");
  }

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

  const details = Array.isArray(payload.details)
    ? payload.details
    : String(payload.details || "")
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);
  const requirementIds = Array.isArray(payload.requires)
    ? payload.requires
        .map((requirementId) => Number(requirementId))
        .filter((requirementId) => Number.isInteger(requirementId) && requirementId !== nodeId)
    : [];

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
       where id = $5
       returning id`,
      [
        label,
        String(payload.type || "Custom node").trim(),
        String(payload.summary || `A custom graph node for ${label}.`),
        JSON.stringify(details),
        nodeId,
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
         values ($1, $2, $3)`,
        [nodeId, requirementId, String(payload.relationshipLabel || "required for")],
      );
    }

    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }

  return getGraph();
}

export async function setNodeAcquired(id, acquired) {
  if (!pool) {
    throw new Error("DATABASE_URL is required to persist acquired nodes.");
  }

  const nodeId = Number(id);
  if (!Number.isInteger(nodeId)) {
    const error = new Error("Valid node id is required.");
    error.statusCode = 400;
    throw error;
  }

  await pool.query(
    "update graph_nodes set acquired = $1, modified_at = current_date where id = $2",
    [Boolean(acquired), nodeId],
  );
  return getGraph();
}

export async function deleteNode(id) {
  if (!pool) {
    throw new Error("DATABASE_URL is required to delete graph nodes.");
  }

  const nodeId = Number(id);
  if (!Number.isInteger(nodeId)) {
    const error = new Error("Valid node id is required.");
    error.statusCode = 400;
    throw error;
  }

  await pool.query("delete from graph_nodes where id = $1", [nodeId]);
  return getGraph();
}
