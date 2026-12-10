import { InstallBanner, IosInstallSteps, UpdateBanner } from "../components/mobile/PwaNotices";
import { useIsBusy } from "./busy";
import { useInstallPrompt } from "./useInstallPrompt";
import { useUpdateAvailable } from "./useUpdateAvailable";

/**
 * Invitations liées à l'application installable : installer (selon le navigateur) et recharger après une mise à jour.
 * La mise à jour est différée tant qu'un formulaire est modifié ou qu'un scan est en cours.
 */
export function PwaPrompts() {
  const install = useInstallPrompt();
  const update = useUpdateAvailable();
  const busy = useIsBusy();
  const showUpdate = update.available && !busy;
  if (!showUpdate && install.kind === null) return null;
  return (
    <div className="mb-4 flex flex-col gap-3 print:hidden">
      {showUpdate && <UpdateBanner onReload={update.reload} onDismiss={update.dismiss} />}
      {install.kind === "native" && <InstallBanner onInstall={() => void install.install()} onDismiss={install.dismiss} />}
      {install.kind === "ios" && <IosInstallSteps onDismiss={install.dismiss} />}
    </div>
  );
}
