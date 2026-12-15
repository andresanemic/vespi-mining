import { handleEscrow } from './handler';

export const runtime = 'nodejs';

export function POST(request: Request): Promise<Response> {
  return handleEscrow(request);
}
