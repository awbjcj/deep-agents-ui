import artwork from "./agent-tool-loop.webp";

type Point = [number, number];
type Station = [number, number, "knowledge" | "code" | "tool" | "build"];

interface RouteMap {
  width: number;
  height: number;
  origin: Point;
  minY?: number;
  trunks: string[];
  branches: string[];
  returns: string[];
  stations: Station[];
  ports: Point[];
}

// Coordinates are shared between the routes and their junctions. Only the
// routes stretch to the page edges; the station artwork keeps its proportions.
const desktop: RouteMap = {
  width: 1440,
  height: 900,
  origin: [570, 352],
  trunks: [
    "M570 352H512Q502 352 494 344L350 200Q342 192 330 192H218Q206 192 198 184L122 108Q114 100 102 100H0",
    "M570 352V298Q570 286 578 278L674 182Q682 174 694 174H924Q936 174 944 166L1022 88Q1030 80 1042 80H1440",
    "M570 352V446Q570 458 562 466L372 656Q364 664 352 664H164Q152 664 144 672L64 752Q56 760 44 760H0",
    "M570 352H652Q664 352 672 360L818 506Q826 514 826 526V686Q826 698 838 698H1090Q1102 698 1110 706L1208 804Q1216 812 1228 812H1440",
  ],
  branches: [
    "M330 192V134Q330 122 322 114L286 78Q278 70 278 58V0",
    "M218 192H170Q158 192 150 200L104 246Q96 254 84 254H0",
    "M722 174V112Q722 100 730 92L786 36Q794 28 794 16V0",
    "M1094 80V114Q1094 126 1102 134L1184 216Q1192 224 1204 224H1440",
    "M480 548H430Q418 548 410 556L364 602Q356 610 344 610H90Q78 610 70 618L42 646Q34 654 22 654H0",
    "M298 664V734Q298 746 290 754L244 800Q236 808 224 808H142",
    "M352 664H414Q426 664 434 672L504 742Q512 750 512 762V900",
    "M826 590H900Q912 590 920 582L1074 428Q1082 420 1094 420H1440",
    "M950 698V766Q950 778 942 786L882 846Q874 854 874 866V900",
    "M1284 812V778Q1284 766 1292 758L1364 686Q1372 678 1384 678H1440",
  ],
  returns: [
    "M86 100V130Q86 140 96 140H116Q128 140 136 148L172 184Q180 192 192 192H212",
    "M924 174H942Q954 174 962 182L978 198Q986 206 998 206H1096Q1108 206 1116 198L1132 182Q1134 180 1134 174V166",
    "M142 808V830Q142 840 152 840H242Q254 840 262 832L308 786Q316 778 316 766V730Q316 720 306 720H298",
    "M1248 812V840Q1248 850 1238 850H1194Q1182 850 1174 842L1104 772Q1098 766 1086 766H1064Q1054 766 1054 756V698",
  ],
  stations: [
    [330, 192, "knowledge"],
    [848, 174, "code"],
    [298, 664, "tool"],
    [1330, 812, "build"],
  ],
  ports: [
    [86, 100],
    [722, 112],
    [1094, 80],
    [142, 808],
    [512, 800],
    [950, 698],
    [1284, 812],
  ],
};

const compact: RouteMap = {
  width: 400,
  height: 840,
  minY: 94,
  origin: [94, 94],
  trunks: [
    "M94 94H68Q60 94 54 88L24 58Q18 52 10 52H0",
    "M94 94H174Q182 94 188 88L198 78Q204 72 212 72H248Q256 72 262 66L370 -42",
    "M94 94H152Q160 94 166 100L190 124Q196 130 204 130H334Q342 130 348 124L400 72",
    "M94 94V144Q94 152 88 158L24 222Q18 228 18 236V580Q18 588 24 594L116 686Q122 692 122 700V840",
    "M94 94V120Q94 128 100 134L358 392Q364 398 364 406V674Q364 682 358 688L290 756Q284 762 276 762H238Q230 762 224 768L152 840",
  ],
  branches: [
    "M284 44H296Q304 44 310 38L390 -42",
    "M276 130V146Q276 154 282 160L328 206Q334 212 342 212H400",
    "M18 370V394Q18 402 12 408L0 420",
    "M122 728H72Q64 728 58 734L0 792",
    "M364 510H380Q388 510 394 504L400 498",
    "M310 736V780Q310 788 316 794L362 840",
    "M122 774H150Q158 774 164 768L188 744Q194 738 202 738H232",
  ],
  returns: [
    "M226 72V80Q226 88 218 88H210Q202 88 196 94L190 100Q184 106 176 106H138Q126 106 126 94",
    "M232 738V748Q232 756 224 756H204Q196 756 190 762L174 778Q168 784 160 784H132Q122 784 122 774",
  ],
  stations: [
    [172, 94, "knowledge"],
    [276, 130, "code"],
    [122, 774, "tool"],
  ],
  ports: [
    [18, 370],
    [364, 510],
    [232, 738],
    [310, 736],
  ],
};

