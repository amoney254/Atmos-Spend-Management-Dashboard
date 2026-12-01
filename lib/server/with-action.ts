import "server-only";
import { getRepositories } from "./repositories";
import type { ActionResult, DecisionResult, Repositories } from "@/lib/repositories/types";

type Result = ActionResult<unknown> | DecisionResult;
type Failure = { ok: false; code: "error"; message: string };

/**
 * Execute a validated action with repositories scoped to the signed-in company.
 * requireViewer (inside getRepositories) owns session/MFA redirects; keep setup
 * outside the catch so Next's control-flow exceptions retain their behavior.
 * Domain permissions and result messages remain owned by the repository/SQL.
 * prepare supports request-local resources (receipt storage) with the same
 * pre-execution error boundary as ordinary repository acquisition.
 */
export function withAction<R extends Result, C>(
  name: string, execute: (context: C) => Promise<R>,
  options: { errorMessage?: string; prepare: (repos: Repositories) => Promise<C> },
): Promise<R | Failure>;
export function withAction<R extends Result>(
  name: string, execute: (context: Repositories) => Promise<R>,
  options?: { errorMessage?: string },
): Promise<R | Failure>;
export async function withAction<R extends Result, C>(
  name: string,
  execute: (context: C) => Promise<R>,
  options: { errorMessage?: string; prepare?: (repos: Repositories) => Promise<C> } = {},
): Promise<R | Failure> {
  const repos = await getRepositories();
  const context = options.prepare ? await options.prepare(repos) : repos as C;
  try {
    return await execute(context);
  } catch (error) {
    console.error(name, error);
    return { ok: false, code: "error", message: options.errorMessage ?? "Couldn't save. Try again." };
  }
}
