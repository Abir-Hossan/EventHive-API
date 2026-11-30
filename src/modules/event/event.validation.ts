import { z } from 'zod';
import { idParams } from '../../middleware/validate.middleware';
import { positiveInteger } from '../../types/principal';

const safeText = z.string().refine(value => !value.includes('\0'), 'Text cannot contain a null character');
const requiredText = z.string().trim().min(1).pipe(safeText);
const eventBody = z.strictObject({
  title: requiredText,
  description: requiredText,
  category: requiredText,
  date: z.iso.datetime({ offset: true }).transform((value, ctx) => {
    const date = new Date(value);
    if (!Number.isFinite(date.valueOf()) || date.getUTCFullYear() < 1 || date.getUTCFullYear() > 9999) {
      ctx.addIssue({ code: 'custom', message: 'Provide a valid date between years 0001 and 9999' });
      return z.NEVER;
    }
    return date.toISOString();
  }),
  location: requiredText,
  total_seats: positiveInteger,
  price: z.number().min(0).max(99999999.99).refine(value => /^\d+(?:\.\d{1,2})?$/.test(String(value)), {
    message: 'Price must have at most two decimal places',
  }).transform(value => value.toFixed(2)),
});

export const createEventRequest = z.object({ body: eventBody });
export const listEventsRequest = z.object({ query: z.object({ search: safeText.optional() }) });
export const eventIdRequest = z.object({ params: idParams });
export const updateEventRequest = eventIdRequest.extend({
  body: eventBody.partial().refine(body => Object.keys(body).length > 0, 'Provide at least one event field'),
});
export type CreateEvent = z.infer<typeof eventBody>;
export type UpdateEvent = z.infer<typeof updateEventRequest>['body'];
