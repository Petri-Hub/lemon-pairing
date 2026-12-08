import { z } from 'zod';

const idSchema = z.union([z.string(), z.number(), z.null()]);

export const jsonRpcRequestSchema = z.looseObject({
  jsonrpc: z.literal('2.0'),
  id: idSchema.optional(),
  method: z.string().min(1).max(256),
  params: z.unknown().optional(),
});

export const jsonRpcErrorSchema = z.looseObject({
  code: z.number().int(),
  message: z.string(),
  data: z.unknown().optional(),
});

export const jsonRpcResponseSchema = z.looseObject({
  jsonrpc: z.literal('2.0'),
  id: idSchema,
  result: z.unknown().optional(),
  error: jsonRpcErrorSchema.optional(),
});

/**
 * The request goes first: it is the only message with `method`, so putting it
 * first keeps a request from being read as a response that happens to carry
 * extra keys. A response has no `method` and can only match the second branch.
 */
export const jsonRpcMessageSchema = z.union([
  jsonRpcRequestSchema,
  jsonRpcResponseSchema,
]);

export type JsonRpcRequest = z.infer<typeof jsonRpcRequestSchema>;
export type JsonRpcResponse = z.infer<typeof jsonRpcResponseSchema>;
export type JsonRpcMessage = z.infer<typeof jsonRpcMessageSchema>;

/**
 * Requests are the only message that carries `method`. The schemas are loose,
 * so that key survives parsing and this structural check still sees it.
 */
export function isJsonRpcRequest(
  message: JsonRpcMessage,
): message is JsonRpcRequest {
  return 'method' in message;
}
