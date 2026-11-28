import { Card, Snowflake, StitchedDivider } from "./ui";

export function InvalidLink() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col justify-center px-5 py-10">
      <Card className="text-center">
        <Snowflake className="mx-auto size-14 text-snow" />
        <h1 className="mt-3 font-hand text-5xl font-bold">This link got lost in the snow</h1>
        <StitchedDivider className="my-5" />
        <p className="text-xl">It doesn’t work. It may have been replaced with a new one, or part of it was cut off when copied.</p>
        <p className="mt-3 text-xl text-midnight-soft">Ask the person who sent it for your latest link.</p>
      </Card>
    </main>
  );
}
