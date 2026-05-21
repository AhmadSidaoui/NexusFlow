import { pool } from "./dbCore.js";
import { getGraph } from "./graphCrud.js";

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
      ? rawNode.details.map((detail) => String(detail || "").trim()).filter(Boolean).slice(0, 10)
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

    return `($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4}, $${offset + 5}, $${offset + 6}, $${offset + 7}, $${offset + 7}, $${offset + 8}, $${offset + 9}::jsonb, current_date)`;
  });

  return { values, placeholders: placeholders.join(", ") };
}

export async function createGeneratedGraph(userId, payload) {
  if (!pool) throw new Error("DATABASE_URL is required to generate graph nodes.");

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
