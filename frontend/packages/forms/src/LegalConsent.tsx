"use client";

import { Button, Checkbox, Flex, Link, Modal, Text } from "@orcestr/ui";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { useAuthMessages } from "./i18n.js";
import {
  authLegalDocumentRevisionKey,
  type AuthLegalDocumentVersion,
} from "./legalConsentRevision.js";

export type AuthLegalDocument = AuthLegalDocumentVersion & {
  title: string;
  href: string;
  required?: boolean;
  acceptance: Record<string, unknown>;
  description?: ReactNode;
};

export type AuthLegalConsentOptions = {
  enabled?: boolean;
  documents: readonly AuthLegalDocument[];
  title?: ReactNode;
  description?: ReactNode;
  confirmLabel?: ReactNode;
  cancelLabel?: ReactNode;
  selectAllOnFirstDocumentCheck?: boolean;
  acceptedDocuments?: readonly AuthLegalDocumentVersion[];
  onCancel?: () => void;
  payloadKey?: string;
  buildPayload?: (
    documents: readonly AuthLegalDocument[],
  ) => Record<string, unknown>;
};

export type AuthLegalConsentDialogProps = {
  open: boolean;
  options: AuthLegalConsentOptions;
  selectedRevisions: ReadonlySet<string>;
  onDocumentChange: (document: AuthLegalDocument, checked: boolean) => void;
  onConfirm: () => void;
  onOpenChange: (open: boolean) => void;
};

type LegalAction = (
  acceptedDocuments: readonly AuthLegalDocument[],
) => void | Promise<void>;

export function buildAuthLegalPayload(
  options: AuthLegalConsentOptions | undefined,
  documents: readonly AuthLegalDocument[],
): Record<string, unknown> {
  if (!options) return {};
  if (options.buildPayload) return options.buildPayload(documents);
  return {
    [options.payloadKey ?? "accepted_legal_documents"]: documents.map(
      (document) => document.acceptance,
    ),
  };
}

export function useAuthLegalConsent(options?: AuthLegalConsentOptions) {
  const [open, setOpen] = useState(false);
  const [selectedRevisions, setSelectedRevisions] = useState<Set<string>>(
    () => new Set(),
  );
  const pending = useRef<
    ((documents: readonly AuthLegalDocument[] | null) => void) | null
  >(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      queueMicrotask(() => {
        if (!mounted.current) pending.current?.(null);
      });
    };
  }, []);

  const request = useCallback(
    async (action: LegalAction): Promise<boolean> => {
      const documents = options?.documents ?? [];
      if (options?.enabled === false || !documents.length) {
        await action([]);
        return true;
      }
      if (pending.current) return false;
      const known = new Set(
        options?.acceptedDocuments?.map(authLegalDocumentRevisionKey),
      );
      const matches = (doc: AuthLegalDocument) =>
        known.has(authLegalDocumentRevisionKey(doc));
      if (
        known.size &&
        documents.every((doc) => doc.required === false || matches(doc))
      ) {
        await action(documents.filter(matches));
        return true;
      }
      const accepted = await new Promise<readonly AuthLegalDocument[] | null>(
        (resolve) => {
          pending.current = resolve;
          setSelectedRevisions(known);
          setOpen(true);
        },
      );
      if (!accepted) return false;
      await action(accepted);
      return true;
    },
    [options],
  );

  const finish = useCallback(
    (accepted: readonly AuthLegalDocument[] | null) => {
      const resolve = pending.current;
      pending.current = null;
      setOpen(false);
      resolve?.(accepted);
      if (resolve && !accepted) options?.onCancel?.();
    },
    [options?.onCancel],
  );

  const onOpenChange = useCallback(
    (next: boolean) => {
      if (!next) finish(null);
    },
    [finish],
  );

  const onDocumentChange = useCallback(
    (document: AuthLegalDocument, checked: boolean) => {
      const revision = authLegalDocumentRevisionKey(document);
      setSelectedRevisions((current) => {
        if (
          options?.selectAllOnFirstDocumentCheck &&
          document.id === options.documents[0]?.id
        ) {
          return new Set(
            checked ? options.documents.map(authLegalDocumentRevisionKey) : [],
          );
        }
        const next = new Set(current);
        if (checked) next.add(revision);
        else next.delete(revision);
        return next;
      });
    },
    [options],
  );

  useEffect(() => {
    if (!open) return;
    const current = new Set(
      options?.documents.map(authLegalDocumentRevisionKey),
    );
    setSelectedRevisions((previous) => {
      if ([...previous].every((key) => current.has(key))) return previous;
      return new Set([...previous].filter((key) => current.has(key)));
    });
  }, [open, options?.documents]);

  const onConfirm = useCallback(() => {
    const documents = options?.documents ?? [];
    if (
      !documents.length ||
      documents.some(
        (doc) =>
          doc.required !== false &&
          !selectedRevisions.has(authLegalDocumentRevisionKey(doc)),
      )
    )
      return;
    finish(
      documents.filter((doc) =>
        selectedRevisions.has(authLegalDocumentRevisionKey(doc)),
      ),
    );
  }, [options, selectedRevisions, finish]);

  const dialog = useMemo(
    () =>
      options ? (
        <AuthLegalConsentDialog
          open={open}
          options={options}
          selectedRevisions={selectedRevisions}
          onDocumentChange={onDocumentChange}
          onConfirm={onConfirm}
          onOpenChange={onOpenChange}
        />
      ) : null,
    [
      open,
      options,
      selectedRevisions,
      onDocumentChange,
      onConfirm,
      onOpenChange,
    ],
  );
  return { request, dialog };
}

