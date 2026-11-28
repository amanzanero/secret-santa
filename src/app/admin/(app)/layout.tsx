import Link from "next/link";
import { logoutAction } from "@/app/admin/actions";
import { Snowflake } from "@/components/ui";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="border-b-4 border-sage-mid bg-midnight text-on-dark">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-8">
          <Link href="/admin" className="flex items-center gap-2.5 font-hand text-4xl font-bold">
            <Snowflake className="size-7 text-sage-mid" />
            Secret Santa
          </Link>
          <form action={logoutAction}>
            <button type="submit" className="min-h-10 rounded-full border-2 border-on-dark/40 px-4 text-sm font-bold whitespace-nowrap">
              Sign out
            </button>
          </form>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-8">{children}</main>
    </>
  );
}
