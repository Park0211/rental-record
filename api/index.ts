import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApp } from '../apps/api/src/app.js';
import { readConfig } from '../apps/api/src/config.js';
import { createDatabase } from '../apps/api/src/db.js';
import { createStorage } from '../apps/api/src/storage.js';

let appPromise: Promise<ReturnType<typeof createApp>> | undefined;

async function initialize() {
  const config = readConfig({ isProduction: true, isTest: false });
  if (config.mode !== 'supabase') throw new Error('Vercel requires APP_MODE=supabase.');
  if (!config.cronSecret) throw new Error('Vercel requires CRON_SECRET.');
  const db = await createDatabase(config);
  try {
    const storage = createStorage(config);
    await storage.validate?.();
    return createApp({ db, storage, config });
  } catch (error) {
    await db.close();
    throw error;
  }
}

export default async function handler(request: IncomingMessage, response: ServerResponse) {
  const url = new URL(request.url || '/api/index', 'http://localhost');
  const route = url.searchParams.get('route');
  if (url.pathname === '/api/index' && route) {
    url.searchParams.delete('route');
    request.url = `/api/${route}${url.search}`;
  }
  appPromise ??= initialize().catch((error: unknown) => {
    appPromise = undefined;
    throw error;
  });
  const app = await appPromise;
  await new Promise<void>((resolve) => {
    response.once('finish', resolve);
    response.once('close', resolve);
    app(request, response);
  });
}
