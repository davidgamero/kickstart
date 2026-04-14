import type { Request, Response } from 'express';

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS';

interface FunctionRoute {
  name: string;
  methods: string[];
  route: string;
  handler: (request: AdaptedHttpRequest, context: AdaptedInvocationContext) => Promise<AdaptedHttpResponseInit>;
}

const registeredRoutes: FunctionRoute[] = [];

class AdaptedHttpRequest {
  readonly method: string;
  readonly url: string;
  readonly headers: Headers;
  readonly query: URLSearchParams;
  readonly params: Record<string, string>;
  private _body: Buffer | null;

  constructor(req: Request, routeParams: Record<string, string>) {
    this.method = req.method;
    this.url = `${req.protocol}://${req.get('host')}${req.originalUrl}`;
    this.headers = new Headers(req.headers as Record<string, string>);
    this.query = new URLSearchParams(req.query as Record<string, string>);
    this.params = routeParams;
    this._body = req.body instanceof Buffer ? req.body : null;
  }

  async json(): Promise<unknown> {
    if (!this._body || this._body.length === 0) return {};
    return JSON.parse(this._body.toString('utf-8'));
  }

  async text(): Promise<string> {
    return this._body?.toString('utf-8') ?? '';
  }

  async arrayBuffer(): Promise<ArrayBuffer> {
    if (!this._body) return new ArrayBuffer(0);
    return this._body.buffer.slice(this._body.byteOffset, this._body.byteOffset + this._body.byteLength);
  }
}

class AdaptedInvocationContext {
  readonly functionName: string;

  constructor(name: string) {
    this.functionName = name;
  }

  log(...args: unknown[]): void {
    console.log(`[${this.functionName}]`, ...args);
  }

  warn(...args: unknown[]): void {
    console.warn(`[${this.functionName}]`, ...args);
  }

  error(...args: unknown[]): void {
    console.error(`[${this.functionName}]`, ...args);
  }
}

interface AdaptedHttpResponseInit {
  status?: number;
  headers?: Record<string, string>;
  jsonBody?: unknown;
  body?: ReadableStream | ArrayBuffer | string;
}

function convertRoute(azureRoute: string): string {
  // Azure Functions {*path} syntax matches Express 5 / path-to-regexp v8 directly
  return '/api/' + azureRoute;
}

export const app = {
  http(name: string, options: {
    methods: string[];
    authLevel: string;
    route?: string;
    handler: (request: any, context: any) => Promise<any>;
  }) {
    registeredRoutes.push({
      name,
      methods: options.methods.map(m => m.toUpperCase()),
      route: options.route ?? name,
      handler: options.handler,
    });
  },
};

export function getRegisteredRoutes(): FunctionRoute[] {
  return registeredRoutes;
}

export function mountRoutes(expressApp: import('express').Express): void {
  for (const route of registeredRoutes) {
    const expressRoute = convertRoute(route.route);

    for (const method of route.methods) {
      const m = method.toLowerCase() as keyof import('express').Express;
      if (typeof expressApp[m] !== 'function') continue;

      (expressApp[m] as Function).call(expressApp, expressRoute, async (req: Request, res: Response) => {
        const routeParams: Record<string, string> = {};
        if (req.params) {
          for (const [key, value] of Object.entries(req.params)) {
            routeParams[key] = Array.isArray(value) ? value.join('/') : (value ?? '');
          }
        }

        const adaptedReq = new AdaptedHttpRequest(req, routeParams);
        const ctx = new AdaptedInvocationContext(route.name);

        try {
          const result: AdaptedHttpResponseInit = await route.handler(adaptedReq, ctx);
          const status = result.status ?? 200;

          if (result.headers) {
            for (const [k, v] of Object.entries(result.headers)) {
              res.setHeader(k, v);
            }
          }

          if (result.jsonBody !== undefined) {
            res.status(status).json(result.jsonBody);
          } else if (result.body instanceof ReadableStream) {
            res.status(status);
            if (!res.getHeader('Content-Type')) {
              res.setHeader('Content-Type', 'text/event-stream');
            }
            res.flushHeaders();

            const reader = result.body.getReader();
            try {
              while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                res.write(value instanceof Uint8Array ? Buffer.from(value) : value);
                if (typeof (res as any).flush === 'function') (res as any).flush();
              }
            } finally {
              reader.releaseLock();
            }
            res.end();
          } else if (result.body instanceof ArrayBuffer) {
            res.status(status);
            if (!res.getHeader('Content-Type')) {
              res.setHeader('Content-Type', 'application/octet-stream');
            }
            res.send(Buffer.from(result.body));
          } else if (typeof result.body === 'string') {
            res.status(status).send(result.body);
          } else {
            res.status(status).end();
          }
        } catch (err) {
          console.error(`[${route.name}] unhandled error:`, err);
          res.status(500).json({ error: 'Internal server error' });
        }
      });
    }
  }
}
