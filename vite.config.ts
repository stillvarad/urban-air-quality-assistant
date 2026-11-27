import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';

function localPlanApiPlugin(): Plugin {
  return {
    name: 'local-plan-api',
    configureServer(server) {
      const env = loadEnv(server.config.mode, process.cwd(), '');
      if (env.GEMINI_API_KEY && !process.env.GEMINI_API_KEY) {
        process.env.GEMINI_API_KEY = env.GEMINI_API_KEY;
      }
      if (env.GEMINI_MODEL && !process.env.GEMINI_MODEL) {
        process.env.GEMINI_MODEL = env.GEMINI_MODEL;
      }

      server.middlewares.use('/api/plan', async (req, res, next) => {
        if (!req.url || (req.url !== '/' && !req.url.startsWith('/?'))) {
          next();
          return;
        }

        const chunks: Buffer[] = [];
        req.on('data', (chunk: Buffer) => chunks.push(chunk));
        req.on('end', async () => {
          try {
            const rawBody = Buffer.concat(chunks).toString('utf8');
            const mod = (await server.ssrLoadModule('/api/plan.ts')) as {
              default: (
                apiReq: { method?: string; body?: unknown },
                apiRes: {
                  status: (code: number) => unknown;
                  json: (payload: unknown) => void;
                  setHeader: (name: string, value: string) => void;
                },
              ) => Promise<void>;
            };

            let statusCode = 200;
            const apiRes = {
              status(code: number) {
                statusCode = code;
                return apiRes;
              },
              setHeader(name: string, value: string) {
                res.setHeader(name, value);
              },
              json(payload: unknown) {
                res.statusCode = statusCode;
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify(payload));
              },
            };

            await mod.default({ method: req.method, body: rawBody }, apiRes);
          } catch (err) {
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json');
            res.end(
              JSON.stringify({
                error:
                  err instanceof Error
                    ? err.message
                    : 'Local /api/plan middleware error.',
              }),
            );
          }
        });
      });
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), localPlanApiPlugin()],
});
