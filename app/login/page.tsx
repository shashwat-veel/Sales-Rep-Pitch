import { Suspense } from "react";
import { login } from "../actions";
import { button, input } from "../ui";

export const metadata = { title: "Sign in · Prospect report" };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="mx-auto w-full max-w-sm px-4 py-16">
      <h1 className="text-2xl font-semibold tracking-tight">Sign in</h1>
      <p className="mt-1 text-sm text-zinc-500">Accounts are created by the super admin.</p>
      <form action={login} className="mt-6 grid gap-3">
        <Suspense>
          <LoginError searchParams={searchParams} />
        </Suspense>
        <label className="grid gap-1 text-sm font-medium">
          Email
          <input name="email" type="email" autoComplete="username" required className={input} />
        </label>
        <label className="grid gap-1 text-sm font-medium">
          Password
          <input name="password" type="password" autoComplete="current-password" required className={input} />
        </label>
        <button className={button}>Sign in</button>
      </form>
    </main>
  );
}

async function LoginError({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const { error } = await searchParams;
  if (!error) return null;
  return (
    <p role="alert" className="rounded-md border border-red-300 bg-red-50 p-2 text-sm text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200">
      Wrong email or password, or the account is disabled.
    </p>
  );
}
