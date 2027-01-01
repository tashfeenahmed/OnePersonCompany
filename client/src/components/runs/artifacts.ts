/** Where one run's files download from, and what is in them. */
export const artifactsUrl = (runId: string) => `/api/runs/${encodeURIComponent(runId)}/artifacts`;
export const ARTIFACTS_HINT = "Download the report and saved evidence. Papers include the PDF, source, bibliography and figures where available.";
