import enAdmin from "./admin/en.json"
import enAuth from "./auth/en.json"
import enBilling from "./billing/en.json"
import enCare from "./care/en.json"
import enDashboard from "./dashboard/en.json"
import enDiagnostics from "./diagnostics/en.json"
import enIntake from "./intake/en.json"
import enPatients from "./patients/en.json"
import enPharmacy from "./pharmacy/en.json"
import enQueue from "./queue/en.json"
import enSchedules from "./schedules/en.json"
import enShared from "./shared/en.json"
import enStores from "./stores/en.json"

// Every en string, merged from each feature's folder into the one flat
// `translation` namespace. Loaded on its own, so only the language in use
// is downloaded (see index.ts).
export default {
  ...enAdmin,
  ...enAuth,
  ...enBilling,
  ...enCare,
  ...enDashboard,
  ...enDiagnostics,
  ...enPatients,
  ...enPharmacy,
  ...enIntake,
  ...enQueue,
  ...enSchedules,
  ...enShared,
  ...enStores,
}
