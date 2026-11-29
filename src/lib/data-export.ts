import { apiFetch, extractErrorMessage } from "@/lib/auth";

export async function exportPersonalData(input: {
  current_password: string;
  include_conversations: boolean;
}) {
  const response = await apiFetch("/user/data-export", {
    method: "POST",
    body: JSON.stringify(input),
    cache: "no-store",
  });
  if (!response.ok) {
    const { detail } = await response.json().catch(() => ({}));
    const fallback =
      response.status === 429
        ? "You reached an attempt or export limit. Try again later."
        : "Could not prepare the export. Try again.";
    throw new Error(extractErrorMessage(detail, fallback));
  }
  if (
    response.headers.get("Content-Type")?.split(";", 1)[0] !== "application/zip"
  ) {
    throw new Error("The server did not return a ZIP archive.");
  }
  const disposition = response.headers.get("Content-Disposition") ?? "";
  const filename =
    disposition.match(
      /filename="?((?:vsda-account-export-)\d{4}-\d{2}-\d{2}\.zip)"?(?:;|$)/i
    )?.[1] ?? "vsda-account-export.zip";
  return { blob: await response.blob(), filename };
}