// These crops retain the original ImageGen line icons without repeating its hub.
const glyphs = {
  knowledge: "408 40 124 112",
  code: "407 387 126 83",
  tool: "987 40 102 110",
  build: "989 374 112 112",
};

function RouteDrawing({
  map,
  className,
}: {
  map: RouteMap;
  className: string;
}) {
  const x = (value: number) => `${(100 * value) / map.width}%`;
  const minY = map.minY ?? 0;
  const height = map.height - minY;
  const y = (value: number) => `${(100 * (value - minY)) / height}%`;

  return (
    <svg
      className={className}
      y={minY ? "5rem" : 0}
      width="100%"
      height={minY ? "calc(100% - 5rem)" : "100%"}
      overflow="visible"
    >
      <svg
        width="100%"
        height="100%"
        overflow="visible"
        viewBox={`0 ${minY} ${map.width} ${height}`}
        preserveAspectRatio="none"
      >
        {(
          [
            ["branches", map.branches],
            ["trunks", map.trunks],
            ["returns", map.returns],
          ] as const
        ).map(([name, paths]) => (
          <g
            key={name}
            className={`agent-loop__${name}`}
          >
            {paths.map((d) => (
              <path
                key={d}
                d={d}
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </g>
        ))}
      </svg>
      {map.ports.map(([cx, cy]) => (
        <circle
          key={cx + "," + cy}
          className="agent-loop__port"
          cx={x(cx)}
          cy={y(cy)}
          r="3"
        />
      ))}
      {map.stations.map(([cx, cy, kind]) => (
        <svg
          key={kind}
          x={x(cx)}
          y={y(cy)}
          width="1"
          height="1"
          overflow="visible"
        >
          <rect
            className="agent-loop__station"
            x="-14"
            y="-14"
            width="28"
            height="28"
            rx="6"
          />
          <svg
            x="-8"
            y="-8"
            width="16"
            height="16"
            viewBox={glyphs[kind]}
          >
            <use href="#agent-loop-ink" />
          </svg>
        </svg>
      ))}
      <svg
        className="agent-loop__origin"
        x={x(map.origin[0])}
        y={y(map.origin[1])}
        width="1"
        height="1"
        overflow="visible"
      >
        <circle
          className="agent-loop__hub"
          r="12"
        />
        <circle
          fill="var(--aptiv-orange)"
          r="5.5"
        />
      </svg>
    </svg>
  );
}

/** A single supervisor branches into specialists and their tool-return routes. */
export function AgentLoop() {
  return (
    <svg
      className="agent-loop"
      role="img"
      focusable="false"
      aria-label="The supervisor delegates to specialist agents, which call tools and receive their results."
    >
      <defs>
        <marker
          id="agent-loop-arrow"
          viewBox="0 0 8 8"
          refX="7"
          refY="4"
          markerWidth="6"
          markerHeight="6"
          orient="auto"
        >
          <path
            d="M1 1l6 3-6 3"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
          />
        </marker>
        <image
          id="agent-loop-ink"
          href={artwork.src}
          width={artwork.width}
          height={artwork.height}
        />
      </defs>
      <RouteDrawing
        map={desktop}
        className="agent-loop__desktop"
      />
      <RouteDrawing
        map={compact}
        className="agent-loop__compact"
      />
    </svg>
  );
}
