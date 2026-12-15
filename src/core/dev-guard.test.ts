import { describe, expect, it } from "vitest";
import { isDevRequestAllowed, isLocalDatabaseHost } from "./dev-guard";

const OK = {
  nodeEnv: "development",
  databaseUrl: "postgresql://u:p@localhost:5432/db",
};

describe("isLocalDatabaseHost", () => {
  it("aceita hosts locais", () => {
    expect(isLocalDatabaseHost("postgresql://u:p@127.0.0.1:5432/db")).toBe(true);
    expect(isLocalDatabaseHost("postgresql://u:p@[::1]:5432/db")).toBe(true);
  });

  it("recusa host remoto, vazio ou invalido", () => {
    expect(isLocalDatabaseHost("postgresql://u:p@db.supabase.co:5432/db")).toBe(false);
    expect(isLocalDatabaseHost(undefined)).toBe(false);
    expect(isLocalDatabaseHost("nao e url")).toBe(false);
  });
});

describe("isDevRequestAllowed", () => {
  it("libera com tudo certo", () => {
    expect(isDevRequestAllowed(OK)).toBe(true);
  });

  it("recusa em producao", () => {
    expect(isDevRequestAllowed({ ...OK, nodeEnv: "production" })).toBe(false);
  });

  it("recusa banco remoto", () => {
    expect(
      isDevRequestAllowed({ ...OK, databaseUrl: "postgresql://u:p@db.supabase.co/db" }),
    ).toBe(false);
  });
});
