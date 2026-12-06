"use client";

import type {
  AuthClient,
  AuthClientContract,
  AuthUser,
} from "@orcestr/auth-core";
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
} from "@tanstack/react-query";
import { createContext, useContext, type ReactNode } from "react";

export const AUTH_USER_QUERY_KEY = ["current-user"] as const;
const AuthContext = createContext<AuthClientContract<AuthUser> | null>(null);

export function AuthProvider<TUser extends AuthUser>({
  client,
  children,
}: {
  client: AuthClientContract<TUser>;
  children: ReactNode;
}) {
  return (
    <AuthContext.Provider value={client}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuthClient<
  TUser extends AuthUser = AuthUser,
  TClient extends AuthClientContract<TUser> = AuthClient<TUser>,
>(): TClient {
  const value = useContext(AuthContext);
  if (!value) throw new Error("AuthProvider is missing.");
  return value as TClient;
}

export function currentUserQueryOptions<TUser extends AuthUser>(client: AuthClientContract<TUser>) {
  return {
    queryKey: AUTH_USER_QUERY_KEY,
    queryFn: () => client.me(),
    retry: false,
    staleTime: 30_000,
  };
}

export function useCurrentUser<TUser extends AuthUser = AuthUser>() {
  return useQuery(currentUserQueryOptions(useAuthClient<TUser>()));
}

export function useLogin<
  TUser extends AuthUser = AuthUser,
>(options?: { onError?: (error: Error) => void }): UseMutationResult<
  { user: TUser },
  Error,
  {
    username: string;
    password: string;
    extraPayload?: Record<string, unknown>;
  }
> {
  const client = useAuthClient<TUser>();
  const queryClient = useQueryClient();
  return useMutation({
    onError: options?.onError,
    mutationFn: ({ username, password, extraPayload }) =>
      client.login(username, password, extraPayload),
    onSuccess: ({ user }) => {
      queryClient.setQueryData(AUTH_USER_QUERY_KEY, user);
    },
  });
}

export function useRegister<TUser extends AuthUser = AuthUser>() {
  const client = useAuthClient<TUser>();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: Record<string, unknown>) => client.register(payload),
    onSuccess: ({ user }) =>
      queryClient.setQueryData(AUTH_USER_QUERY_KEY, user),
  });
}

export function useLogout() {
  const client = useAuthClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => client.logout(),
    onSuccess: () =>
      queryClient.removeQueries({ queryKey: AUTH_USER_QUERY_KEY }),
  });
}

export function usePasswordResetRequest() {
  const client = useAuthClient();
  return useMutation({
    mutationFn: (email: string) => client.requestPasswordReset(email),
  });
}

export function usePasswordResetConfirm() {
  const client = useAuthClient();
  return useMutation({
    mutationFn: (payload: { email: string; code: string; password: string }) =>
      client.confirmPasswordReset(payload),
  });
}

export function useEmailVerification() {
  const client = useAuthClient();
  const queryClient = useQueryClient();
  const send = useMutation({ mutationFn: () => client.sendVerificationCode() });
  const confirm = useMutation({
    mutationFn: (code: string) => client.confirmEmail(code),
    onSuccess: (user) => queryClient.setQueryData(AUTH_USER_QUERY_KEY, user),
  });
  return { send, confirm };
}
