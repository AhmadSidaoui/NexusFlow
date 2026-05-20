import { useMemo } from "react";
import { getMissingRequirements, getNodeStatus } from "./graphUtils";

export function useVisibleGraph({
  graph,
  selectedId,
  isIsolated,
  selectedFilterLabels,
}) {
  const owned = useMemo(
    () => new Set(graph.nodes.filter((node) => node.acquired).map((node) => node.id)),
    [graph.nodes],
  );

  const nodes = useMemo(
    () =>
      graph.nodes.map((node) => ({
        ...node,
        status: getNodeStatus(node, owned),
        missing: getMissingRequirements(node, owned),
      })),
    [graph.nodes, owned],
  );

  const nodeById = useMemo(
    () => Object.fromEntries(nodes.map((node) => [node.id, node])),
    [nodes],
  );
  const selectedNode = selectedId == null ? null : nodeById[selectedId];

  const allLabels = useMemo(() => {
    const labels = new Set();
    for (const node of nodes) {
      for (const detail of node.details || []) {
        const label = String(detail).trim();
        if (label) labels.add(label);
      }
    }
    return [...labels].sort((a, b) => a.localeCompare(b));
  }, [nodes]);

  const isolatedIds = useMemo(() => {
    if (!isIsolated || selectedId == null) return null;

    const ids = new Set([selectedId]);
    const queue = [selectedId];
    const adjacency = new Map();

    for (const link of graph.links) {
      if (!adjacency.has(link.source)) adjacency.set(link.source, new Set());
      if (!adjacency.has(link.target)) adjacency.set(link.target, new Set());
      adjacency.get(link.source).add(link.target);
      adjacency.get(link.target).add(link.source);
    }

    while (queue.length) {
      const currentId = queue.shift();
      for (const connectedId of adjacency.get(currentId) || []) {
        if (ids.has(connectedId)) continue;
        ids.add(connectedId);
        queue.push(connectedId);
      }
    }

    return ids;
  }, [graph.links, isIsolated, selectedId]);

  const labelFilteredIds = useMemo(() => {
    if (!selectedFilterLabels.length) return null;
    const selectedLabels = new Set(selectedFilterLabels);
    return new Set(
      nodes
        .filter((node) =>
          (node.details || []).some((detail) => selectedLabels.has(String(detail).trim())),
        )
        .map((node) => node.id),
    );
  }, [nodes, selectedFilterLabels]);

  const visibleNodes = useMemo(
    () =>
      nodes.filter((node) => {
        if (isolatedIds && !isolatedIds.has(node.id)) return false;
        if (labelFilteredIds && !labelFilteredIds.has(node.id)) return false;
        return true;
      }),
    [isolatedIds, labelFilteredIds, nodes],
  );

  const visibleLinks = useMemo(() => {
    const visibleIds = new Set(visibleNodes.map((node) => node.id));
    return graph.links.filter((link) => visibleIds.has(link.source) && visibleIds.has(link.target));
  }, [graph.links, visibleNodes]);

  return {
    allLabels,
    nodes,
    owned,
    selectedNode,
    visibleLinks,
    visibleNodes,
  };
}
