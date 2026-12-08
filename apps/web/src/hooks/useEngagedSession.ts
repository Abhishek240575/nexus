import { useEffect } from 'react';
import { growthService } from '@/services/growth.service';

/**
 * Reports one "engaged session" after the app has been visible for 30 seconds, then at most once
 * every 30 minutes (the server enforces the same limit). Opening the app for a few seconds does not count.
 */
export function useEngagedSession() {
  useEffect(() => {
    let visibleSeconds = 0;
    let lastSent = 0;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      visibleSeconds += 5;
      if (visibleSeconds >= 30 && Date.now() - lastSent > 30 * 60 * 1000) {
        lastSent = Date.now();
        visibleSeconds = 0;
        void growthService.engagedSession();
      }
    }, 5000);
    return () => window.clearInterval(timer);
  }, []);
}
