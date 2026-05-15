import { useEffect, useMemo, useRef, useState } from "react";
import { drawGraphCanvas } from "./drawGraphCanvas";
import {
  clamp,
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
  const [zoomLabel, setZoomLabel] = useState(100);

  const nodeIds = useMemo(() => nodes.map((node) => node.id).join("|"), [nodes]);
  const linkIds = useMemo(
    () => links.map((link) => `${link.source}-${link.target}`).join("|"),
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
    simRef.current.alpha = nodes.some((node) => node.replacesId) ? Math.max(simRef.current.alpha, 0.35) : 1;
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
      });
      if (running) frame = requestAnimationFrame(tick);
    }

    frame = requestAnimationFrame(tick);
    return () => {
      running = false;
      cancelAnimationFrame(frame);
    };
  }, [selectedId, hoveredId, clusterByType]);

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
    const typeCenters = clusterByType ? getTypeCenters(simNodes, width, height) : null;

    for (const node of simNodes) {
      const typeCenter = typeCenters?.get(getTypeKey(node));
      const centerX = typeCenter?.x ?? width / 2;
      const centerY = typeCenter?.y ?? height / 2;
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
    const world = screenToWorld(point, viewRef.current);

    pointerRef.current = {
      mode: node ? "node" : "pan",
      nodeId: node?.id ?? null,
      startX: point.x,
      startY: point.y,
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
