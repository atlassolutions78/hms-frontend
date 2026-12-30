/**
 * How serious an Emergency Department patient is, on a five-level scale
 * like the ones emergency departments use (ESI, Manchester): the most
 * serious are seen first, each within its target time.
 */
export type Acuity = 1 | 2 | 3 | 4 | 5

export const ACUITY_LEVELS: Acuity[] = [1, 2, 3, 4, 5]

/** How soon a doctor should see a patient at each level, in minutes. */
export const ACUITY_TARGET: Record<Acuity, number> = {
  1: 0,
  2: 10,
  3: 30,
  4: 60,
  5: 120,
}

/** How long a patient may wait to be graded at all. */
export const GRADE_WITHIN = 10

/** Whether a waiting patient is past the time they should have been seen
 *  (or, not yet graded, the time to grade them). */
export function overTarget(
  entry: { acuity?: Acuity; status: string },
  waited: number
) {
  if (entry.status !== "waiting") return false
  const target = entry.acuity ? ACUITY_TARGET[entry.acuity] : GRADE_WITHIN
  return waited > target
}
