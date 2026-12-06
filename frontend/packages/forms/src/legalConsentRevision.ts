export type AuthLegalDocumentVersion = {
  id: string;
  version: string;
  language?: string;
  contentHash?: string;
};

export function authLegalDocumentRevisionKey(
  document: AuthLegalDocumentVersion,
): string {
  return JSON.stringify([
    document.id,
    document.version,
    document.language,
    document.contentHash,
  ]);
}
