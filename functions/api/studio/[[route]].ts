import { handleStudioApi, type StudioEnv } from '../../../studio-server/api'

/**
 * Trail Studio's API (owner request, 23 December 2026): see studio-server/api.ts. The game's build
 * sends no /api/ request to Functions (public/_routes.json), so this runs on trailgame-studio only.
 */
interface Context {
  request: Request
  env: StudioEnv
  params: { route?: string | string[] }
}

export function onRequest({ request, env, params }: Context): Promise<Response> {
  return handleStudioApi(request, env, [params.route ?? []].flat().join('/'))
}
