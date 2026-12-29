import type { Env } from '../env';
import type { WorkerCtx } from '../types';

/** Contexto compartido por los módulos de rutas del Worker. */
export interface RouteCtx {
    request: Request;
    url: URL;
    pathname: string;
    env: Env;
    ctx: WorkerCtx;
    origin: string;
    corsHeaders: Record<string, string>;
}
