import {
  canUseAgent,
  CODE_ANALYZER_AGENT_ID,
  TASK_AGENT_ID,
  type AgentAccess,
} from "@/lib/agent-access";
import {
  canonicalAssistantId,
  KNOWLEDGE_BASE_ASSISTANT_ID,
  OUTLOOK_ASSISTANT_ID,
} from "@/lib/assistant-identity";

/** Icon names resolved to Lucide components by `WelcomeState`. */
export type WelcomeIcon =
  | "agents"
  | "checklist"
  | "ticket"
  | "search"
  | "history"
  | "grade"
  | "chat"
  | "decision"
  | "send"
  | "card"
  | "mail"
  | "reply"
  | "inbox"
  | "calendar"
  | "schedule"
  | "file"
  | "download"
  | "library"
  | "pattern"
  | "wiki"
  | "requirement"
  | "testRun"
  | "page"
  | "pageTree"
  | "build"
  | "parameters"
  | "code"
  | "compare"
  | "report";

export interface StarterPrompt {
  title: string;
  /** Bracketed placeholders are left for the user to fill in before sending. */
  prompt: string;
  icon: WelcomeIcon;
}

export interface AgentWelcome {
  /** Built-in graph name. */
  name: string;
  icon: WelcomeIcon;
  headline: string;
  lede: string;
  prompts: readonly StarterPrompt[];
}

export const DEFAULT_WELCOME_AGENT = "VSDA Deep Agent";

