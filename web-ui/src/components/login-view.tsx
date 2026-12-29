import { api } from "@/lib/api";
import { Login1 } from "@/components/login1";

export function LoginView({ onOk }: { onOk: (username: string) => void }) {
  return (
    <Login1
      heading="Login"
      logo={{
        url: "/",
        alt: "yang-pqc",
        title: "yang-pqc",
      }}
      buttonText="Login"
      onLogin={async (username, password) => {
        const d = await api<{ ok: boolean; username: string }>("/api/auth/login", {
          method: "POST",
          body: JSON.stringify({ username, password }),
        });
        onOk(d.username);
      }}
    />
  );
}