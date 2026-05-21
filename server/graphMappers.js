export function rowsToGraph(nodeRows, requirementRows) {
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

export function rowToNode(row, requires = []) {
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
