/** The supervisor routes work along the hive to code, knowledge and workflow nodes. */
export function HiveField() {
  return (
    <div
      className="depth-field"
      aria-hidden="true"
    >
      <div className="depth-field__canvas hive-field">
        <svg
          width="100%"
          height="100%"
          focusable="false"
        >
          <defs>
            <pattern
              id="login-honeycomb"
              width="192"
              height="110.85"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M0 0h32l32 55.425L32 110.85H0M192 0h-32l-32 55.425 32 55.425h32M64 55.425h64"
                fill="none"
                stroke="currentColor"
              />
            </pattern>
            <g id="hive-agent-cell">
              <path
                d="M-8-14H8l8 14-8 14H-8l-8-14Z"
                fill="var(--hive-ground)"
                stroke="currentColor"
                strokeWidth="1.5"
              />
            </g>
            <g
              id="hive-delegation"
              strokeLinejoin="round"
              strokeLinecap="round"
            >
              <g
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M0 0h-64l-32-55.425h-64M0 0l32-55.425h64l32-55.425M0 0l32 55.425h64l32 55.425h64" />
                <path d="m-44-3-4 3 4 3m94-61 4 3-4 3m0 105 4 3-4 3" />
              </g>
              <g transform="translate(-160 -55.425)">
                <use href="#hive-agent-cell" />
                <path
                  d="m-6-3-3 3 3 3m12-6 3 3-3 3m-4-8-4 10"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                />
              </g>
              <g transform="translate(128 -110.85)">
                <use href="#hive-agent-cell" />
                <path
                  d="m-7-3 7-4 7 4-7 4Zm0 4 7 4 7-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                />
              </g>
              <g transform="translate(192 110.85)">
                <use href="#hive-agent-cell" />
                <path
                  d="M-6 0h5l4-5h4M-1 0l4 5h4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                />
              </g>
              <use
                href="#hive-agent-cell"
                transform="scale(1.35)"
              />
              <path
                d="m0-8 7 4v8l-7 4-7-4v-8Z"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
              />
              <circle
                r="3"
                fill="var(--hive-signal)"
              />
            </g>
          </defs>
          <rect
            className="hive-field__grid"
            width="100%"
            height="100%"
            fill="url(#login-honeycomb)"
          />
          <use
            className="hive-field__upper"
            href="#hive-delegation"
          />
          <g transform="translate(-200 -150)">
            <use
              href="#hive-delegation"
              x="100%"
              y="100%"
              opacity=".65"
            />
          </g>
        </svg>
      </div>
    </div>
  );
}
