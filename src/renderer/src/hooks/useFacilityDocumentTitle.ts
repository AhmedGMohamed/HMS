import { useEffect } from "react"
import { isFacilityConfigured, useFacilityStore } from "@/store/facilityStore"
import { useUIStore } from "@/store/uiStore"
import { pickFacilityName } from "@/types/facility"

const DEFAULT_TITLE = "HealthCore HMS"

/**
 * Window/tab title = configured facility name (Arabic name in Arabic UI,
 * English otherwise, each falling back to the other language).
 *
 * Unconfigured facilities (and logo-only facilities with no name yet)
 * restore `document.title` to the static default "HealthCore HMS" — the
 * zero-config fallback. Electron has no `page-title-updated` handler, so
 * setting `document.title` here is what the BrowserWindow picks up as
 * its title.
 */
export function useFacilityDocumentTitle() {
  const settings = useFacilityStore((s) => s.settings)
  const language = useUIStore((s) => s.language)

  useEffect(() => {
    if (!isFacilityConfigured(settings)) {
      document.title = DEFAULT_TITLE
      return
    }
    const title = pickFacilityName(
      settings?.nameEn,
      settings?.nameAr,
      language
    )
    document.title = title ?? DEFAULT_TITLE
  }, [settings, language])
}
