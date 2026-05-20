import React, { useEffect, useState, useTransition } from "react";
import AgentChatPanel from "./AgentChatPanel";
import AuthPanel from "./AuthPanel";
import GeneratingGraphOverlay from "./GeneratingGraphOverlay";
import GraphCanvas from "./GraphCanvas";
import GraphTopControls from "./GraphTopControls";
import {
  clearGraph,
  createNode,
  deleteNode,
  fetchCurrentUser,
  fetchGraph,
  generateGraphWithAgent,
  login,
  logout,
  requestJson,
  register,
  restoreGraphBackup,
  setNodeAcquired,
  updateNode,
} from "./graphApi";
import { fallbackLinks, fallbackNodes } from "./fallbackGraph";
import { getNextPosition } from "./graphUtils";
import { useVisibleGraph } from "./useVisibleGraph";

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
  const [isAgentGenerating, setIsAgentGenerating] = useState(false);
  const [selectedFilterLabels, setSelectedFilterLabels] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [user, setUser] = useState(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [, startTransition] = useTransition();

  useEffect(() => {
    let active = true;

    fetchCurrentUser()
      .then(async (session) => {
        if (!active) return;
        setUser(session.user);
        if (!session.user) return;
        const data = await fetchGraph();
        startTransition(() => {
          setGraph(data);
          setSelectedId((current) => (data.nodes.some((node) => node.id === current) ? current : null));
        });
      })
      .catch((apiError) => setError(apiError.message))
      .finally(() => {
        if (active) setIsAuthLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const { allLabels, nodes, owned, selectedNode, visibleLinks, visibleNodes } = useVisibleGraph({
    graph,
    selectedFilterLabels,
    selectedId,
    isIsolated,
  });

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

  async function handleAgentGenerate(message) {
    setError("");
    setIsAgentGenerating(true);
    try {
      const data = await generateGraphWithAgent(message);
      startTransition(() => {
        setGraph(data.graph);
        const newestNode = data.graph.nodes[data.graph.nodes.length - 1];
        setSelectedId(newestNode?.id ?? null);
      });
      return data;
    } finally {
      setIsAgentGenerating(false);
    }
  }

  async function handleClearGraph() {
    if (!window.confirm("Clear all graph nodes? You can restore the saved backup after this.")) return;

    setError("");
    try {
      const data = await clearGraph();
      startTransition(() => {
        setGraph(data);
        setSelectedId(null);
        setHoveredId(null);
        setIsIsolated(false);
        setSelectedFilterLabels([]);
      });
    } catch (apiError) {
      setError(apiError.message);
    }
  }

  async function handleRestoreGraph() {
    if (!window.confirm("Restore the saved initial graph backup? This replaces the current graph.")) return;

    setError("");
    try {
      const data = await restoreGraphBackup();
      startTransition(() => {
        setGraph(data);
        setSelectedId(null);
        setHoveredId(null);
        setIsIsolated(false);
        setSelectedFilterLabels([]);
      });
    } catch (apiError) {
      setError(apiError.message);
    }
  }

  async function loadUserGraph(nextUser) {
    setUser(nextUser);
    const data = await fetchGraph();
    startTransition(() => {
      setGraph(data);
      setSelectedId(null);
      setHoveredId(null);
      setIsIsolated(false);
      setSelectedFilterLabels([]);
    });
  }

  async function handleLogin(email, password) {
    const data = await login(email, password);
    await loadUserGraph(data.user);
  }

  async function handleRegister(email, password) {
    const data = await register(email, password);
    await loadUserGraph(data.user);
  }

  async function handleLogout() {
    await logout();
    setUser(null);
    setGraph({ nodes: [], links: [], persistence: "logged-out" });
    setSelectedId(null);
    setHoveredId(null);
    setIsIsolated(false);
    setSelectedFilterLabels([]);
  }

  if (isAuthLoading) {
    return (
      <main className="grid h-screen w-screen place-items-center bg-[#1f1f1f] text-sm text-[#cfcfd4]">
        Loading workspace...
      </main>
    );
  }

  if (!user) {
    return <AuthPanel onLogin={handleLogin} onRegister={handleRegister} />;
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
      <AgentChatPanel onGenerate={handleAgentGenerate} />
      {isAgentGenerating && <GeneratingGraphOverlay />}
      <div className="absolute bottom-2 right-3 z-40 rounded bg-[#292929]/95 px-2 py-1 text-xs text-[#b7b7bd]">
        {graph.links.length} backlinks&nbsp;&nbsp;{graph.nodes.length} notes&nbsp;&nbsp;0 words
      </div>
      <GraphTopControls
        user={user}
        onRefresh={() => requestJson("/api/graph").then(setGraph).catch((apiError) => setError(apiError.message))}
        onClearGraph={handleClearGraph}
        onRestoreGraph={handleRestoreGraph}
        onLogout={handleLogout}
      />
    </main>
  );
}
