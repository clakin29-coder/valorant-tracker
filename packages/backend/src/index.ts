import { loadConfig } from './config/env.js';
import { createApp } from './app.js';

const config = loadConfig();
const ctx = createApp({ config });

const shutdown = async () => {
  await ctx.close();
  process.exit(0);
};

process.on('SIGINT', () => {
  void shutdown();
});
process.on('SIGTERM', () => {
  void shutdown();
});

ctx.app
  .listen({ port: config.port, host: config.host })
  .then((address) => {
    console.log(
      `[Valorant Tracker Backend] Running on ${address} (provider: ${ctx.provider.providerName}, db: ${config.databasePath})`,
    );
  })
  .catch((err) => {
    console.error('Failed to start backend:', err);
    process.exit(1);
  });
