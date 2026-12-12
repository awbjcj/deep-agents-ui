"use client";

import { useRef, useSyncExternalStore } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Bell,
  ChevronDown,
  Info,
  ArrowRight,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { UserNotification } from "@/lib/auth";
import { useNotifications } from "@/app/hooks/useNotifications";

/**
 * Color and icon pairings for notice severity.
 */
type SeverityVisual = {
  Icon: typeof AlertCircle;
  iconClass: string;
  accentClass: string;
  bgClass: string;
  borderClass: string;
  titleClass: string;
};

const SEVERITY_VISUAL: Record<string, SeverityVisual> = {
  error: {
    Icon: AlertCircle,
    iconClass: "text-rose-500 dark:text-rose-400",
    accentClass: "bg-rose-500 dark:bg-rose-400",
    bgClass: "bg-rose-50/80 dark:bg-rose-950/40",
    borderClass: "border-rose-200/70 dark:border-rose-900/60",
    titleClass: "text-rose-900 dark:text-rose-100",
  },
  warning: {
    Icon: AlertTriangle,
    iconClass: "text-amber-500 dark:text-amber-400",
    accentClass: "bg-amber-500 dark:bg-amber-400",
    bgClass: "bg-amber-50/80 dark:bg-amber-950/40",
    borderClass: "border-amber-200/70 dark:border-amber-900/60",
    titleClass: "text-amber-900 dark:text-amber-100",
  },
  info: {
    Icon: Info,
    iconClass: "text-sky-500 dark:text-sky-400",
    accentClass: "bg-sky-500 dark:bg-sky-400",
    bgClass: "bg-sky-50/80 dark:bg-sky-950/40",
    borderClass: "border-sky-200/70 dark:border-sky-900/60",
    titleClass: "text-sky-900 dark:text-sky-100",
  },
};

const SHORT_CHAT_VIEWPORT = "(max-height: 480px)";

