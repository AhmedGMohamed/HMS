import { create } from "zustand"
import { api } from "@/lib/api"
import type {
  FacilitySettings,
  ReportType,
  ResolvedReportChrome,
  UpdateFacilitySettingsDTO,
  UpdatePdfReportSettingDTO,
} from "@/types/facility"

/**
 * Facility branding + resolved PDF chrome, fetched once per session by
 * `PrivateRoute` (`GET /facility/pdf-settings` — facility identity plus
 * server-resolved per-report header/footer configs in a single round trip).
 *
 * Graceful degradation is the contract: any fetch failure is swallowed
 * (console.warn) and leaves `settings: null`, which every consumer treats
 * as "unconfigured" and falls back to today's legacy HealthCore chrome.
 * Nothing here is persisted — the server is the source of truth and the
 * boot fetch repopulates the store on every app load.
 */

interface PdfSettingsResponse {
  facility: FacilitySettings
  reports: ResolvedReportChrome[]
}

interface LogoUploadResponse {
  hasLogo: boolean
  logoUpdatedAt: string | null
}

interface FacilityState {
  /** Null = unconfigured, not yet fetched, or the boot fetch failed. */
  settings: FacilitySettings | null
  /** Server-resolved chrome per report type; null until loaded. */
  reports: ResolvedReportChrome[] | null
  /** True once the boot fetch has been attempted (success or failure). */
  loaded: boolean
  /**
   * Cached logo as a data URL for PDF rendering, keyed by
   * `settings.logoUpdatedAt`. Lazily populated by the PDF layer (S8);
   * invalidated here whenever the logo changes or is removed.
   */
  logoDataUrl: string | null

  fetchFacility: () => Promise<void>
  updateSettings: (dto: UpdateFacilitySettingsDTO) => Promise<FacilitySettings>
  uploadLogo: (formData: FormData) => Promise<LogoUploadResponse>
  deleteLogo: () => Promise<void>
  updateReportSetting: (
    reportType: ReportType,
    dto: UpdatePdfReportSettingDTO
  ) => Promise<void>
}

/** A facility with neither a name (either language) nor a logo is unconfigured. */
export function isFacilityConfigured(s: FacilitySettings | null): boolean {
  return !!(s && ((s.nameEn ?? s.nameAr) || s.hasLogo))
}

/** Cache-busted logo URL (`?v=` = logoUpdatedAt), or null when there is no logo. */
export function facilityLogoUrl(s: FacilitySettings | null): string | null {
  return s?.hasLogo && s.logoUpdatedAt
    ? `/api/facility/logo?v=${encodeURIComponent(s.logoUpdatedAt)}`
    : null
}

export const useFacilityStore = create<FacilityState>()((set, get) => {
  // One boot fetch per session: `loaded` short-circuits repeat calls and
  // `inFlight` collapses concurrent mounts (e.g. StrictMode double effects).
  let inFlight: Promise<void> | null = null

  const refresh = async (): Promise<void> => {
    const res = await api.get<PdfSettingsResponse>("/facility/pdf-settings")
    set({ settings: res.facility, reports: res.reports, loaded: true })
  }

  const refreshQuietly = async (): Promise<void> => {
    try {
      await refresh()
    } catch (err) {
      console.warn("Failed to refresh facility settings:", err)
      set({ loaded: true })
    }
  }

  return {
    settings: null,
    reports: null,
    loaded: false,
    logoDataUrl: null,

    fetchFacility: () => {
      if (get().loaded) return Promise.resolve()
      if (inFlight) return inFlight
      inFlight = (async () => {
        try {
          await refresh()
        } catch (err) {
          /* Boot fetch failure must never break the app: swallow it and
             leave `settings: null` so all consumers fall back to legacy. */
          console.warn("Failed to fetch facility settings:", err)
          set({ loaded: true })
        } finally {
          inFlight = null
        }
      })()
      return inFlight
    },

    updateSettings: async (dto) => {
      const updated = await api.put<FacilitySettings>("/facility/settings", dto)
      set({ settings: updated })
      return updated
    },

    uploadLogo: async (formData) => {
      const res = await api.upload<LogoUploadResponse>("/facility/logo", formData)
      const current = get().settings
      if (current) {
        set({
          settings: { ...current, hasLogo: res.hasLogo, logoUpdatedAt: res.logoUpdatedAt },
          logoDataUrl: null,
        })
      } else {
        await refreshQuietly()
      }
      return res
    },

    deleteLogo: async () => {
      await api.delete("/facility/logo")
      const current = get().settings
      if (current) {
        set({
          settings: { ...current, hasLogo: false, logoUpdatedAt: null },
          logoDataUrl: null,
        })
      } else {
        await refreshQuietly()
      }
    },

    updateReportSetting: async (reportType, dto) => {
      // PUT returns the raw stored row; the resolved view (override →
      // default → null) is re-read so local state stays the resolved shape.
      await api.put<ResolvedReportChrome>(`/facility/pdf-settings/${reportType}`, dto)
      await refreshQuietly()
    },
  }
})
