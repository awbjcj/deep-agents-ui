import { createContext } from "react";
import { EMPTY_PROGRESS, type ToolProgress } from "@/lib/tool-progress";

/** Live tool phases of the current run, read by nested sub-agent conversations. */
export const ToolProgressContext = createContext<ToolProgress>(EMPTY_PROGRESS);