function subscribeToShortViewport(onChange: () => void) {
  const media = window.matchMedia(SHORT_CHAT_VIEWPORT);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

function NotificationCard({
  notice,
  compact,
  onAction,
  onDismiss,
}: {
  notice: UserNotification;
  compact: boolean;
  onAction: (notice: UserNotification) => void;
  onDismiss: (notice: UserNotification) => void;
}) {
  const visual = SEVERITY_VISUAL[notice.severity] ?? SEVERITY_VISUAL.error;
  const { Icon } = visual;
  const service = notice.action_params?.service ?? null;
  const requestId = notice.action_params?.request_id;
  const isAccountNotice = notice.action_target === "account_requests";
  const showActionButton =
    !!notice.action_label &&
    (notice.action_target === "tokens" ||
      notice.action_target === "connectivity" ||
      (isAccountNotice && !!requestId));
  const isTokenNotice =
    showActionButton &&
    notice.action_target === "tokens" &&
    /_token_(expired|not_configured)$/.test(notice.code);
  const titleId = `notification-${notice.id}-title`;
  // The title identifies the credential and the action opens its field.
  // Preserve Graph's cross-service impact and any other notice's detail.
  const detail = isTokenNotice
    ? service === "graph"
      ? "Email and Teams tools need a current token."
      : ""
    : notice.message?.trim() === notice.title?.trim()
      ? ""
      : notice.message;
  const action = showActionButton && (
    <Button
      size="sm"
      variant="outline"
      aria-describedby={titleId}
      onClick={() => onAction(notice)}
      className="pointer-coarse:min-h-touch col-start-2 row-start-2 h-auto min-h-9 justify-self-start text-left text-xs whitespace-normal @sm/notices:col-start-3 @sm/notices:row-start-1"
    >
      {notice.action_label}
      <ArrowRight
        className="h-3 w-3 shrink-0"
        aria-hidden="true"
      />
    </Button>
  );

  return (
    <div
      className={cn(
        "relative grid shrink-0 grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-2 overflow-hidden rounded-lg border py-1.5 pr-1.5 pl-3 @sm/notices:gap-x-3",
        showActionButton &&
          "@sm/notices:grid-cols-[auto_minmax(0,1fr)_auto_auto]",
        visual.bgClass,
        visual.borderClass
      )}
    >
      {/* Vertical severity accent stripe */}
      <span
        aria-hidden="true"
        className={cn(
          "absolute top-0 left-0 h-full w-[3px]",
          visual.accentClass
        )}
      />

      <Icon
        className={cn("mt-2.5 h-5 w-5", visual.iconClass)}
        aria-hidden="true"
      />

      <div
        role={notice.severity === "error" ? "alert" : "status"}
        className="min-w-0 py-2.5 wrap-anywhere"
      >
        <p
          id={titleId}
          className={cn(
            "mb-0 text-sm leading-tight font-semibold",
            visual.titleClass
          )}
        >
          {notice.title}
        </p>
        {detail && (
          <p className="text-foreground/80 mt-0.5 mb-0 text-sm leading-snug">
            {detail}
          </p>
        )}
      </div>

      {action &&
        (compact ? <PopoverClose asChild>{action}</PopoverClose> : action)}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={
          isAccountNotice ? "Dismiss notification" : "Snooze for one hour"
        }
        aria-describedby={titleId}
        onClick={() => onDismiss(notice)}
        className={cn(
          "text-muted-foreground pointer-coarse:size-touch col-start-3 row-start-1 size-9",
          showActionButton && "@sm/notices:col-start-4"
        )}
      >
        <X
          className="h-4 w-4"
          aria-hidden="true"
        />
      </Button>
    </div>
  );
}

export function NotificationBanner() {
  const actionOpenedRef = useRef(false);
  const shortViewport = useSyncExternalStore(
    subscribeToShortViewport,
    () => window.matchMedia(SHORT_CHAT_VIEWPORT).matches,
    () => false
  );
  const {
    notifications,
    snooze,
    acknowledge,
    requestTokenFocus,
    requestConnectivityFocus,
    requestAccountRequestsFocus,
  } = useNotifications();

  if (notifications.length === 0) return null;

  function dismissNotice(notice: UserNotification) {
    const dismiss =
      notice.action_target === "account_requests"
        ? acknowledge(notice.id)
        : snooze(notice.id, 1);
    void dismiss.catch(() =>
      toast.error("Could not dismiss the notification.")
    );
  }

  function openNotice(notice: UserNotification) {
    actionOpenedRef.current = true;
    const requestId = notice.action_params?.request_id;
    if (notice.action_target === "account_requests" && requestId) {
      requestAccountRequestsFocus(requestId);
      dismissNotice(notice);
    } else if (notice.action_target === "connectivity") {
      requestConnectivityFocus();
    } else {
      requestTokenFocus(notice.action_params?.service ?? null);
    }
  }

  const cards = notifications.map((notice) => (
    <NotificationCard
      key={notice.id}
      notice={notice}
      compact={shortViewport}
      onAction={openNotice}
      onDismiss={dismissNotice}
    />
  ));

  if (shortViewport) {
    const countLabel = `${notifications.length} ${notifications.length === 1 ? "notification" : "notifications"}`;
    return (
      <div className="row-start-1 mx-auto w-full max-w-[1120px] min-w-0 px-3 py-1 sm:px-4">
        <span
          role="status"
          className="sr-only"
        >
          {countLabel}. {notifications.map(({ title }) => title).join(". ")}
        </span>
        <Popover>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="outline"
              className="bg-card min-h-touch h-auto justify-start px-3"
            >
              <Bell aria-hidden="true" />
              {countLabel}
              <ChevronDown
                className="text-muted-foreground"
                aria-hidden="true"
              />
            </Button>
          </PopoverTrigger>
          <PopoverContent
            align="start"
            collisionPadding={8}
            aria-label="Notifications"
            onCloseAutoFocus={(event) => {
              if (actionOpenedRef.current) {
                actionOpenedRef.current = false;
                event.preventDefault();
              }
            }}
            className="@container/notices w-96 max-w-(--radix-popover-content-available-width) space-y-2 overscroll-contain p-2"
          >
            {cards}
          </PopoverContent>
        </Popover>
      </div>
    );
  }

  return (
    <div
      className="focus-visible:ring-ring @container/notices row-start-1 mx-auto flex max-h-72 min-h-0 w-full max-w-[1120px] flex-col gap-2 overflow-y-auto overscroll-contain px-3 pt-2 pb-1 focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset sm:px-4"
      role="region"
      aria-label="Notifications"
      tabIndex={0}
    >
      {cards}
    </div>
  );
}
