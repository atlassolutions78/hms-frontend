import { useState, type ReactElement, type ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { useTranslation } from "react-i18next"
import { ErrorNote } from "@/components/field"
import { OptionSelect } from "@/components/option-select"
import { Button } from "@/components/ui/button"
import {
  bookableDepartments,
  doctorName,
  doctorsIn,
  useDoctors,
} from "@/lib/doctors"
import { api, errorText } from "@/lib/hms-api"
import {
  DEFAULT_SLOT_MINUTES,
  WEEKDAYS,
  addDays,
  bookingLength,
  doctorSlots,
  fromMinutes,
  hoursOn,
  kigaliDate,
  kigaliIso,
  kigaliMinutes,
  slotsFor,
  startOfWeek,
  toMinutes,
  type Doctor,
} from "@/lib/schedule"
import { cn } from "@/lib/utils"
import type { IntakeEntry } from "./intake"
import type { BookingPreset } from "./intake-form-dialog"

/** Height of one hour on the grid. 20 minutes is 40px. */
const HOUR_PX = 120
const px = (minutes: number) => (minutes / 60) * HOUR_PX

const BLOCK_TONE: Record<string, string> = {
  scheduled: "bg-blue-100 text-blue-900 dark:bg-blue-500/20 dark:text-blue-200",
  "checked-in":
    "bg-emerald-100 text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-200",
  "no-show": "bg-red-100 text-red-900 dark:bg-red-500/20 dark:text-red-200",
  cancelled: "bg-muted text-muted-foreground line-through",
}

const HATCH =
  "bg-[repeating-linear-gradient(45deg,var(--color-muted)_0_6px,transparent_6px_12px)] text-muted-foreground"

type Menu = (entry: IntakeEntry, trigger: ReactElement) => ReactNode

/**
 * The appointments as a calendar. Day: one column per doctor in a
 * department, plus one for bookings with any available doctor. Week: one
 * doctor's seven days. Click an empty time to book it, a booking for its
 * menu.
 */
export function AppointmentsCalendar({
  onBook,
  menu,
}: {
  onBook: (preset: BookingPreset) => void
  menu: Menu
}) {
  const { t } = useTranslation()
  const today = kigaliDate(new Date())
  const [range, setRange] = useState<"day" | "week">("day")
  const [date, setDate] = useState(today)
  const [department, setDepartment] = useState("")
  const [doctorId, setDoctorId] = useState("")

  const doctors = useDoctors()
  const departments = bookableDepartments(doctors.data)
  const shownDepartment =
    department ||
    (departments.includes("Internal Medicine")
      ? "Internal Medicine"
      : (departments[0] ?? ""))
  const scheduled = (doctors.data ?? []).filter((d) => d.schedule)
  const weekDoctor =
    scheduled.find((d) => String(d.id) === doctorId) ??
    doctorsIn(scheduled, shownDepartment)[0] ??
    scheduled[0]

  const from = range === "day" ? date : startOfWeek(date)
  const to = range === "day" ? date : addDays(from, 6)
  const bookings = useQuery({
    queryKey: ["appointments", "range", from, to],
    queryFn: () => api<IntakeEntry[]>(`appointments?from=${from}&to=${to}`),
  })

  const step = range === "day" ? 1 : 7
  const dateLabel =
    range === "day"
      ? new Date(`${date}T12:00:00Z`).toLocaleDateString(undefined, {
          weekday: "long",
          day: "numeric",
          month: "long",
          year: "numeric",
          timeZone: "UTC",
        })
      : `${new Date(`${from}T12:00:00Z`).toLocaleDateString(undefined, {
          day: "numeric",
          month: "short",
          timeZone: "UTC",
        })} – ${new Date(`${to}T12:00:00Z`).toLocaleDateString(undefined, {
          day: "numeric",
          month: "short",
          year: "numeric",
          timeZone: "UTC",
        })}`

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Segmented
          label={t("intake.calendar.range")}
          value={range}
          onChange={(value) => setRange(value as "day" | "week")}
          options={[
            { value: "day", label: t("intake.calendar.day") },
            { value: "week", label: t("intake.calendar.week") },
          ]}
        />
        <Button
          variant="outline"
          size="icon"
          aria-label={t("intake.calendar.previous")}
          onClick={() => setDate(addDays(date, -step))}
        >
          <ChevronLeft />
        </Button>
        <span className="min-w-52 px-1 text-center text-sm font-semibold">
          {dateLabel}
        </span>
        <Button
          variant="outline"
          size="icon"
          aria-label={t("intake.calendar.next")}
          onClick={() => setDate(addDays(date, step))}
        >
          <ChevronRight />
        </Button>
        <Button variant="outline" onClick={() => setDate(today)}>
          {t("intake.calendar.today")}
        </Button>
        <div className="ml-auto w-72">
          {range === "day" ? (
            <OptionSelect
              aria-label={t("intake.department")}
              value={shownDepartment}
              onChange={setDepartment}
              options={departments.map((name) => ({
                value: name,
                label: name,
              }))}
            />
          ) : (
            <OptionSelect
              aria-label={t("intake.col.doctor")}
              value={weekDoctor ? String(weekDoctor.id) : ""}
              onChange={setDoctorId}
              options={scheduled.map((doctor) => ({
                value: String(doctor.id),
                label: doctorName(doctor),
              }))}
            />
          )}
        </div>
      </div>

      {(doctors.error || bookings.error) && (
        <ErrorNote>{errorText(doctors.error ?? bookings.error)}</ErrorNote>
      )}
      {doctors.isPending || bookings.isPending ? (
        <p
          role="status"
          className="py-10 text-center text-sm text-muted-foreground"
        >
          {t("intake.loading")}
        </p>
      ) : range === "day" ? (
        <DayGrid
          date={date}
          department={shownDepartment}
          doctors={doctors.data ?? []}
          bookings={bookings.data ?? []}
          onBook={onBook}
          menu={menu}
        />
      ) : weekDoctor ? (
        <WeekGrid
          from={from}
          doctor={weekDoctor}
          doctors={doctors.data ?? []}
          bookings={bookings.data ?? []}
          onBook={onBook}
          menu={menu}
        />
      ) : (
        <Empty>{t("intake.calendar.noDoctors")}</Empty>
      )}
      <Legend />
    </div>
  )
}

