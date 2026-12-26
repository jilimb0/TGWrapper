import { describe, it, expect, vi, beforeEach } from 'vitest';
import { DynamoDBClient, GetItemCommand, PutItemCommand, DeleteItemCommand } from '@aws-sdk/client-dynamodb';
import { DynamoDBSessionAdapter } from '../src/dynamodb-session-adapter.js';

interface TestSession {
  version: number;
  value: string;
}

describe('DynamoDBSessionAdapter', () => {
  let adapter: DynamoDBSessionAdapter<TestSession>;
  let mockSend: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockSend = vi.fn();
    adapter = new DynamoDBSessionAdapter({
      client: { send: mockSend, destroy: vi.fn() } as unknown as DynamoDBClient,
      tenantId: 't1',
      botId: 'b1',
    });
  });

  describe('get', () => {
    it('returns null for missing key', async () => {
      mockSend.mockResolvedValue({ Item: undefined });
      const result = await adapter.get('missing');
      expect(result).toBeNull();
    });

    it('returns parsed session', async () => {
      mockSend.mockResolvedValue({
        Item: {
          pk: { S: 'session:t1:b1:k1' },
          sk: { S: 'k1' },
          value: { M: { version: { N: '2' }, value: { S: 'hello' } } },
          version: { N: '2' },
        },
      });
      const result = await adapter.get('k1');
      expect(result).toEqual({ version: 2, value: 'hello' });
    });
  });

  describe('set', () => {
    it('stores a session', async () => {
      mockSend.mockResolvedValue({});
      await expect(adapter.set('k1', { version: 1, value: 'data' })).resolves.toBeUndefined();
      expect(mockSend).toHaveBeenCalledOnce();
      const cmd = mockSend.mock.calls[0][0];
      expect(cmd).toBeInstanceOf(PutItemCommand);
    });
  });

  describe('delete', () => {
    it('deletes a session', async () => {
      mockSend.mockResolvedValue({});
      await expect(adapter.delete('k1')).resolves.toBeUndefined();
      expect(mockSend).toHaveBeenCalledOnce();
      const cmd = mockSend.mock.calls[0][0];
      expect(cmd).toBeInstanceOf(DeleteItemCommand);
    });
  });

  describe('getWithVersion', () => {
    it('returns version with value', async () => {
      mockSend.mockResolvedValue({
        Item: {
          pk: { S: 'session:t1:b1:k1' },
          sk: { S: 'k1' },
          value: { M: { version: { N: '3' }, value: { S: 'v3' } } },
          version: { N: '3' },
        },
      });
      const result = await adapter.getWithVersion('k1');
      expect(result).toEqual({ value: { version: 3, value: 'v3' }, version: 3 });
    });

    it('returns null when session not found', async () => {
      mockSend.mockResolvedValue({ Item: undefined });
      const result = await adapter.getWithVersion('missing');
      expect(result).toBeNull();
    });
  });

  describe('compareAndSet', () => {
    it('creates session when expectedVersion is 0 and no existing session', async () => {
      mockSend.mockResolvedValue({});
      const result = await adapter.compareAndSet('k1', 0, { version: 1, value: 'first' });
      expect(result).toEqual({ ok: true });
    });

    it('fails creation when session already exists (expectedVersion 0)', async () => {
      const conditionalError = new Error('ConditionalCheckFailedException');
      conditionalError.name = 'ConditionalCheckFailedException';
      // First send fails, then getWithVersion returns existing session
      mockSend
        .mockRejectedValueOnce(conditionalError)
        .mockResolvedValueOnce({
          Item: {
            pk: { S: 'session:t1:b1:k1' },
            sk: { S: 'k1' },
            value: { M: { version: { N: '1' }, value: { S: 'existing' } } },
            version: { N: '1' },
          },
        });
      const result = await adapter.compareAndSet('k1', 0, { version: 1, value: 'new' });
      expect(result.ok).toBe(false);
      expect(result.current).toBeDefined();
      expect(result.current!.version).toBe(1);
    });

    it('succeeds when version matches', async () => {
      mockSend.mockResolvedValue({});
      const result = await adapter.compareAndSet('k1', 1, { version: 2, value: 'updated' });
      expect(result).toEqual({ ok: true });
    });

    it('fails when version does not match', async () => {
      const conditionalError = new Error('ConditionalCheckFailedException');
      conditionalError.name = 'ConditionalCheckFailedException';
      mockSend
        .mockRejectedValueOnce(conditionalError)
        .mockResolvedValueOnce({
          Item: {
            pk: { S: 'session:t1:b1:k1' },
            sk: { S: 'k1' },
            value: { M: { version: { N: '2' }, value: { S: 'current' } } },
            version: { N: '2' },
          },
        });
      const result = await adapter.compareAndSet('k1', 1, { version: 3, value: 'should-fail' });
      expect(result.ok).toBe(false);
      expect(result.current!.version).toBe(2);
    });

    it('throws non-conditional errors', async () => {
      const otherError = new Error('NetworkError');
      mockSend.mockRejectedValueOnce(otherError);
      await expect(
        adapter.compareAndSet('k1', 0, { version: 1, value: 'x' }),
      ).rejects.toThrow('NetworkError');
    });
  });

  describe('destroy', () => {
    it('closes the DynamoDB client', () => {
      expect(() => adapter.destroy()).not.toThrow();
    });
  });

  describe('create condition and expiry', () => {
    const item = (ttl: number) => ({
      Item: {
        value: { M: { version: { N: '2' }, value: { S: 'old' } } },
        version: { N: '2' },
        ttl: { N: String(ttl) },
      },
    });
    const nowSeconds = () => Math.floor(Date.now() / 1000);

    it('never sends an empty ExpressionAttributeValues, which DynamoDB rejects', async () => {
      mockSend.mockResolvedValue({});
      await adapter.compareAndSet('k1', 0, { version: 1, value: 'first' });
      const { input } = mockSend.mock.calls[0][0];
      expect(input.ConditionExpression).toBe('attribute_not_exists(#pk) OR #ttl <= :now');
      expect(input.ExpressionAttributeNames).toEqual({ '#pk': 'pk', '#ttl': 'ttl' });
      expect(Number(input.ExpressionAttributeValues[':now'].N)).toBeCloseTo(nowSeconds(), -1);
    });

    it('does not serve an expired session that DynamoDB has not deleted yet', async () => {
      mockSend.mockResolvedValue(item(nowSeconds() - 1));
      expect(await adapter.get('k1')).toBeNull();
      expect(await adapter.getWithVersion('k1')).toBeNull();
      mockSend.mockResolvedValue(item(nowSeconds() + 60));
      expect(await adapter.get('k1')).toEqual({ version: 2, value: 'old' });
    });
  });
});
