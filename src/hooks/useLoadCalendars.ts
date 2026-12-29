import { calendarsApi, calendarDatesApi } from '../services/api';
import { CalendarActions } from '../store/actions';
import type { Calendar, BooleanDays, ExceptionDate } from '../types';
import { useProjectLoad } from './useProjectLoad';

interface BackendCalendar {
  service_id: string;
  monday: number;
  tuesday: number;
  wednesday: number;
  thursday: number;
  friday: number;
  saturday: number;
  sunday: number;
  start_date: string; // Format: YYYYMMDD
  end_date: string; // Format: YYYYMMDD
}

interface BackendCalendarDate {
  service_id: string;
  date: string; // Format: YYYYMMDD
  exception_type: number;
}

/**
 * Convert YYYYMMDD to YYYY-MM-DD for form inputs
 */
function formatDateForInput(dateStr: string): string {
  if (!dateStr || dateStr.length !== 8) return '';
  return `${dateStr.slice(0, 4)}-${dateStr.slice(4, 6)}-${dateStr.slice(6, 8)}`;
}

/** The project's calendars with their exception dates, from the API */
export async function fetchCalendars(): Promise<Calendar[]> {
  const backendCalendars = await calendarsApi.getAll() as BackendCalendar[];
  const backendCalendarDates = await calendarDatesApi.getAll() as BackendCalendarDate[];

  // Group calendar dates by service_id
  const calendarDatesMap = new Map<string, BackendCalendarDate[]>();
  for (const cd of backendCalendarDates) {
    const existing = calendarDatesMap.get(cd.service_id) || [];
    existing.push(cd);
    calendarDatesMap.set(cd.service_id, existing);
  }

  // Convert backend calendar format to frontend Calendar type
  return backendCalendars.map((backendCalendar) => {
    // Convert days to BooleanDays array [sun, mon, tue, wed, thu, fri, sat]
    const daysArray: BooleanDays = [
      backendCalendar.sunday === 1,
      backendCalendar.monday === 1,
      backendCalendar.tuesday === 1,
      backendCalendar.wednesday === 1,
      backendCalendar.thursday === 1,
      backendCalendar.friday === 1,
      backendCalendar.saturday === 1,
    ];

    // Get exceptions for this calendar
    const backendExceptions = calendarDatesMap.get(backendCalendar.service_id) || [];
    const exceptions: ExceptionDate[] = backendExceptions.map((ex, idx) => ({
      id: { value: `${backendCalendar.service_id}-${ex.date}-${idx}`, error: undefined },
      date: { value: formatDateForInput(ex.date) as any, error: undefined },
      type: { value: ex.exception_type.toString(), error: undefined },
    }));

    return {
      id: { value: backendCalendar.service_id, error: undefined },
      startDate: { value: formatDateForInput(backendCalendar.start_date) as any, error: undefined },
      endDate: { value: formatDateForInput(backendCalendar.end_date) as any, error: undefined },
      days: daysArray,
      exception: exceptions.length,
      exceptions,
    };
  });
}

/** Load the project's calendars with their exception dates */
export function useLoadCalendars() {
  useProjectLoad('calendars', fetchCalendars, CalendarActions.setCalendar);
}
