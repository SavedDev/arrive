import type { Device } from './auth';
import { body, HttpError, json, method } from './http';
import type { Env } from './types';

export async function updatePushTokens(request: Request, device: Device, env: Env) {
  method(request, 'PUT');
  const input = await body<{
    apnsToken?: string | null;
    liveActivityToken?: string | null;
    environment?: string;
  }>(request);
  const valid = (value: unknown) =>
    value == null || (typeof value === 'string' && /^[A-Fa-f0-9]{32,256}$/.test(value));
  if (
    !valid(input.apnsToken) ||
    !valid(input.liveActivityToken) ||
    !['sandbox', 'production'].includes(input.environment ?? '')
  )
    throw new HttpError(400, 'Invalid push token');
  // A token is only good in the push environment it came from (a development build's sandbox,
  // or TestFlight / App Store production). One left from the other environment, when this
  // update doesn't bring a new one, is dropped: kept, every push to it would fail.
  await env.DB.prepare(
    `UPDATE devices SET
    apns_token=CASE WHEN ?1 IS NOT NULL THEN ?1 WHEN apns_environment IS ?3 THEN apns_token ELSE NULL END,
    live_activity_token=CASE WHEN ?2 IS NOT NULL THEN ?2
      WHEN apns_environment IS ?3 THEN live_activity_token ELSE NULL END,
    apns_environment=?3,last_seen_at=?4 WHERE id=?5`,
  )
    .bind(
      input.apnsToken ?? null,
      input.liveActivityToken ?? null,
      input.environment,
      Date.now(),
      device.id,
    )
    .run();
  return json({ ok: true });
}
