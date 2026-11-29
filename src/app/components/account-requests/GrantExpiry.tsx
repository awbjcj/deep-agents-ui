import { requestDate } from "@/lib/account-requests";

export function GrantExpiry({ date }: { date: string }) {
  const shortDate = new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
  }).format(new Date(date));
  return (
    <time
      dateTime={date}
      title={"Access expires " + requestDate(date)}
      className="bg-primary/10 text-primary inline-block rounded-full px-1.5 py-0.5 text-[11px] leading-tight font-medium"
    >
      Expires {shortDate}
    </time>
  );
}
