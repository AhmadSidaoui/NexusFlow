export function getMissingRequirements(node, owned) {
  return (node.requires || []).filter((id) => !owned.has(id));
}

export function getNodeStatus(node, owned) {
  if (owned.has(node.id)) return "owned";
  if (!node.requires?.length) return "available";
  return getMissingRequirements(node, owned).length === 0 ? "available" : "locked";
}

export function getNextPosition(count) {
  const radius = 28 + (count % 3) * 5;
  const angle = count * 0.92;
  return {
    x: Math.round(Math.max(12, Math.min(88, 50 + Math.cos(angle) * radius))),
    y: Math.round(Math.max(16, Math.min(84, 50 + Math.sin(angle) * radius))),
  };
}
