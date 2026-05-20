import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import { seedNodes } from "./seedData.js";

const { Pool } = pg;

const hasDatabase = Boolean(process.env.DATABASE_URL);
const restoreBackupFile =
  process.env.GRAPH_RESTORE_BACKUP_FILE ||
  path.resolve("db-backups", "graph-backup-2026-05-20T13-03-30-766Z.json");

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
    create table if not exists users (
      id serial primary key,
      email varchar(255) not null unique,
      password_hash varchar(128) not null,
      password_salt varchar(64) not null,
      created_at timestamptz not null default now()
    );

    create table if not exists user_sessions (
      id serial primary key,
      user_id int not null references users(id) on delete cascade,
      token_hash varchar(128) not null unique,
      expires_at timestamptz not null,
      created_at timestamptz not null default now()
    );

    create table if not exists graph_nodes (
      id serial primary key,
      user_id int references users(id) on delete cascade,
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

  await pool.query("alter table graph_nodes add column if not exists user_id int references users(id) on delete cascade");
  await pool.query("create index if not exists graph_nodes_user_id_idx on graph_nodes(user_id)");
  await pool.query("create index if not exists user_sessions_token_hash_idx on user_sessions(token_hash)");
}

export async function seedIfEmpty() {
  // Graph data is now user-owned, so new users start with an empty graph unless
  // they restore a backup or generate nodes.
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


export async function getGraph(userId) {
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





export async function createNode(userId, payload) {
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
      await client.query(
        `insert into graph_requirements (node_id, requirement_id, relationship_label)
         select $1, id, $3
         from graph_nodes
         where id = $2 and user_id = $4
         on conflict do nothing`,
        [id, requirementId, String(payload.relationshipLabel || "required for"), userId],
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

function normalizeGeneratedNodes(payload) {
  const rawNodes = Array.isArray(payload?.nodes) ? payload.nodes : [];
  const nodes = [];
  const usedClientIds = new Set();

  rawNodes.slice(0, 320).forEach((rawNode, index) => {
    const label = String(rawNode?.label || "").trim().slice(0, 128);
    if (!label) return;

    const fallbackClientId = `generated-${index + 1}`;
    const requestedClientId = String(rawNode?.clientId || rawNode?.id || fallbackClientId).trim();
    const clientId = usedClientIds.has(requestedClientId) ? fallbackClientId : requestedClientId;
    usedClientIds.add(clientId);

    const details = Array.isArray(rawNode?.details)
      ? rawNode.details
          .map((detail) => String(detail || "").trim())
          .filter(Boolean)
          .slice(0, 10)
      : [];

    nodes.push({
      clientId,
      label,
      type: String(rawNode?.type || "Generated").trim().slice(0, 128) || "Generated",
      summary: String(rawNode?.summary || `Generated requirement for ${label}.`).trim().slice(0, 500),
      details,
      acquired: Boolean(rawNode?.acquired),
      requires: Array.isArray(rawNode?.requires)
        ? rawNode.requires.map((id) => String(id || "").trim()).filter(Boolean)
        : [],
    });
  });

  return nodes;
}

function getGeneratedNodePosition(index, nodes) {
  const types = [...new Set(nodes.map((node) => node.type))];
  const typeIndex = types.indexOf(nodes[index].type);
  const group = nodes.filter((node) => node.type === nodes[index].type);
  const groupIndex = group.findIndex((node) => node.clientId === nodes[index].clientId);
  const angle = (typeIndex / Math.max(1, types.length)) * Math.PI * 2 - Math.PI / 2;
  const groupAngle = (groupIndex / Math.max(1, group.length)) * Math.PI * 2;
  const centerX = 50 + Math.cos(angle) * 28;
  const centerY = 50 + Math.sin(angle) * 26;

  return {
    x: Math.round(Math.max(8, Math.min(92, centerX + Math.cos(groupAngle) * 8))),
    y: Math.round(Math.max(8, Math.min(92, centerY + Math.sin(groupAngle) * 7))),
  };
}

function buildValues(rows, toValues) {
  const values = [];
  const placeholders = rows.map((row, rowIndex) => {
    const rowValues = toValues(row, rowIndex);
    values.push(...rowValues);
    const offset = rowIndex * rowValues.length;
    return `(${rowValues.map((_, valueIndex) => `$${offset + valueIndex + 1}`).join(", ")})`;
  });

  return { values, placeholders: placeholders.join(", ") };
}

function buildGeneratedNodeValues(userId, rows) {
  const values = [];
  const placeholders = rows.map((node, rowIndex) => {
    const offset = rowIndex * 9;
    values.push(
      userId,
      node.label,
      node.type,
      node.position.x,
      node.position.y,
      "CircleDot",
      node.acquired,
      node.summary,
      JSON.stringify(node.details),
    );

    return [
      `$${offset + 1}`,
      `$${offset + 2}`,
      `$${offset + 3}`,
      `$${offset + 4}`,
      `$${offset + 5}`,
      `$${offset + 6}`,
      `$${offset + 7}`,
      `$${offset + 7}`,
      `$${offset + 8}`,
      `$${offset + 9}::jsonb`,
      "current_date",
    ].join(", ");
  });

  return {
    values,
    placeholders: placeholders.map((placeholder) => `(${placeholder})`).join(", "),
  };
}

export async function createGeneratedGraph(userId, payload) {
  if (!pool) {
    throw new Error("DATABASE_URL is required to generate graph nodes.");
  }

  const generatedNodes = normalizeGeneratedNodes(payload);
  if (!generatedNodes.length) {
    const error = new Error("The agent did not return any valid nodes.");
    error.statusCode = 422;
    throw error;
  }

  const client = await pool.connect();
  try {
    await client.query("begin");
    const idByClientId = new Map();

    const nodeRows = generatedNodes.map((node, index) => ({
      ...node,
      position: getGeneratedNodePosition(index, generatedNodes),
      sortIndex: index,
    }));
    const nodeInsert = buildGeneratedNodeValues(userId, nodeRows);
    const insertResult = await client.query(
      `insert into graph_nodes
        (user_id, label, type, x, y, icon, start_unlocked, acquired, summary, details, created_at)
       values ${nodeInsert.placeholders}
       returning id`,
      nodeInsert.values,
    );

    for (let index = 0; index < insertResult.rows.length; index += 1) {
      idByClientId.set(nodeRows[index].clientId, Number(insertResult.rows[index].id));
    }

    const requirementRows = [];
    for (const node of generatedNodes) {
      const nodeId = idByClientId.get(node.clientId);
      const requirementIds = [...new Set(node.requires)]
        .map((clientId) => idByClientId.get(clientId))
        .filter((id) => Number.isInteger(id) && id !== nodeId);

      for (const requirementId of requirementIds) {
        requirementRows.push({
          nodeId,
          requirementId,
          relationshipLabel: String(payload?.relationshipLabel || "required for"),
        });
      }
    }

    if (requirementRows.length) {
      const requirementInsert = buildValues(requirementRows, (row) => [
        row.nodeId,
        row.requirementId,
        row.relationshipLabel,
      ]);
      await client.query(
        `insert into graph_requirements (node_id, requirement_id, relationship_label)
         values ${requirementInsert.placeholders}
         on conflict do nothing`,
        requirementInsert.values,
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

export async function clearGraph(userId) {
  if (!pool) {
    throw new Error("DATABASE_URL is required to clear graph nodes.");
  }

  await pool.query("delete from graph_nodes where user_id = $1", [userId]);
  return getGraph(userId);
}

export async function restoreGraphFromBackup(userId) {
  if (!pool) {
    throw new Error("DATABASE_URL is required to restore graph nodes.");
  }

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
        [
          nodeId,
          requirementId,
          String(requirement.relationship_label || "required for"),
        ],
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

export async function updateNode(userId, id, payload) {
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
        [nodeId, requirementId, String(payload.relationshipLabel || "required for"), userId],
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
    "update graph_nodes set acquired = $1, modified_at = current_date where id = $2 and user_id = $3",
    [Boolean(acquired), nodeId, userId],
  );
  return getGraph(userId);
}

export async function deleteNode(userId, id) {
  if (!pool) {
    throw new Error("DATABASE_URL is required to delete graph nodes.");
  }

  const nodeId = Number(id);
  if (!Number.isInteger(nodeId)) {
    const error = new Error("Valid node id is required.");
    error.statusCode = 400;
    throw error;
  }

  await pool.query("delete from graph_nodes where id = $1 and user_id = $2", [nodeId, userId]);
  return getGraph(userId);
}
