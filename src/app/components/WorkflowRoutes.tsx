/** One path per starter so focus or hover highlights the whole bundle.
 * The endpoints stay fixed as the height and phase vary by strand. */
function ribbon(amplitude: number, offset: number) {
  return Array.from({ length: 12 }, (_, index) => {
    const x = 220 + offset + index * 2;
    const height = Math.round(amplitude * (1 - index / 18));
    return [
      "M0 60",
      `C100 60 ${x - 105} ${60 - height} ${x - 60} ${60 - height}`,
      `S${x + 4} ${60 + height} ${x + 63} ${60 + height}`,
      "S340 60 440 60",
    ].join(" ");
  }).join(" ");
}

const routes = [
  ribbon(32, 2),
  ribbon(-37, -20),
  ribbon(-50, -5),
  ribbon(24, 20),
];

export function WorkflowRoutes() {
  return (
    <svg
      className="workflow-routes"
      viewBox="0 0 440 120"
      fill="none"
      aria-hidden="true"
    >
      <g
        className="workflow-paths"
        strokeLinecap="round"
      >
        {routes.map((route) => (
          <path
            key={route}
            d={route}
          />
        ))}
      </g>
    </svg>
  );
}
