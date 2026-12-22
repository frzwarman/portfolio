export async function resolve(spec, ctx, next) {
  if (spec.startsWith('cloudflare:')) return { url: 'data:text/javascript,export const env={};export class WorkerEntrypoint{};export class DurableObject{};export default {}', shortCircuit: true }
  return next(spec, ctx)
}
