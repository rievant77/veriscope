import { serve } from '@hono/node-server';
import type { Server as HttpServer } from 'node:http';
import { createAppServer } from './index.js';

const port = Number(process.env.PORT || 4500);
const { app, wsHub } = createAppServer();

const server = serve(
  {
    fetch: app.fetch,
    port,
    hostname: '127.0.0.1',
  },
  (info) => {
    console.log(
      `[Web-App-Tester] Local API & WebSocket Server running at http://127.0.0.1:${info.port}`
    );
  }
);

wsHub.attach(server as unknown as HttpServer);
