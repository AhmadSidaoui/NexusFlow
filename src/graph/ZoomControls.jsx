import { Maximize2, Minus, Plus } from "lucide-react";

export default function ZoomControls({ zoomLabel, onZoomIn, onZoomOut, onResetView }) {
  return (
    <>
      <div className="absolute right-4 top-16 z-20 grid gap-3 text-[#aaaab1]">
        <button
          type="button"
          onClick={onZoomIn}
          className="grid h-7 w-7 place-items-center rounded transition hover:bg-[#303030] hover:text-[#f0f0f2]"
          aria-label="Zoom in"
        >
          <Plus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onZoomOut}
          className="grid h-7 w-7 place-items-center rounded transition hover:bg-[#303030] hover:text-[#f0f0f2]"
          aria-label="Zoom out"
        >
          <Minus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onResetView}
          className="grid h-7 w-7 place-items-center rounded transition hover:bg-[#303030] hover:text-[#f0f0f2]"
          aria-label="Reset graph view"
        >
          <Maximize2 className="h-4 w-4" />
        </button>
      </div>

      <div className="absolute bottom-3 right-4 z-20 rounded bg-[#292929]/90 px-2 py-1 text-xs text-[#b7b7bd]">
        {zoomLabel}% zoom
      </div>
    </>
  );
}
