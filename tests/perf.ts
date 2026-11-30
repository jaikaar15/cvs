// Speed thresholds ("faster than real time") only mean something when nothing else is running, so the normal
// parallel run just logs the speed and `npm run test:perf` checks the thresholds with the test files run one at a time.
export const PERF_RUN = import.meta.env.CVS_PERF === '1';
