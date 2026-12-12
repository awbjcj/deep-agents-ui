"use client";

import React from "react";
import {
  ArrowRight,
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
import { agentWelcome, type WelcomeIcon } from "@/lib/agent-welcome";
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
      className="welcome-state @container/welcome mx-auto flex w-full flex-col items-center text-center"
    >
      <span
        className="welcome-mark inline-flex [@media(max-height:480px)]:hidden"
        aria-hidden="true"
      >
        <Mark
          size={22}
          strokeWidth={1.75}
        />
      </span>
      <h2
        id="welcome-title"
        className="mt-3 text-2xl leading-tight font-semibold text-balance wrap-anywhere @lg/welcome:mt-4 @lg/welcome:text-3xl [@media(max-height:480px)]:mt-0 [@media(max-height:480px)]:text-xl"
      >
        {welcome.headline}
      </h2>
      <p className="text-muted-foreground mt-2 mb-0 max-w-136 text-sm leading-relaxed font-normal text-balance">
        {welcome.lede}
      </p>

      <div className="mt-5 grid w-full auto-rows-fr gap-2 text-left @lg/welcome:mt-7 @lg/welcome:grid-cols-2 @lg/welcome:gap-3">
        {welcome.prompts.map(({ title, prompt, icon }) => {
          const Icon = ICONS[icon];
          return (
            <button
              key={title}
              type="button"
              onClick={() => onSelectPrompt(prompt)}
              className="starter-card group/starter bg-card border-border focus-visible:ring-ring min-h-touch flex min-w-0 items-center gap-3 rounded-lg border px-3 py-2 text-left focus-visible:ring-2 focus-visible:outline-none @lg/welcome:px-4 @lg/welcome:py-3"
            >
              <span
                className="flex size-6 shrink-0 items-center justify-center text-(--color-primary)"
                aria-hidden="true"
              >
                <Icon size={18} />
              </span>
              <span className="text-foreground min-w-0 flex-1 text-sm font-medium wrap-anywhere">
                {title}
              </span>
              <ArrowRight
                size={15}
                aria-hidden="true"
                className="text-muted-foreground shrink-0 transition-colors duration-150 group-hover/starter:text-(--color-primary)"
              />
            </button>
          );
        })}
      </div>
    </section>
  );
}
