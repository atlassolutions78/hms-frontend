import { useTranslation } from "react-i18next"
import { cn } from "@/lib/utils"
import { bmiOf, flagOf, pressureFlag, type Flag, type Vitals } from "./care"

/** One reading as a small chip; red when out of range. */
function Chip({
  label,
  flag,
  dark,
}: {
  label: string
  flag: Flag
  dark?: boolean
}) {
  const { t } = useTranslation()
  return (
    <span
      className={cn(
        "rounded-full px-2.5 py-0.5 text-xs whitespace-nowrap",
        flag
          ? "bg-background font-semibold text-destructive"
          : dark
            ? "bg-white/10"
            : "bg-muted"
      )}
    >
      {label}
      {flag && ` · ${t(`care.flag.${flag}`)}`}
    </span>
  )
}

/** The main readings as chips: blood pressure, pulse, temperature, oxygen. */
export function VitalsChips({
  vitals,
  dark,
}: {
  vitals?: Vitals
  dark?: boolean
}) {
  const { t } = useTranslation()
  if (!vitals) return null
  const chips: { label: string; flag: Flag }[] = []
  if (vitals.systolic && vitals.diastolic)
    chips.push({
      label: `${t("care.short.pressure")} ${vitals.systolic}/${vitals.diastolic}`,
      flag: pressureFlag(vitals),
    })
  if (vitals.pulse !== undefined)
    chips.push({
      label: `${t("care.short.pulse")} ${vitals.pulse}`,
      flag: flagOf("pulse", vitals.pulse),
    })
  if (vitals.temperature !== undefined)
    chips.push({
      label: `${t("care.short.temperature")} ${vitals.temperature} °C`,
      flag: flagOf("temperature", vitals.temperature),
    })
  if (vitals.spo2 !== undefined)
    chips.push({
      label: `SpO₂ ${vitals.spo2}%`,
      flag: flagOf("spo2", vitals.spo2),
    })
  return (
    <div className="flex flex-wrap gap-1.5">
      {chips.map((chip) => (
        <Chip key={chip.label} {...chip} dark={dark} />
      ))}
    </div>
  )
}

/** Every reading as a tile, for the consultation. */
export function VitalsGrid({ vitals }: { vitals: Vitals }) {
  const { t } = useTranslation()
  const bmi = bmiOf(vitals)
  const tiles: { label: string; value?: string; flag: Flag }[] = [
    {
      label: t("care.vitals.pressure"),
      value:
        vitals.systolic && vitals.diastolic
          ? `${vitals.systolic}/${vitals.diastolic}`
          : undefined,
      flag: pressureFlag(vitals),
    },
    {
      label: t("care.vitals.pulse"),
      value: vitals.pulse?.toString(),
      flag: flagOf("pulse", vitals.pulse),
    },
    {
      label: t("care.vitals.temperature"),
      value:
        vitals.temperature !== undefined
          ? `${vitals.temperature} °C`
          : undefined,
      flag: flagOf("temperature", vitals.temperature),
    },
    {
      label: t("care.vitals.spo2"),
      value: vitals.spo2 !== undefined ? `${vitals.spo2} %` : undefined,
      flag: flagOf("spo2", vitals.spo2),
    },
    {
      label: t("care.vitals.respiration"),
      value: vitals.respiration?.toString(),
      flag: flagOf("respiration", vitals.respiration),
    },
    {
      label: t("care.vitals.sugar"),
      value: vitals.sugar?.toString(),
      flag: flagOf("sugar", vitals.sugar),
    },
    {
      label: t("care.vitals.weight"),
      value: vitals.weight !== undefined ? `${vitals.weight} kg` : undefined,
      flag: undefined,
    },
    { label: "BMI", value: bmi?.toString(), flag: undefined },
    {
      label: t("care.vitals.pain"),
      value: vitals.pain === undefined ? undefined : `${vitals.pain}/10`,
      flag: undefined,
    },
  ].filter((tile) => tile.value)
  return (
    <div className="grid grid-cols-2 gap-2">
      {tiles.map((tile) => (
        <div
          key={tile.label}
          className={cn(
            "flex flex-col rounded-xl px-3 py-2",
            tile.flag ? "bg-destructive/10" : "bg-muted/60"
          )}
        >
          <span className="text-[11px] text-muted-foreground">
            {tile.label}
          </span>
          <span
            className={cn(
              "text-base font-bold tabular-nums",
              tile.flag && "text-destructive"
            )}
          >
            {tile.value}
          </span>
          {tile.flag && (
            <span className="text-[11px] font-semibold text-destructive">
              {t(`care.flag.${tile.flag}`)}
            </span>
          )}
        </div>
      ))}
    </div>
  )
}
