"use client";

import { Button, Flex, Text } from "@orcestr/ui";
import { useState } from "react";

import { AuthField, AuthTextField } from "./fields.js";
import { useAuthMessages } from "./i18n.js";

export function ChangePasswordForm({
  submit,
  pending = false,
  onCancel,
}: {
  submit: (payload: { currentPassword: string; newPassword: string }) => void;
  pending?: boolean;
  onCancel?: () => void;
}) {
  const copy = useAuthMessages().change;
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [repeatPassword, setRepeatPassword] = useState("");
  const mismatch = Boolean(repeatPassword && newPassword !== repeatPassword);
  const ready =
    !pending &&
    !!currentPassword &&
    newPassword.length >= 8 &&
    newPassword === repeatPassword;
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (ready) submit({ currentPassword, newPassword });
      }}
    >
      <Flex col g="3">
        <AuthField label={copy.currentPassword}>
          <AuthTextField
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            type="password"
            autoComplete="current-password"
            disabled={pending}
          />
        </AuthField>
        <AuthField label={copy.newPassword}>
          <AuthTextField
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            type="password"
            autoComplete="new-password"
            disabled={pending}
          />
        </AuthField>
        <AuthField label={copy.repeatPassword}>
          <AuthTextField
            value={repeatPassword}
            onChange={(e) => setRepeatPassword(e.target.value)}
            type="password"
            autoComplete="new-password"
            disabled={pending}
          />
        </AuthField>
        {mismatch ? (
          <Text tone="danger" fs={13}>
            {copy.mismatch}
          </Text>
        ) : null}
        <Flex col={!onCancel} g="2" j={onCancel ? "e" : undefined}>
          {onCancel && (
            <Button
              type="button"
              v="soft"
              tone="neutral"
              onClick={onCancel}
              disabled={pending}
            >
              {copy.cancel}
            </Button>
          )}
          <Button type="submit" size={3} loading={pending} disabled={!ready}>
            {pending ? copy.submitting : copy.submit}
          </Button>
        </Flex>
      </Flex>
    </form>
  );
}
