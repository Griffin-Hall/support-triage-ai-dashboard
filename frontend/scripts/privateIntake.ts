import type { Plugin } from 'vite';
import { permit, runCodex } from '../../backend/src/codexStudio';

// This plugin runs only on the explicitly opted-in, loopback Vite server.
export function privateIntake(): Plugin {
  let active = false,
    lastStart = 0;
  return {
    name: 'private-intake',
    apply: 'serve',
    configureServer(server) {
      if (server.config.server.host !== '127.0.0.1') throw Error('Private mode requires a loopback bind.');
      server.middlewares.use('/__studio/intake', async (req, res) => {
        const fail = (code: number) => {
          res.statusCode = code;
          res.end();
        };
        res.setHeader('Cache-Control', 'no-store');
        if (
          req.method !== 'POST' ||
          !permit(
            req.socket.remoteAddress,
            req.headers.host,
            req.headers.origin,
            String(req.headers['x-triage-client']),
            req.headers['content-type']
          ) ||
          req.headers.host !== '127.0.0.1:' + req.socket.localPort
        )
          return fail(403);
        if (
          !Number.isInteger(Number(req.headers['content-length'])) ||
          Number(req.headers['content-length']) > 10000
        )
          return fail(413);
        let text: string;
        try {
          let raw = '';
          req.setEncoding('utf8');
          for await (const chunk of req) {
            raw += chunk;
            if (raw.length > 10000) return fail(413);
          }
          text = JSON.parse(raw).text;
          if (typeof text !== 'string' || !text.trim() || text.length > 2000) return fail(400);
        } catch {
          return fail(400);
        }
        if (active || Date.now() - lastStart < 3000) return fail(429);
        active = true;
        lastStart = Date.now();
        const controller = new AbortController();
        res.once('close', () => controller.abort());
        try {
          const result = await runCodex(text, controller.signal);
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(result));
        } catch {
          fail(503);
        } finally {
          active = false;
        }
      });
    },
  };
}
