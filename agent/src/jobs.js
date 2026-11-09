const MAX_LOG_LINES = 300;

let job = { running: false, name: null, log: [], error: null };

export const getJob = () => ({ ...job, log: [...job.log] });

/** Runs one long task at a time; the portal polls getJob() for its log. Returns false if one is already running. */
export function startJob(name, task) {
  if (job.running) return false;
  job = { running: true, name, log: [], error: null };
  const log = (message) => {
    const time = new Date().toLocaleTimeString();
    job.log.push(`${time}  ${message}`);
    if (job.log.length > MAX_LOG_LINES) job.log.shift();
  };
  task(log)
    .catch((err) => {
      job.error = err.message;
      log(`ERROR: ${err.message}`);
    })
    .finally(() => {
      job.running = false;
    });
  return true;
}
