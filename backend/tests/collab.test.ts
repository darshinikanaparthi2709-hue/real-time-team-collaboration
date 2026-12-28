import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app';

describe('SyncDesk Socket.io Backend', () => {
  it('health reports socket.io realtime support', async () => {
    const r = await request(app).get('/api/v1/health');
    expect(r.status).toBe(200);
    expect(r.body.realtime).toBe('socket.io');
  });
  it('protects workspace endpoints', async () => {
    const r = await request(app).get('/api/v1/workspaces');
    expect(r.status).toBe(401);
  });
});