function DayGrid({
  date,
  department,
  doctors,
  bookings,
  onBook,
  menu,
}: {
  date: string
  department: string
  doctors: Doctor[]
  bookings: IntakeEntry[]
  onBook: (preset: BookingPreset) => void
  menu: Menu
}) {
  const { t } = useTranslation()
  const lanes = doctorsIn(doctors, department)
  const hours = lanes.flatMap((d) => {
    const h = hoursOn(d.schedule, date)
    return h ? [h] : []
  })
  if (!hours.length) return <Empty>{t("intake.calendar.nobodyWorks")}</Empty>
  const start = Math.min(...hours.map((h) => h.from))
  const end = Math.max(...hours.map((h) => h.to))
  const inDepartment = bookings.filter(
    (b) => b.department === department && b.startsAt
  )
  const anySlots = slotsFor({
    doctors,
    bookings: bookings.map(asBooking),
    department,
    date,
  })

  return (
    <Grid
      start={start}
      end={end}
      date={date}
      columns={[
        ...lanes.map((doctor) => {
          const h = hoursOn(doctor.schedule, date)
          return {
            key: String(doctor.id),
            title: doctorName(doctor),
            subtitle: h
              ? `${fromMinutes(h.from)}–${fromMinutes(h.to)}`
              : t("intake.calendar.off"),
            content: (
              <DoctorLane
                doctor={doctor}
                date={date}
                department={department}
                start={start}
                end={end}
                doctors={doctors}
                bookings={bookings.filter(
                  (b) => b.doctorId === doctor.id && b.startsAt
                )}
                onBook={onBook}
                menu={menu}
              />
            ),
          }
        }),
        {
          key: "any",
          title: t("intake.anyDoctor"),
          subtitle: t("intake.calendar.anySubtitle"),
          muted: true,
          content: (
            <AnyLane
              date={date}
              department={department}
              start={start}
              slots={anySlots}
              bookings={inDepartment.filter((b) => b.doctorId === undefined)}
              onBook={onBook}
              menu={menu}
            />
          ),
        },
      ]}
    />
  )
}

