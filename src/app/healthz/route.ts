import { getAppVersion, getBuildId } from '@/lib/config';

/**
 * `GET /healthz` — liveness probe, mirroring the api's `/healthz` semantics.
 *
 * Consumers (the Docker HEALTHCHECK, container orchestrators, CI smoke tests)
 * treat HTTP 200 and `status === 'ok'` as the liveness signal; anything else
 * counts as unhealthy. `version` and `commit` name the running build, as the
 * browser bundle already does. Returns immediately with no I/O so probes can run
 * aggressively.
 *
 * @returns `{ status, version, commit }` with status 200.
 */
export function GET(): Response {
  return Response.json(
    { status: 'ok', version: getAppVersion(), commit: getBuildId() },
    { status: 200 },
  );
}
