import { z } from 'zod';
import {
  isJsonRpcRequest,
  isToolAllowed,
  type JsonRpcMessage,
  type JsonRpcResponse,
} from '@lemon-pairing/protocol';
import type { StudioMcpClient } from './studio-mcp';

/** JSON-RPC's own codes; unrelated to the pairing protocol. */
const METHOD_NOT_FOUND = -32601;
const INTERNAL_ERROR = -32603;

const callParamsSchema = z.object({
  name: z.string().min(1).max(128),
  arguments: z.record(z.string(), z.unknown()).optional(),
});

function failure(
  id: string | number | null,
  code: number,
  message: string,
): JsonRpcResponse {
  return { jsonrpc: '2.0', id, error: { code, message } };
}

/**
 * Answers one `tools/call` that the relay forwarded. The companion checks the
 * policy again before touching the Studio, so a compromised relay cannot widen
 * what Lemon may do (threat T2).
 */
export async function answerStudioCall(
  message: JsonRpcMessage,
  studio: StudioMcpClient | null,
): Promise<JsonRpcResponse> {
  if (!isJsonRpcRequest(message)) {
    return failure(
      message.id,
      INTERNAL_ERROR,
      'the relay sent a response, not a request',
    );
  }

  const id = message.id ?? null;
  if (message.method !== 'tools/call') {
    return failure(
      id,
      METHOD_NOT_FOUND,
      `the companion does not forward ${message.method}`,
    );
  }
  if (studio === null) {
    return failure(
      id,
      INTERNAL_ERROR,
      'no Studio is attached to this companion',
    );
  }

  const params = callParamsSchema.safeParse(message.params);
  if (!params.success) {
    return failure(
      id,
      METHOD_NOT_FOUND,
      'tools/call needs a tool name and an arguments object',
    );
  }

  const { name, arguments: args } = params.data;
  if (!isToolAllowed(name)) {
    return failure(
      id,
      METHOD_NOT_FOUND,
      `the companion does not forward ${name}`,
    );
  }

  try {
    const response = await studio.callTool(name, args ?? {});
    // Keep the relay's id, so its pending call resolves on ours.
    return { ...response, id };
  } catch (error) {
    return failure(
      id,
      INTERNAL_ERROR,
      error instanceof Error ? error.message : String(error),
    );
  }
}
