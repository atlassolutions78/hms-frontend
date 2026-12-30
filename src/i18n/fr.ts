import frAdmin from "./admin/fr.json"
import frAuth from "./auth/fr.json"
import frBilling from "./billing/fr.json"
import frCare from "./care/fr.json"
import frDashboard from "./dashboard/fr.json"
import frDiagnostics from "./diagnostics/fr.json"
import frIntake from "./intake/fr.json"
import frPatients from "./patients/fr.json"
import frPharmacy from "./pharmacy/fr.json"
import frQueue from "./queue/fr.json"
import frSchedules from "./schedules/fr.json"
import frShared from "./shared/fr.json"
import frStores from "./stores/fr.json"

// Every fr string, merged from each feature's folder into the one flat
// `translation` namespace. Loaded on its own, so only the language in use
// is downloaded (see index.ts).
export default {
  ...frAdmin,
  ...frAuth,
  ...frBilling,
  ...frCare,
  ...frDashboard,
  ...frDiagnostics,
  ...frPatients,
  ...frPharmacy,
  ...frIntake,
  ...frQueue,
  ...frSchedules,
  ...frShared,
  ...frStores,
}
