"use client";

import { DEFAULT_ASSISTANT_ID } from "@/lib/chat-links";
import { agentWelcome } from "@/lib/agent-welcome";
import {
  canonicalAssistantId,
  canonicalSystemAssistant,
  KNOWLEDGE_BASE_ASSISTANT_ID,
  OUTLOOK_ASSISTANT_ID,
} from "@/lib/assistant-identity";
import {
  allowedAssistantId,
  allowedAssistants,
  canUseAgent,
  canUseCodeAnalyzer,
  CODE_ANALYZER_AGENT_ID,
  TASK_AGENT_ID,
} from "@/lib/agent-access";
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  StandaloneConfig,
  getDeploymentUrl,
  getLangsmithApiKey,
} from "@/lib/config";
import { getAuthUser } from "@/lib/auth";
import { useAuth } from "@/providers/AuthProvider";
import { toast } from "sonner";
import { Client } from "@langchain/langgraph-sdk";
import { AlertCircle, Bot, CheckCircle2, Loader2 } from "lucide-react";
import {
  ANALYSIS_ENGINE_LABELS,
  analysisBlockerMessage,
  COPILOT_USAGE_EXPLANATION,
  engineIdSchema,
  getAnalysisEngines,
  isAbortError,
  type EngineCatalog,
} from "@/lib/code-analysis";

interface AssistantOption {
  id: string;
  name: string;
  graphId: string;
}

interface AgentInfo {
  /** Short plain-language introduction to the agent. */
  description: string;
  /** Availability or scope caveat shown under the examples. */
  note?: string;
  /** True for the orchestrating supervisors that work across every source. */
  isSupervisor?: boolean;
}

const AGENT_INFO: Record<string, AgentInfo> = {
  "VSDA Deep Agent": {
    description:
      "Start here for most questions. This agent asks the right specialists for help and brings their findings into one answer. Your chat’s approval mode controls when it asks you to review an action.",
    isSupervisor: true,
  },
  [TASK_AGENT_ID]: {
    description:
      "Use this agent for a task you can check when it’s done. It turns your request into a checklist, gathers evidence for each item, and checks its answer. If something is missing, it tells you what’s missing.",
    isSupervisor: true,
    note: "An admin must grant access to a developer or admin account. Choose this agent before starting a chat. Each chat keeps the agent it started with. This agent has limits on time, model calls, and tool calls. It tells you whether the task is complete, needs input, is blocked, hit a limit, or couldn’t be checked.",
  },
  "VSDA Jira Agent": {
    description:
      "Check live tickets, trace changes in ownership and review triage work. You can review each JQL search the agent writes before it runs.",
    note: "To find similar tickets, use the Knowledge Base Agent.",
  },
  "VSDA Teams Agent": {
    description:
      "Reads and summarizes your Microsoft Teams chats and sends messages once you approve them. It can also set up group chats, react to messages, fix or remove messages you sent, and draft Adaptive Cards.",
    note: "Chat changes need delegated Chat.ReadWrite (or the narrower scope listed for each tool) on your saved Microsoft Graph token and follow your approval mode.",
  },
  [OUTLOOK_ASSISTANT_ID]: {
    description:
      "Works with your Outlook mailbox and calendar. It can summarize mail, draft replies, schedule appointments and Teams meetings, and update or cancel events.",
    note: "Calendar changes require delegated Calendars.ReadWrite permission on your saved Microsoft Graph token and follow your approval mode.",
  },
  "VSDA Planner Agent": {
    description:
      "Review assignments and deadlines in Microsoft Planner. You can also create, assign and update tasks in your team’s basic plans.",
    note: "Changes require write access to the plan and follow your chat’s approval mode.",
  },
  "VSDA SharePoint Agent": {
    description:
      "Find files you can already open in SharePoint or OneDrive. The agent can bring a file into the chat to read and quote it.",
    note: "Read-only. Search snippets come from an index, so ask it to download the file when the exact wording matters.",
  },
  [KNOWLEDGE_BASE_ASSISTANT_ID]: {
    description:
      "Find similar reports, search indexed specifications and compare software releases. You can also look up notes in the shared LLM Wiki when it’s set up.",
    note: "Library snapshots and curated wiki notes may be stale. For exact Jira or Polarion records or live Confluence pages, use the corresponding specialist. Wiki requests do not require an OpenSearch search.",
  },
  "VSDA Polarion Agent": {
    description:
      "Look up live Polarion work items, LiveDocs, links, and comments. You can also check test runs, verdicts, and step results. Review the agent’s Lucene search before it runs.",
  },
  "VSDA Confluence Agent": {
    description:
      "Finds, reads and summarizes Confluence pages, including their comments and attachments. It also drafts and formats pages, and keeps feature or component pages up to date from source evidence.",
  },
  "VSDA Jenkins Agent": {
    description:
      "Looks up Jenkins jobs and builds, and starts builds after you approve the job and parameters.",
  },
  "VSDA Log Analyzer Agent": {
    description:
      "Investigate MAT uploads, Jira log attachments, and Aspera Shares files. Decode MF4 recordings with Wrench or asammdf, render signal or perception plots, read reports, and screen ordered events.",
    note: "Only for developers and administrators. Save your Aspera login in Workspace → Tokens before opening Aspera Shares links.",
  },
  [CODE_ANALYZER_AGENT_ID]: {
    description:
      "Ask about code in a connected repository. The agent names the exact version it read and points to the files and lines it used. It reads the code in a separate worker, where builds, scripts, and tests stay off.",
    note: "Only for developers and administrators. Plastic SCM repositories require an active license. The Copilot engine and MATLAB/Simulink inspection appear only where an administrator has enabled them.",
  },
};

