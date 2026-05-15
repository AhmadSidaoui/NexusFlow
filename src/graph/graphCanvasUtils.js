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
    hash = (hash * 31 + char.charCodeAt(0)) % 360;
  }

  return {
    fill: `hsla(${hash}, 62%, 58%, 0.11)`,
    stroke: `hsla(${hash}, 72%, 70%, 0.28)`,
    text: `hsla(${hash}, 86%, 78%, 0.92)`,
  };
}

export function getTypeCenters(simNodes, width, height) {
  const types = [...new Set(simNodes.map(getTypeKey))].sort();
  const radiusX = Math.max(150, width * 0.28);
  const radiusY = Math.max(110, height * 0.24);

  return new Map(
    types.map((type, index) => {
      if (types.length === 1) {
        return [type, { x: width / 2, y: height / 2 }];
      }

      const angle = (index / types.length) * Math.PI * 2 - Math.PI / 2;
      return [
        type,
        {
          x: width / 2 + Math.cos(angle) * radiusX,
          y: height / 2 + Math.sin(angle) * radiusY,
        },
      ];
    }),
  );
}
