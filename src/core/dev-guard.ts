const LOCAL_DB_HOSTS = ["localhost", "127.0.0.1", "::1", "[::1]", "host.docker.internal"];

export type DevGuardInput = {
  nodeEnv?: string;
  databaseUrl?: string;
};

export function getDatabaseHost(databaseUrl: string | undefined): string | null {
  if (!databaseUrl) return null;
  try {
    return new URL(databaseUrl).hostname.toLowerCase();
  } catch {
    return null;
  }
}

export function isLocalDatabaseHost(databaseUrl: string | undefined): boolean {
  const host = getDatabaseHost(databaseUrl);
  return host !== null && LOCAL_DB_HOSTS.includes(host);
}

// Checagens que nao dependem de conta alvo; qualquer falha vira 404.
export function isDevRequestAllowed(input: DevGuardInput): boolean {
  if (input.nodeEnv === "production") return false;
  if (!isLocalDatabaseHost(input.databaseUrl)) return false;
  return true;
}