function WeekGrid({
  from,
  doctor,
  doctors,
  bookings,
  onBook,
  menu,
}: {
  from: string
  doctor: Doctor
  doctors: Doctor[]
  bookings: IntakeEntry[]
  onBook: (preset: BookingPreset) => void
  menu: Menu
}) {
  const { t } = useTranslation()
  const days = WEEKDAYS.map((_, index) => addDays(from, index))
  const hours = days.flatMap((day) => {
    const h = hoursOn(doctor.schedule, day)
    return h ? [h] : []
  })
  if (!hours.length) return <Empty>{t("intake.calendar.nobodyWorks")}</Empty>
  const start = Math.min(...hours.map((h) => h.from))
  const end = Math.max(...hours.map((h) => h.to))
  const today = kigaliDate(new Date())
  const department = doctor.schedule?.departments[0] ?? ""

  return (
    <Grid
      start={start}
      end={end}
      date={today}
      nowColumn={days.indexOf(today)}
      columns={days.map((day, index) => ({
        key: day,
        title: t(`schedules.dayShort.${WEEKDAYS[index]}`),
        subtitle: new Date(`${day}T12:00:00Z`).toLocaleDateString(undefined, {
          day: "numeric",
          month: "short",
          timeZone: "UTC",
        }),
        highlight: day === today,
        content: (
          <DoctorLane
            doctor={doctor}
            date={day}
            department={department}
            start={start}
            end={end}
            doctors={doctors}
            bookings={bookings.filter(
              (b) =>
                b.doctorId === doctor.id &&
                b.startsAt &&
                kigaliDate(b.startsAt) === day
            )}
            onBook={onBook}
            menu={menu}
          />
        ),
      }))}
    />
  )
}

type Column = {
  key: string
  title: string
  subtitle: string
  content: ReactNode
  muted?: boolean
  highlight?: boolean
}

