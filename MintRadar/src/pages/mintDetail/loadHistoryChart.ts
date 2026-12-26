// The History chart's lazy chunk (recharts). HistoryTab renders it; MintDetail fetches it when the page is idle (M5,
// 2026-12-22), so the first tap on History does not wait for the download.
export const loadHistoryChart = () => import('../MintDetailHistoryChart')
