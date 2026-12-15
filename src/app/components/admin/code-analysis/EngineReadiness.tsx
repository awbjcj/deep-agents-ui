"use client";

import { AlertCircle, CheckCircle2 } from "lucide-react";

import {
  ANALYSIS_ENGINE_LABELS,
  analysisBlockerMessage,
  type EngineCatalog,
} from "@/lib/code-analysis";
import { cn } from "@/lib/utils";
import { isWorkerEngineBlocker } from "./limitDefinitions";

export function EngineReadiness({
  catalog,
}: {
  catalog: EngineCatalog | null;
}) {
  if (!catalog) {
    return (
      <p className="text-muted-foreground text-xs leading-relaxed">
        Live engine readiness is unavailable. Saved policy can still be edited.
      </p>
    );
  }

  const matlab = catalog.engines.find(
    (engine) => engine.id === "deep_agent"
  )?.matlab;

  return (
    <div className="space-y-2">
      <div className="grid gap-2 sm:grid-cols-2">
        {catalog.engines.map((engine) => {
          const workerBlockers = engine.blockers.filter(isWorkerEngineBlocker);
          const accountOrPolicyBlockers = engine.blockers.filter(
            (code) => !isWorkerEngineBlocker(code)
          );
          const workerReady =
            engine.ready ||
            (engine.blockers.length > 0 && workerBlockers.length === 0);
          const Icon = engine.ready ? CheckCircle2 : AlertCircle;
          return (
            <div
              key={engine.id}
              className={cn(
                "flex min-w-0 items-start gap-2.5 rounded-md border px-3 py-2.5",
                engine.ready
                  ? "border-success/35 bg-success-primary/60"
                  : "border-warning/35 bg-warning-primary/60"
              )}
            >
              <Icon
                className={cn(
                  "mt-0.5 h-4 w-4 shrink-0",
                  engine.ready ? "text-success" : "text-warning"
                )}
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="text-foreground text-xs font-semibold">
                  {ANALYSIS_ENGINE_LABELS[engine.id]}
                </p>
                <p className="text-muted-foreground mt-0.5 text-xs leading-relaxed">
                  {engine.ready
                    ? "Ready for new analyses"
                    : workerReady
                      ? `Worker ready. ${accountOrPolicyBlockers.map(analysisBlockerMessage).join(" ")}`
                      : engine.blockers.length
                        ? engine.blockers.map(analysisBlockerMessage).join(" ")
                        : "Unavailable"}
                </p>
              </div>
            </div>
          );
        })}
      </div>
      {matlab ? (
        <div className="border-border/70 bg-background/40 rounded-md border px-3 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-foreground text-xs font-semibold">
              MATLAB capability
            </p>
            <span
              className={cn(
                "rounded-full border px-2 py-0.5 text-xs font-semibold",
                matlab.ready
                  ? "border-success/35 text-success"
                  : "border-warning/35 text-warning"
              )}
            >
              {matlab.ready
                ? "Verified"
                : matlab.configured
                  ? "Partial"
                  : "Unavailable"}
            </span>
          </div>
          <dl className="text-muted-foreground mt-2 grid gap-1 text-xs sm:grid-cols-2">
            <div>
              <dt className="text-foreground inline font-medium">Runtime: </dt>
              <dd className="inline">
                {matlab.runtime_ready ? "ready" : "blocked"}
              </dd>
            </div>
            <div>
              <dt className="text-foreground inline font-medium">
                Schemas and skills:{" "}
              </dt>
              <dd className="inline">
                {matlab.toolkit_schemas_ready && matlab.skills_ready
                  ? "verified"
                  : "incomplete"}
              </dd>
            </div>
            <div>
              <dt className="text-foreground inline font-medium">Broker: </dt>
              <dd className="inline">
                {matlab.broker_ready ? "ready" : "unavailable"}
              </dd>
            </div>
            <div>
              <dt className="text-foreground inline font-medium">
                Last verified:{" "}
              </dt>
              <dd className="inline">
                {matlab.verified_at
                  ? new Date(matlab.verified_at).toLocaleString()
                  : "never"}
              </dd>
            </div>
          </dl>
          {matlab.blockers.length ? (
            <p className="text-warning mt-2 text-xs leading-relaxed">
              {matlab.blockers.join(" · ")}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
