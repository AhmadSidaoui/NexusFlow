import { Focus, ListFilter, Plus, Tags, Undo2, X } from "lucide-react";

export default function GraphToolbar({
  isAddOpen,
  clusterByType,
  isIsolated,
  canIsolate,
  hasActiveFilters,
  isFilterOpen,
  isLogoOpen,
  onToggleAdd,
  onToggleClusterByType,
  onToggleIsolate,
  onToggleFilters,
  onToggleLogo,
  onClearSelection,
}) {
  return (
    <div className="absolute left-0 top-0 z-30 flex h-full w-11 flex-col items-center border-r border-[#343434] bg-[#202020] py-3 text-[#a7a7aa]">
      <div className="grid gap-3">
        <button
          type="button"
          onClick={onToggleLogo}
          className={[
            "grid h-7 w-7 place-items-center rounded bg-[#242424] ring-1 ring-white/5 transition hover:bg-[#303030]",
            isLogoOpen ? "bg-[#303030] ring-white/15" : "",
          ].join(" ")}
          aria-label="Enlarge project logo"
          title="Project logo"
        >
          <img
            src="/logo.png"
            alt=""
            className="h-5 w-5 rounded object-cover opacity-70 mix-blend-screen [filter:invert(1)_grayscale(1)_brightness(0.68)_contrast(1.25)]"
          />
        </button>
        <button
          type="button"
          onClick={onToggleAdd}
          className={[
            "grid h-7 w-7 place-items-center rounded transition hover:bg-[#303030] hover:text-[#e7e7ea]",
            isAddOpen ? "bg-[#303030] text-[#e7e7ea]" : "text-[#d4d4d8]",
          ].join(" ")}
          aria-label="Add node"
        >
          <Plus className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={onToggleFilters}
          className={[
            "grid h-7 w-7 place-items-center rounded transition hover:bg-[#303030] hover:text-[#e7e7ea]",
            isFilterOpen || hasActiveFilters ? "bg-[#303030] text-[#fbbf24]" : "text-[#d4d4d8]",
          ].join(" ")}
          aria-label="Filter graph by labels"
          title="Filter by labels"
        >
          <ListFilter className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={onToggleClusterByType}
          className={[
            "grid h-7 w-7 place-items-center rounded transition hover:bg-[#303030] hover:text-[#e7e7ea]",
            clusterByType ? "bg-[#303030] text-[#7dd3fc]" : "text-[#d4d4d8]",
          ].join(" ")}
          aria-label="Toggle type clusters"
          title="Cluster by node type"
        >
          <Tags className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={onToggleIsolate}
          disabled={!canIsolate}
          className={[
            "grid h-7 w-7 place-items-center rounded transition hover:bg-[#303030] hover:text-[#e7e7ea] disabled:cursor-not-allowed disabled:opacity-35",
            isIsolated ? "bg-[#303030] text-[#a7f3d0]" : "text-[#d4d4d8]",
          ].join(" ")}
          aria-label={isIsolated ? "Restore full graph" : "Isolate selected node"}
          title={isIsolated ? "Restore full graph" : "Isolate selected node (I)"}
        >
          {isIsolated ? <Undo2 className="h-5 w-5" /> : <Focus className="h-5 w-5" />}
        </button>
        <button
          type="button"
          onClick={onClearSelection}
          className="grid h-7 w-7 place-items-center rounded transition hover:bg-[#303030] hover:text-[#e7e7ea]"
          aria-label="Clear selection"
        >
          <X className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}