/** Every built-in graph; restricted ones are filtered per account at render. */
const BUILT_IN_ASSISTANTS: AssistantOption[] = Object.keys(AGENT_INFO).map(
  (graphId) => ({ id: graphId, name: graphId, graphId })
);

interface ConfigDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (config: StandaloneConfig) => void;
  initialConfig?: StandaloneConfig;
}

export function ConfigDialog({
  open,
  onOpenChange,
  onSave,
  initialConfig,
}: ConfigDialogProps) {
  const { user } = useAuth();
  const codeAnalyzerAllowed = canUseCodeAnalyzer(user);
  const [assistantId, setAssistantId] = useState(() =>
    allowedAssistantId(initialConfig?.assistantId || DEFAULT_ASSISTANT_ID, user)
  );
  const [allAssistants, setAssistants] =
    useState<AssistantOption[]>(BUILT_IN_ASSISTANTS);
  const assistants = useMemo(
    () => allowedAssistants(allAssistants, user),
    [allAssistants, user]
  );
  const [loading, setLoading] = useState(false);
  const [analysisEngine, setAnalysisEngine] = useState(
    initialConfig?.analysisEngine ?? "__default__"
  );
  const [engineCatalog, setEngineCatalog] = useState<EngineCatalog | null>(
    null
  );

  const deploymentUrl = getDeploymentUrl();
  const langsmithApiKey = getLangsmithApiKey();
  const accessToken = getAuthUser()?.access_token;

  const mountedRef = useRef(true);
  const assistantsRequestIdRef = useRef(0);
  const enginesRequestIdRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const fetchAssistants = useCallback(
    async (signal?: AbortSignal) => {
      if (!deploymentUrl) return;
      const requestId = ++assistantsRequestIdRef.current;
      setLoading(true);
      try {
        const client = new Client({
          apiUrl: deploymentUrl,
          defaultHeaders: {
            "Content-Type": "application/json",
            ...(langsmithApiKey ? { "X-Api-Key": langsmithApiKey } : {}),
            ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
          },
        });
        const results = await client.assistants.search({
          limit: 100,
          signal,
        });
        if (
          signal?.aborted ||
          requestId !== assistantsRequestIdRef.current ||
          !mountedRef.current
        ) {
          return;
        }
        const options: AssistantOption[] = Array.from(
          new Map(
            results.map(canonicalSystemAssistant).map((a) => [
              a.assistant_id,
              {
                id: a.assistant_id,
                name: a.name || a.graph_id || a.assistant_id,
                graphId: a.graph_id,
              },
            ])
          ).values()
        );
        if (options.length > 0) {
          setAssistantId((current) => {
            const existing = results.find(
              (item) => item.assistant_id === current
            );
            if (existing)
              return canonicalSystemAssistant(existing).assistant_id;
            const resolved = options.find(
              (item) => item.graphId === canonicalAssistantId(current)
            );
            return resolved?.id ?? current;
          });
          setAssistants(options);
        }
      } catch (error) {
        if (
          isAbortError(error) ||
          signal?.aborted ||
          requestId !== assistantsRequestIdRef.current ||
          !mountedRef.current
        ) {
          return;
        }
        // A cold or temporarily unreachable deployment must not break the first
        // login flow. Built-in graph IDs remain valid SDK assistant identifiers,
        // so keep the local list usable and let HomePage resolve it later.
        console.warn(
          "Using built-in assistants until deployment responds:",
          error
        );
      } finally {
        if (
          requestId === assistantsRequestIdRef.current &&
          mountedRef.current
        ) {
          setLoading(false);
        }
      }
    },
    [accessToken, deploymentUrl, langsmithApiKey]
  );

  // The engine catalog is a Code Analyzer route; other accounts get a 403.
  useEffect(() => {
    if (!open || !codeAnalyzerAllowed) {
      setEngineCatalog(null);
      return;
    }
    const controller = new AbortController();
    const requestId = ++enginesRequestIdRef.current;
    getAnalysisEngines(controller.signal)
      .then((catalog) => {
        if (
          !controller.signal.aborted &&
          requestId === enginesRequestIdRef.current &&
          mountedRef.current
        ) {
          setEngineCatalog(catalog);
        }
      })
      .catch((error) => {
        if (
          !isAbortError(error) &&
          !controller.signal.aborted &&
          requestId === enginesRequestIdRef.current &&
          mountedRef.current
        ) {
          setEngineCatalog(null);
        }
      });
    return () => {
      controller.abort();
    };
  }, [open, codeAnalyzerAllowed]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    void fetchAssistants(controller.signal);
    if (initialConfig) {
      setAssistantId(
        canonicalAssistantId(initialConfig.assistantId || DEFAULT_ASSISTANT_ID)
      );
      setAnalysisEngine(initialConfig.analysisEngine ?? "__default__");
    }
    return () => {
      controller.abort();
    };
  }, [open, initialConfig, fetchAssistants]);

  // A saved, bookmarked or fetched selection on a graph this account may not
  // use falls back to the default supervisor.
  useEffect(() => {
    const selected = allAssistants.find((item) => item.id === assistantId);
    if (!canUseAgent(selected?.graphId ?? assistantId, user))
      setAssistantId(DEFAULT_ASSISTANT_ID);
  }, [allAssistants, assistantId, user]);

  const handleSave = () => {
    if (!assistantId) {
      toast.error("Choose an assistant first");
      return;
    }
    const selectedGraph =
      allAssistants.find((item) => item.id === assistantId)?.graphId ??
      assistantId;
    if (!canUseAgent(selectedGraph, user)) {
      toast.error("This assistant is not available to your account");
      return;
    }

    const parsedEngine =
      analysisEngine === "__default__"
        ? null
        : engineIdSchema.safeParse(analysisEngine);
    onSave({
      deploymentUrl,
      assistantId,
      langsmithApiKey: langsmithApiKey || undefined,
      ...(parsedEngine?.success
        ? {
            analysisEngine: parsedEngine.data,
          }
        : {}),
    });

    const selected = assistants.find((a) => a.id === assistantId);
    toast.success(
      selected
        ? `Configuration saved — using ${canonicalAssistantId(
            selected.graphId
          )}`
        : "Configuration saved"
    );
    onOpenChange(false);
  };

  const selectedAssistant = assistants.find((item) => item.id === assistantId);
  const info =
    selectedAssistant &&
    AGENT_INFO[canonicalAssistantId(selectedAssistant.graphId)];
  const isCodeAnalyzer =
    codeAnalyzerAllowed &&
    selectedAssistant?.graphId === CODE_ANALYZER_AGENT_ID;
  const defaultEngine = engineCatalog?.engines.find(
    (engine) => engine.id === engineCatalog.default_engine
  );

  useEffect(() => {
    if (!open || !isCodeAnalyzer || !engineCatalog) return;
    const effectiveEngine =
      analysisEngine === "__default__"
        ? engineCatalog.default_engine
        : analysisEngine;
    const selectedEngine = engineCatalog.engines.find(
      (engine) => engine.id === effectiveEngine
    );
    if (selectedEngine?.ready) return;
    const fallback = engineCatalog.engines.find((engine) => engine.ready);
    if (fallback) setAnalysisEngine(fallback.id);
  }, [analysisEngine, engineCatalog, isCodeAnalyzer, open]);

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
    >
      <DialogContent
        data-accent="agent"
        className="flex max-h-[90dvh] flex-col sm:max-w-[525px]"
      >
        <DialogHeader className="shrink-0">
          <DialogTitle className="flex items-center gap-3">
            <span className="section-symbol">
              <Bot
                size={19}
                aria-hidden="true"
              />
            </span>
            Choose an agent
          </DialogTitle>
          <DialogDescription>
            Choose the agent for your next conversation.
          </DialogDescription>
        </DialogHeader>
        <div className="-mx-5 grid min-h-0 gap-4 overflow-y-auto overscroll-contain px-5 py-1 sm:-mx-6 sm:px-6">
          <div className="grid gap-2">
            <Label
              htmlFor="assistantId"
              className="sr-only"
            >
              Agent
            </Label>
            {loading && assistants.length === 0 ? (
              <div className="text-muted-foreground flex h-10 items-center gap-2 rounded-md border px-3 text-sm">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading agents…
              </div>
            ) : (
              <Select
                value={assistantId}
                onValueChange={setAssistantId}
              >
                <SelectTrigger id="assistantId">
                  <SelectValue placeholder="Choose an agent" />
                </SelectTrigger>
                <SelectContent>
                  {assistants.map((a) => (
                    <SelectItem
                      key={a.id}
                      value={a.id}
                    >
                      {canonicalAssistantId(a.graphId)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
          {selectedAssistant && info && (
            <div className="space-y-3 rounded-lg bg-(--feature-surface) p-4 text-sm">
              <p className="text-muted-foreground">{info.description}</p>
              <details>
                <summary className="focus-visible:outline-ring cursor-pointer text-xs font-medium focus-visible:outline focus-visible:outline-2">
                  Examples
                </summary>
                <ul className="mt-2 space-y-1.5">
                  {agentWelcome(selectedAssistant.graphId, user).prompts.map(
                    ({ title, prompt }) => (
                      <li
                        key={title}
                        className="text-muted-foreground flex gap-2"
                      >
                        <span
                          aria-hidden="true"
                          className="bg-primary mt-1.5 h-1 w-1 shrink-0 rounded-full"
                        />
                        <span>{prompt}</span>
                      </li>
                    )
                  )}
                </ul>
              </details>
              {info.note && (
                <p className="text-muted-foreground text-xs">{info.note}</p>
              )}
              {info.isSupervisor && (
                <p className="bg-primary/5 text-muted-foreground rounded-md px-3 py-2 text-xs leading-relaxed">
                  Choose a specialist for a question about one system. Choose a
                  supervisor for work that needs several systems or steps.
                </p>
              )}
            </div>
          )}
          {isCodeAnalyzer && (
            <div className="grid gap-2">
              <Label htmlFor="analysisEngine">Analysis engine</Label>
              <Select
                value={analysisEngine}
                onValueChange={setAnalysisEngine}
              >
                <SelectTrigger id="analysisEngine">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem
                    value="__default__"
                    disabled={defaultEngine?.ready === false}
                  >
                    Administrator default
                    {engineCatalog
                      ? ` · ${ANALYSIS_ENGINE_LABELS[engineCatalog.default_engine]}`
                      : ""}
                  </SelectItem>
                  {(engineCatalog?.engines ?? []).map((engine) => (
                    <SelectItem
                      key={engine.id}
                      value={engine.id}
                      disabled={!engine.ready}
                    >
                      {ANALYSIS_ENGINE_LABELS[engine.id]}
                      {!engine.ready ? " (unavailable)" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {engineCatalog ? (
                <ul className="flex flex-wrap gap-1.5">
                  {engineCatalog.engines.map((engine) => {
                    const Icon = engine.ready ? CheckCircle2 : AlertCircle;
                    const detail = engine.ready
                      ? engine.id === "copilot" && engine.quota
                        ? engine.quota.unlimited
                          ? "Unlimited"
                          : `${engine.quota.remaining_percentage.toFixed(
                              1
                            )}% left`
                        : "Ready"
                      : engine.blockers.map(analysisBlockerMessage).join(" ") ||
                        "Unavailable";
                    return (
                      <li
                        key={engine.id}
                        title={detail}
                        className={`flex max-w-full min-w-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs ${
                          engine.ready
                            ? "border-success/35 bg-success-primary/60"
                            : "border-warning/35 bg-warning-primary/60"
                        }`}
                      >
                        <Icon
                          className={`h-3 w-3 shrink-0 ${
                            engine.ready ? "text-success" : "text-warning"
                          }`}
                          aria-hidden="true"
                        />
                        <span className="font-medium">
                          {ANALYSIS_ENGINE_LABELS[engine.id]}
                        </span>
                        <span className="text-muted-foreground truncate">
                          {detail}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
              <p
                className="text-muted-foreground text-xs leading-relaxed"
                title={COPILOT_USAGE_EXPLANATION}
              >
                Applies to new analyses only. Copilot usage is billed to your
                GitHub account.
              </p>
            </div>
          )}
        </div>
        <DialogFooter className="shrink-0">
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            onClick={handleSave}
            disabled={!assistantId}
          >
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
