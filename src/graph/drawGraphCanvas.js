import { getClusterColor, getTypeKey, NODE_RADIUS } from "./graphCanvasUtils";

function drawTypeClusters(context, simNodes, view) {
  const groups = new Map();
  for (const node of simNodes) {
    const type = getTypeKey(node);
    const group = groups.get(type) || [];
    group.push(node);
    groups.set(type, group);
  }

  context.textAlign = "center";
  context.textBaseline = "middle";

  for (const [type, group] of groups) {
    const minX = Math.min(...group.map((node) => node.x));
    const maxX = Math.max(...group.map((node) => node.x));
    const minY = Math.min(...group.map((node) => node.y));
    const maxY = Math.max(...group.map((node) => node.y));
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const rx = Math.max(78, (maxX - minX) / 2 + 70);
    const ry = Math.max(54, (maxY - minY) / 2 + 48);
    const color = getClusterColor(type);

    context.beginPath();
    context.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    context.fillStyle = color.fill;
    context.strokeStyle = color.stroke;
    context.lineWidth = 1 / view.scale;
    context.fill();
    context.stroke();

    context.fillStyle = color.text;
    context.font = `${12 / view.scale}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    context.fillText(type, cx, cy - ry + 17 / view.scale);
  }
}

function getConnectedToHover(hoveredId, links) {
  const connectedToHover = new Set();
  if (!hoveredId) return connectedToHover;

  connectedToHover.add(hoveredId);
  for (const link of links) {
    if (link.source === hoveredId) connectedToHover.add(link.target);
    if (link.target === hoveredId) connectedToHover.add(link.source);
  }

  return connectedToHover;
}

function drawLinks(context, sim, hoveredId, connectedToHover, view) {
  context.lineCap = "round";

  for (const link of sim.links) {
    const source = sim.nodes.get(link.source);
    const target = sim.nodes.get(link.target);
    if (!source || !target) continue;

    const active = hoveredId
      ? link.source === hoveredId ||
        link.target === hoveredId ||
        (connectedToHover.has(link.source) && connectedToHover.has(link.target))
      : false;

    context.beginPath();
    context.moveTo(source.x, source.y);
    context.lineTo(target.x, target.y);
    context.strokeStyle = active ? "rgba(166,166,176,0.48)" : "rgba(104,105,112,0.30)";
    context.lineWidth = active ? 1.15 / view.scale : 0.72 / view.scale;
    context.globalAlpha = hoveredId && !active ? 0.22 : 1;
    context.stroke();
  }
}

function drawNodes(context, simNodes, selectedId, hoveredId, connectedToHover, view) {
  context.globalAlpha = 1;
  context.font = `${14 / view.scale}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  context.textAlign = "center";
  context.textBaseline = "top";

  for (const node of simNodes) {
    const isSelected = selectedId === node.id;
    const isDimmed = hoveredId && !connectedToHover.has(node.id);
    const radius = (isSelected ? 7.4 : NODE_RADIUS) / view.scale;

    context.globalAlpha = isDimmed ? 0.28 : 1;
    if (isSelected) {
      context.beginPath();
      context.arc(node.x, node.y, 19 / view.scale, 0, Math.PI * 2);
      context.fillStyle = "rgba(196,196,205,0.14)";
      context.fill();
    }

    const nodeColor =
      node.status === "owned"
        ? "#42f59b"
        : node.status === "available"
          ? "#ff9f43"
          : "#a9a9b2";
    const glowColor =
      node.status === "owned"
        ? "rgba(66,245,155,0.34)"
        : node.status === "available"
          ? "rgba(255,159,67,0.34)"
          : "rgba(196,196,205,0.14)";

    if (node.status === "owned" || node.status === "available" || isSelected) {
      context.beginPath();
      context.arc(node.x, node.y, 15 / view.scale, 0, Math.PI * 2);
      context.fillStyle = glowColor;
      context.fill();
    }

    context.beginPath();
    context.arc(node.x, node.y, radius, 0, Math.PI * 2);
    context.fillStyle = isSelected ? "#f3f3f6" : nodeColor;
    context.fill();

    context.fillStyle = isSelected ? "#eeeeef" : "#c9c9cf";
    context.fillText(node.label, node.x, node.y + 10 / view.scale);
  }
}

export function drawGraphCanvas({
  context,
  width,
  height,
  sim,
  view,
  selectedId,
  hoveredId,
  clusterByType,
}) {
  const simNodes = [...sim.nodes.values()];
  const connectedToHover = getConnectedToHover(hoveredId, sim.links);

  context.clearRect(0, 0, width, height);
  context.fillStyle = "#1f1f1f";
  context.fillRect(0, 0, width, height);
  context.save();
  context.translate(view.x, view.y);
  context.scale(view.scale, view.scale);

  if (clusterByType) {
    drawTypeClusters(context, simNodes, view);
  }

  drawLinks(context, sim, hoveredId, connectedToHover, view);
  drawNodes(context, simNodes, selectedId, hoveredId, connectedToHover, view);

  context.restore();
  context.globalAlpha = 1;
}
