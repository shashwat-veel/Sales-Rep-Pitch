import { Suspense } from "react";
import { login } from "../actions";
import { Logo } from "../logo";
import { button, card, input, label } from "../ui";

export const metadata = { title: "Sign in · Prospect report" };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="flex flex-1 items-center justify-center bg-(image:--hero) px-4 py-16">
      <div className={`${card} grid w-full max-w-md gap-6 p-[clamp(24px,5vw,40px)] shadow-sh2`}>
        <Logo />
        <div>
          <h1 className="text-[clamp(28px,4vw,34px)] font-semibold">Welcome back</h1>
          <p className="mt-1.5 text-sm text-muted">Sign in with your work email. Accounts are created by the super admin.</p>
        </div>
        <form action={login} className="grid gap-4">
          <Suspense>
            <LoginError searchParams={searchParams} />
          </Suspense>
          <label className={label}>
            Email
            <input name="email" type="email" autoComplete="username" required className={input} />
          </label>
          <label className={label}>
            Password
            <input name="password" type="password" autoComplete="current-password" required className={input} />
          </label>
          <button className={`${button} mt-1`}>Sign in</button>
        </form>
      </div>
    </main>
  );
}

async function LoginError({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const { error } = await searchParams;
  if (!error) return null;
  return (
    <p role="alert" className="rounded-[14px] border border-bad/30 bg-badb px-4 py-3 text-sm font-medium text-bad">
      Wrong email or password, or the account is disabled.
    </p>
  );
}
