// Same lifetime as the durable private reasoning checkpoint. A provider
// rejection may use the remaining time, but cannot start a new window.
export const INFERENCE_WINDOW_MS = 20 * 60 * 1000;
export function inferenceDeadline() { return Date.now() + INFERENCE_WINDOW_MS; }
export function remainingInferenceMs(deadline) {
  const left = deadline - Date.now();
  if (!Number.isSafeInteger(left) || left <= 0) throw new DOMException('Inference window closed', 'TimeoutError');
  return Math.min(INFERENCE_WINDOW_MS, left);
}
export function inferenceSignal(deadline = inferenceDeadline()) {
  return AbortSignal.timeout(remainingInferenceMs(deadline));
}
// AI bindings do not guarantee cancellation. A watchdog firing is an
// unknown outcome, never permission to spend a second reservation.
export async function waitForInference(start, deadline = inferenceDeadline()) {
  const left = remainingInferenceMs(deadline);
  let timer;
  try {
    return await Promise.race([
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new DOMException('Inference outcome unknown', 'TimeoutError')), left);
      }),
      start(),
    ]);
  } finally { clearTimeout(timer); }
}
