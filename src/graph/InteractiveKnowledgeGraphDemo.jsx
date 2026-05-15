import React, { useEffect, useMemo, useState, useTransition } from "react";
import GraphCanvas from "./GraphCanvas";
import { createNode, deleteNode, fetchGraph, requestJson, setNodeAcquired, updateNode } from "./graphApi";
import { fallbackLinks, fallbackNodes } from "./fallbackGraph";
import { getMissingRequirements, getNextPosition, getNodeStatus } from "./graphUtils";

const emptyForm = {
  label: "",
  type: "Custom node",
  relationshipLabel: "required for",
  summary: "",
  details: [],
  requires: [],
};

export default function InteractiveKnowledgeGraphDemo() {
  const [graph, setGraph] = useState({
    nodes: fallbackNodes,
    links: fallbackLinks,
    persistence: "loading",
  });
  const [selectedId, setSelectedId] = useState(null);
  const [hoveredId, setHoveredId] = useState(null);
  const [error, setError] = useState("");
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isIsolated, setIsIsolated] = useState(false);
  const [selectedFilterLabels, setSelectedFilterLabels] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [, startTransition] = useTransition();

  useEffect(() => {
    let active = true;

    fetchGraph()
      .then((data) => {
        if (!active) return;
        startTransition(() => {
          setGraph(data);
          setSelectedId((current) => (data.nodes.some((node) => node.id === current) ? current : null));
        });
      })
      .catch((apiError) => setError(apiError.message));

    return () => {
      active = false;
    };
  }, []);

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

  const visibleLinks = useMemo(
    () => {
      const visibleIds = new Set(visibleNodes.map((node) => node.id));
      return graph.links.filter((link) => visibleIds.has(link.source) && visibleIds.has(link.target));
    },
    [graph.links, visibleNodes],
  );

  useEffect(() => {
    function handleKeyDown(event) {
      const activeElement = document.activeElement;
      const isTyping =
        activeElement?.tagName === "INPUT" ||
        activeElement?.tagName === "TEXTAREA" ||
        activeElement?.isContentEditable;

      if (event.key === "Escape") {
        setSelectedId(null);
        setHoveredId(null);
        setIsAddOpen(false);
      } else if ((event.key === "n" || event.key === "N") && !isTyping) {
        event.preventDefault();
        setIsAddOpen(true);
      } else if ((event.key === "i" || event.key === "I") && selectedNode && !isTyping) {
        event.preventDefault();
        setIsIsolated((current) => !current);
      } else if (event.key === "Enter" && selectedNode) {
        if (!isTyping) {
          event.preventDefault();
          handleToggleAcquired(selectedNode);
        }
      } else if ((event.key === "Delete" || event.key === "Backspace") && selectedId != null) {
        if (!isTyping) {
          event.preventDefault();
          handleDeleteNode(selectedId);
        }
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedId, selectedNode]);

  function handleNodeSelect(node) {
    setSelectedId(node.id);
  }

  function handleClearSelection() {
    setSelectedId(null);
    setIsIsolated(false);
  }

  function handleNodeMove() {
    // Obsidian-style graph movement is local to the live force simulation.
  }

  function updateForm(patch) {
    setForm((current) => ({ ...current, ...patch }));
  }

  function toggleRequirement(id) {
    setForm((current) => ({
      ...current,
      requires: current.requires.includes(id)
        ? current.requires.filter((requirementId) => requirementId !== id)
        : [...current.requires, id],
    }));
  }

  function toggleFilterLabel(label) {
    setSelectedFilterLabels((current) =>
      current.includes(label)
        ? current.filter((currentLabel) => currentLabel !== label)
        : [...current, label],
    );
  }

  async function handleCreateNode(event) {
    event.preventDefault();
    if (!form.label.trim()) return;

    const position = getNextPosition(graph.nodes.length);
    const details = Array.isArray(form.details)
      ? form.details
      : String(form.details || "")
          .split(",")
          .map((detail) => detail.trim())
          .filter(Boolean);
    const optimisticId = `pending-${Date.now()}`;
    const optimisticNode = {
      id: optimisticId,
      label: form.label.trim(),
      type: form.type.trim() || "Custom node",
      x: position.x,
      y: position.y,
      icon: "CircleDot",
      startUnlocked: false,
      acquired: false,
      summary: form.summary.trim() || `A custom graph node for ${form.label.trim()}.`,
      details,
      requires: form.requires,
    };
    const optimisticLinks = form.requires.map((requirementId) => ({
      source: requirementId,
      target: optimisticId,
      label: form.relationshipLabel.trim() || "required for",
    }));
    const previousGraph = graph;

    setGraph((current) => ({
      ...current,
      nodes: [...current.nodes, optimisticNode],
      links: [...current.links, ...optimisticLinks],
    }));
    setSelectedId(optimisticId);
    setForm(emptyForm);
    setIsAddOpen(false);
    setError("");

    try {
      const data = await createNode({
        label: form.label,
        type: form.type,
        summary: form.summary,
        details: form.details,
        requires: form.requires,
        relationshipLabel: form.relationshipLabel,
        x: position.x,
        y: position.y,
        icon: "CircleDot",
      });
      startTransition(() => {
        if (data.node) {
          const confirmedNode = {
            ...data.node,
            replacesId: optimisticId,
          };
          setGraph((current) => ({
            ...current,
            persistence: data.persistence || current.persistence,
            nodes: current.nodes.map((node) =>
              node.id === optimisticId ? confirmedNode : node,
            ),
            links: [
              ...current.links.filter((link) => link.target !== optimisticId),
              ...(data.links || []),
            ],
          }));
          setSelectedId(data.node.id);
        } else {
          setGraph(data);
          const created = data.nodes[data.nodes.length - 1];
          setSelectedId(created?.id ?? null);
        }
      });
    } catch (apiError) {
      setGraph(previousGraph);
      setSelectedId(null);
      setError(apiError.message);
    }
  }

  async function handleDeleteNode(id = selectedId) {
    if (id == null) return;

    const previousGraph = graph;
    setGraph((current) => ({
      ...current,
      nodes: current.nodes.filter((node) => node.id !== id),
      links: current.links.filter((link) => link.source !== id && link.target !== id),
    }));
    setSelectedId(null);
    setHoveredId(null);
    setError("");

    try {
      const data = await deleteNode(id);
      startTransition(() => setGraph(data));
    } catch (apiError) {
      setGraph(previousGraph);
      setError(apiError.message);
    }
  }

  async function handleToggleAcquired(node) {
    if (!node) return;
    const nextAcquired = !node.acquired;
    const previousGraph = graph;

    setGraph((current) => ({
      ...current,
      nodes: current.nodes.map((currentNode) =>
        currentNode.id === node.id ? { ...currentNode, acquired: nextAcquired } : currentNode,
      ),
    }));
    setError("");

    try {
      const data = await setNodeAcquired(node.id, nextAcquired);
      startTransition(() => setGraph(data));
    } catch (apiError) {
      setGraph(previousGraph);
      setError(apiError.message);
    }
  }

  async function handleUpdateNode(id, patch) {
    const details = Array.isArray(patch.details)
      ? patch.details
      : String(patch.details || "")
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean);
    const requires = Array.isArray(patch.requires) ? patch.requires : [];
    const previousGraph = graph;

    setGraph((current) => ({
      ...current,
      nodes: current.nodes.map((node) =>
        node.id === id
          ? {
              ...node,
              label: patch.label.trim(),
              type: patch.type.trim() || "Custom node",
              summary: patch.summary.trim(),
              details,
              requires,
            }
          : node,
      ),
      links: [
        ...current.links.filter((link) => link.target !== id),
        ...requires.map((requirementId) => ({
          source: requirementId,
          target: id,
          label: "required for",
        })),
      ],
    }));
    setError("");

    try {
      const data = await updateNode(id, {
        ...patch,
        details,
        requires,
      });
      startTransition(() => setGraph(data));
    } catch (apiError) {
      setGraph(previousGraph);
      setError(apiError.message);
    }
  }

  return (
    <main className="h-screen w-screen overflow-hidden bg-[#1f1f1f] text-[#dcddde]">
      {error && (
        <div className="absolute left-1/2 top-12 z-50 -translate-x-1/2 rounded bg-[#3a2424] px-3 py-2 text-xs text-[#ffd6d6] shadow-xl">
          {error}
        </div>
      )}
      <GraphCanvas
        nodes={visibleNodes}
        allNodes={nodes}
        links={visibleLinks}
        owned={owned}
        selectedId={selectedId}
        hoveredId={hoveredId}
        selectedNode={selectedNode}
        allLabels={allLabels}
        selectedFilterLabels={selectedFilterLabels}
        isIsolated={isIsolated}
        canIsolate={Boolean(selectedNode)}
        isAddOpen={isAddOpen}
        addForm={form}
        onHover={setHoveredId}
        onNodeClick={handleNodeSelect}
        onNodeMove={handleNodeMove}
        onClearSelection={handleClearSelection}
        onToggleIsolate={() => selectedNode && setIsIsolated((current) => !current)}
        onToggleAdd={() => setIsAddOpen((current) => !current)}
        onToggleFilterLabel={toggleFilterLabel}
        onClearFilterLabels={() => setSelectedFilterLabels([])}
        onFormChange={updateForm}
        onToggleRequirement={toggleRequirement}
        onCreateNode={handleCreateNode}
        onDeleteNode={handleDeleteNode}
        onToggleAcquired={handleToggleAcquired}
        onUpdateNode={handleUpdateNode}
      />
      <div className="absolute bottom-2 right-3 z-40 rounded bg-[#292929]/95 px-2 py-1 text-xs text-[#b7b7bd]">
        {graph.links.length} backlinks&nbsp;&nbsp;{graph.nodes.length} notes&nbsp;&nbsp;0 words
      </div>
      <button
        type="button"
        onClick={() => requestJson("/api/graph").then(setGraph).catch((apiError) => setError(apiError.message))}
        className="absolute right-3 top-2 z-40 text-xs text-[#9a9aa0] transition hover:text-[#e7e7ea]"
      >
        refresh
      </button>
    </main>
  );
}
