import { DEFAULT_SERVER_PORT } from '@forgefall/shared';
import { createGameServer } from './app.js';

const port = Number(process.env.PORT ?? DEFAULT_SERVER_PORT);
const server = createGameServer();
await server.listen(port);
console.log(`[forgefall] server listening on port ${port}`);
