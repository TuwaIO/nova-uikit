let preSubmitToastSequence = 0;

/**
 * Generates a unique toastId for pre-submission error toasts so concurrent errors within the same millisecond do not collide.
 *
 * @internal
 */
export function nextPreSubmitToastId(): string {
  preSubmitToastSequence += 1;
  return `nova-pre-submit-${Date.now()}-${preSubmitToastSequence}`;
}
