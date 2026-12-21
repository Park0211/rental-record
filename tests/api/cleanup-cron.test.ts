import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../apps/api/src/app.js';
import { createHarness, type Harness } from './helpers.js';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => {
  await h?.close();
});

describe('scheduled cleanup', () => {
  it('requires the configured bearer secret before running cleanup', async () => {
    const secret = 'a-secret-longer-than-16-characters';
    const app = createApp({
      db: h.db,
      storage: h.storage,
      config: { ...h.config, cronSecret: secret },
    });
    await request(app).get('/api/cron/cleanup').expect(401);
    await request(app).get('/api/cron/cleanup').set('Authorization', 'Bearer wrong').expect(401);
    const response = await request(app)
      .get('/api/cron/cleanup')
      .set('Authorization', `Bearer ${secret}`)
      .expect(200);
    expect(response.body.failures).toBe(0);
    expect(response.body).toHaveProperty('deletedStays');
  });
});
