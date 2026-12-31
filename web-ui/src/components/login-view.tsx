import { api } from "@/lib/api";
import type { AuthProfile } from "@/components/change-password-dialog";
import { Login1 } from "@/components/login1";

export function LoginView({ onOk }: { onOk: (profile: AuthProfile) => void }) {
  return (
    <Login1
      heading="Login"
      logo={{
        url: "/",
        alt: "Yang PQC",
        title: "Yang PQC",
      }}
      buttonText="Login"
      onLogin={async (username, password) => {
        const d = await api<AuthProfile & { ok: boolean }>("/api/auth/login", {
          method: "POST",
          body: JSON.stringify({ username, password }),
        });
        onOk({
          username: d.username,
          must_change_password: d.must_change_password,
          role: d.role,
        });
      }}
    />
  );
}