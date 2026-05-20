import { useEffect, useState } from "react";
import AddNodePopover from "./AddNodePopover";
import GraphToolbar from "./GraphToolbar";
import LabelFilterPopover from "./LabelFilterPopover";
import SelectedNodePanel from "./SelectedNodePanel";
import { useGraphCanvasController } from "./useGraphCanvasController";
import ZoomControls from "./ZoomControls";

function createEmptyDraft() {
  return {
    label: "",
    type: "",
    summary: "",
    details: [],
    requires: [],
  };
}

export default function GraphCanvas({
  nodes,
  allNodes,
  links,
  selectedId,
  hoveredId,
  selectedNode,
  allLabels,
  selectedFilterLabels,
  isIsolated,
  canIsolate,
  isAddOpen,
  addForm,
  onHover,
  onNodeClick,
  onNodeMove,
  onClearSelection,
  onToggleIsolate,
  onToggleAdd,
  onToggleFilterLabel,
  onClearFilterLabels,
  onFormChange,
  onToggleRequirement,
  onCreateNode,
  onDeleteNode,
  onToggleAcquired,
  onUpdateNode,
}) {
  const [clusterByType, setClusterByType] = useState(false);
  const [showNodeLabels, setShowNodeLabels] = useState(true);
  const [isLogoOpen, setIsLogoOpen] = useState(false);
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editDraft, setEditDraft] = useState(createEmptyDraft);
  const requirementNodes = allNodes || nodes;
  const controller = useGraphCanvasController({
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
  });

  function resetEditDraft() {
    setIsEditing(false);
    setEditDraft({
      label: selectedNode?.label || "",
      type: selectedNode?.type || "",
      summary: selectedNode?.summary || "",
      details: selectedNode?.details || [],
      requires: selectedNode?.requires || [],
    });
  }

  useEffect(resetEditDraft, [selectedNode?.id]);

  useEffect(() => {
    function handleKeyDown(event) {
      const activeElement = document.activeElement;
      const isTyping =
        activeElement?.tagName === "INPUT" ||
        activeElement?.tagName === "TEXTAREA" ||
        activeElement?.tagName === "SELECT" ||
        activeElement?.isContentEditable;

      if ((event.key === "h" || event.key === "H") && !isTyping) {
        event.preventDefault();
        setShowNodeLabels((current) => !current);
      } else if (event.key === "Escape") {
        setIsLogoOpen(false);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  return (
    <div
      ref={controller.shellRef}
      className="relative h-full min-h-[710px] touch-none overflow-hidden bg-[#1f1f1f]"
      onPointerDown={controller.handlePointerDown}
      onPointerMove={controller.handlePointerMove}
      onPointerUp={controller.handlePointerUp}
      onPointerCancel={controller.handlePointerUp}
      onWheel={controller.handleWheel}
    >
      <canvas ref={controller.canvasRef} className="absolute inset-0" />

      <GraphToolbar
        isAddOpen={isAddOpen}
        clusterByType={clusterByType}
        isIsolated={isIsolated}
        canIsolate={canIsolate}
        hasActiveFilters={Boolean(selectedFilterLabels?.length)}
        isFilterOpen={isFilterOpen}
        isLogoOpen={isLogoOpen}
        onToggleAdd={onToggleAdd}
        onToggleClusterByType={() => setClusterByType((current) => !current)}
        onToggleIsolate={onToggleIsolate}
        onToggleFilters={() => setIsFilterOpen((current) => !current)}
        onToggleLogo={() => setIsLogoOpen((current) => !current)}
        onClearSelection={onClearSelection}
      />

      {isLogoOpen && (
        <button
          type="button"
          data-graph-ui
          onClick={() => setIsLogoOpen(false)}
          className="absolute inset-0 z-50 grid place-items-center bg-black/45 backdrop-blur-sm"
          aria-label="Close logo preview"
        >
          <span className="grid h-48 w-48 place-items-center rounded-2xl border border-white/10 bg-[#202020]/95 shadow-2xl shadow-black/60">
            <img
              src="/logo.png"
              alt="Project logo"
              className="h-36 w-36 rounded-xl object-cover opacity-80 mix-blend-screen [filter:invert(1)_grayscale(1)_brightness(0.72)_contrast(1.28)]"
            />
          </span>
        </button>
      )}

      {isFilterOpen && (
        <LabelFilterPopover
          labels={allLabels || []}
          selectedLabels={selectedFilterLabels || []}
          onToggleLabel={onToggleFilterLabel}
          onClear={onClearFilterLabels}
          onClose={() => setIsFilterOpen(false)}
        />
      )}

      {isAddOpen && (
        <AddNodePopover
          form={addForm}
          requirementNodes={requirementNodes}
          allLabels={allLabels || []}
          onFormChange={onFormChange}
          onToggleRequirement={onToggleRequirement}
          onSubmit={onCreateNode}
          onClose={onToggleAdd}
        />
      )}

      <div className="absolute left-11 right-0 top-0 z-20 flex h-10 items-center justify-center border-b border-[#282828] bg-[#1f1f1f]/95 text-sm text-[#d9d9dd]">
        {clusterByType ? "Graph view - clustered by type" : "Graph view"}
      </div>

      <ZoomControls
        zoomLabel={controller.zoomLabel}
        onZoomIn={() => controller.zoomBy(1.16)}
        onZoomOut={() => controller.zoomBy(0.86)}
        onResetView={controller.resetView}
      />

      <SelectedNodePanel
        selectedNode={selectedNode}
        nodes={nodes}
        allLabels={allLabels || []}
        isEditing={isEditing}
        editDraft={editDraft}
        onToggleEditing={(next) =>
          typeof next === "boolean" ? setIsEditing(next) : setIsEditing((current) => !current)
        }
        onEditDraftChange={(patch) => setEditDraft((current) => ({ ...current, ...patch }))}
        onResetDraft={resetEditDraft}
        onDeleteNode={onDeleteNode}
        onClearSelection={onClearSelection}
        onToggleAcquired={onToggleAcquired}
        onUpdateNode={onUpdateNode}
      />
    </div>
  );
}
