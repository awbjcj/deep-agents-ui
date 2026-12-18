import {
  BookOpenText,
  FileCode2,
  FileJson,
  FileSpreadsheet,
  FileText,
  Image,
  FileType,
} from "lucide-react";
import { fileLanguage, isMarkdownFile } from "@/lib/file-preview";
import { fileViewKind } from "@/lib/file-kind";
import { cn } from "@/lib/utils";

const fileIcons = {
  json: FileJson,
  markdown: BookOpenText,
  image: Image,
  csv: FileSpreadsheet,
  tsv: FileSpreadsheet,
  xlsx: FileSpreadsheet,
  pdf: FileType,
  binary: FileText,
};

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
  const Icon =
    kind !== "text"
      ? fileIcons[kind]
      : isMarkdownFile(path)
        ? BookOpenText
        : fileLanguage(path) === "text"
          ? FileText
          : FileCode2;
  return (
    <span
      aria-hidden="true"
      className={cn(
        "text-primary grid size-10 shrink-0 place-items-center rounded-xl bg-current/10",
        Icon === BookOpenText && "text-(--aptiv-action)",
        kind === "json" && "text-(--code-function)",
        Icon === FileSpreadsheet && "text-(--code-string)",
        kind === "pdf" && "text-(--code-property)",
        Icon === FileCode2 && "text-(--code-keyword)",
        className
      )}
    >
      <Icon className="size-5" />
    </span>
  );
}
