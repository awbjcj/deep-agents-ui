"use client";

import { WorkflowRoutes } from "./WorkflowRoutes";
import {
  ArrowDownRight,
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
        {welcome.name !== DEFAULT_WELCOME_AGENT && (
          <div className="welcome-agent">
            <Mark
              size={16}
              strokeWidth={1.8}
              aria-hidden="true"
            />
            {welcome.name}
          </div>
        )}
        <h2
          id="welcome-title"
          className="text-balance wrap-anywhere"
        >
          {welcome.headline}
        </h2>
        <p className="text-muted-foreground mt-3 mb-0 text-balance">
          {welcome.lede}
        </p>
      </div>
      <div className="starter-grid grid gap-2 @lg/welcome:grid-cols-2 @lg/welcome:gap-3">
        {welcome.prompts.map(({ title, prompt, icon }) => {
          const Icon = ICONS[icon];
          return (
            <button
              key={title}
              type="button"
              onClick={() => onSelectPrompt(prompt)}
              className="starter-card min-h-touch pointer-press:scale-[0.98] flex min-w-0 items-center gap-3 rounded-xl px-3 py-2 text-left @lg/welcome:p-3"
            >
              <span className="starter-symbol grid size-8 shrink-0 place-items-center rounded-md @lg/welcome:size-10">
                <Icon
                  size={19}
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              </span>
              <span className="starter-label min-w-0 flex-1 text-sm leading-snug font-medium text-balance wrap-anywhere">
                {title}
              </span>
              <ArrowDownRight
                size={16}
                aria-hidden="true"
                className="starter-arrow shrink-0"
              />
            </button>
          );
        })}
      </div>
    </section>
  );
}
