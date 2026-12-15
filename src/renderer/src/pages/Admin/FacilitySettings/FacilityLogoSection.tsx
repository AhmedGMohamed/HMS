import { useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import type { TFunction } from "i18next"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Spinner } from "@/components/ui/spinner"
import { ApiError } from "@/lib/errors"
import { facilityLogoUrl, useFacilityStore } from "@/store/facilityStore"

/** Mirror of the server-side 5 MB cap (multer `limits.fileSize`). */
const MAX_LOGO_BYTES = 5 * 1024 * 1024
const LOGO_EXTENSION_PATTERN = /\.(png|jpe?g)$/i

function logoErrorMessage(error: unknown, t: TFunction): string {
  if (error instanceof ApiError) {
    if (error.statusCode === 413) return t("facility.logo.errors.tooLarge")
    if (error.statusCode === 415) return t("facility.logo.errors.unsupported")
  }
  return t("facility.messages.error")
}

/**
 * Facility logo upload/replace/remove. The file input is restricted to
 * PNG/JPG client-side; the server re-validates by magic bytes, so the
 * 413/415 API errors are still mapped to the same localized messages.
 */
export function FacilityLogoSection() {
  const { t } = useTranslation()
  const settings = useFacilityStore((s) => s.settings)
  const uploadLogo = useFacilityStore((s) => s.uploadLogo)
  const deleteLogo = useFacilityStore((s) => s.deleteLogo)

  const [busy, setBusy] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const logoUrl = facilityLogoUrl(settings)

  const handleFile = async (file: File) => {
    if (!LOGO_EXTENSION_PATTERN.test(file.name)) {
      toast.error(t("facility.logo.errors.unsupported"))
      return
    }
    if (file.size > MAX_LOGO_BYTES) {
      toast.error(t("facility.logo.errors.tooLarge"))
      return
    }

    const formData = new FormData()
    formData.append("logo", file)

    setBusy(true)
    try {
      await uploadLogo(formData)
      toast.success(t("facility.messages.saved"))
    } catch (error) {
      toast.error(logoErrorMessage(error, t))
    } finally {
      setBusy(false)
    }
  }

  const handleRemove = async () => {
    setBusy(true)
    try {
      await deleteLogo()
      toast.success(t("facility.logo.removed"))
    } catch {
      toast.error(t("facility.messages.error"))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{t("facility.logo.title")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-start gap-4">
          {logoUrl ? (
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground">
                {t("facility.logo.current")}
              </p>
              <img
                key={logoUrl}
                src={logoUrl}
                alt={t("facility.logo.current")}
                className="size-20 rounded-md border border-border bg-background object-contain p-1"
              />
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              {t("facility.logo.none")}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
            >
              {busy ? <Spinner /> : null}
              {settings?.hasLogo
                ? t("facility.logo.replace")
                : t("facility.logo.upload")}
            </Button>
            {settings?.hasLogo ? (
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => void handleRemove()}
              >
                {t("facility.logo.remove")}
              </Button>
            ) : null}
          </div>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".png,.jpg,.jpeg"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0]
            // Reset so picking the same file again still fires onChange.
            event.target.value = ""
            if (file) void handleFile(file)
          }}
        />

        <p className="text-xs text-muted-foreground">
          {t("facility.logo.dropHint")}
        </p>
      </CardContent>
    </Card>
  )
}