export function AuthLegalConsentDialog({
  open,
  options,
  selectedRevisions,
  onDocumentChange,
  onConfirm,
  onOpenChange,
}: AuthLegalConsentDialogProps) {
  const copy = useAuthMessages().legal;
  const titleId = useId();
  const descriptionId = useId();
  const requiredAccepted = options.documents
    .filter((document) => document.required !== false)
    .every((document) =>
      selectedRevisions.has(authLegalDocumentRevisionKey(document)),
    );

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      maxWidth={520}
      ariaLabelledBy={titleId}
      ariaDescribedBy={descriptionId}
    >
      <Modal.Header>
        <Text id={titleId} fw={700} fs={20}>
          {options.title ?? copy.title}
        </Text>
      </Modal.Header>
      <Modal.Body>
        <Flex col g="3">
          <Text id={descriptionId} tone="neutral">
            {options.description ?? copy.description}
          </Text>
          {options.documents.map((document, index) => {
            const revision = authLegalDocumentRevisionKey(document);
            const inputId = `${titleId}-document-${index}`;
            return (
              <Flex key={document.id} g="2" style={{ position: "relative" }}>
                <Checkbox
                  id={inputId}
                  checked={selectedRevisions.has(revision)}
                  onCheckedChange={(checked) =>
                    onDocumentChange(document, checked)
                  }
                  aria-label={`${copy.acceptPrefix} ${document.title}`}
                />
                <Flex
                  asChild
                  col
                  g="1"
                  style={{ flex: 1, cursor: "pointer", userSelect: "none" }}
                >
                  <label htmlFor={inputId}>
                    <span
                      aria-hidden="true"
                      style={{ position: "absolute", inset: 0 }}
                    />
                    <Text>
                      {copy.acceptPrefix}{" "}
                      <Link
                        href={document.href}
                        target="_blank"
                        rel="noreferrer"
                        color="var(--oui-primary-text)"
                        underline="always"
                        style={{ position: "relative" }}
                      >
                        {document.title}
                      </Link>
                      {document.required === false ? ` (${copy.optional})` : ""}
                    </Text>
                    <Text fs={12} tone="neutral">
                      {copy.version}: {document.version}
                    </Text>
                    {document.description && (
                      <Text fs={12} tone="neutral">
                        {document.description}
                      </Text>
                    )}
                  </label>
                </Flex>
              </Flex>
            );
          })}
        </Flex>
      </Modal.Body>
      <Modal.Footer>
        <Flex g="2" j="e">
          <Button type="button" v="soft" onClick={() => onOpenChange(false)}>
            {options.cancelLabel ?? copy.cancel}
          </Button>
          <Button
            type="button"
            disabled={!options.documents.length || !requiredAccepted}
            onClick={onConfirm}
          >
            {options.confirmLabel ?? copy.confirm}
          </Button>
        </Flex>
      </Modal.Footer>
    </Modal>
  );
}
