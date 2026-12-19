/**
 * @file Shared detector for wallet requests declined by the user across EVM and Solana providers.
 */

/** Error codes signaling an explicit user cancellation across EIP-1193, WalletConnect v2, Ledger, and ethers. */
const DECLINED_CODES: ReadonlySet<unknown> = new Set([4001, '4001', 5000, '5000', 27013, '27013', 'ACTION_REJECTED']);

/** Error names signaling an explicit user cancellation. */
const DECLINED_NAMES: ReadonlySet<unknown> = new Set(['UserRejectedRequestError']);

/**
 * Phrases emitted by wallets and providers (MetaMask, viem, Safe, WalletConnect v2, Ledger, Wallet Standard / Solana)
 * when the user declines or cancels a request.
 */
const DECLINED_WORDS =
  /\b(?:user (?:rejected|denied|declined|cancell?ed|refused|disapproved)|rejected the request|declined the request|request (?:was )?(?:rejected|denied|declined|cancell?ed)|transaction (?:was )?(?:rejected|denied|declined|cancell?ed)|(?:rejected|denied|declined|cancell?ed) by (?:the )?user|denied (?:message|transaction) signature|approval denied)\b/i;

/** Maximum cause/raw nesting depth traversed to guard against pathological error graphs. */
const MAX_TRAVERSAL_DEPTH = 16;

/**
 * Whether a failed wallet request was declined or cancelled by the user (connection, message signing, network switch,
 * or transaction submission), rather than an unexpected failure.
 *
 * Traverses `cause`, `raw`, and `error` links on arbitrary `Error` instances, plain provider objects, and
 * `TuwaErrorState` wrappers with cycle protection and a depth cap.
 *
 * @param error - Any thrown error, plain provider error object, or normalized error state.
 * @returns `true` when the error represents an explicit user rejection in the wallet.
 */
export function isUserRejection(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;

  const visited = new WeakSet<object>();
  const queue: Array<{ node: object; depth: number }> = [{ node: error, depth: 0 }];
  visited.add(error);

  for (let i = 0; i < queue.length; i += 1) {
    const { node, depth } = queue[i];
    const record = node as Record<string, unknown>;

    if (DECLINED_CODES.has(record.code)) return true;
    if (DECLINED_NAMES.has(record.name) || DECLINED_NAMES.has(record.originalType)) return true;

    for (const field of [record.message, record.shortMessage, record.details]) {
      if (typeof field === 'string' && DECLINED_WORDS.test(field)) return true;
    }

    if (depth < MAX_TRAVERSAL_DEPTH) {
      for (const next of [record.cause, record.raw, record.error]) {
        if (typeof next === 'object' && next !== null && !visited.has(next)) {
          visited.add(next);
          queue.push({ node: next, depth: depth + 1 });
        }
      }
    }
  }

  return false;
}
