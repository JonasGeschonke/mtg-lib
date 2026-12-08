// Minimal Edge Runtime router for the bundled self-hosted stack.
//
// The official self-hosted stack ships a larger router that also verifies JWTs. mtg-lib's
// functions validate the caller's access token and Administrator role themselves, so this
// router only dispatches /<function-name>/... to /home/deno/functions/<function-name>.
//
// Keep this file dependency-free: it must start before any function worker exists.

const MAX_WORKER_RETRIES = 3;

function notFound(message: string): Response {
  return Response.json(
    { code: 'NOT_FOUND', message },
    {
      status: 404,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey',
      },
    },
  );
}

Deno.serve(async (req: Request) => {
  const { pathname } = new URL(req.url);
  const serviceName = pathname.split('/')[1];

  // Only plain function directory names are dispatchable. This keeps `_shared`, `main`, and
  // path traversal attempts out of the worker loader.
  if (!serviceName || !/^[a-z0-9][a-z0-9-]*$/.test(serviceName)) {
    return notFound('Requested function was not found');
  }

  const servicePath = `/home/deno/functions/${serviceName}`;
  try {
    const info = await Deno.stat(servicePath);
    if (!info.isDirectory) return notFound('Requested function was not found');
  } catch {
    return notFound('Requested function was not found');
  }

  const envVars = Object.entries(Deno.env.toObject()) as [string, string][];

  const callWorker = async (
    request: Request,
    retriesLeft = MAX_WORKER_RETRIES,
  ): Promise<Response> => {
    const retryRequest = retriesLeft > 0 ? request.clone() : null;
    try {
      const worker = await EdgeRuntime.userWorkers.create({
        servicePath,
        memoryLimitMb: 256,
        workerTimeoutMs: 400_000,
        envVars,
      });
      return await worker.fetch(request);
    } catch (error) {
      if (retryRequest && error instanceof Deno.errors.WorkerAlreadyRetired && retriesLeft > 0) {
        return await callWorker(retryRequest, retriesLeft - 1);
      }
      console.error(`[main] ${serviceName}:`, error);
      return Response.json(
        { code: 'EDGE_FUNCTION_ERROR', message: 'Internal Server Error' },
        {
          status: 500,
          headers: {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey',
          },
        },
      );
    }
  };

  return await callWorker(req);
});
