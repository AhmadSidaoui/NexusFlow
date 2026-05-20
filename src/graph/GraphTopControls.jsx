export default function GraphTopControls({
  user,
  onRefresh,
  onClearGraph,
  onRestoreGraph,
  onLogout,
}) {
  return (
    <>
      <button
        type="button"
        onClick={onRefresh}
        className="absolute right-3 top-2 z-40 text-xs text-[#9a9aa0] transition hover:text-[#e7e7ea]"
      >
        refresh
      </button>
      <div className="absolute right-16 top-2 z-40 flex items-center gap-2 text-xs">
        <span className="max-w-48 truncate rounded bg-[#292929]/95 px-2 py-1 text-[#b7b7bd]">
          {user.email}
        </span>
        <button
          type="button"
          onClick={onClearGraph}
          className="rounded border border-[#553333] bg-[#2a2020]/90 px-2 py-1 text-[#ffb4b4] transition hover:border-[#8a4444] hover:text-[#ffdada]"
        >
          clear all
        </button>
        <button
          type="button"
          onClick={onRestoreGraph}
          className="rounded border border-[#3b4654] bg-[#20242a]/90 px-2 py-1 text-[#b8d7ff] transition hover:border-[#527092] hover:text-[#e0efff]"
        >
          restore backup
        </button>
        <button
          type="button"
          onClick={onLogout}
          className="rounded border border-white/10 bg-[#242424]/90 px-2 py-1 text-[#cfcfd4] transition hover:border-white/20 hover:text-white"
        >
          logout
        </button>
      </div>
    </>
  );
}
