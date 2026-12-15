import {
  BookOpenText,
  FileCode2,
  FileJson,
  FileSpreadsheet,
  FileText,
  Image,
  File,
} from "lucide-react";
import { fileLanguage, isMarkdownFile } from "@/lib/file-preview";
import { fileViewKind } from "@/lib/file-kind";
import { cn } from "@/lib/utils";

export function FileTypeIcon({
  path,
  mimeType,
  className,
}: {
  path: string;
  mimeType?: string;
  className?: string;
}) {
  const kind = fileViewKind(path, mimeType);
  const markdown =
    kind === "markdown" || (kind === "text" && isMarkdownFile(path));
  const sheet = ["csv", "tsv", "xlsx"].includes(kind);
  const Icon =
    kind === "json"
      ? FileJson
      : markdown
        ? BookOpenText
        : sheet
          ? FileSpreadsheet
          : kind === "image"
            ? Image
            : kind === "pdf"
              ? File
              : fileLanguage(path) !== "text"
                ? FileCode2
                : FileText;
  return (
    <span
      aria-hidden="true"
      className={cn(
        "text-primary grid size-10 shrink-0 place-items-center rounded-xl bg-current/10",
        kind === "json" && "text-(--code-function)",
        sheet && "text-(--code-string)",
        kind === "pdf" && "text-(--code-property)",
        Icon === FileCode2 && "text-(--code-keyword)",
        className
      )}
    >
      <Icon className="size-5" />
    </span>
  );
}
