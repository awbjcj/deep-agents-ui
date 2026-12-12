"use client";

import React from "react";
import {
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  CalendarPlus,
  ScrollText,
  ClipboardCheck,
  CodeXml,
  Download,
  FileSearch,
  FileText,
  GitCompare,
  Gauge,
  Hammer,
  History,
  Inbox,
  LayoutTemplate,
  Library,
  ListChecks,
  ListTree,
  Mail,
  MessagesSquare,
  Network,
  NotebookText,
  Reply,
  Search,
  Send,
  SlidersHorizontal,
  TestTubeDiagonal,
  Ticket,
  Waypoints,
  type LucideIcon,
} from "lucide-react";
import {
  agentWelcome,
  DEFAULT_WELCOME_AGENT,
  type WelcomeIcon,
} from "@/lib/agent-welcome";
import { useAuth } from "@/providers/AuthProvider";

const ICONS: Record<WelcomeIcon, LucideIcon> = {
  agents: Waypoints,
  checklist: ClipboardCheck,
  ticket: Ticket,
  search: Search,
  history: History,
  grade: Gauge,
  chat: MessagesSquare,
  decision: ListChecks,
  send: Send,
  card: LayoutTemplate,
  mail: Mail,
  reply: Reply,
  inbox: Inbox,
  calendar: CalendarDays,
  schedule: CalendarPlus,
  file: FileSearch,
  download: Download,
  library: Library,
  pattern: Network,
  wiki: BookOpen,
  requirement: FileText,
  testRun: TestTubeDiagonal,
  page: NotebookText,
  pageTree: ListTree,
  build: Hammer,
  parameters: SlidersHorizontal,
  code: CodeXml,
  compare: GitCompare,
  report: ScrollText,
};

/** One branch for each workflow, echoing the route drawing on sign-in. */
function WorkflowRoutes() {
  return (
    <svg
      className="workflow-routes"
      viewBox="0 0 192 120"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <pattern
          id="route-grid"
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
        fill="url(#route-grid)"
      />
      <g
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      >
        <path d="M18 18H61Q66 18 70 22L104 56Q108 60 114 60H162" />
        <path d="M42 42H56Q62 42 66 46L76 56Q80 60 86 60H162" />
        <path d="M18 78H68Q74 78 78 74L88 64Q92 60 98 60H162" />
        <path d="M54 102H73Q78 102 82 98L116 64Q120 60 126 60H162" />
      </g>
      <g
        fill="var(--aptiv-canvas)"
        stroke="currentColor"
        strokeWidth="1.5"
      >
        <circle
          cx="18"
          cy="18"
          r="3.5"
        />
        <circle
          cx="42"
          cy="42"
          r="3.5"
        />
        <circle
          cx="18"
          cy="78"
          r="3.5"
        />
        <circle
          cx="54"
          cy="102"
          r="3.5"
        />
        <circle
          cx="162"
          cy="60"
          r="12"
        />
      </g>
      <circle
        cx="162"
        cy="60"
        r="5"
        fill="var(--aptiv-point-color)"
      />
    </svg>
  );
}

/**
 * First view of a new conversation, specific to the selected agent: states
 * what it can do and offers editable starter prompts. Choosing one fills the
 * composer; it never sends on its own.
 */
export function WelcomeState({
  graphId,
  onSelectPrompt,
}: {
  graphId?: string | null;
  onSelectPrompt: (prompt: string) => void;
}) {
  const { user } = useAuth();
  const welcome = agentWelcome(graphId, user);
  const Mark = ICONS[welcome.icon];
  return (
    <section
      aria-labelledby="welcome-title"
      data-agent={welcome.name}
      className="welcome-state @container/welcome mx-auto w-full text-left"
    >
      <div className="welcome-intro">
        <WorkflowRoutes />
        <div className="welcome-agent">
          <Mark
            size={18}
            strokeWidth={1.75}
            aria-hidden="true"
          />
          {welcome.name === DEFAULT_WELCOME_AGENT
            ? "New conversation"
            : welcome.name}
        </div>
        <h2
          id="welcome-title"
          className="text-balance wrap-anywhere"
        >
          {welcome.headline}
        </h2>
        <p className="text-secondary mt-2 mb-0 text-pretty">{welcome.lede}</p>
      </div>
      <div className="starter-grid grid auto-rows-fr gap-2 @lg/welcome:grid-cols-2 @lg/welcome:gap-3">
        {welcome.prompts.map(({ title, prompt, icon }) => {
          const Icon = ICONS[icon];
          return (
            <button
              key={title}
              type="button"
              onClick={() => onSelectPrompt(prompt)}
              className="starter-card min-h-touch flex min-w-0 items-center gap-3 rounded-lg px-3 py-2 text-left @lg/welcome:px-4 @lg/welcome:py-3"
            >
              <Icon
                className="text-aptiv-action shrink-0"
                size={20}
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1 text-sm leading-snug font-medium text-pretty wrap-anywhere">
                {title}
              </span>
              <ArrowUpRight
                size={16}
                aria-hidden="true"
                className="starter-arrow text-muted-foreground shrink-0"
              />
            </button>
          );
        })}
      </div>
    </section>
  );
}
