import {
  getClusterBoundsFromGroup,
  getClusterColor,
  getClusterGroups,
  NODE_RADIUS,
} from "./graphCanvasUtils";

function getResolvedClusterColor(type, group) {
  const allNodesOwned =
    group.length > 0 && group.every((node) => node.status === "owned" || node.acquired);

  if (allNodesOwned) {
    return {
      fill: "rgba(74, 222, 128, 0.18)",
      stroke: "rgba(134, 239, 172, 0.65)",
      text: "rgba(187, 247, 208, 0.96)",
    };
  }

  return getClusterColor(type);
}

function drawTypeClusters(context, simNodes, view) {
  const groups = getClusterGroups(simNodes);

  context.textAlign = "center";
  context.textBaseline = "middle";

  for (const [type, group] of groups) {
    const { cx, cy, rx, ry } = getClusterBoundsFromGroup(type, group);
    const color = getResolvedClusterColor(type, group);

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

function drawLinkPulse(context, source, target, index, pulseTime, active, dimmed, bothAcquired, view) {
  const dx = target.x - source.x;
  const dy = target.y - source.y;
  const distance = Math.hypot(dx, dy);
  if (distance < 1) return;

  const progress = (pulseTime * (bothAcquired ? 0.00022 : 0.00034) + index * 0.19) % 1;
  const pulseLength = bothAcquired
    ? Math.min(76, Math.max(34, distance * 0.32))
    : Math.min(54, Math.max(24, distance * 0.22));
  const halfPulse = pulseLength / distance / 2;
  const startT = Math.max(0, progress - halfPulse);
  const endT = Math.min(1, progress + halfPulse);
  if (endT <= startT) return;

  const startX = source.x + dx * startT;
  const startY = source.y + dy * startT;
  const endX = source.x + dx * endT;
  const endY = source.y + dy * endT;
  const gradient = context.createLinearGradient(startX, startY, endX, endY);

  gradient.addColorStop(0, bothAcquired ? "rgba(66, 245, 155, 0)" : "rgba(125, 211, 252, 0)");
  gradient.addColorStop(
    0.5,
    bothAcquired
      ? active
        ? "rgba(210, 255, 226, 0.95)"
        : "rgba(102, 255, 166, 0.78)"
      : active
        ? "rgba(255, 255, 255, 0.82)"
        : "rgba(125, 211, 252, 0.62)",
  );
  gradient.addColorStop(1, bothAcquired ? "rgba(66, 245, 155, 0)" : "rgba(125, 211, 252, 0)");

  context.beginPath();
  context.moveTo(startX, startY);
  context.lineTo(endX, endY);
  context.strokeStyle = gradient;
  context.lineWidth = (bothAcquired ? (active ? 3.1 : 2.2) : active ? 2.6 : 1.9) / view.scale;
  context.globalAlpha = dimmed ? 0.18 : 1;
  context.stroke();
}

function drawLinks(context, sim, hoveredId, connectedToHover, view, pulseTime) {
  context.lineCap = "round";

  sim.links.forEach((link, index) => {
    const source = sim.nodes.get(link.source);
    const target = sim.nodes.get(link.target);
    if (!source || !target) return;

    const active = hoveredId
      ? link.source === hoveredId ||
        link.target === hoveredId ||
        (connectedToHover.has(link.source) && connectedToHover.has(link.target))
      : false;
    const dimmed = Boolean(hoveredId && !active);
    const bothAcquired = source.acquired && target.acquired;

    context.beginPath();
    context.moveTo(source.x, source.y);
    context.lineTo(target.x, target.y);
    context.strokeStyle = bothAcquired
      ? active
        ? "rgba(66,245,155,0.72)"
        : "rgba(66,245,155,0.42)"
      : active
        ? "rgba(166,166,176,0.48)"
        : "rgba(104,105,112,0.30)";
    context.lineWidth = bothAcquired
      ? active
        ? 1.7 / view.scale
        : 1.05 / view.scale
      : active
        ? 1.15 / view.scale
        : 0.72 / view.scale;
    context.globalAlpha = dimmed ? 0.22 : 1;
    context.stroke();

    drawLinkPulse(context, source, target, index, pulseTime, active, dimmed, bothAcquired, view);
  });

  context.globalAlpha = 1;
}

function drawNodes(context, simNodes, selectedId, hoveredId, connectedToHover, view, showNodeLabels) {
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

    if (showNodeLabels) {
      context.fillStyle = isSelected ? "#eeeeef" : "#c9c9cf";
      context.fillText(node.label, node.x, node.y + 10 / view.scale);
    }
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
  showNodeLabels = true,
  pulseTime = 0,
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

  drawLinks(context, sim, hoveredId, connectedToHover, view, pulseTime);
  drawNodes(context, simNodes, selectedId, hoveredId, connectedToHover, view, showNodeLabels);

  context.restore();
  context.globalAlpha = 1;
}
