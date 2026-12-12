import { Check, Copy, type LucideIcon } from "lucide-react";

/** Keep the button width stable while the clipboard confirmation is visible. */
export function CopyFeedback({
  copied,
  iconOnly = false,
  icon: Icon = Copy,
}: {
  copied: boolean;
  iconOnly?: boolean;
  icon?: LucideIcon;
}) {
  return (
    <>
      <span
        aria-hidden="true"
        className="state-icons"
        data-copied={copied}
      >
        <Icon className={iconOnly ? "size-3" : "size-4"} />
        <Check className={iconOnly ? "text-success size-3" : "size-4"} />
      </span>
      {!iconOnly && (
        <span className="grid">
          <span className="col-start-1 row-start-1">
            {copied ? "Copied" : "Copy"}
          </span>
          <span
            aria-hidden="true"
            className="invisible col-start-1 row-start-1"
          >
            Copied
          </span>
        </span>
      )}
    </>
  );
}
