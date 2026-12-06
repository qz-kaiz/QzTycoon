import { DEFAULT_SERVER_PORT } from '@qztycoon/shared';
import { createGameServer } from './app.js';
import { AuthService } from './auth/service.js';
import { createStoreFromEnv } from './auth/createStore.js';

// `--port N` (used by `npm run dev`) wins over PORT, so a PORT meant for the client dev server
// can't leak in locally. Production (Render) sets PORT and passes no flag.
const flagIndex = process.argv.indexOf('--port');
const flagPort = flagIndex >= 0 ? process.argv[flagIndex + 1] : undefined;
const port = Number(flagPort ?? process.env.PORT ?? DEFAULT_SERVER_PORT);

const store = createStoreFromEnv();
await store.init();
const server = createGameServer({ auth: new AuthService(store) });
await server.listen(port);
console.log(`[dwarfland] server listening on port ${port} (accounts: ${store.kind})`);
