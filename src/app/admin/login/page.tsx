import { redirect } from "next/navigation";
import { LoginForm } from "@/components/admin/login-form";
import { Card, Label, Snowflake, StitchedDivider } from "@/components/ui";
import { isAdmin } from "@/server/context";

export const dynamic = "force-dynamic";

export default async function Login() {
  if (await isAdmin()) redirect("/admin");
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 py-10">
      <Card>
        <Snowflake className="mx-auto size-12 text-sage-deep" />
        <h1 className="mt-2 text-center font-hand text-6xl font-bold">Secret Santa</h1>
        <Label className="mt-1 text-center">Admin sign in</Label>
        <StitchedDivider className="my-6" />
        <LoginForm />
      </Card>
    </main>
  );
}
