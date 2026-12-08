// Proxy fix for MilesWeb: strips /api prefix before forwarding to Express app
// MilesWeb proxy removes /api prefix, so we re-add it here
import appModule from './app';
import express from 'express';

const proxyApp = express();

proxyApp.use('/', (req: any, res: any, next: any) => {
  if (!req.path.startsWith('/api')) {
    req.url = '/api' + req.url;
  }
  (appModule as any)(req, res, next);
});

export default proxyApp;
