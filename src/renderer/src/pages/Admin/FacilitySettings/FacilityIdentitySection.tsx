import { useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { useFacilityStore } from "@/store/facilityStore"

/** Trimmed text, or null when blank (server treats explicit null as "clear"). */
function trimOrNull(value: string): string | null {
  const trimmed = value.trim()
  return trimmed ? trimmed : null
}

/**
 * Facility identity fields (bilingual name, phone, address, tax ID).
 * Plain controlled inputs seeded from the store; everything is trimmed
 * on save and blank fields clear the server value.
 */
interface IdentityValues {
  nameEn: string
  nameAr: string
  phone: string
  address: string
  taxRegistrationNo: string
}

export function FacilityIdentitySection() {
  const { t } = useTranslation()
  const settings = useFacilityStore((s) => s.settings)
  const updateSettings = useFacilityStore((s) => s.updateSettings)

  // Effective values are the server seed unless the user has edited since
  // that seed was produced; keying the override by the seed means a store
  // refresh (initial load, after save) re-seeds instead of clobbering — or
  // being clobbered by — in-progress typing.
  const seed: IdentityValues = {
    nameEn: settings?.nameEn ?? "",
    nameAr: settings?.nameAr ?? "",
    phone: settings?.phone ?? "",
    address: settings?.address ?? "",
    taxRegistrationNo: settings?.taxRegistrationNo ?? "",
  }
  const seedKey = JSON.stringify(seed)
  const [edited, setEdited] = useState<{
    key: string
    values: IdentityValues
  } | null>(null)
  const values = edited?.key === seedKey ? edited.values : seed
  const setField = (field: keyof IdentityValues, value: string) =>
    setEdited({ key: seedKey, values: { ...values, [field]: value } })

  const { nameEn, nameAr, phone, address, taxRegistrationNo: taxId } = values
  const [saving, setSaving] = useState(false)

  const handleSave = async () => {
    setSaving(true)
    try {
      await updateSettings({
        nameEn: trimOrNull(nameEn),
        nameAr: trimOrNull(nameAr),
        phone: trimOrNull(phone),
        address: trimOrNull(address),
        taxRegistrationNo: trimOrNull(taxId),
      })
      toast.success(t("facility.identity.saved"))
    } catch {
      toast.error(t("facility.messages.error"))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{t("facility.identity.title")}</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            void handleSave()
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="facility-name-en">
                {t("facility.identity.nameEn")}
              </FieldLabel>
              <Input
                id="facility-name-en"
                autoComplete="off"
                maxLength={255}
                value={nameEn}
                onChange={(event) => setField("nameEn", event.target.value)}
              />
            </Field>

            <Field>
              <FieldLabel htmlFor="facility-name-ar">
                {t("facility.identity.nameAr")}
              </FieldLabel>
              <Input
                id="facility-name-ar"
                autoComplete="off"
                maxLength={255}
                value={nameAr}
                onChange={(event) => setField("nameAr", event.target.value)}
              />
            </Field>

            <Field>
              <FieldLabel htmlFor="facility-phone">
                {t("facility.identity.phone")}
              </FieldLabel>
              <Input
                id="facility-phone"
                autoComplete="off"
                inputMode="tel"
                maxLength={64}
                value={phone}
                onChange={(event) => setField("phone", event.target.value)}
              />
            </Field>

            <Field>
              <FieldLabel htmlFor="facility-tax-id">
                {t("facility.identity.taxId")}
              </FieldLabel>
              <Input
                id="facility-tax-id"
                autoComplete="off"
                maxLength={128}
                value={taxId}
                onChange={(event) => setField("taxRegistrationNo", event.target.value)}
              />
            </Field>

            <Field className="sm:col-span-2">
              <FieldLabel htmlFor="facility-address">
                {t("facility.identity.address")}
              </FieldLabel>
              <Input
                id="facility-address"
                autoComplete="off"
                maxLength={512}
                value={address}
                onChange={(event) => setField("address", event.target.value)}
              />
            </Field>
          </div>

          <div className="flex justify-end">
            <Button type="submit" disabled={saving}>
              {saving ? <Spinner /> : null}
              {t("facility.identity.save")}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}
