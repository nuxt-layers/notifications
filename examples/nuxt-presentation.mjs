// Use in a host's authenticated POST handler; verifyRequest must enforce session,
// same-origin/CSRF, operation limits and body bounds. Never expose worker methods.
import { notificationsPresentation } from '@nuxt-layers/notifications/presentation-server';
export const createHandler=(service,verifyRequest)=>notificationsPresentation(service,verifyRequest);
