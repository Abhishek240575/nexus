import { useEffect } from 'react';
import { growthService } from '@/services/growth.service';
import { pendingAttribution, markAttributionSent } from '@/lib/attribution';

/** Once per browser, after sign-in: tell the server where this user came from. The server only accepts it for accounts under 7 days old. */
export function useAttribution() {
  useEffect(() => {
    const body = pendingAttribution();
    if (body === null) return;
    growthService.attribution(body).then(markAttributionSent).catch(() => undefined);
  }, []);
}
