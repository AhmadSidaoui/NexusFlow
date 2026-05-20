import { useEffect, useMemo, useRef, useState } from "react";
import { drawGraphCanvas } from "./drawGraphCanvas";
import {
  clamp,
  getClusterBoundsFromGroup,
  getClusterGroups,
  getPointer,
  getTypeCenters,
  getTypeKey,
  isGraphUiTarget,
  LINK_DISTANCE,
  MIN_DISTANCE,
  screenToWorld,
} from "./graphCanvasUtils";

export function useGraphCanvasController({
  nodes,
  links,
  selectedId,
  hoveredId,
  clusterByType,
  showNodeLabels,
  onHover,
  onNodeClick,
  onNodeMove,
  onClearSelection,
}) {
  const canvasRef = useRef(null);
  const shellRef = useRef(null);
  const simRef = useRef({ nodes: new Map(), links: [], alpha: 1 });
  const viewRef = useRef({ scale: 1, x: 0, y: 0 });
  const pointerRef = useRef({ mode: null });
  const clusterOffsetsRef = useRef(new Map());
  const structureRef = useRef({ nodeIds: "", linkIds: "" });
  const typeCentersCacheRef = useRef({ key: "", value: null });
  const [zoomLabel, setZoomLabel] = useState(100);

  const nodeIds = useMemo(
    () => nodes.map((node) => node.id).sort().join("|"),
    [nodes],
  );
  const linkIds = useMemo(
    () => links.map((link) => `${link.source}-${link.target}`).sort().join("|"),
    [links],
  );

  useEffect(() => {
    simRef.current.alpha = 1;
  }, [clusterByType]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const shell = shellRef.current;
    if (!canvas || !shell) return undefined;

    const resize = () => {
      const rect = shell.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      canvas.style.width = `${rect.width}px`;
      canvas.style.height = `${rect.height}px`;
      canvas.getContext("2d").setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(shell);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const shell = shellRef.current;
    if (!shell) return;

    const rect = shell.getBoundingClientRect();
    const existing = simRef.current.nodes;
    const next = new Map();
    const previousNodeIds = new Set(structureRef.current.nodeIds.split("|").filter(Boolean));
    const nextNodeIds = new Set(nodeIds.split("|").filter(Boolean));
    const addedNodeIds = [...nextNodeIds].filter((id) => !previousNodeIds.has(id));
    const removedNodeIds = [...previousNodeIds].filter((id) => !nextNodeIds.has(id));
    const structureChanged =
      structureRef.current.nodeIds !== nodeIds ||
      structureRef.current.linkIds !== linkIds;
    const isNewNodeAppend = previousNodeIds.size > 0 && addedNodeIds.length === 1 && removedNodeIds.length === 0;
    const isNodeRemoval = addedNodeIds.length === 0 && removedNodeIds.length > 0;
    const isPendingNodeConfirmation =
      nodes.some((node) => node.replacesId) &&
      addedNodeIds.length === 1 &&
      removedNodeIds.length === 1;

    nodes.forEach((node, index) => {
      const previous = existing.get(node.id) || existing.get(node.replacesId);
      const seededX = rect.width * (node.x / 100);
      const seededY = rect.height * (node.y / 100);
      const angle = index * 2.399963229728653;

      next.set(node.id, {
        ...node,
        x: previous?.x ?? seededX + Math.cos(angle) * 24,
        y: previous?.y ?? seededY + Math.sin(angle) * 24,
        vx: previous?.vx ?? 0,
        vy: previous?.vy ?? 0,
        fx: previous?.fx ?? null,
        fy: previous?.fy ?? null,
      });
    });

    simRef.current.nodes = next;
    simRef.current.links = links.filter(
      (link) => next.has(link.source) && next.has(link.target),
    );
    typeCentersCacheRef.current = { key: "", value: null };
    structureRef.current = { nodeIds, linkIds };

    if (!structureChanged) {
      return undefined;
    }

    if (isNewNodeAppend || isNodeRemoval || isPendingNodeConfirmation) {
      simRef.current.alpha = Math.max(simRef.current.alpha, 0.16);
      return undefined;
    }

    simRef.current.alpha = 1;

    const frame = requestAnimationFrame(() => {
      optimizeLayout({ resetClusterOffsets: false });
    });
    return () => cancelAnimationFrame(frame);
  }, [nodeIds, linkIds, nodes, links]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const shell = shellRef.current;
    if (!canvas || !shell) return undefined;

    const context = canvas.getContext("2d");
    let frame = 0;
    let running = true;

    function tick() {
      const rect = shell.getBoundingClientRect();
      stepSimulation(rect.width, rect.height);
      drawGraphCanvas({
        context,
        width: rect.width,
        height: rect.height,
        sim: simRef.current,
        view: viewRef.current,
        selectedId,
        hoveredId,
        clusterByType,
        showNodeLabels,
        pulseTime: performance.now(),
      });
      if (running) frame = requestAnimationFrame(tick);
    }

    frame = requestAnimationFrame(tick);
    return () => {
      running = false;
      cancelAnimationFrame(frame);
    };
  }, [selectedId, hoveredId, clusterByType, showNodeLabels]);

  useEffect(() => {
    const element = shellRef.current;
    if (!element) return undefined;

    function blockBrowserZoom(event) {
      if (event.ctrlKey || event.metaKey) event.preventDefault();
    }

    element.addEventListener("wheel", blockBrowserZoom, { passive: false });
    return () => element.removeEventListener("wheel", blockBrowserZoom);
  }, []);

  function stepSimulation(width, height) {
    const sim = simRef.current;
    const simNodes = [...sim.nodes.values()];
    const alpha = sim.alpha;

    if (alpha <= 0.015) return;

    applyNodeRepulsion(simNodes, alpha);
    applyLinkAttraction(sim, alpha);
    applyCentering(simNodes, alpha, width, height);
    sim.alpha *= 0.985;
  }

  function applyNodeRepulsion(simNodes, alpha) {
    for (let i = 0; i < simNodes.length; i += 1) {
      for (let j = i + 1; j < simNodes.length; j += 1) {
        const a = simNodes[i];
        const b = simNodes[j];
        const dx = b.x - a.x || 0.01;
        const dy = b.y - a.y || 0.01;
        const distance = Math.max(1, Math.hypot(dx, dy));
        const labelPad = Math.min(54, (String(a.label).length + String(b.label).length) * 1.7);
        const desired = MIN_DISTANCE + labelPad;
        const force = Math.min(2.8, (desired * desired) / (distance * distance)) * 0.14 * alpha;
        const fx = (dx / distance) * force;
        const fy = (dy / distance) * force;

        if (a.fx == null) {
          a.vx -= fx;
          a.vy -= fy;
        }
        if (b.fx == null) {
          b.vx += fx;
          b.vy += fy;
        }
      }
    }
  }

  function applyLinkAttraction(sim, alpha) {
    for (const link of sim.links) {
      const source = sim.nodes.get(link.source);
      const target = sim.nodes.get(link.target);
      if (!source || !target) continue;

      const dx = target.x - source.x || 0.01;
      const dy = target.y - source.y || 0.01;
      const distance = Math.max(1, Math.hypot(dx, dy));
      const force = (distance - LINK_DISTANCE) * 0.012 * alpha;
      const fx = (dx / distance) * force;
      const fy = (dy / distance) * force;

      if (source.fx == null) {
        source.vx += fx;
        source.vy += fy;
      }
      if (target.fx == null) {
        target.vx -= fx;
        target.vy -= fy;
      }
    }
  }

  function applyCentering(simNodes, alpha, width, height) {
    const typeCenters = clusterByType ? getCachedTypeCenters(simNodes, width, height) : null;

    for (const node of simNodes) {
      const typeCenter = typeCenters?.get(getTypeKey(node));
      const clusterOffset = clusterByType ? clusterOffsetsRef.current.get(getTypeKey(node)) : null;
      const centerX = (typeCenter?.x ?? width / 2) + (clusterOffset?.x || 0);
      const centerY = (typeCenter?.y ?? height / 2) + (clusterOffset?.y || 0);
      const centerPull = (clusterByType ? 0.011 : 0.004) * alpha;

      if (node.fx != null && node.fy != null) {
        node.x = node.fx;
        node.y = node.fy;
        node.vx = 0;
        node.vy = 0;
      } else {
        node.vx += (centerX - node.x) * centerPull;
        node.vy += (centerY - node.y) * centerPull;
        node.vx *= 0.82;
        node.vy *= 0.82;
        node.x += node.vx;
        node.y += node.vy;
      }
    }
  }

  function getCachedTypeCenters(simNodes, width, height) {
    const cacheKey = [
      Math.round(width),
      Math.round(height),
      structureRef.current.nodeIds,
      structureRef.current.linkIds,
    ].join("::");

    if (typeCentersCacheRef.current.key !== cacheKey) {
      typeCentersCacheRef.current = {
        key: cacheKey,
        value: getTypeCenters(simNodes, width, height, simRef.current.links),
      };
    }

    return typeCentersCacheRef.current.value;
  }

  function getClusterBounds() {
    return [...getClusterGroups([...simRef.current.nodes.values()]).entries()].map(([type, group]) =>
      getClusterBoundsFromGroup(type, group),
    );
  }

  function findClusterAt(point) {
    if (!clusterByType) return null;
    const world = screenToWorld(point, viewRef.current);
    const clusters = getClusterBounds();

    for (let index = clusters.length - 1; index >= 0; index -= 1) {
      const cluster = clusters[index];
      const nx = (world.x - cluster.cx) / cluster.rx;
      const ny = (world.y - cluster.cy) / cluster.ry;
      if (nx * nx + ny * ny <= 1) return cluster;
    }

    return null;
  }

  function findNodeAt(point) {
    const world = screenToWorld(point, viewRef.current);
    const simNodes = [...simRef.current.nodes.values()];

    for (let index = simNodes.length - 1; index >= 0; index -= 1) {
      const node = simNodes[index];
      const distance = Math.hypot(world.x - node.x, world.y - node.y);
      if (distance <= 14 / viewRef.current.scale) return node;
    }

    return null;
  }

  function handlePointerDown(event) {
    const shell = shellRef.current;
    if (!shell || isGraphUiTarget(event.target)) return;

    shell.setPointerCapture(event.pointerId);
    const point = getPointer(event, shell);
    const node = findNodeAt(point);
    const cluster = node ? null : findClusterAt(point);
    const world = screenToWorld(point, viewRef.current);

    pointerRef.current = {
      mode: node ? "node" : cluster ? "cluster" : "pan",
      nodeId: node?.id ?? null,
      clusterType: cluster?.type ?? null,
      startX: point.x,
      startY: point.y,
      startWorldX: world.x,
      startWorldY: world.y,
      viewX: viewRef.current.x,
      viewY: viewRef.current.y,
      offsetX: node ? node.x - world.x : 0,
      offsetY: node ? node.y - world.y : 0,
      moved: false,
    };

    if (node) {
      node.fx = node.x;
      node.fy = node.y;
      onHover(node.id);
      simRef.current.alpha = 0.55;
    } else if (cluster) {
      onHover(null);
      simRef.current.alpha = 0.55;
    }
  }

  function handlePointerMove(event) {
    const shell = shellRef.current;
    if (!shell) return;

    const point = getPointer(event, shell);
    const pointer = pointerRef.current;

    if (!pointer.mode) {
      const node = findNodeAt(point);
      onHover(node?.id ?? null);
      return;
    }

    const dx = point.x - pointer.startX;
    const dy = point.y - pointer.startY;
    if (Math.abs(dx) + Math.abs(dy) > 4) pointer.moved = true;

    if (pointer.mode === "pan") {
      viewRef.current = {
        ...viewRef.current,
        x: pointer.viewX + dx,
        y: pointer.viewY + dy,
      };
      return;
    }

    if (pointer.mode === "cluster") {
      const world = screenToWorld(point, viewRef.current);
      const worldDx = world.x - pointer.startWorldX;
      const worldDy = world.y - pointer.startWorldY;
      const type = pointer.clusterType;
      const previousOffset = clusterOffsetsRef.current.get(type) || { x: 0, y: 0 };
      clusterOffsetsRef.current.set(type, {
        x: previousOffset.x + worldDx,
        y: previousOffset.y + worldDy,
      });
      typeCentersCacheRef.current = { key: "", value: null };

      for (const node of simRef.current.nodes.values()) {
        if (getTypeKey(node) !== type) continue;
        node.x += worldDx;
        node.y += worldDy;
        node.vx = 0;
        node.vy = 0;
      }

      pointer.startWorldX = world.x;
      pointer.startWorldY = world.y;
      simRef.current.alpha = 0.45;
      return;
    }

    const node = simRef.current.nodes.get(pointer.nodeId);
    if (!node) return;

    const world = screenToWorld(point, viewRef.current);
    node.fx = world.x + pointer.offsetX;
    node.fy = world.y + pointer.offsetY;
    simRef.current.alpha = 0.45;
  }

  function handlePointerUp(event) {
    const pointer = pointerRef.current;
    const node = pointer.nodeId ? simRef.current.nodes.get(pointer.nodeId) : null;

    if (node) {
      node.x = node.fx ?? node.x;
      node.y = node.fy ?? node.y;
      node.fx = null;
      node.fy = null;
      if (!pointer.moved) {
        onNodeClick(node);
      } else {
        onNodeMove?.(node, { x: 0, y: 0 });
      }
    } else if (pointer.mode === "pan" && !pointer.moved) {
      onClearSelection();
    }

    pointerRef.current = { mode: null };
    event.currentTarget.releasePointerCapture?.(event.pointerId);
  }

  function handleWheel(event) {
    if (isGraphUiTarget(event.target)) return;

    event.preventDefault();
    event.stopPropagation();

    const shell = shellRef.current;
    if (!shell) return;

    const point = getPointer(event, shell);
    const before = screenToWorld(point, viewRef.current);
    const scale = clamp(
      viewRef.current.scale * (event.deltaY > 0 ? 0.92 : 1.08),
      0.35,
      3,
    );
    viewRef.current = {
      scale,
      x: point.x - before.x * scale,
      y: point.y - before.y * scale,
    };
    setZoomLabel(Math.round(scale * 100));
  }

  function zoomBy(multiplier) {
    const shell = shellRef.current;
    if (!shell) return;

    const rect = shell.getBoundingClientRect();
    const point = { x: rect.width / 2, y: rect.height / 2 };
    const before = screenToWorld(point, viewRef.current);
    const scale = clamp(viewRef.current.scale * multiplier, 0.35, 3);
    viewRef.current = {
      scale,
      x: point.x - before.x * scale,
      y: point.y - before.y * scale,
    };
    setZoomLabel(Math.round(scale * 100));
  }

  function resetView() {
    viewRef.current = { scale: 1, x: 0, y: 0 };
    setZoomLabel(100);
    simRef.current.alpha = 0.7;
  }

  function optimizeLayout({ resetClusterOffsets = false } = {}) {
    const shell = shellRef.current;
    if (!shell) return;

    const rect = shell.getBoundingClientRect();
    const sim = simRef.current;
    const simNodes = [...sim.nodes.values()];
    if (!simNodes.length) return;

    const nodeIds = new Set(simNodes.map((node) => node.id));
    const outgoing = new Map(simNodes.map((node) => [node.id, []]));
    const incoming = new Map(simNodes.map((node) => [node.id, []]));
    const undirected = new Map(simNodes.map((node) => [node.id, []]));

    for (const link of sim.links) {
      if (!nodeIds.has(link.source) || !nodeIds.has(link.target)) continue;
      outgoing.get(link.source)?.push(link.target);
      incoming.get(link.target)?.push(link.source);
      undirected.get(link.source)?.push(link.target);
      undirected.get(link.target)?.push(link.source);
    }

    const components = [];
    const visited = new Set();
    for (const node of simNodes) {
      if (visited.has(node.id)) continue;
      const component = [];
      const queue = [node.id];
      visited.add(node.id);
      while (queue.length) {
        const id = queue.shift();
        component.push(id);
        for (const nextId of undirected.get(id) || []) {
          if (visited.has(nextId)) continue;
          visited.add(nextId);
          queue.push(nextId);
        }
      }
      components.push(component);
    }

    const sortedComponents = components.sort((a, b) => b.length - a.length);
    const columns = Math.max(1, Math.ceil(Math.sqrt(sortedComponents.length)));
    const rows = Math.max(1, Math.ceil(sortedComponents.length / columns));
    const cellWidth = rect.width / columns;
    const cellHeight = rect.height / rows;

    sortedComponents.forEach((component, componentIndex) => {
      const column = componentIndex % columns;
      const row = Math.floor(componentIndex / columns);
      const left = column * cellWidth + Math.max(80, cellWidth * 0.14);
      const right = (column + 1) * cellWidth - Math.max(80, cellWidth * 0.14);
      const centerY = row * cellHeight + cellHeight / 2;
      const componentSet = new Set(component);
      const roots = component.filter(
        (id) => !(incoming.get(id) || []).some((sourceId) => componentSet.has(sourceId)),
      );
      const queue = roots.length
        ? roots.map((id) => ({ id, depth: 0 }))
        : [{ id: component[0], depth: 0 }];
      const depthById = new Map();

      while (queue.length) {
        const { id, depth } = queue.shift();
        if (depthById.has(id) && depthById.get(id) <= depth) continue;
        depthById.set(id, depth);
        const nextIds = (outgoing.get(id) || []).filter((targetId) => componentSet.has(targetId));
        const fallbackIds = nextIds.length ? nextIds : (undirected.get(id) || []).filter((nextId) => componentSet.has(nextId));
        for (const nextId of fallbackIds) queue.push({ id: nextId, depth: depth + 1 });
      }

      for (const id of component) {
        if (!depthById.has(id)) depthById.set(id, 0);
      }

      const maxDepth = Math.max(1, ...depthById.values());
      const byDepth = new Map();
      for (const id of component) {
        const depth = depthById.get(id);
        const ids = byDepth.get(depth) || [];
        ids.push(id);
        byDepth.set(depth, ids);
      }

      for (const [depth, ids] of byDepth) {
        ids
          .sort((a, b) => String(sim.nodes.get(a)?.label).localeCompare(String(sim.nodes.get(b)?.label)))
          .forEach((id, index) => {
            const node = sim.nodes.get(id);
            if (!node) return;
            const spread = Math.min(cellHeight * 0.68, Math.max(68, ids.length * 58));
            node.x = left + ((right - left) * depth) / maxDepth;
            node.y = centerY + (index - (ids.length - 1) / 2) * (spread / Math.max(1, ids.length - 1 || 1));
            node.vx = 0;
            node.vy = 0;
            node.fx = null;
            node.fy = null;
          });
      }
    });

    if (resetClusterOffsets) {
      clusterOffsetsRef.current = new Map();
      typeCentersCacheRef.current = { key: "", value: null };
    }
    sim.alpha = 1;
  }

  return {
    canvasRef,
    shellRef,
    zoomLabel,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    handleWheel,
    zoomBy,
    resetView,
  };
}
