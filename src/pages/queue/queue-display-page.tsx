import { useEffect, useState } from "react"
import { ArrowRight, Maximize } from "lucide-react"
import { useTranslation } from "react-i18next"
import { BrandMark } from "@/components/brand-mark"
import { useDoctors } from "@/lib/doctors"
import { needsTriage } from "@/pages/care/triage"
import { buildLanes, timeLabel, useTodayQueue } from "./queue"
import { unitLabel } from "@/lib/departments"

/** "Friday 18 December", in the app's language. */
function longDay(language: string, date: Date) {
  return new Intl.DateTimeFormat(language, {
    timeZone: "Africa/Kigali",
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(date)
}

/** The time, ticking each second. */
function useNow() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  return now
}

/**
 * /queue/display: the waiting-room TV. Who was called last and where to
 * go, then each department's next tickets. Tickets only, never names.
 * Opened from the queue in its own tab, signed in as the desk.
 */
export function QueueDisplayPage() {
  const { t, i18n } = useTranslation()
  const queue = useTodayQueue(5_000)
  const doctors = useDoctors()
  const now = useNow()

  useEffect(() => {
    document.title = t("queue.display.title")
  }, [t])

  const lanes = buildLanes(
    queue.data?.filter((entry) => !needsTriage(entry)),
    doctors.data
  ).filter((lane) => lane.serving.length || lane.waiting.length)
  const calling = (queue.data ?? [])
    .filter((e) => e.status === "called")
    .sort((a, b) => (b.calledAt ?? "").localeCompare(a.calledAt ?? ""))[0]

  return (
    <div className="flex min-h-svh flex-col gap-[3vh] bg-sidebar px-[4vw] py-[5vh] text-sidebar-foreground">
      <header className="flex items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          <BrandMark className="size-14 rounded-2xl" />
          <div>
            <div className="text-[clamp(1.25rem,1.6vw,2rem)] font-semibold">
              {t("queue.display.title")}
            </div>
            <div className="text-[clamp(0.9rem,1vw,1.25rem)] text-sidebar-foreground/70">
              {t("queue.display.subtitle")}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-6">
          <div className="text-right">
            <div className="text-[clamp(2rem,3vw,3.5rem)] leading-none font-semibold tabular-nums">
              {timeLabel(now.toISOString())}
            </div>
            <div className="text-[clamp(0.9rem,1vw,1.25rem)] text-sidebar-foreground/70">
              {longDay(i18n.language, now)}
            </div>
          </div>
          <button
            type="button"
            aria-label={t("queue.display.fullScreen")}
            title={t("queue.display.fullScreen")}
            className="rounded-full p-2 text-sidebar-foreground/40 hover:bg-white/10 hover:text-sidebar-foreground"
            onClick={() => void document.documentElement.requestFullscreen?.()}
          >
            <Maximize className="size-5" />
          </button>
        </div>
      </header>

      <section
        aria-live="polite"
        aria-label={t("queue.display.nowCalling")}
        className="flex flex-wrap items-center gap-x-[3vw] gap-y-4 rounded-[2rem] bg-background px-[3vw] py-[4vh] text-foreground"
      >
        {calling ? (
          <>
            <div>
              <div className="text-[clamp(1rem,1.4vw,1.75rem)] font-medium text-muted-foreground">
                {t("queue.display.nowCalling")}
              </div>
              <div className="font-mono text-[clamp(4rem,8vw,9.5rem)] leading-none font-bold tracking-tight">
                {calling.ticket}
              </div>
            </div>
            <ArrowRight className="size-[clamp(3rem,4vw,5rem)] text-brand-gold" />
            <div>
              <div className="text-[clamp(2.5rem,4vw,4.5rem)] leading-none font-bold">
                {calling.room ?? t("queue.frontDesk")}
              </div>
              <div className="mt-2 text-[clamp(1rem,1.5vw,1.75rem)] text-muted-foreground">
                {[calling.department, calling.doctorName]
                  .filter(Boolean)
                  .join(" · ")}
              </div>
            </div>
          </>
        ) : (
          <div className="text-[clamp(1.5rem,2.5vw,3rem)] font-semibold text-muted-foreground">
            {t("queue.display.nobodyCalled")}
          </div>
        )}
      </section>

      <div className="grid flex-1 grid-cols-[repeat(auto-fit,minmax(18rem,1fr))] content-start gap-[1.5vw]">
        {lanes.map((lane) => (
          <section
            key={lane.department}
            className="flex flex-col gap-4 rounded-[1.75rem] border border-white/12 bg-white/6 p-[1.5vw]"
          >
            <div className="text-[clamp(1.1rem,1.3vw,1.6rem)] font-semibold">
              {unitLabel(lane.department)}
            </div>
            <div>
              <div className="text-[clamp(0.85rem,1vw,1.15rem)] text-sidebar-foreground/70">
                {t("queue.display.inWithDoctor")}
              </div>
              <div className="font-mono text-[clamp(1.5rem,2vw,2.5rem)] font-bold text-brand-gold">
                {lane.serving.length
                  ? lane.serving.map((e) => e.ticket).join(" · ")
                  : "—"}
              </div>
            </div>
            <div>
              <div className="mb-2 text-[clamp(0.85rem,1vw,1.15rem)] text-sidebar-foreground/70">
                {t("queue.display.next")}
              </div>
              <div className="flex flex-wrap gap-2.5">
                {lane.waiting.length ? (
                  lane.waiting.slice(0, 4).map((e) => (
                    <span
                      key={e.id}
                      className="rounded-xl bg-white/10 px-3.5 py-1 font-mono text-[clamp(1.1rem,1.5vw,1.75rem)] font-semibold"
                    >
                      {e.ticket}
                    </span>
                  ))
                ) : (
                  <span className="text-sidebar-foreground/60">—</span>
                )}
              </div>
            </div>
          </section>
        ))}
      </div>

      <footer className="flex flex-wrap justify-between gap-4 text-[clamp(0.9rem,1vw,1.25rem)] text-sidebar-foreground/70">
        <span>{t("queue.display.urgentNote")}</span>
        <span>{t("queue.display.missedNote")}</span>
      </footer>
    </div>
  )
}
