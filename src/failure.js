/**
 * Controlled failure categories for long-lived backends (ACP and Codex
 * app-server). Session adapters map low-level transport, RPC and turn errors
 * through this module so raw remote text, stderr and stacks never reach the
 * room, the panel, the receipt or the Host log.
 * @module dsh-harness-room/failure
 */

/**
 * Map one internal error to a fixed category.
 * @param {object} error - an error carrying structured transport hints.
 * @returns {'超时'|'已取消'|'连接中断'|'请求被拒绝'|'执行失败'} the category.
 */
export function failureCategory(error) {
  if (typeof error?.category === 'string' && error.category !== '') return error.category
  if (error?.kind === 'timeout' || error?.timedOut === true) return '超时'
  if (error?.kind === 'aborted' || error?.name === 'AbortError') return '已取消'
  if (error?.kind === 'closed' || error?.kind === 'transport') return '连接中断'
  if (error?.kind === 'rpc' || Number.isInteger(error?.rpcCode)) return '请求被拒绝'
  return '执行失败'
}

/**
 * Build one public failure message from local text only.
 * @param {string} backend - fixed backend label, such as `kimi ACP`.
 * @param {string} stage - fixed stage label, such as `启动` or `执行`.
 * @param {object} error - the internal error.
 * @returns {string} the public message.
 */
export function publicFailureMessage(backend, stage, error) {
  const label = stage === '' ? backend : `${backend} ${stage}`
  const category = failureCategory(error)
  if (category === '超时') return `${label}超时`
  if (category === '已取消') return `${label}已取消`
  if (category === '执行失败') return `${label}失败`
  return `${label}失败：${category}`
}

/**
 * Return an error whose message is safe to publish. An error already marked
 * `public` passes through so its exact category and timing reason are kept.
 * @param {string} backend - fixed backend label.
 * @param {string} stage - fixed stage label.
 * @param {unknown} error - the internal error.
 * @param {{ restage?: boolean }} [options] - re-label an already-public error.
 * @returns {Error} a public error.
 */
export function publicFailure(backend, stage, error, options = {}) {
  if (error instanceof Error && error.public === true && options.restage !== true) return error
  const category = error?.category ?? failureCategory(error)
  const mapped = new Error(publicFailureMessage(backend, stage, { category }))
  mapped.public = true
  mapped.category = category
  if (Number.isInteger(error?.rpcCode)) mapped.rpcCode = error.rpcCode
  return mapped
}

/**
 * Render the controlled category and optional numeric RPC code for one log.
 * @param {object} error - a public or internal error.
 * @returns {string} the log detail.
 */
export function failureLogDetail(error) {
  const category = error?.category ?? failureCategory(error)
  return Number.isInteger(error?.rpcCode) ? `${category} (code ${error.rpcCode})` : category
}
