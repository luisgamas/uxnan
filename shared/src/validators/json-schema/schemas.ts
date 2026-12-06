/**
 * JSON Schemas (draft-07) for runtime validation of messages at system
 * boundaries. Authored as typed TS objects (instead of standalone `.json`
 * files) so they are bundled, type-checked and import-attribute free.
 *
 * Source: architecture/02b-contracts-and-requirements.md §5 (validation).
 */
import type { SchemaObject } from 'ajv';
import { JSONRPC_VERSION, PAIRING_QR_VERSION } from '../../constants.js';

export const jsonRpcRequestSchema: SchemaObject = {
  $id: 'uxnan:jsonrpc-request',
  type: 'object',
  required: ['jsonrpc', 'id', 'method'],
  properties: {
    jsonrpc: { const: JSONRPC_VERSION },
    id: { type: ['string', 'integer'] },
    method: { type: 'string', minLength: 1 },
    params: { type: ['object', 'array'] },
  },
  additionalProperties: false,
};

export const jsonRpcResponseSchema: SchemaObject = {
  $id: 'uxnan:jsonrpc-response',
  type: 'object',
  required: ['jsonrpc', 'id'],
  properties: {
    jsonrpc: { const: JSONRPC_VERSION },
    id: { type: ['string', 'integer', 'null'] },
    result: {},
    error: {
      type: 'object',
      required: ['code', 'message'],
      properties: {
        code: { type: 'integer' },
        message: { type: 'string' },
        data: {},
      },
      additionalProperties: false,
    },
  },
  oneOf: [{ required: ['result'] }, { required: ['error'] }],
  additionalProperties: false,
};

export const e2eeEnvelopeSchema: SchemaObject = {
  $id: 'uxnan:e2ee-envelope',
  type: 'object',
  required: ['kind', 'sessionId', 'seq', 'nonce', 'ciphertext', 'tag'],
  properties: {
    kind: { const: 'encryptedEnvelope' },
    sessionId: { type: 'string', minLength: 1 },
    seq: { type: 'integer', minimum: 0 },
    nonce: { type: 'string', minLength: 1 },
    ciphertext: { type: 'string' },
    tag: { type: 'string', minLength: 1 },
  },
  additionalProperties: false,
};

export const pairingPayloadSchema: SchemaObject = {
  $id: 'uxnan:pairing-payload',
  type: 'object',
  required: ['v', 'sessionId', 'macDeviceId', 'macIdentityPublicKey', 'expiresAt', 'displayName'],
  // `relay` (object) and `hosts` (string[]) are optional transports — at least one.
  anyOf: [{ required: ['relay'] }, { required: ['hosts'] }],
  properties: {
    v: { const: PAIRING_QR_VERSION },
    relay: {
      type: 'object',
      required: ['url', 'routingId'],
      properties: {
        url: { type: 'string', pattern: '^wss?://[^/\\s]+$' },
        routingId: { type: 'string', pattern: '^[0-9a-f]{32}$' },
        ticket: { type: 'string', pattern: '^[A-Za-z0-9_-]{43}$' },
      },
      additionalProperties: false,
    },
    hosts: { type: 'array', items: { type: 'string', minLength: 1 }, minItems: 1 },
    sessionId: { type: 'string', minLength: 1 },
    macDeviceId: { type: 'string', minLength: 1 },
    macIdentityPublicKey: { type: 'string', minLength: 1 },
    expiresAt: { type: 'integer' },
    displayName: { type: 'string', minLength: 1 },
  },
  additionalProperties: false,
};

/**
 * `notifications/register` params: the phone's push token, its platform, the
 * public half of its X25519 push key and, optionally, its preferences.
 */
export const registerNotificationsParamsSchema: SchemaObject = {
  $id: 'uxnan:register-notifications-params',
  type: 'object',
  required: ['pushToken', 'platform', 'pushKey'],
  properties: {
    pushToken: { type: 'string', minLength: 1, maxLength: 4096, pattern: '^[A-Za-z0-9_:.-]+$' },
    platform: { enum: ['ios', 'android'] },
    pushKey: { type: 'string', pattern: '^[0-9a-f]{64}$' },
    preferences: {
      type: 'object',
      properties: {
        turnCompleted: { type: 'boolean' },
        turnError: { type: 'boolean' },
        needsInput: { type: 'boolean' },
      },
    },
  },
};
