"use client";

import Link from "next/link";
import { useAuth } from "@/providers/AuthProvider";
import { ScheduledTasks } from "@/app/components/ScheduledTasks";

export default function TasksPage() {
  return (
    <>
      <title>Scheduled tasks · VSDA Deep Agent</title>
      <TasksContent />
    </>
  );
}

function TasksContent() {
  const { user, isLoading } = useAuth();
  if (isLoading)
    return (
      <main className="p-8">
        <span role="status">Loading…</span>
      </main>
    );
  if (!user)
    return (
      <main className="p-8">
        <h1 className="text-xl font-semibold">Scheduled tasks</h1>
        <Link
          href="/login"
          className="text-primary mt-4 inline-block underline"
        >
          Sign in
        </Link>
      </main>
    );
  return (
    <ScheduledTasks
      key={user.user_id}
      accountId={user.user_id}
      role={user.role}
    />
  );
}
