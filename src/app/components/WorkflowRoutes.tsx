import { useId } from "react";

/** One branch for each workflow, echoing the route drawing on sign-in. */
export function WorkflowRoutes() {
  const gridId = useId();
  return (
    <svg
      className="workflow-routes"
      viewBox="0 0 192 120"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <pattern
          id={gridId}
          width="12"
          height="12"
          patternUnits="userSpaceOnUse"
        >
          <circle
            cx="6"
            cy="6"
            r="1.25"
            fill="var(--aptiv-raw-slate)"
          />
        </pattern>
      </defs>
      <rect
        width="192"
        height="120"
        fill={"url(#" + gridId + ")"}
      />
      <g
        className="workflow-paths"
        strokeWidth="2.5"
        strokeLinecap="round"
      >
        <path d="M18 18H65Q72 18 78 24L101 47Q106 52 114 52H151" />
        <path d="M42 42H60Q65 42 69 46L76 53Q80 57 86 57H151" />
        <path d="M18 78H60Q65 78 69 74L76 67Q80 63 86 63H151" />
        <path d="M42 102H65Q72 102 78 96L101 73Q106 68 114 68H151" />
      </g>
      <g
        className="workflow-sources"
        stroke="var(--aptiv-canvas)"
        strokeWidth="2"
      >
        <circle
          cx="18"
          cy="18"
          r="6"
        />
        <circle
          cx="42"
          cy="42"
          r="6"
        />
        <circle
          cx="18"
          cy="78"
          r="6"
        />
        <circle
          cx="42"
          cy="102"
          r="6"
        />
      </g>
      <circle
        cx="162"
        cy="60"
        r="16"
        fill="var(--aptiv-canvas)"
        stroke="var(--aptiv-text)"
        strokeWidth="2"
      />
      <circle
        cx="162"
        cy="60"
        r="7"
        fill="var(--aptiv-point-color)"
      />
    </svg>
  );
}
