export const NODE_RADIUS = 6;
export const LINK_DISTANCE = 150;
export const MIN_DISTANCE = 34;

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function screenToWorld(point, view) {
  return {
    x: (point.x - view.x) / view.scale,
    y: (point.y - view.y) / view.scale,
  };
}

export function getPointer(event, element) {
  const rect = element.getBoundingClientRect();
  return {
    x: event.clientX - rect.left,
    y: event.clientY - rect.top,
  };
}

export function isGraphUiTarget(target) {
  return Boolean(
    target.closest(
      "button,input,textarea,select,label,form,[data-graph-ui]",
    ),
  );
}

export function getTypeKey(node) {
  return String(node.type || "Node").trim() || "Node";
}

export function getClusterColor(type) {
  let hash = 0;
  for (const char of type) {
    hash = (hash * 31 + char.charCodeAt(0)) % 997;
  }

  const nonGreenHues = [222, 252, 282, 312, 342, 18, 36, 205, 232, 268];
  const hue = nonGreenHues[hash % nonGreenHues.length];

  return {
    fill: `hsla(${hue}, 62%, 58%, 0.11)`,
    stroke: `hsla(${hue}, 72%, 70%, 0.28)`,
    text: `hsla(${hue}, 86%, 78%, 0.92)`,
  };
}

export function getClusterGroups(simNodes) {
  const groups = new Map();
  for (const node of simNodes) {
    const type = getTypeKey(node);
    const group = groups.get(type) || [];
    group.push(node);
    groups.set(type, group);
  }

  return groups;
}

export function getClusterBoundsFromGroup(type, group) {
  const minX = Math.min(...group.map((node) => node.x));
  const maxX = Math.max(...group.map((node) => node.x));
  const minY = Math.min(...group.map((node) => node.y));
  const maxY = Math.max(...group.map((node) => node.y));

  return {
    type,
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
    rx: Math.max(78, (maxX - minX) / 2 + 70),
    ry: Math.max(54, (maxY - minY) / 2 + 48),
  };
}

export function getTypeCenters(simNodes, width, height, links = []) {
  const types = [...new Set(simNodes.map(getTypeKey))].sort();
  const marginX = Math.max(120, width * 0.1);
  const marginY = Math.max(90, height * 0.12);
  const clusterSizes = new Map(
    [...getClusterGroups(simNodes).entries()].map(([type, group]) => {
      const bounds = getClusterBoundsFromGroup(type, group);
      return [type, { rx: bounds.rx, ry: bounds.ry }];
    }),
  );

  if (types.length === 1) {
    return new Map([[types[0], { x: width / 2, y: height / 2 }]]);
  }

  const nodeTypeById = new Map(simNodes.map((node) => [node.id, getTypeKey(node)]));
  const edgeWeights = new Map();
  const outgoing = new Map(types.map((type) => [type, new Set()]));
  const incomingCount = new Map(types.map((type) => [type, 0]));

  for (const link of links) {
    const sourceType = nodeTypeById.get(link.source);
    const targetType = nodeTypeById.get(link.target);
    if (!sourceType || !targetType || sourceType === targetType) continue;

    const key = sourceType < targetType ? `${sourceType}||${targetType}` : `${targetType}||${sourceType}`;
    edgeWeights.set(key, (edgeWeights.get(key) || 0) + 1);

    if (!outgoing.get(sourceType)?.has(targetType)) {
      outgoing.get(sourceType)?.add(targetType);
      incomingCount.set(targetType, (incomingCount.get(targetType) || 0) + 1);
    }
  }

  const depthByType = new Map(types.map((type) => [type, 0]));
  const queue = types.filter((type) => (incomingCount.get(type) || 0) === 0);
  const depthQueue = queue.length ? queue : [types[0]];
  const seen = new Set(depthQueue);

  while (depthQueue.length) {
    const type = depthQueue.shift();
    const depth = depthByType.get(type) || 0;
    for (const nextType of outgoing.get(type) || []) {
      depthByType.set(nextType, Math.max(depthByType.get(nextType) || 0, depth + 1));
      if (!seen.has(nextType)) {
        seen.add(nextType);
        depthQueue.push(nextType);
      }
    }
  }

  const maxDepth = Math.max(1, ...depthByType.values());
  const positions = new Map(
    types.map((type, index) => {
      const depth = depthByType.get(type) || 0;
      const sameDepthTypes = types.filter((currentType) => (depthByType.get(currentType) || 0) === depth);
      const depthIndex = sameDepthTypes.indexOf(type);
      const yOffset = (depthIndex - (sameDepthTypes.length - 1) / 2) * Math.min(120, (height - marginY * 2) / Math.max(1, sameDepthTypes.length));

      return [
        type,
        {
          x: marginX + ((width - marginX * 2) * depth) / maxDepth,
          y: height / 2 + yOffset + Math.sin(index * 1.7) * 20,
        },
      ];
    }),
  );

  const weightedEdges = [...edgeWeights.entries()].map(([key, weight]) => {
    const [a, b] = key.split("||");
    return { a, b, weight };
  });

  for (let iteration = 0; iteration < 180; iteration += 1) {
    for (let i = 0; i < types.length; i += 1) {
      for (let j = i + 1; j < types.length; j += 1) {
        const a = positions.get(types[i]);
        const b = positions.get(types[j]);
        const dx = b.x - a.x || 0.01;
        const dy = b.y - a.y || 0.01;
        const distance = Math.max(1, Math.hypot(dx, dy));
        const aSize = clusterSizes.get(types[i]) || { rx: 78, ry: 54 };
        const bSize = clusterSizes.get(types[j]) || { rx: 78, ry: 54 };
        const requiredX = aSize.rx + bSize.rx + 34;
        const requiredY = aSize.ry + bSize.ry + 26;
        const normalized = Math.hypot(dx / requiredX, dy / requiredY);
        const overlapForce = normalized < 1 ? (1 - normalized) * 22 : 0;
        const distanceForce = Math.min(6, 9000 / (distance * distance));
        const force = overlapForce + distanceForce;
        const fx = (dx / distance) * force;
        const fy = (dy / distance) * force;
        a.x -= fx;
        a.y -= fy;
        b.x += fx;
        b.y += fy;
      }
    }

    for (const edge of weightedEdges) {
      const a = positions.get(edge.a);
      const b = positions.get(edge.b);
      const dx = b.x - a.x || 0.01;
      const dy = b.y - a.y || 0.01;
      const distance = Math.max(1, Math.hypot(dx, dy));
      const desired = Math.max(155, Math.min(270, 245 - edge.weight * 16));
      const force = (distance - desired) * 0.015;
      const fx = (dx / distance) * force;
      const fy = (dy / distance) * force;
      a.x += fx;
      a.y += fy;
      b.x -= fx;
      b.y -= fy;
    }

    for (const type of types) {
      const position = positions.get(type);
      const depth = depthByType.get(type) || 0;
      const targetX = marginX + ((width - marginX * 2) * depth) / maxDepth;
      position.x += (targetX - position.x) * 0.025;
      position.y += (height / 2 - position.y) * 0.004;
      position.x = clamp(position.x, marginX, width - marginX);
      position.y = clamp(position.y, marginY, height - marginY);
    }
  }

  return positions;
}
