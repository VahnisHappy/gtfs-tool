import { useDispatch, useSelector } from "react-redux"
import type { RootState } from "../../store"
import ButtonAction from "../atoms/ButtonAction"
import { openCalendarDetail } from "../../store/slices/appSlice"
import { useMemo, useRef, useState } from "react"
import CalendarContentDetail from "../organisms/CalendarContentDetail"
import EditDeleteButton from "../molecules/EditDeleteButton"
import CalendarCard from "../molecules/CalendarCard"
import ScrollArea from "../molecules/ScrollArea"
import { indexesSortedById } from "../../services/naturalSort"
import { CalendarActions } from "../../store/actions"
import { calendarsApi, deleteConflict } from "../../services/api"
import { createCalendar } from "../../factory"

export default function CalendarContent() {
    const calendars = useSelector((state: RootState) => state.calendarState.data)
    const dispatch = useDispatch()
    // const isCalendarDetailOpen = useSelector((state: RootState) => state.appState.isCalendarDetailOpen)
    const [selectedCalendarIndex, setSelectedCalendarIndex] = useState<number | null>(null)
    const selectedCalendar = useSelector((state: RootState) => state.appState.selectedCalendar)
    const calendarListRef = useRef<HTMLDivElement>(null)
    const displayOrder = useMemo(() => indexesSortedById(calendars, c => c.id.value), [calendars])

    const handleNewCalendar = () => {
        // Add placeholder calendar to Redux
        const newCalendar = createCalendar();
        dispatch(CalendarActions.addCalendar(newCalendar));
        // setSelectedCalendarIndex(calendars.length); // Select the new calendar
        dispatch(openCalendarDetail({ mode: 'new' }))
    }

    const handEditCalendar = () => {
        if (selectedCalendarIndex === null) return
        const calendar = calendars[selectedCalendarIndex]
        dispatch(openCalendarDetail({
            mode: 'edit',
            ...calendar,
            calendarIndex: selectedCalendarIndex
        }))
    }

    const handleDeleteCalendar = async () => {
        if (selectedCalendarIndex === null) return
        
        const calendar = calendars[selectedCalendarIndex]
        if (window.confirm(`Are you sure you want to delete calendar "${calendar.id.value}"?`)) {
            try {
                // Delete from database (the backend removes its exception dates in the same transaction)
                await calendarsApi.delete(calendar.id.value);
                // Remove from Redux state
                dispatch(CalendarActions.removeCalendar(selectedCalendarIndex));
                setSelectedCalendarIndex(null);
            } catch (error) {
                console.error('Failed to delete calendar:', error);
                const conflict = deleteConflict(error);
                alert(conflict
                    ? `Calendar ${calendar.id.value} is used by trips: ${conflict.tripIds.join(', ')}. Remove it from these trips first.`
                    : 'Failed to delete calendar from database');
            }
        }
    }

    const handleSelectCalendar = (index: number) => {
        // Toggle selection: if clicking the same calendar, deselect it
        const newSelection = selectedCalendarIndex === index ? null : index;
        setSelectedCalendarIndex(newSelection);
    }

    return (
        <div className="flex min-h-0 w-full flex-1">
            <div
                className="flex-1 flex flex-col min-h-0 transition-all duration-300 ease-in-out"
                ref={calendarListRef}
            >
            <div className="flex-1 flex flex-col min-h-0 transition-all duration-300 ease-in-out">
                    <div className="flex shrink-0 items-center gap-2 justify-end pb-2 border-b border-glass-rule">
                        <ButtonAction label="new schedule" onClick={handleNewCalendar} />
                    </div>
                <div className="shrink-0 py-2 flex justify-between">
                    <h3 className="font-semibold">calendar list ({calendars.length})</h3>
                    <EditDeleteButton onEdit={handEditCalendar} onDelete={handleDeleteCalendar} disabled={selectedCalendarIndex === null} isEditing={selectedCalendar?.mode === 'edit'} />
                </div>
                <ScrollArea>
                        {calendars.length === 0 ? (
                            <p className="text-ink-muted text-sm px-4 py-4 text-center">no calendars yet. click "new schedule" to create one.</p>
                        ) : (
                            <ul className="space-y-0">
                                {/* Sorted by service ID for display; each card keeps its position in the calendar list */}
                                {displayOrder.map(index => (
                                    <CalendarCard
                                        key={index}
                                        calendar={calendars[index]}
                                        isSelected={selectedCalendarIndex === index}
                                        onSelect={() => handleSelectCalendar(index)}
                                    />
                                ))}
                            </ul>
                        )}
                </ScrollArea>
            </div>
        </div>
           <CalendarContentDetail />
        </div>
    )
}