import { useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { useFacilityStore } from "@/store/facilityStore"
import type {
  FooterZone,
  PdfFooterConfig,
  PdfHeaderConfig,
  ReportType,
  ResolvedReportChrome,
  UpdatePdfReportSettingDTO,
} from "@/types/facility"

const REPORT_TYPES: ReportType[] = [
  "default",
  "patient_bill",
  "vault_report",
  "insurance_company_report",
  "insurance_patient_report",
  "statistics_report",
  "patient_report",
  "patient_detail_report",
  "nurse_report",
  "doctor_report",
  "employee_payments_report",
  "clock_in_report",
]

const ZONE_POSITIONS: FooterZone["position"][] = ["left", "center", "right"]

const FONT_SIZE_OPTIONS = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24] as const

const FALLBACK_HEADER: PdfHeaderConfig = {
  showLogo: true,
  showName: true,
  showFacilityInfo: true,
  fontSize: null,
}

function emptyZone(position: FooterZone["position"]): FooterZone {
  return {
    position,
    wording: "",
    showSignatureLine: false,
    nameTitle: null,
    showDate: false,
  }
}

function emptyFooterConfig(): PdfFooterConfig {
  return {
    zones: ZONE_POSITIONS.map((position) => emptyZone(position)),
    fontSize: null,
  }
}

function zoneFor(
  config: PdfFooterConfig,
  position: FooterZone["position"]
): FooterZone {
  return config.zones.find((zone) => zone.position === position) ?? emptyZone(position)
}

export interface PdfSettingsEditorProps {
  selectedType: ReportType
  onSelectedTypeChange: (type: ReportType) => void
  /** Draft row for the selected type; `null` halves mean "inherit default". */
  draft: UpdatePdfReportSettingDTO
  onDraftChange: (draft: UpdatePdfReportSettingDTO) => void
  /** Server-resolved `default` row, used to display inherited values. */
  defaultReport: ResolvedReportChrome | null
  reportTypeLabels: Record<ReportType, string>
}

/**
 * Per-report-type PDF chrome editor: enabled kill switch, header toggles,
 * and the 3-zone footer editor. Each half is either inherited from the
 * `default` row (`null` draft half) or carries its own override; the
 * `default` row itself has no inherit state. Reset actions persist
 * immediately (writing `null` for the reset half); Save persists the
 * current draft (including the `enabled` flag).
 */
