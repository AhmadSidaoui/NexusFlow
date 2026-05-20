const loadingNodes = [
  { x: 50, y: 24, delay: "0ms" },
  { x: 29, y: 39, delay: "90ms" },
  { x: 70, y: 42, delay: "180ms" },
  { x: 20, y: 62, delay: "270ms" },
  { x: 50, y: 62, delay: "360ms" },
  { x: 80, y: 65, delay: "450ms" },
  { x: 36, y: 82, delay: "540ms" },
  { x: 64, y: 84, delay: "630ms" },
];

const loadingLinks = [
  [0, 1],
  [0, 2],
  [1, 3],
  [1, 4],
  [2, 4],
  [2, 5],
  [4, 6],
  [4, 7],
];

export default function GeneratingGraphOverlay() {
  return (
    <div
      data-graph-ui
      className="pointer-events-auto absolute inset-0 z-50 grid place-items-center bg-[#1f1f1f]/68 backdrop-blur-[2px]"
    >
      <div className="relative h-72 w-96 max-w-[82vw]">
        <svg className="absolute inset-0 h-full w-full overflow-visible" viewBox="0 0 100 100">
          {loadingLinks.map(([sourceIndex, targetIndex], index) => {
            const source = loadingNodes[sourceIndex];
            const target = loadingNodes[targetIndex];
            return (
              <line
                key={`${sourceIndex}-${targetIndex}`}
                x1={source.x}
                y1={source.y}
                x2={target.x}
                y2={target.y}
                className="animate-[graphLinkDraw_1.05s_ease-in-out_infinite]"
                style={{
                  animationDelay: `${index * 70}ms`,
                  strokeDasharray: 64,
                  strokeDashoffset: 64,
                }}
                stroke="rgba(125, 211, 252, 0.55)"
                strokeWidth="0.8"
                strokeLinecap="round"
              />
            );
          })}

          {loadingNodes.map((node, index) => (
            <g
              key={`${node.x}-${node.y}`}
              className="animate-[graphNodePop_1.05s_ease-in-out_infinite]"
              style={{ animationDelay: node.delay, transformOrigin: `${node.x}% ${node.y}%` }}
            >
              <circle cx={node.x} cy={node.y} r="5.8" fill="rgba(66, 245, 155, 0.18)" />
              <circle
                cx={node.x}
                cy={node.y}
                r={index === 0 ? "3.4" : "2.8"}
                fill={index === 0 ? "#f3f3f6" : "#42f59b"}
              />
            </g>
          ))}
        </svg>

        <div className="absolute inset-x-0 bottom-0 text-center">
          <div className="inline-flex items-center rounded bg-[#252525]/95 px-3 py-1 text-xs text-[#d7d7dc] shadow-lg">
            generating and linking nodes
          </div>
        </div>
      </div>
    </div>
  );
}
