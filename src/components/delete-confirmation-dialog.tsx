import { useTranslation } from "react-i18next"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

interface DeleteConfirmationDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onConfirm: () => void
  title?: string
  description?: string
  itemName?: string
  /** The confirm button — "Delete" unless it's something gentler, like
   *  archiving. */
  confirmLabel?: string
  destructive?: boolean
  /** The button that backs out — "Cancel" unless that would read oddly
   *  beside the confirm (cancelling a mission). */
  dismissLabel?: string
  /** It can't be deleted yet — the description says why — so there's only
   *  Close. */
  blocked?: boolean
}

export function DeleteConfirmationDialog({
  open,
  onOpenChange,
  onConfirm,
  title,
  description,
  itemName,
  confirmLabel,
  destructive = true,
  dismissLabel,
  blocked = false,
}: DeleteConfirmationDialogProps) {
  const { t } = useTranslation()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>{title ?? t("common.areYouSure")}</DialogTitle>
          <DialogDescription>
            {description || t("common.deleteWarning", { name: itemName })}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {dismissLabel ?? t(blocked ? "common.close" : "common.cancel")}
          </Button>
          {!blocked && (
            <Button
              variant={destructive ? "destructive" : "default"}
              onClick={() => {
                onConfirm()
                onOpenChange(false)
              }}
            >
              {confirmLabel ?? t("common.delete")}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
