import { useState } from "react";
import { Shield } from "lucide-react";
import { cn } from "cn";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/password-input";

interface Login1Props {
  heading?: string;
  logo: {
    url: string;
    src?: string;
    alt: string;
    title?: string;
    className?: string;
  };
  buttonText?: string;
  signupText?: string;
  signupUrl?: string;
  className?: string;
  onLogin: (username: string, password: string) => Promise<void>;
}

const Login1 = ({
  heading = "Login",
  logo,
  buttonText = "Login",
  signupText,
  signupUrl,
  className,
  onLogin,
}: Login1Props) => {
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  return (
    <section className={cn("h-screen bg-muted", className)}>
      <div className="flex h-full items-center justify-center">
        <div className="flex flex-col items-center gap-6 lg:justify-start">
          <a
            href={logo.url}
            className="flex flex-col items-center gap-2 text-center text-foreground"
            onClick={(e) => e.preventDefault()}
          >
            {logo.src ? (
              <img
                src={logo.src}
                alt={logo.alt}
                title={logo.title}
                className={cn("h-12 dark:invert", logo.className)}
              />
            ) : (
              <span className="flex size-12 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm [&_svg]:size-6">
                <Shield aria-hidden />
              </span>
            )}
            {logo.title ? (
              <span className="text-lg font-semibold tracking-tight">{logo.title}</span>
            ) : null}
          </a>
          <form
            className="flex w-full max-w-sm min-w-sm flex-col items-center gap-y-4 rounded-md border border-muted bg-background px-6 py-8 shadow-md"
            onSubmit={(e) => {
              e.preventDefault();
              setError(null);
              setPending(true);
              onLogin(username, password)
                .catch((err) => setError(err instanceof Error ? err.message : String(err)))
                .finally(() => setPending(false));
            }}
          >
            {heading ? <h1 className="text-xl font-semibold">{heading}</h1> : null}
            <Input
              type="text"
              name="username"
              placeholder="Username"
              className="text-sm"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
            <PasswordInput
              name="password"
              placeholder="Password"
              className="text-sm"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            {error ? <p className="w-full text-sm text-destructive">{error}</p> : null}
            <Button type="submit" className="w-full" disabled={pending}>
              {pending ? "Signing in…" : buttonText}
            </Button>
          </form>
          {signupText && signupUrl ? (
            <div className="flex justify-center gap-1 text-sm text-muted-foreground">
              <p>{signupText}</p>
              <a href={signupUrl} className="font-medium text-primary hover:underline">
                Sign up
              </a>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
};

export { Login1 };