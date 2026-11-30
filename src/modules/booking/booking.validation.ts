import { z } from 'zod';
import { idParams } from '../../middleware/validate.middleware';
import { positiveInteger } from '../../types/principal';

export const bookRequest = z.object({
  body: z.strictObject({ event_id: positiveInteger, tickets_booked: positiveInteger }),
});
export const cancelRequest = z.object({ params: idParams });
export type BookTickets = z.infer<typeof bookRequest>['body'];
