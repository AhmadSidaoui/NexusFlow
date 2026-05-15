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
        onToggleAdd={onToggleAdd}
        onToggleClusterByType={() => setClusterByType((current) => !current)}
        onToggleIsolate={onToggleIsolate}
        onToggleFilters={() => setIsFilterOpen((current) => !current)}
        onClearSelection={onClearSelection}
      />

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
