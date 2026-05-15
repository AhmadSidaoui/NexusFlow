import { Plus, Pencil, Save, Trash2, X } from "lucide-react";
import { useMemo, useState } from "react";

export default function SelectedNodePanel({
  selectedNode,
  nodes,
  allLabels,
  isEditing,
  editDraft,
  onToggleEditing,
  onEditDraftChange,
  onResetDraft,
  onDeleteNode,
  onClearSelection,
  onToggleAcquired,
  onUpdateNode,
}) {
  const [newLabel, setNewLabel] = useState("");
  const draftLabels = Array.isArray(editDraft.details) ? editDraft.details : [];
  const selectedLabels = useMemo(() => new Set(draftLabels), [draftLabels]);
  const availableLabels = (allLabels || []).filter((label) => !selectedLabels.has(label));

  if (!selectedNode) return null;

  function addLabel(label) {
    const cleanLabel = String(label || "").trim();
    if (!cleanLabel || selectedLabels.has(cleanLabel)) return;
    onEditDraftChange({ details: [...draftLabels, cleanLabel] });
  }

  function removeLabel(label) {
    onEditDraftChange({
      details: draftLabels.filter((currentLabel) => currentLabel !== label),
    });
  }

  return (
    <div className="absolute bottom-10 right-4 z-30 w-80 rounded-lg border border-[#3a3a3a] bg-[#252525]/98 p-4 text-[#dcddde] shadow-2xl shadow-black/40">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-base font-medium text-[#f1f1f3]">{selectedNode.label}</div>
          <div className="mt-0.5 text-xs text-[#9b9ba1]">{selectedNode.type || "Node"}</div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onToggleEditing}
            className="grid h-7 w-7 place-items-center rounded text-[#aaaab1] hover:bg-[#333] hover:text-[#f0f0f2]"
            aria-label="Edit selected node"
          >
            <Pencil className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onDeleteNode(selectedNode.id)}
            className="grid h-7 w-7 place-items-center rounded text-[#aaaab1] hover:bg-[#3a2424] hover:text-[#ffb4b4]"
            aria-label="Delete selected node"
          >
            <Trash2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onClearSelection}
            className="grid h-7 w-7 place-items-center rounded text-[#aaaab1] hover:bg-[#333] hover:text-[#f0f0f2]"
            aria-label="Close node information"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {isEditing ? (
        <form
          className="mt-3 grid gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (!editDraft.label.trim()) return;
            onUpdateNode(selectedNode.id, editDraft);
            onToggleEditing(false);
          }}
        >
          <input
            value={editDraft.label}
            onChange={(event) => onEditDraftChange({ label: event.target.value })}
            placeholder="Node label"
            className="h-9 rounded border border-[#3b3b3b] bg-[#1d1d1d] px-3 text-sm outline-none placeholder:text-[#77777f] focus:border-[#6d6d75]"
          />
          <input
            value={editDraft.type}
            onChange={(event) => onEditDraftChange({ type: event.target.value })}
            placeholder="Type"
            className="h-9 rounded border border-[#3b3b3b] bg-[#1d1d1d] px-3 text-sm outline-none placeholder:text-[#77777f] focus:border-[#6d6d75]"
          />
          <textarea
            value={editDraft.summary}
            onChange={(event) => onEditDraftChange({ summary: event.target.value })}
            placeholder="Summary"
            rows={3}
            className="resize-none rounded border border-[#3b3b3b] bg-[#1d1d1d] px-3 py-2 text-sm outline-none placeholder:text-[#77777f] focus:border-[#6d6d75]"
          />
          <div>
            <div className="mb-2 text-xs uppercase tracking-[0.14em] text-[#98989f]">
              Labels
            </div>
            <div className="mb-2 flex min-h-10 flex-wrap gap-1.5 rounded border border-[#3b3b3b] bg-[#1d1d1d] p-2">
              {draftLabels.length ? (
                draftLabels.map((label) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => removeLabel(label)}
                    className="flex items-center gap-1 rounded bg-[#303030] px-2 py-1 text-xs text-[#d6d6dc] transition hover:bg-[#3a2424] hover:text-[#ffb4b4]"
                    title="Remove label"
                  >
                    {label}
                    <X className="h-3 w-3" />
                  </button>
                ))
              ) : (
                <span className="px-1 py-1 text-xs text-[#77777f]">No labels selected</span>
              )}
            </div>
            <select
              value=""
              onChange={(event) => addLabel(event.target.value)}
              className="mb-2 h-9 w-full rounded border border-[#3b3b3b] bg-[#1d1d1d] px-3 text-sm outline-none text-[#dcddde] focus:border-[#6d6d75]"
            >
              <option value="">Choose existing label</option>
              {availableLabels.map((label) => (
                <option key={label} value={label}>
                  {label}
                </option>
              ))}
            </select>
            <div className="flex gap-2">
              <input
                value={newLabel}
                onChange={(event) => setNewLabel(event.target.value)}
                placeholder="Add new label"
                className="h-9 min-w-0 flex-1 rounded border border-[#3b3b3b] bg-[#1d1d1d] px-3 text-sm outline-none placeholder:text-[#77777f] focus:border-[#6d6d75]"
              />
              <button
                type="button"
                onClick={() => {
                  addLabel(newLabel);
                  setNewLabel("");
                }}
                className="grid h-9 w-9 place-items-center rounded bg-[#303030] text-[#c9c9cf] transition hover:bg-[#3a3a3a] hover:text-[#f0f0f2]"
                aria-label="Add label"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div>
            <div className="mb-2 text-xs uppercase tracking-[0.14em] text-[#98989f]">
              Requirements
            </div>
            <div className="grid max-h-36 gap-1 overflow-auto pr-1">
              {nodes
                .filter((node) => node.id !== selectedNode.id)
                .map((node) => {
                  const checked = editDraft.requires.includes(node.id);

                  return (
                    <button
                      key={node.id}
                      type="button"
                      onClick={() =>
                        onEditDraftChange({
                          requires: checked
                            ? editDraft.requires.filter((requirementId) => requirementId !== node.id)
                            : [...editDraft.requires, node.id],
                        })
                      }
                      className={[
                        "flex items-center justify-between rounded px-2 py-1.5 text-left text-sm transition",
                        checked
                          ? "bg-[#263427] text-[#8df0a8]"
                          : "bg-[#1d1d1d] text-[#c9c9cf] hover:bg-[#303030]",
                      ].join(" ")}
                    >
                      <span>{node.label}</span>
                      {checked && <span>✓</span>}
                    </button>
                  );
                })}
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={!editDraft.label.trim()}
              className="flex h-9 flex-1 items-center justify-center gap-2 rounded bg-[#3b3b3b] text-sm font-medium text-[#efeff1] transition hover:bg-[#4a4a4a] disabled:cursor-not-allowed disabled:text-[#77777f]"
            >
              <Save className="h-4 w-4" />
              Save
            </button>
            <button
              type="button"
              onClick={onResetDraft}
              className="h-9 rounded bg-[#303030] px-3 text-sm text-[#c9c9cf] transition hover:bg-[#3a3a3a]"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <>
          {selectedNode.summary && (
            <p className="mt-3 text-sm leading-5 text-[#c8c8ce]">{selectedNode.summary}</p>
          )}
          {!!selectedNode.details?.length && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {selectedNode.details.slice(0, 4).map((detail) => (
                <div key={detail} className="rounded bg-[#1d1d1d] px-2 py-1.5 text-xs text-[#bdbdc4]">
                  {detail}
                </div>
              ))}
            </div>
          )}
          <button
            type="button"
            onClick={() => onToggleAcquired(selectedNode)}
            className={[
              "mt-3 h-9 w-full rounded text-sm font-medium transition",
              selectedNode.acquired
                ? "bg-[#173526] text-[#6ff5a7] hover:bg-[#204631]"
                : "bg-[#3a2d1f] text-[#ffb86b] hover:bg-[#4a3927]",
            ].join(" ")}
          >
            {selectedNode.acquired ? "Mark as not acquired" : "Mark as acquired"}
          </button>
        </>
      )}
    </div>
  );
}
