/**
 * What the jobs list has to remember while the user is away on a detail page.
 *
 * Module-level on purpose (§6.6): the list unmounts when the detail page
 * renders, so component state cannot carry either value across, and React state
 * would be lost on the way back.
 */
export const jobsListSession: {
  /** The job id the detail page came from; consumed once on the next list mount. */
  returnFocusJobId: string | null;
  /** `scrollTop` of the list scroller, keyed by the search-param string. */
  readonly scrollTopBySearch: Map<string, number>;
} = {
  returnFocusJobId: null,
  scrollTopBySearch: new Map<string, number>(),
};

/**
 * The job the user came back from, or `null` when they arrived from somewhere
 * else. Reading it clears it, so a later visit focuses the `h1` instead of
 * jumping to a row the user did not just leave.
 */
export function consumeReturnFocusJobId(): string | null {
  const jobId = jobsListSession.returnFocusJobId;
  jobsListSession.returnFocusJobId = null;
  return jobId === null || jobId === '' ? null : jobId;
}
