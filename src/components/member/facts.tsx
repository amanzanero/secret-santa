import { formatBudget, formatDay } from "@/lib/format";
import { Label } from "../ui";

export function Facts({ budget, exchangeDate }: { budget: number; exchangeDate: string }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-3 text-center">
      <div className="rounded-2xl bg-silver-frost px-5 py-3">
        <dt>
          <Label>Budget</Label>
        </dt>
        <dd className="font-hand text-4xl font-bold">{formatBudget(budget)}</dd>
      </div>
      <div className="flex flex-col justify-center rounded-2xl bg-silver-frost p-3">
        <dt>
          <Label>Exchange day</Label>
        </dt>
        <dd className="text-lg/snug font-extrabold">{formatDay(exchangeDate)}</dd>
      </div>
    </dl>
  );
}