// The agent picker previews the same requests that the welcome cards insert.
const AGENT_WELCOME: Record<string, AgentWelcome> = {
  [DEFAULT_WELCOME_AGENT]: {
    name: DEFAULT_WELCOME_AGENT,
    icon: "agents",
    headline: "What should your agents work on?",
    lede: "Bring together tickets, requirements, test results and team updates.",
    prompts: [
      {
        title: "Review a release report",
        prompt:
          "Find the latest Thunder engineering release email in Outlook. Check that its FTP report matches the build, then draft a reply listing failed signals by feature and log.",
        icon: "mail",
      },
      {
        title: "Answer a Jira comment",
        prompt:
          "Read the latest comment on [Jira Problem key]. Check the reported signal values against the Polarion requirements for that build and draft a reply with links.",
        icon: "ticket",
      },
      {
        title: "Split the triage queue",
        prompt:
          "Group open Jira Problems in [project] by priority and assignee. Suggest how to split unassigned tickets among [engineers] and draft a Teams message with links.",
        icon: "chat",
      },
      {
        title: "Check a test against the spec",
        prompt:
          "Compare [Polarion test case URL] with its linked requirements and the DBC excerpt I attached. Could a setup step or an expected signal value cause a false failure?",
        icon: "requirement",
      },
    ],
  },
  [TASK_AGENT_ID]: {
    name: TASK_AGENT_ID,
    icon: "checklist",
    headline: "Which task should be finished and verified?",
    lede: "Check each part of a task against its sources and see what’s still missing.",
    prompts: [
      {
        title: "Draft tickets for failures",
        prompt:
          "Review the FTP report I attached for [build]. Match failures to Jira Problems in [project] and draft tickets for new issues. Include the log and failed signals for each.",
        icon: "ticket",
      },
      {
        title: "Reconcile sprint totals",
        prompt:
          "Using [Jira filter or JQL], count Problems triaged by each engineer this sprint. Check the history for handoffs, count each ticket once and link the tickets behind each total.",
        icon: "report",
      },
      {
        title: "Verify an FTP 804 import",
        prompt:
          "Did the FTP 804 import in [Jenkins build URL] reach Polarion? Check the console output and the resulting test run. Link both and flag any mismatch in case counts.",
        icon: "build",
      },
      {
        title: "Check triage Stories",
        prompt:
          "Can I close [VSDA Story keys]? Check each Story for a linked Problem, a triage comment on that Problem and a complete VSDA Info field. Link any tickets that need work.",
        icon: "checklist",
      },
    ],
  },
  "VSDA Jira Agent": {
    name: "VSDA Jira Agent",
    icon: "ticket",
    headline: "What do you need from Jira?",
    lede: "Check live tickets, release calibrations and triage work.",
    prompts: [
      {
        title: "Prepare a ticket update",
        prompt:
          "I’m presenting [Problem key] at today’s meeting. Give me three bullets on the latest findings, any blockers and who should follow up.",
        icon: "ticket",
      },
      {
        title: "Find my open Problems",
        prompt:
          "Which open Jira Problems are assigned to me? Put those still in Identified first and show priority, vehicle, last update and a ticket link.",
        icon: "search",
      },
      {
        title: "Check a calibration value",
        prompt:
          "What was the original value of [module and parameter] for [Problem key]? Match the build, ECU and vehicle variant to the FCI release and cite the delivery ticket and CSV file.",
        icon: "history",
      },
      {
        title: "Grade triage work",
        prompt:
          "Grade the assignee’s triage work on the Problem linked to [VSDA Story key]. Show the proposed VSDA Info and how you calculated completion time. Leave Jira unchanged.",
        icon: "grade",
      },
    ],
  },
  "VSDA Teams Agent": {
    name: "VSDA Teams Agent",
    icon: "chat",
    headline: "What should we catch up on in Teams?",
    lede: "Catch up on chats. Messages, cards and chat changes wait for your review.",
    prompts: [
      {
        title: "Catch up on triage",
        prompt:
          "I missed yesterday’s triage discussion in [chat name]. Which tickets changed hands, and what did the team ask me to check? Link the messages.",
        icon: "chat",
      },
      {
        title: "Find the conversion steps",
        prompt:
          "How did we get the RexCAM MF4 logs to convert to MAT last time? Look in [chat name] for the settings that worked and link the discussion.",
        icon: "decision",
      },
      {
        title: "Follow up on open Stories",
        prompt:
          "Use [paste list of open Stories and assignees] to draft a Teams reminder by owner. Ask them to close completed Stories or share what’s blocking them.",
        icon: "reply",
      },
      {
        title: "Draft a sprint review card",
        prompt:
          "Turn [paste sprint totals] into a Teams Adaptive Card draft. Show the triage count for each team, the open backlog and a button to open [Jira filter URL].",
        icon: "card",
      },
    ],
  },
  [OUTLOOK_ASSISTANT_ID]: {
    name: OUTLOOK_ASSISTANT_ID,
    icon: "mail",
    headline: "What’s on your Outlook agenda?",
    lede: "Catch up on email, find calendar events, and review drafts and meeting changes.",
    prompts: [
      {
        title: "Find the release email",
        prompt:
          "Find the latest engineering release email for [program]. Which ECU versions does it cover? Link the email and list the test reports and log locations it mentions.",
        icon: "inbox",
      },
      {
        title: "Reply with test results",
        prompt:
          "Draft a reply here to the release email for [build]. Use [paste test summary] to highlight failed features, link known tickets and ask who will investigate the rest.",
        icon: "reply",
      },
      {
        title: "Find time for triage",
        prompt:
          "Check my calendar for tomorrow in [time zone]. When do I have 30 minutes free between 9 am and 5 pm to review the new road test issues?",
        icon: "calendar",
      },
      {
        title: "Schedule a Teams meeting",
        prompt:
          "Schedule a 30-minute Teams meeting with [attendee emails] on [date] at [time and time zone] to review failed tests, assign owners and agree on a retest date.",
        icon: "schedule",
      },
    ],
  },
  "VSDA Planner Agent": {
    name: "VSDA Planner Agent",
    icon: "checklist",
    headline: "What needs attention in Planner?",
    lede: "Check deadlines, find unassigned work and update tasks in your team’s plans.",
    prompts: [
      {
        title: "Plan my week",
        prompt:
          "Which tasks in [plan name] are assigned to me and due by Friday? Put overdue work first and include the bucket and due date for each task.",
        icon: "calendar",
      },
      {
        title: "Find unassigned retests",
        prompt:
          "In [plan name], which open retest tasks have no assignee? Group them by bucket and flag any due this week.",
        icon: "search",
      },
      {
        title: "Prepare a handoff",
        prompt:
          "I’m covering for [teammate] next week. Summarize their unfinished tasks in [plan name], including due dates and next steps from the task descriptions.",
        icon: "checklist",
      },
      {
        title: "Add tasks from a meeting",
        prompt:
          "Turn [paste meeting action items] into tasks for [plan name]. Show me the proposed assignees and due dates for review before adding the tasks.",
        icon: "schedule",
      },
    ],
  },
  "VSDA SharePoint Agent": {
    name: "VSDA SharePoint Agent",
    icon: "file",
    headline: "Which document are you looking for?",
    lede: "Search and quote files you can already access in SharePoint or OneDrive.",
    prompts: [
      {
        title: "Find a system test report",
        prompt:
          "Find the vehicle system test report for [program and build] in SharePoint. If several copies match, show the folders, modification dates and links.",
        icon: "search",
      },
      {
        title: "Check the release deck",
        prompt:
          "Has [release deck filename] changed since [review date]? Check the current file details and give me the link, last editor and edit time.",
        icon: "history",
      },
      {
        title: "Quote the pass criteria",
        prompt:
          "Open [test plan filename] from SharePoint. Quote the pass criteria for [test case] and link the document so I can cite it in the review.",
        icon: "download",
      },
      {
        title: "Compare two specs",
        prompt:
          "Compare [old spec filename] and [new spec filename] in SharePoint. Which timing limits changed? Show the old and new values with units and the source sections.",
        icon: "compare",
      },
    ],
  },
  [KNOWLEDGE_BASE_ASSISTANT_ID]: {
    name: KNOWLEDGE_BASE_ASSISTANT_ID,
    icon: "library",
    headline: "What should we look up in the knowledge base?",
    lede: "Search indexed reports, release records and the shared LLM Wiki.",
    prompts: [
      {
        title: "Find similar road tests",
        prompt:
          "Have we seen lane centering drop out on a straight road with clear lane markings? Find similar reports in the indexed Jira tickets and compare the recorded causes and fixes.",
        icon: "search",
      },
      {
        title: "Compare release contents",
        prompt:
          "For [vehicle and variant], compare [old build] and [new build] in the release database. Show which component tags or commits changed and link both records.",
        icon: "compare",
      },
      {
        title: "Look up a signal value",
        prompt:
          "In the indexed interface specs for [vehicle program], what does a value of [raw value] mean for [signal name]? Cite the mapping and the versions it applies to.",
        icon: "library",
      },
      {
        title: "Find MAT conversion notes",
        prompt:
          "What do I need to convert RexCAM MF4 logs to MAT? Check the shared LLM Wiki for build-specific settings and cite the pages you used.",
        icon: "wiki",
      },
    ],
  },
  "VSDA Polarion Agent": {
    name: "VSDA Polarion Agent",
    icon: "requirement",
    headline: "What do you need from Polarion?",
    lede: "Look up LiveDocs, work items, and test results. You review each query.",
    prompts: [
      {
        title: "Review a test setup",
        prompt:
          "Does [test case URL] put the vehicle in the state required by the linked Polarion requirements? List missing preconditions and suggest corrections to the steps.",
        icon: "requirement",
      },
      {
        title: "Find feature test cases",
        prompt:
          "Find Ford DAT 2.5 test cases for [feature] in [Polarion project]. Show me the requirements each case verifies and flag any gaps in coverage.",
        icon: "search",
      },
      {
        title: "Locate failed test steps",
        prompt:
          "For [test run URL], show the first failed step in each failed iteration. Include the test case ID, expected result, recorded result and any attached evidence.",
        icon: "testRun",
      },
      {
        title: "Draft boundary tests",
        prompt:
          "Draft test cases for [requirement URL] just below, at and above the threshold. Include setup, steps and expected results, and flag any missing tolerances.",
        icon: "checklist",
      },
    ],
  },
  "VSDA Confluence Agent": {
    name: "VSDA Confluence Agent",
    icon: "page",
    headline: "What should we find or write in Confluence?",
    lede: "Read pages and attachments, or review drafts before publishing.",
    prompts: [
      {
        title: "Prepare an FTP 804 run",
        prompt:
          "How do I run FTP 804 for [program]? Find the Confluence guide, list the required files and settings, and show where to find the report afterward.",
        icon: "page",
      },
      {
        title: "Find the triage procedure",
        prompt:
          "I’m handing off a Jira Problem. Which checks and comments does the triage guide require? Link the relevant Confluence pages and any comment template.",
        icon: "pageTree",
      },
      {
        title: "Write up a triage review",
        prompt:
          "Turn [paste meeting notes] into a Confluence draft. Separate decisions from open questions and put each follow-up, owner and due date in a table.",
        icon: "page",
      },
      {
        title: "Update a runbook",
        prompt:
          "Compare [runbook URL] with [change notice URL] in Confluence. Draft replacements for the affected steps, cite the change notice and leave the live page untouched.",
        icon: "history",
      },
    ],
  },
  "VSDA Jenkins Agent": {
    name: "VSDA Jenkins Agent",
    icon: "build",
    headline: "Which build should we look at?",
    lede: "Inspect jobs and build logs. Starting a build requires approval.",
    prompts: [
      {
        title: "Diagnose a failed build",
        prompt:
          "Why did [job name] build [number] fail? Quote the first relevant console error, link the build and tell me what to check before I retry.",
        icon: "build",
      },
      {
        title: "Track a queued job",
        prompt:
          "Has Jenkins queue item [queue ID] started? If it has, give me the build link and current result. If it’s still waiting, show the queue reason.",
        icon: "history",
      },
      {
        title: "Check Matgen settings",
        prompt:
          "I need to convert Thunder MF4 logs. Check the live Matgen parameters for the project choice, DBC folder and stream definitions. Show the defaults without starting a build.",
        icon: "parameters",
      },
      {
        title: "Generate an FTP 804 report",
        prompt:
          "Run FTP 804 for [project] on the MAT files in [Aspera Shares folder URL]. Show me the parameters for approval first. Return the build link and any verified report and JSON paths.",
        icon: "send",
      },
    ],
  },
  "VSDA Log Analyzer Agent": {
    name: "VSDA Log Analyzer Agent",
    icon: "pattern",
    headline: "Which recording should we investigate?",
    lede: "Attach a MAT file, paste an Aspera Shares link, or name a Jira ticket to decode MF4 and MAT logs or inspect reports.",
    prompts: [
      {
        title: "Decode an MF4 recording",
        prompt:
          "From [Aspera Shares URL] or [Jira ticket], download [MF4 filename], discover active CAN and Ethernet buses with Wrench or inspect recorded channels with asammdf, and summarize key signals around [event time].",
        icon: "search",
      },
      {
        title: "List failed signals",
        prompt:
          "Read the latest FTP report in [Aspera Shares URL]. For each failure, show the log, feature, signal, measured value and expected limit where available.",
        icon: "file",
      },
      {
        title: "Plot signals or perception",
        prompt:
          "Plot [requested signals or Wrench perception scene] from [MAT or MF4 filename] for five seconds on either side of [event time]. Give me a labeled plot and a short Jira comment draft.",
        icon: "pattern",
      },
      {
        title: "Measure brake response",
        prompt:
          "In [MAT files] from chat or [Aspera Shares URL], measure the delay from brake request to brake active using 0-to-1 transitions. Flag delays over 500 ms and gaps in the recording.",
        icon: "report",
      },
    ],
  },
  [CODE_ANALYZER_AGENT_ID]: {
    name: CODE_ANALYZER_AGENT_ID,
    icon: "code",
    headline: "Which code should we analyze?",
    lede: "Get file-and-line evidence tied to an exact repository revision.",
    prompts: [
      {
        title: "Trace a signal mismatch",
        prompt:
          "In [repository] at [revision], why might [CAN signal] disagree with [internal signal]? Trace the mapping and any overrides. Cite the files and lines.",
        icon: "code",
      },
      {
        title: "Investigate a regression",
        prompt:
          "Lane centering drops out after the update. Compare [last good tag] and [affected tag] in [repository]. Which changes to the disengagement logic could explain it? Link the relevant lines.",
        icon: "compare",
      },
      {
        title: "Check a variant override",
        prompt:
          "In [repository] at [revision], which value of [parameter] does [vehicle variant] use? Trace the default and any overrides to the point of use, with file and line references.",
        icon: "search",
      },
      {
        title: "Document timeout behavior",
        prompt:
          "Run a background analysis of [repository] at [revision]. Write a Markdown report on how the software detects a timeout on [CAN message], handles stale data and recovers. Cite the source lines.",
        icon: "report",
      },
    ],
  },
};

/** Built-in agents with their own welcome view. */
export const WELCOME_AGENT_IDS = Object.keys(AGENT_WELCOME);

/**
 * Return welcome copy for a graph ID. Custom assistants built on a known
 * graph use that graph's copy; anything unrecognized, or a restricted graph
 * the account may not use, gets the supervisor's.
 */
export function agentWelcome(
  graphId: string | null | undefined,
  access?: AgentAccess | null
): AgentWelcome {
  const id = graphId ? canonicalAssistantId(graphId) : DEFAULT_WELCOME_AGENT;
  return (
    (canUseAgent(id, access) ? AGENT_WELCOME[id] : undefined) ??
    AGENT_WELCOME[DEFAULT_WELCOME_AGENT]
  );
}
