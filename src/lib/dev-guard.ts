import { isDevRequestAllowed } from "../core/dev-guard";
import { isTestPhone } from "../core/fake-phone";
import { getTestPhonePrefix } from "./fake-phone-config";
import { findUserById } from "../repo/users.repo";

const NOT_FOUND = (): Response => new Response(null, { status: 404 });

// Chamada no topo de toda rota /api/dev/*. Devolve a resposta 404 quando
// qualquer checagem falha, ou null quando a rota pode seguir.
export async function assertDevRequest(
  targetUserId?: string,
): Promise<Response | null> {
  const isAllowed = isDevRequestAllowed({
    nodeEnv: process.env.NODE_ENV,
    databaseUrl: process.env.DATABASE_URL,
  });
  if (!isAllowed) return NOT_FOUND();

  if (targetUserId) {
    const user = await findUserById(targetUserId);
    if (!isTestPhone(user?.phone, getTestPhonePrefix())) return NOT_FOUND();
  }
  return null;
}
