import type { AttendanceDay } from "@/lib/attendance";

const WEEKDAYS = [
  { short: "Sun", long: "Sunday" },
  { short: "Mon", long: "Monday" },
  { short: "Tue", long: "Tuesday" },
  { short: "Wed", long: "Wednesday" },
  { short: "Thu", long: "Thursday" },
  { short: "Fri", long: "Friday" },
  { short: "Sat", long: "Saturday" },
];

const fullDate = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
const monthDay = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const asDate = (date: string) => new Date(`${date}T12:00:00Z`);

// A filled box means the user did a session that day. Each row is one week, Sunday first.
export function AttendanceCalendar({ weeks }: { weeks: AttendanceDay[][] }) {
  return (
    <figure>
      <table className="w-full table-fixed border-separate border-spacing-1 text-center text-xs" data-testid="attendance-calendar">
        <caption className="sr-only">Days with a session, by week. Each row starts on Sunday.</caption>
        <thead>
          <tr>
            <th scope="col" className="w-14 text-left font-medium text-muted"><span className="sr-only">Week of</span></th>
            {WEEKDAYS.map((day) => (
              <th key={day.short} scope="col" className="font-medium text-muted"><abbr title={day.long} className="no-underline">{day.short}</abbr></th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0]!.date}>
              <th scope="row" className="text-left font-normal text-muted">{monthDay.format(asDate(week[0]!.date))}</th>
              {week.map((day) => {
                const status = day.isFuture ? "upcoming" : day.active ? "session done" : "no session";
                return (
                  <td key={day.date} className="p-0">
                    <span
                      role="img"
                      aria-label={`${fullDate.format(asDate(day.date))}${day.isToday ? ", today" : ""}: ${status}`}
                      data-active={day.active}
                      className={`mx-auto block aspect-square w-full max-w-9 rounded-md ${
                        day.active ? "bg-brand" : day.isFuture ? "border border-dashed border-line" : "border border-line bg-white"
                      } ${day.isToday ? "ring-2 ring-caution ring-offset-1" : ""}`}
                    />
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <figcaption className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
        <span className="flex items-center gap-1.5"><span aria-hidden className="size-3 rounded-sm bg-brand" />Session done</span>
        <span className="flex items-center gap-1.5"><span aria-hidden className="size-3 rounded-sm border border-line bg-white" />No session</span>
        <span className="flex items-center gap-1.5"><span aria-hidden className="size-3 rounded-sm ring-2 ring-caution" />Today</span>
      </figcaption>
    </figure>
  );
}
