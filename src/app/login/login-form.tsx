"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

export default function LoginForm() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ): Promise<void> {
    event.preventDefault();
    setError("");
    setIsSubmitting(true);

    const formData = new FormData(event.currentTarget);

    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        loginId: formData.get("loginId"),
        password: formData.get("password"),
      }),
    });

    const result = (await response.json()) as {
      ok?: boolean;
      mustChangePassword?: boolean;
      error?: string;
    };

    if (!response.ok) {
      setError(result.error ?? "ログインに失敗しました");
      setIsSubmitting(false);
      return;
    }

    router.replace(
      result.mustChangePassword ? "/change-password" : "/",
    );
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit}>
      <div>
        <label htmlFor="loginId">ログインID</label>
        <br />
        <input
          id="loginId"
          name="loginId"
          type="text"
          autoComplete="username"
          required
          maxLength={100}
        />
      </div>

      <div>
        <label htmlFor="password">パスワード</label>
        <br />
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
      </div>

      {error ? <p role="alert">{error}</p> : null}

      <button type="submit" disabled={isSubmitting}>
        {isSubmitting ? "ログイン中…" : "ログイン"}
      </button>
    </form>
  );
}