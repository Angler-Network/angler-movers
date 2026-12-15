import { z } from 'zod';
import { noteDraftSchema } from '../../model.ts';

/** JSON Schema of `NoteDraft`, sent to the model so it answers in that shape. */
export const noteDraftJsonSchema: Record<string, unknown> = (() => {
  const { $schema: _dialect, ...schema } = z.toJSONSchema(noteDraftSchema, { io: 'output' });
  return schema;
})();
