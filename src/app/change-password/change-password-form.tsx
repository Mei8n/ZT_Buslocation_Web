"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

export default function ChangePasswordForm() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ): Promise<void> {
    event.preventDefault();
    setError("");

    const formData = new FormData(event.currentTarget);
    const newPassword = String(
      formData.get("newPassword") ?? "",
    );
    const confirmation = String(
      formData.get("confirmation") ?? "",
    );

    if (newPassword !== confirmation) {
      setError("新しいパスワードが一致しません");
      return;
    }

    setIsSubmitting(true);

    const response = await fetch(
      "/api/auth/change-password",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          currentPassword: formData.get("currentPassword"),
          newPassword,
        }),
      },
    );

    const result = (await response.json()) as {
      ok?: boolean;
      error?: string;
    };

    if (!response.ok) {
      setError(
        result.error ?? "パスワードの変更に失敗しました",
      );
      setIsSubmitting(false);
      return;
    }

    router.replace("/");
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit}>
      <div>
        <label htmlFor="currentPassword">
          現在のパスワード
        </label>
        <br />
        <input
          id="currentPassword"
          name="currentPassword"
          type="password"
          autoComplete="current-password"
          required
        />
      </div>

      <div>
        <label htmlFor="newPassword">
          新しいパスワード
        </label>
        <br />
        <input
          id="newPassword"
          name="newPassword"
          type="password"
          autoComplete="new-password"
          required
          minLength={12}
          maxLength={128}
        />
      </div>

      <div>
        <label htmlFor="confirmation">
          新しいパスワードの確認
        </label>
        <br />
        <input
          id="confirmation"
          name="confirmation"
          type="password"
          autoComplete="new-password"
          required
          minLength={12}
          maxLength={128}
        />
      </div>

      {error ? <p role="alert">{error}</p> : null}

      <button type="submit" disabled={isSubmitting}>
        {isSubmitting ? "変更中…" : "パスワードを変更"}
      </button>
    </form>
  );
}