export function PdfSettingsEditor({
  selectedType,
  onSelectedTypeChange,
  draft,
  onDraftChange,
  defaultReport,
  reportTypeLabels,
}: PdfSettingsEditorProps) {
  const { t } = useTranslation()
  const updateReportSetting = useFacilityStore((s) => s.updateReportSetting)

  const [busy, setBusy] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const isDefault = selectedType === "default"
  const controlsDisabled = !draft.enabled

  const effectiveHeader: PdfHeaderConfig = isDefault
    ? (draft.headerConfig ?? FALLBACK_HEADER)
    : (draft.headerConfig ?? defaultReport?.headerConfig ?? FALLBACK_HEADER)
  const effectiveFooter: PdfFooterConfig = isDefault
    ? (draft.footerConfig ?? emptyFooterConfig())
    : (draft.footerConfig ??
      defaultReport?.footerConfig ??
      emptyFooterConfig())

  const headerMode: "inherit" | "override" =
    draft.headerConfig !== null || isDefault ? "override" : "inherit"
  const footerMode: "inherit" | "override" =
    draft.footerConfig !== null || isDefault ? "override" : "inherit"

  const persistDraft = async (
    next: UpdatePdfReportSettingDTO,
    busyKey: string
  ) => {
    setBusy(busyKey)
    setSaving(true)
    try {
      await updateReportSetting(selectedType, next)
      onDraftChange(next)
      toast.success(t("facility.messages.saved"))
    } catch {
      toast.error(t("facility.messages.error"))
    } finally {
      setBusy(null)
      setSaving(false)
    }
  }

  const updateHeader = (patch: Partial<PdfHeaderConfig>) => {
    onDraftChange({
      ...draft,
      headerConfig: { ...effectiveHeader, ...patch },
    })
  }

  const updateFooter = (patch: Partial<PdfFooterConfig>) => {
    onDraftChange({
      ...draft,
      footerConfig: { ...(draft.footerConfig ?? effectiveFooter), ...patch },
    })
  }

  const updateZone = (
    position: FooterZone["position"],
    patch: Partial<FooterZone>
  ) => {
    const base = draft.footerConfig ?? effectiveFooter
    onDraftChange({
      ...draft,
      footerConfig: {
        ...base,
        zones: ZONE_POSITIONS.map((pos) => {
          const zone = zoneFor(base, pos)
          return pos === position ? { ...zone, ...patch } : zone
        }),
      },
    })
  }

  const zoneLabel = (position: FooterZone["position"]): string => {
    if (position === "left") return t("facility.pdf.footer.zone.left")
    if (position === "center") return t("facility.pdf.footer.zone.center")
    return t("facility.pdf.footer.zone.right")
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{t("facility.pdf.title")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        <NativeSelect
          aria-label={t("facility.pdf.title")}
          disabled={saving}
          className="w-full sm:max-w-sm"
          value={selectedType}
          onChange={(event) =>
            onSelectedTypeChange(event.target.value as ReportType)
          }
        >
          {REPORT_TYPES.map((type) => (
            <NativeSelectOption key={type} value={type}>
              {type === "default"
                ? t("facility.pdf.reportDefault")
                : reportTypeLabels[type]}
            </NativeSelectOption>
          ))}
        </NativeSelect>

        <Field orientation="horizontal">
          <Switch
            id="pdf-enabled"
            checked={draft.enabled}
            disabled={busy !== null || saving}
            onCheckedChange={(checked) =>
              onDraftChange({ ...draft, enabled: checked })
            }
          />
          <FieldLabel htmlFor="pdf-enabled">
            {t("facility.pdf.enabled")}
          </FieldLabel>
        </Field>

        {controlsDisabled ? (
          <p className="text-sm text-muted-foreground">
            {t("facility.pdf.disabledHint")}
          </p>
        ) : null}

        {/* Header half */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-medium">
              {t("facility.pdf.header.title")}
            </h3>
            {!isDefault ? (
              <Badge
                variant={headerMode === "inherit" ? "secondary" : "outline"}
              >
                {headerMode === "inherit"
                  ? t("facility.pdf.inherit")
                  : t("facility.pdf.override")}
              </Badge>
            ) : null}
            {!isDefault ? (
              <div className="ms-auto flex gap-2">
                {headerMode === "inherit" ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy !== null || saving || controlsDisabled}
                    onClick={() =>
                      onDraftChange({
                        ...draft,
                        headerConfig: { ...effectiveHeader },
                      })
                    }
                  >
                    {t("facility.pdf.override")}
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy !== null || saving}
                    onClick={() =>
                      void persistDraft(
                        { ...draft, headerConfig: null },
                        "resetHeader"
                      )
                    }
                  >
                    {busy === "resetHeader" ? <Spinner /> : null}
                    {t("facility.pdf.resetToDefault")}
                  </Button>
                )}
              </div>
            ) : null}
          </div>

          <div className="space-y-2">
            <Field orientation="horizontal">
              <Switch
                id="pdf-header-show-logo"
                checked={effectiveHeader.showLogo}
                disabled={controlsDisabled || saving || headerMode === "inherit"}
                onCheckedChange={(checked) =>
                  updateHeader({ showLogo: checked })
                }
              />
              <FieldLabel htmlFor="pdf-header-show-logo">
                {t("facility.pdf.header.showLogo")}
              </FieldLabel>
            </Field>

            <Field orientation="horizontal">
              <Switch
                id="pdf-header-show-name"
                checked={effectiveHeader.showName}
                disabled={controlsDisabled || saving || headerMode === "inherit"}
                onCheckedChange={(checked) =>
                  updateHeader({ showName: checked })
                }
              />
              <FieldLabel htmlFor="pdf-header-show-name">
                {t("facility.pdf.header.showName")}
              </FieldLabel>
            </Field>

            <Field orientation="horizontal">
              <Switch
                id="pdf-header-show-facility-info"
                checked={effectiveHeader.showFacilityInfo}
                disabled={controlsDisabled || saving || headerMode === "inherit"}
                onCheckedChange={(checked) =>
                  updateHeader({ showFacilityInfo: checked })
                }
              />
              <FieldLabel htmlFor="pdf-header-show-facility-info">
                {t("facility.pdf.header.showFacilityInfo")}
              </FieldLabel>
            </Field>
          </div>

          <Field>
            <FieldLabel htmlFor="pdf-header-font-size">
              {t("facility.pdf.header.fontSize")}
            </FieldLabel>
            <NativeSelect
              id="pdf-header-font-size"
              className="w-full sm:max-w-sm"
              disabled={controlsDisabled || saving || headerMode === "inherit"}
              value={effectiveHeader.fontSize ?? ""}
              onChange={(event) =>
                updateHeader({
                  fontSize:
                    event.target.value === ""
                      ? null
                      : Number(event.target.value),
                })
              }
            >
              <NativeSelectOption value="">
                {t("facility.pdf.fontSizeDefault")}
              </NativeSelectOption>
              {FONT_SIZE_OPTIONS.map((size) => (
                <NativeSelectOption key={size} value={String(size)}>
                  {size}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
        </section>

        {/* Footer half */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-medium">
              {t("facility.pdf.footer.title")}
            </h3>
            {!isDefault ? (
              <Badge
                variant={footerMode === "inherit" ? "secondary" : "outline"}
              >
                {footerMode === "inherit"
                  ? t("facility.pdf.inherit")
                  : t("facility.pdf.override")}
              </Badge>
            ) : null}
            {!isDefault ? (
              <div className="ms-auto flex gap-2">
                {footerMode === "inherit" ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy !== null || saving || controlsDisabled}
                    onClick={() =>
                      onDraftChange({
                        ...draft,
                        footerConfig: {
                          ...effectiveFooter,
                          zones: effectiveFooter.zones.map((zone) => ({
                            ...zone,
                          })),
                        },
                      })
                    }
                  >
                    {t("facility.pdf.override")}
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy !== null || saving}
                    onClick={() =>
                      void persistDraft(
                        { ...draft, footerConfig: null },
                        "resetFooter"
                      )
                    }
                  >
                    {busy === "resetFooter" ? <Spinner /> : null}
                    {t("facility.pdf.resetToDefault")}
                  </Button>
                )}
              </div>
            ) : null}
          </div>

          <Field>
            <FieldLabel htmlFor="pdf-footer-font-size">
              {t("facility.pdf.footer.fontSize")}
            </FieldLabel>
            <NativeSelect
              id="pdf-footer-font-size"
              className="w-full sm:max-w-sm"
              disabled={controlsDisabled || saving || footerMode === "inherit"}
              value={effectiveFooter.fontSize ?? ""}
              onChange={(event) =>
                updateFooter({
                  fontSize:
                    event.target.value === ""
                      ? null
                      : Number(event.target.value),
                })
              }
            >
              <NativeSelectOption value="">
                {t("facility.pdf.fontSizeDefault")}
              </NativeSelectOption>
              {FONT_SIZE_OPTIONS.map((size) => (
                <NativeSelectOption key={size} value={String(size)}>
                  {size}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>

          <div className="grid gap-4 md:grid-cols-3">
            {ZONE_POSITIONS.map((position) => {
              const zone = zoneFor(effectiveFooter, position)
              const zoneDisabled =
                controlsDisabled || saving || footerMode === "inherit"
              return (
                <div
                  key={position}
                  className="space-y-3 rounded-lg border border-border p-3"
                >
                  <h4 className="text-sm font-medium">
                    {zoneLabel(position)}
                  </h4>

                  <Field>
                    <FieldLabel htmlFor={`pdf-footer-${position}-wording`}>
                      {t("facility.pdf.footer.wording")}
                    </FieldLabel>
                    <Textarea
                      id={`pdf-footer-${position}-wording`}
                      rows={3}
                      maxLength={500}
                      disabled={zoneDisabled}
                      placeholder={t("facility.pdf.footer.wordingPlaceholder")}
                      value={zone.wording}
                      onChange={(event) =>
                        updateZone(position, { wording: event.target.value })
                      }
                    />
                  </Field>

                  <Field orientation="horizontal">
                    <Switch
                      id={`pdf-footer-${position}-signature`}
                      checked={zone.showSignatureLine}
                      disabled={zoneDisabled}
                      onCheckedChange={(checked) =>
                        updateZone(position, { showSignatureLine: checked })
                      }
                    />
                    <FieldLabel htmlFor={`pdf-footer-${position}-signature`}>
                      {t("facility.pdf.footer.signatureLine")}
                    </FieldLabel>
                  </Field>

                  <Field>
                    <FieldLabel htmlFor={`pdf-footer-${position}-name-title`}>
                      {t("facility.pdf.footer.nameTitle")}
                    </FieldLabel>
                    <Input
                      id={`pdf-footer-${position}-name-title`}
                      autoComplete="off"
                      maxLength={120}
                      disabled={zoneDisabled}
                      value={zone.nameTitle ?? ""}
                      onChange={(event) =>
                        updateZone(position, {
                          nameTitle: event.target.value
                            ? event.target.value
                            : null,
                        })
                      }
                    />
                  </Field>

                  <Field orientation="horizontal">
                    <Switch
                      id={`pdf-footer-${position}-date`}
                      checked={zone.showDate}
                      disabled={zoneDisabled}
                      onCheckedChange={(checked) =>
                        updateZone(position, { showDate: checked })
                      }
                    />
                    <FieldLabel htmlFor={`pdf-footer-${position}-date`}>
                      {t("facility.pdf.footer.date")}
                    </FieldLabel>
                  </Field>
                </div>
              )
            })}
          </div>
        </section>

        <div className="flex flex-wrap justify-end gap-2">
          {!isDefault ? (
            <Button
              type="button"
              variant="outline"
              disabled={busy !== null || saving}
              onClick={() =>
                void persistDraft(
                  { ...draft, headerConfig: null, footerConfig: null },
                  "resetAll"
                )
              }
            >
              {busy === "resetAll" ? <Spinner /> : null}
              {t("facility.pdf.resetAll")}
            </Button>
          ) : null}
          <Button
            type="button"
            disabled={busy !== null || saving}
            onClick={() => void persistDraft(draft, "save")}
          >
            {busy === "save" ? <Spinner /> : null}
            {busy === "save" ? t("common.saving") : t("common.save")}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