/** The time gutter, the column heads and the lanes, with a line at now. */
function Grid({
  start,
  end,
  date,
  columns,
  nowColumn,
}: {
  start: number
  end: number
  date: string
  columns: Column[]
  /** Week view: the column that is today (-1: none). Day view: all. */
  nowColumn?: number
}) {
  const now = new Date()
  const nowMinutes = kigaliMinutes(now)
  const showNow =
    kigaliDate(now) === date &&
    nowMinutes >= start &&
    nowMinutes <= end &&
    nowColumn !== -1
  const marks: number[] = []
  for (let m = Math.ceil(start / 60) * 60; m < end; m += 60) marks.push(m)

  return (
    <div className="overflow-x-auto rounded-2xl border">
      <div
        className="grid min-w-[760px]"
        style={{
          gridTemplateColumns: `4rem repeat(${columns.length}, minmax(9rem, 1fr))`,
        }}
      >
        <div className="border-b" />
        {columns.map((column) => (
          <div
            key={column.key}
            className={cn(
              "border-b border-l px-3 py-2",
              column.muted && "bg-muted/40",
              column.highlight && "border-b-2 border-b-primary bg-accent/40"
            )}
          >
            <div
              className={cn(
                "truncate text-sm font-semibold",
                column.muted && "italic"
              )}
            >
              {column.title}
            </div>
            <div className="truncate text-xs text-muted-foreground">
              {column.subtitle}
            </div>
          </div>
        ))}

        <div className="relative" style={{ height: px(end - start) }}>
          {marks.map((m) => (
            <span
              key={m}
              className="absolute right-2 -translate-y-1/2 text-xs text-muted-foreground first:translate-y-0"
              style={{ top: px(m - start) }}
            >
              {fromMinutes(m)}
            </span>
          ))}
          {showNow && (
            <span
              className="absolute right-1 z-20 -translate-y-1/2 rounded-full bg-red-600 px-1.5 text-[10px] font-semibold text-white"
              style={{ top: px(nowMinutes - start) }}
            >
              {fromMinutes(nowMinutes)}
            </span>
          )}
        </div>
        {columns.map((column, index) => (
          <div
            key={column.key}
            className={cn("relative border-l", column.muted && "bg-muted/20")}
            style={{
              height: px(end - start),
              backgroundImage: `repeating-linear-gradient(to bottom, transparent 0 ${px(20) - 1}px, var(--color-border) ${px(20) - 1}px ${px(20)}px)`,
              backgroundPositionY: px(Math.ceil(start / 20) * 20 - start),
            }}
          >
            {column.content}
            {showNow && (nowColumn === undefined || nowColumn === index) && (
              <div
                className="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-red-600"
                style={{ top: px(nowMinutes - start) }}
              />
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

/** One doctor's day: their bookings, their free times (to book) and the
 *  hours they don't work, hatched. */
function DoctorLane({
  doctor,
  date,
  department,
  start,
  end,
  doctors,
  bookings,
  onBook,
  menu,
}: {
  doctor: Doctor
  date: string
  department: string
  start: number
  end: number
  doctors: Doctor[]
  bookings: IntakeEntry[]
  onBook: (preset: BookingPreset) => void
  menu: Menu
}) {
  const { t } = useTranslation()
  const schedule = doctor.schedule
  const hours = hoursOn(schedule, date)
  const length = schedule?.slotMinutes ?? DEFAULT_SLOT_MINUTES
  const now = new Date()
  const off: { from: number; to: number; label: string }[] = []
  if (!hours)
    off.push({ from: start, to: end, label: t("intake.calendar.off") })
  else {
    if (hours.from > start)
      off.push({ from: start, to: hours.from, label: t("intake.calendar.off") })
    if (hours.to < end)
      off.push({ from: hours.to, to: end, label: t("intake.calendar.off") })
    if (schedule?.breakFrom && schedule.breakTo)
      off.push({
        from: toMinutes(schedule.breakFrom),
        to: toMinutes(schedule.breakTo),
        label: t("intake.calendar.break"),
      })
  }
  const held = bookings.filter(
    (b) => b.status === "scheduled" || b.status === "checked-in"
  )
  const freeStarts = doctorSlots(schedule, date).filter((slotStart) => {
    const startsAt = kigaliIso(date, slotStart)
    if (new Date(startsAt) <= now) return false
    return !held.some((b) => {
      const s = kigaliMinutes(b.startsAt!)
      const l = bookingLength(asBooking(b), doctors)
      return slotStart < s + l && s < slotStart + length
    })
  })

  return (
    <>
      {off.map((block) => (
        <div
          key={`${block.from}-${block.label}`}
          className={cn(
            "absolute inset-x-0.5 rounded-lg px-2 py-1 text-xs",
            HATCH
          )}
          style={{
            top: px(block.from - start),
            height: px(block.to - block.from),
          }}
        >
          {block.label}
        </div>
      ))}
      {freeStarts.map((slotStart) => (
        <FreeSlot
          key={slotStart}
          top={px(slotStart - start)}
          height={px(length)}
          time={fromMinutes(slotStart)}
          onClick={() =>
            onBook({
              department,
              doctorId: doctor.id,
              date,
              startsAt: kigaliIso(date, slotStart),
            })
          }
        />
      ))}
      {bookings.map((entry) => (
        <BookingBlock
          key={entry.id}
          entry={entry}
          top={px(kigaliMinutes(entry.startsAt!) - start)}
          height={px(bookingLength(asBooking(entry), doctors))}
          menu={menu}
        />
      ))}
    </>
  )
}

/** Bookings with any available doctor, side by side when they share a
 *  time, and the times that still have places. */
function AnyLane({
  date,
  department,
  start,
  slots,
  bookings,
  onBook,
  menu,
}: {
  date: string
  department: string
  start: number
  slots: ReturnType<typeof slotsFor>
  bookings: IntakeEntry[]
  onBook: (preset: BookingPreset) => void
  menu: Menu
}) {
  const { t } = useTranslation()
  const shown = bookings.filter((b) => b.status !== "cancelled")
  const bookedTimes = new Set(shown.map((b) => kigaliMinutes(b.startsAt!)))
  return (
    <>
      {slots
        .filter(
          (slot) =>
            slot.state === "free" && !bookedTimes.has(toMinutes(slot.time))
        )
        .map((slot) => (
          <FreeSlot
            key={slot.startsAt}
            top={px(toMinutes(slot.time) - start)}
            height={px(DEFAULT_SLOT_MINUTES)}
            time={slot.time}
            note={t("intake.slot.left", { count: slot.left })}
            onClick={() =>
              onBook({ department, date, startsAt: slot.startsAt })
            }
          />
        ))}
      {shown.map((entry) => {
        const minutes = kigaliMinutes(entry.startsAt!)
        const together = shown.filter(
          (b) => kigaliMinutes(b.startsAt!) === minutes
        )
        const index = together.indexOf(entry)
        return (
          <BookingBlock
            key={entry.id}
            entry={entry}
            top={px(minutes - start)}
            height={px(DEFAULT_SLOT_MINUTES)}
            left={`${(index / together.length) * 100}%`}
            width={`${100 / together.length}%`}
            menu={menu}
          />
        )
      })}
    </>
  )
}

function FreeSlot({
  top,
  height,
  time,
  note,
  onClick,
}: {
  top: number
  height: number
  time: string
  note?: string
  onClick: () => void
}) {
  const { t } = useTranslation()
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={t("intake.calendar.bookAt", { time })}
      className="group absolute inset-x-0.5 z-0 flex items-center rounded-lg border border-dashed border-transparent px-2 text-xs font-medium text-primary opacity-0 transition-opacity hover:border-primary/50 hover:opacity-100 focus-visible:border-primary/50 focus-visible:opacity-100 focus-visible:outline-none"
      style={{ top: top + 1, height: height - 2 }}
    >
      + {t("intake.calendar.book")} {time}
      {note && (
        <span className="ml-auto font-normal text-muted-foreground">
          {note}
        </span>
      )}
    </button>
  )
}

function BookingBlock({
  entry,
  top,
  height,
  left,
  width,
  menu,
}: {
  entry: IntakeEntry
  top: number
  height: number
  left?: string
  width?: string
  menu: Menu
}) {
  const { t } = useTranslation()
  const time = fromMinutes(kigaliMinutes(entry.startsAt!))
  const late =
    entry.status === "scheduled" && new Date(entry.startsAt!) <= new Date()
  return menu(
    entry,
    <button
      type="button"
      title={`${time} ${entry.patientName} · ${t(`intake.status.${entry.status}`)}`}
      className={cn(
        "absolute z-10 overflow-hidden rounded-lg px-2 py-1 text-left text-xs leading-tight shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring",
        BLOCK_TONE[entry.status] ?? BLOCK_TONE.scheduled,
        late && "ring-2 ring-amber-400"
      )}
      style={{
        top: top + 1,
        height: height - 2,
        left: left ? `calc(${left} + 2px)` : 2,
        width: width ? `calc(${width} - 4px)` : "calc(100% - 4px)",
      }}
    >
      <span className="font-semibold">{time}</span> {entry.patientName}
      {entry.status !== "scheduled" && (
        <span className="opacity-80">
          {" "}
          · {t(`intake.status.${entry.status}`)}
        </span>
      )}
    </button>
  )
}

function Segmented({
  label,
  value,
  onChange,
  options,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  options: { value: string; label: string }[]
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex rounded-full bg-muted p-0.5"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className={cn(
            "rounded-full px-3.5 py-1.5 text-sm transition-colors",
            option.value === value
              ? "bg-background font-medium shadow-xs"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

export { Segmented }

function Legend() {
  const { t } = useTranslation()
  const items = [
    ["bg-blue-100", t("intake.status.scheduled")],
    ["bg-emerald-100", t("intake.status.checked-in")],
    ["bg-red-100", t("intake.status.no-show")],
    ["bg-muted", t("intake.status.cancelled")],
    [HATCH, t("intake.calendar.off")],
  ]
  return (
    <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
      {items.map(([tone, label]) => (
        <span key={label} className="flex items-center gap-1.5">
          <span className={cn("size-3 rounded", tone)} />
          {label}
        </span>
      ))}
      <span className="ml-auto">{t("intake.calendar.hint")}</span>
    </div>
  )
}

function Empty({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-2xl border border-dashed px-4 py-10 text-center text-sm text-muted-foreground">
      {children}
    </p>
  )
}

/** A list row as the scheduling rules see it. */
function asBooking(entry: IntakeEntry) {
  return {
    id: entry.id,
    patientId: entry.patientId,
    department: entry.department,
    doctorId: entry.doctorId,
    startsAt: entry.startsAt ?? "",
    status: entry.status,
  }
}
