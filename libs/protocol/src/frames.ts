import { z } from 'zod';
import { jsonRpcMessageSchema } from './jsonrpc';

export const PROTOCOL_VERSION = 1;

export const MAX_STUDIO_TOOL_BYTES = 64 * 1024;

/**
 * One tool as the Studio MCP describes it. Extra MCP metadata (such as title,
 * outputSchema, annotations and _meta) passes through untouched within the size
 * cap so new Studio MCP fields reach Lemon without protocol changes.
 */
export const studioToolSchema = z
  .looseObject({
    name: z.string().min(1).max(128),
    description: z.string().max(4096).optional(),
    inputSchema: z.record(z.string(), z.unknown()).optional(),
  })
  .refine(
    (tool) =>
      Buffer.byteLength(JSON.stringify(tool), 'utf8') <= MAX_STUDIO_TOOL_BYTES,
    { error: 'studio tool definition exceeds size limit' },
  );

export type StudioTool = z.infer<typeof studioToolSchema>;

/** Studio screenshots travel through the pipe, so the cap is generous. */
export const MAX_MCP_MESSAGE_BYTES = 4 * 1024 * 1024;
export const MAX_FRAME_BYTES = MAX_MCP_MESSAGE_BYTES + 16 * 1024;

export const companionFrameSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('hello'),
    protocol: z.literal(PROTOCOL_VERSION),
    companionId: z.string().min(8).max(64),
    label: z.string().min(1).max(80),
    platform: z.string().min(1).max(40),
    companionVersion: z.string().min(1).max(32).optional(),
    studio: z.object({
      connected: z.boolean(),
      tools: z.array(studioToolSchema).max(512),
    }),
  }),
  z.object({
    type: z.literal('mcp'),
    requestId: z.string().min(1).max(64),
    message: jsonRpcMessageSchema,
  }),
  z.object({ type: z.literal('ping') }),
]);

export const relayFrameSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('welcome'),
    protocol: z.literal(PROTOCOL_VERSION),
    connectionId: z.string().min(1),
    threadId: z.string().min(1),
  }),
  z.object({
    type: z.literal('mcp'),
    requestId: z.string().min(1).max(64),
    message: jsonRpcMessageSchema,
  }),
  z.object({ type: z.literal('pong') }),
  z.object({
    type: z.literal('error'),
    requestId: z.string().min(1).max(64).optional(),
    message: z.string().max(1024),
  }),
]);

export type CompanionFrame = z.infer<typeof companionFrameSchema>;
export type RelayFrame = z.infer<typeof relayFrameSchema>;

/**
 * Size is checked before parsing so a hostile peer cannot make us allocate a
 * large JSON tree; any failure is a dropped frame, never a default.
 */
function parseFrame<T>(schema: z.ZodType<T>, value: string): T | null {
  if (Buffer.byteLength(value, 'utf8') > MAX_FRAME_BYTES) return null;

  let decoded: unknown;
  try {
    decoded = JSON.parse(value);
  } catch {
    return null;
  }

  const parsed = schema.safeParse(decoded);
  return parsed.success ? parsed.data : null;
}

export function parseCompanionFrame(value: string): CompanionFrame | null {
  return parseFrame(companionFrameSchema, value);
}

export function parseRelayFrame(value: string): RelayFrame | null {
  return parseFrame(relayFrameSchema, value);
}
