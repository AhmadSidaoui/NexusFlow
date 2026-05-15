import { X } from "lucide-react";

export default function LabelFilterPopover({
  labels,
  selectedLabels,
  onToggleLabel,
  onClear,
  onClose,
}) {
  const selected = new Set(selectedLabels);

  return (
    <div
      data-graph-ui
      className="absolute left-14 top-[6.25rem] z-40 w-72 rounded-lg border border-[#3a3a3a] bg-[#252525]/98 p-4 text-[#dcddde] shadow-2xl shadow-black/40"
    >
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <div className="text-sm font-medium text-[#f1f1f3]">Filter labels</div>
          <div className="mt-0.5 text-xs text-[#9b9ba1]">
            {selectedLabels.length ? `${selectedLabels.length} selected` : "Showing every node"}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="grid h-7 w-7 place-items-center rounded text-[#aaaab1] hover:bg-[#333] hover:text-[#f0f0f2]"
          aria-label="Close label filter"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="grid max-h-64 gap-1 overflow-auto pr-1">
        {labels.length ? (
          labels.map((label) => {
            const active = selected.has(label);
            return (
              <button
                key={label}
                type="button"
                onClick={() => onToggleLabel(label)}
                className={[
                  "flex items-center justify-between rounded px-2 py-1.5 text-left text-sm transition",
                  active
                    ? "bg-[#3a3427] text-[#ffbd74]"
                    : "bg-[#1d1d1d] text-[#c9c9cf] hover:bg-[#303030]",
                ].join(" ")}
              >
                <span>{label}</span>
                {active && <span>✓</span>}
              </button>
            );
          })
        ) : (
          <div className="rounded bg-[#1d1d1d] px-3 py-2 text-xs text-[#9b9ba1]">
            No labels yet.
          </div>
        )}
      </div>

      {selectedLabels.length > 0 && (
        <button
          type="button"
          onClick={onClear}
          className="mt-3 h-8 w-full rounded bg-[#303030] text-sm text-[#c9c9cf] transition hover:bg-[#3a3a3a]"
        >
          Clear filters
        </button>
      )}
    </div>
  );
}
