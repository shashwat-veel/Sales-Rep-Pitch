/** Business pipeline. Edit this list to change the statuses; order is the order shown in the UI. */
export const PIPELINE = [
  { id: "new", label: "New lead", next: "Start research", empty: "No new leads" },
  { id: "researching", label: "Researching", next: "Finish research", empty: "No leads in research" },
  { id: "research_complete", label: "Research complete", next: "Book a meeting", empty: "No completed research" },
  { id: "meeting_scheduled", label: "Meeting scheduled", next: "Prepare for meeting", empty: "No meetings scheduled" },
  { id: "proposal_sent", label: "Proposal sent", next: "Follow up on proposal", empty: "No proposals sent" },
  { id: "won", label: "Joined Veel", next: "Start onboarding", empty: "No leads joined yet" },
  { id: "lost", label: "Not interested", next: "View notes", empty: "No leads marked not interested" },
  { id: "on_hold", label: "On hold", next: "Reconnect", empty: "No leads on hold" },
] as const;

export type BusinessStatus = (typeof PIPELINE)[number]["id"];
export const BUSINESS_STATUSES = PIPELINE.map((s) => s.id) as BusinessStatus[];
/** Moving to these needs a reason. */
export const NOTE_REQUIRED: readonly string[] = ["lost", "on_hold"];
/** Stages that count as closed or paused; every other stage is an active lead. */
export const INACTIVE: BusinessStatus[] = ["won", "lost", "on_hold"];
export const FOLLOW_UPS = [
  { id: "overdue", label: "Overdue" },
  { id: "today", label: "Due today" },
  { id: "upcoming", label: "Upcoming" },
  { id: "none", label: "No follow-up scheduled" },
] as const;
/** Stages removed in Dec 2026 (npm run migrate moves businesses off them); old history entries still show these names. */
const RETIRED: Record<string, string> = { creators_lined_up: "Creators lined up", negotiation: "Negotiation" };
export const statusLabel = (id: string | null | undefined) => PIPELINE.find((s) => s.id === id)?.label ?? (id && RETIRED[id]) ?? id ?? "–";

export type ActionItem = { text: string; assignee: string; dueDate: Date | null; done: boolean };

/**
 * One action item per line: `[x] Send deck @sam due:2026-12-20`.
 * `[x]` marks it done, `@name` is the assignee, `due:YYYY-MM-DD` the due date; all optional.
 */
export function parseActionItems(text: string): ActionItem[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const done = /^\[x\]/i.test(line);
      const due = line.match(/\bdue:(\d{4}-\d{2}-\d{2})\b/);
      const who = line.match(/(?:^|\s)@([\w.-]+)/);
      const rest = line
        .replace(/^\[[ x]?\]\s*/i, "")
        .replace(/\bdue:\d{4}-\d{2}-\d{2}\b/, "")
        .replace(/(?:^|\s)@[\w.-]+/, " ")
        .replace(/\s+/g, " ")
        .trim();
      const dueDate = due && !isNaN(Date.parse(due[1])) ? new Date(due[1]) : null;
      return { text: rest, assignee: who?.[1] ?? "", dueDate, done };
    })
    .filter((i) => i.text);
}

export function formatActionItems(items: ActionItem[]): string {
  return items
    .map((i) =>
      [i.done ? "[x]" : "[ ]", i.text, i.assignee && `@${i.assignee}`, i.dueDate && `due:${new Date(i.dueDate).toISOString().slice(0, 10)}`]
        .filter(Boolean)
        .join(" "),
    )
    .join("\n");
}
