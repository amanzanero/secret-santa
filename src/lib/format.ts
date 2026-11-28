/** The date column is a plain day ("2026-12-19"), so format it in UTC to keep that day. */
export function formatDay(day: string) {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${day}T00:00:00Z`));
}

export const formatBudget = (dollars: number) => `$${dollars.toLocaleString("en-US")}`;
